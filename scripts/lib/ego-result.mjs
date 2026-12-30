export function requireResult(result) {
  if (typeof result?.ok !== 'boolean') throw new Error('Verification must return an explicit boolean ok');
  return result.ok;
}

export function passed(stdout, code) {
  if (code !== 0) return false;
  const marker = [...stdout.matchAll(/^EGO_RESULT (.+)$/gm)].pop();
  if (!marker) return false;
  try {
    return JSON.parse(marker[1])?.ok === true;
  } catch {
    return false;
  }
}
