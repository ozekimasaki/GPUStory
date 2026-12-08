const MIN_MAJOR = 22;
const MIN_MINOR = 18;

/** コアは TS を型ストリッピングで直接読むため、Node 22.18 以降が必要。 */
export function assertNodeVersion(version = process.versions.node) {
  const [major, minor] = String(version).split('.').map(Number);
  if (major > MIN_MAJOR || (major === MIN_MAJOR && minor >= MIN_MINOR)) return;
  process.stderr.write(`storycanvas: Node ${MIN_MAJOR}.${MIN_MINOR} 以降が必要です（現在 ${version}）。\n`);
  process.exit(1);
}
