// E2E の共通キット。テストが実装の文言・内部状態・操作順を推測しないための土台。
//
// - callTool: MCP の返り値を { ok, isError, text, json, envelope, value, code } に正規化
//   （eval の二重 JSON `{ok, value:"<json>"}` は value/json に展開する）
// - expectErrorCode: 失敗を文言ではなく安定コードで判定
// - waitFor: 固定 sleep の代わりに条件をポーリング
// - freshFind / withTarget: find を都度取り直し、再描画で古い id にならないようにする
// - withFilter: フィルタを張り、成功・失敗どちらでも必ずリセットする
// - exportText: 形式ごとのエクスポート結果を取り出す
// - describeStep: 失敗時に「どのステップの何が原因か」を出す
//
// hygiene-allow-file: raw-sleep — waitFor はこのファイル自身がタイマーを持つ。
import assert from 'node:assert/strict';

const CODE_META_KEY = 'storycanvas/code';

/**
 * MCP ツールを呼び、結果を正規化して返す。
 * @returns {{ok: boolean, isError: boolean, text: string, json: any, envelope: any, value: any, code: string|undefined, image: any, raw: any}}
 */
export async function callTool(client, name, args = {}) {
  const raw = await client.callTool({ name, arguments: args });
  const blocks = Array.isArray(raw.content) ? raw.content : [];
  const text = blocks.find((c) => c.type === 'text')?.text ?? '';
  const image = blocks.find((c) => c.type === 'image');
  let envelope;
  try {
    envelope = text ? JSON.parse(text) : null;
  } catch {
    envelope = null;
  }
  let value;
  let json = envelope;
  // eval_page / eval_node は {ok, value:"<json 文字列>"} を返す。利用側は素の値で見たい。
  if (envelope && typeof envelope === 'object' && typeof envelope.value === 'string') {
    try {
      value = JSON.parse(envelope.value);
      json = value;
    } catch {
      value = envelope.value;
    }
  }
  const meta = raw._meta ?? {};
  const code =
    (typeof meta[CODE_META_KEY] === 'string' ? meta[CODE_META_KEY] : undefined) ??
    (typeof envelope?.code === 'string' ? envelope.code : undefined) ??
    (typeof json?.code === 'string' && json !== envelope ? json.code : undefined);
  return {
    ok: raw.isError !== true && envelope?.ok !== false,
    isError: raw.isError === true,
    text,
    json,
    envelope,
    value,
    code,
    image,
    raw,
  };
}

/**
 * 失敗を安定コードで判定する。`promise` は callTool の戻り値（またはそれを返す関数）。
 * コードが無い・違う場合は、期待と実際・本文の先頭を添えて throw する。
 */
export async function expectErrorCode(target, expected, { label, textLimit = 240 } = {}) {
  const result = await (typeof target === 'function' ? target() : target);
  assert.ok(result && typeof result === 'object', `${label ?? 'expectErrorCode'}: callTool の結果が必要です`);
  const failed = result.isError === true || result.ok === false;
  assert.ok(failed, `${label ?? 'expectErrorCode'}: 失敗を期待しましたが成功しました: ${String(result.text ?? '').slice(0, textLimit)}`);
  assert.equal(
    result.code,
    expected,
    `${label ?? 'expectErrorCode'}: コードが不一致（期待 ${expected} / 実際 ${result.code ?? '(なし)'}）: ${String(result.text ?? '').slice(0, textLimit)}`,
  );
  return result;
}

/**
 * 条件が真になるまでポーリングする。固定 sleep を置き換える。
 * タイムアウト時は最後の値／例外を添えて throw する。
 */
export async function waitFor(fn, { timeout = 15000, interval = 200, label = 'condition' } = {}) {
  const deadline = Date.now() + timeout;
  let last;
  let lastError;
  for (;;) {
    try {
      const value = await fn();
      if (value) return value;
      last = value;
      lastError = undefined;
    } catch (error) {
      lastError = error;
    }
    if (Date.now() >= deadline) {
      const reason = lastError ? `最後の例外: ${lastError?.message ?? lastError}` : `最後の値: ${safeJson(last)}`;
      throw new Error(`${label} が ${timeout}ms 以内に成立しませんでした（${reason}）`, { cause: lastError });
    }
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
}

/** find を都度取り直して hits を返す。 */
export async function freshFind(client, query, { limit } = {}) {
  const result = await callTool(client, 'find', { query, ...(limit ? { limit } : {}) });
  assert.ok(!result.isError, `find(${query}) が失敗しました: ${result.text.slice(0, 240)}`);
  return result.json?.hits ?? [];
}

/**
 * find した要素 id をその場で使う。id は再描画で無効になる前提を隠蔽する。
 * 見つからない場合は待ってから再検索する（描画完了前の呼び出しを許す）。
 */
export async function withTarget(client, query, fn, { timeout = 10000, ...findOpts } = {}) {
  const hit = await waitFor(
    async () => (await freshFind(client, query, findOpts))[0] ?? null,
    { timeout, label: `find(${query}) の最初の要素` },
  );
  return fn(hit);
}

/**
 * フィルタを張って fn を実行し、成功・失敗どちらでもフィルタを戻す。
 * reset の失敗は元の結果を隠さない（note として返り値に添える）。
 */
export async function withFilter(client, filter, fn, { reset = { query: '', tags: [] } } = {}) {
  await callTool(client, 'set_filter', filter);
  try {
    return await fn();
  } finally {
    await callTool(client, 'set_filter', reset);
  }
}

/** export_component（または同形の JSON）から、形式ごとの最初のファイル内容を取り出す。 */
export function exportText(result, formatId) {
  const body = result?.json ?? result;
  const out = body?.output?.find((entry) => entry.formatId === formatId);
  const content = out?.files?.[0]?.content;
  if (typeof content !== 'string') {
    throw new Error(`export 結果に形式 ${formatId} のファイルがありません（ある形式: ${(body?.output ?? []).map((o) => o.formatId).join(', ') || 'なし'}）`);
  }
  return content;
}

/**
 * ステップ名付きで実行する。失敗時はどのステップで失敗したかを先頭に付ける。
 * 期待値の assert は各ステップ内で throw させ、ここで名前に包む。
 */
export async function describeStep(name, fn) {
  try {
    return await fn();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const wrapped = new Error(`[${name}] ${message}`, { cause: error });
    wrapped.step = name;
    throw wrapped;
  }
}

/** 失敗を 1 行で読める形にする小さな assert。 */
export function ensure(condition, message) {
  if (!condition) throw new Error(message);
  return condition;
}

function safeJson(value) {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
