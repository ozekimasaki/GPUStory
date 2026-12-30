const MIN_MAJOR = 22;
const MIN_MINOR = 18;

/** 配布物と開発サーバーは Node 22.18 以降を対象とする。 */
export function assertNodeVersion(version = process.versions.node) {
  const [major, minor] = String(version).split('.').map(Number);
  if (major > MIN_MAJOR || (major === MIN_MAJOR && minor >= MIN_MINOR)) return;
  process.stderr.write(`storycanvas: Node ${MIN_MAJOR}.${MIN_MINOR} 以降が必要です（現在 ${version}）。\n`);
  process.exit(1);
}
