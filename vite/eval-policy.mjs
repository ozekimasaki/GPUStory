// eval_node の子プロセスと dev サーバーで共有するパス・上限ポリシー。
// vm はセキュリティ境界ではないため、ここで許可ルートを確定してから
// capability API にだけ実パスを渡す。純関数に近い形にして unit で検証する。
import fs from 'node:fs/promises';
import path from 'node:path';

export const EVAL_LIMITS = Object.freeze({
  readBytes: 1024 * 1024,
  writeBytes: 1024 * 1024,
  readCalls: 100,
  writeCalls: 20,
  netCalls: 10,
  netBytes: 1024 * 1024,
  netTimeoutMs: 10_000,
  dirEntries: 200,
  outputBytes: 256 * 1024,
  logBytes: 8 * 1024,
  logLines: 200,
  fileBytes: 128 * 1024 * 1024,
});

// プロジェクトルート配下でも読ませないもの。秘密・VCS・スナップショットの内部 Store。
const DENIED_SEGMENTS = new Set(['.git', '.storycanvas']);
const DENIED_BASENAME = /^\.env(?:\.|$)/;

export function isWithin(root, target) {
  const rel = path.relative(root, target);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/** 失敗理由を安定コード付きで返す。子プロセスはこの code をそのまま応答に載せる。 */
export function policyError(code, message) {
  return Object.assign(new Error(message), { code });
}

function assertRel(rel) {
  if (typeof rel !== 'string' || !rel || rel.includes('\0')) {
    throw policyError('E_INVALID_ARGUMENT', 'path は空でない文字列で指定してください（NUL 不可）');
  }
}

function denied(abs, root) {
  const rel = path.relative(root, abs);
  if (rel === '') return false;
  const parts = rel.split(path.sep);
  if (parts.some((part) => DENIED_SEGMENTS.has(part))) return true;
  return DENIED_BASENAME.test(path.basename(abs));
}

/** 読み取り用: root 内に realpath が収まることを確認して実パスを返す。 */
export async function resolveReadPath(root, rel) {
  assertRel(rel);
  // macOS の /var → /private/var のような root 自身の symlink を先に解決する。
  const base = await fs.realpath(path.resolve(root));
  const abs = path.resolve(base, rel);
  if (!isWithin(base, abs)) throw policyError('E_OUTSIDE_ROOT', `許可ルート外です: ${rel}`);
  if (denied(abs, base)) throw policyError('E_FORBIDDEN_PATH', `読み取りを許可していないパスです: ${rel}`);
  const real = await fs.realpath(abs);
  if (!isWithin(base, real)) throw policyError('E_OUTSIDE_ROOT', `symlink が許可ルート外を指しています: ${rel}`);
  if (denied(real, base)) throw policyError('E_FORBIDDEN_PATH', `読み取りを許可していないパスです: ${rel}`);
  return { abs: real, rel: path.relative(base, real) };
}

/** 書き込み用: root 配下の許可ルートだけ。symlink の親も実パスで検査する。 */
export async function resolveWriteTarget(root, roots, rel) {
  assertRel(rel);
  const base = await fs.realpath(path.resolve(root));
  const abs = path.resolve(base, rel);
  if (!isWithin(base, abs)) throw policyError('E_OUTSIDE_ROOT', `許可ルート外です: ${rel}`);
  if (denied(abs, base)) throw policyError('E_FORBIDDEN_PATH', `書き込みを許可していないパスです: ${rel}`);
  const allowedRoots = roots.map((r) => path.resolve(base, r));
  if (!allowedRoots.some((r) => isWithin(r, abs))) {
    throw policyError('E_OUTSIDE_ROOT', `このパスは書き込み許可ルート外です: ${rel}`);
  }
  // 既存の最も近い親を realpath し、symlink 経由の脱出を防ぐ。
  let probe = path.dirname(abs);
  const missing = [];
  for (;;) {
    try {
      const real = await fs.realpath(probe);
      const realTarget = path.join(real, ...missing.reverse(), path.basename(abs));
      if (!isWithin(base, realTarget)) throw policyError('E_OUTSIDE_ROOT', `symlink が許可ルート外を指しています: ${rel}`);
      if (!allowedRoots.some((r) => isWithin(r, realTarget))) {
        throw policyError('E_OUTSIDE_ROOT', `このパスは書き込み許可ルート外です: ${rel}`);
      }
      return { abs, rel: path.relative(base, abs) };
    } catch (error) {
      if (error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) {
        missing.push(path.basename(probe));
        const next = path.dirname(probe);
        if (next === probe) throw policyError('E_OUTSIDE_ROOT', `書き込み先を解決できません: ${rel}`);
        probe = next;
        continue;
      }
      throw error;
    }
  }
}

/** Node の permission model が使える環境だけで defense-in-depth の引数を返す。net は機能許可時だけ開ける。 */
export function permissionFlags(root, workerPath, writeRoots = [], net = false) {
  const flags = process.allowedNodeEnvironmentFlags;
  const long = flags?.has('--permission') ? '--permission' : flags?.has('--experimental-permission') ? '--experimental-permission' : null;
  if (!long) return [];
  const out = [long];
  const reads = new Set([path.resolve(root), path.resolve(workerPath)]);
  for (const p of reads) out.push(`--allow-fs-read=${p}`);
  for (const r of writeRoots) {
    const abs = path.resolve(root, r);
    if (!isWithin(path.resolve(root), abs)) continue;
    out.push(`--allow-fs-read=${abs}`, `--allow-fs-write=${abs}`);
  }
  // Node 22+ の permission model は fetch / net も遮断する。capability API が
  // origin と回数・サイズを検査するため、net を許可した実行だけ OS 側も開ける。
  if (net && flags.has('--allow-net')) out.push('--allow-net');
  return out;
}