export const EVAL_LIMITS: Readonly<{
  readBytes: number;
  writeBytes: number;
  readCalls: number;
  writeCalls: number;
  netCalls: number;
  netBytes: number;
  netTimeoutMs: number;
  dirEntries: number;
  outputBytes: number;
  logBytes: number;
  logLines: number;
  fileBytes: number;
}>;

export function isWithin(root: string, target: string): boolean;

export function policyError(code: string, message: string): Error & { code: string };

export function resolveReadPath(root: string, rel: string): Promise<{ abs: string; rel: string }>;

export function resolveWriteTarget(
  root: string,
  roots: readonly string[],
  rel: string,
): Promise<{ abs: string; rel: string }>;

export function permissionFlags(
  root: string,
  workerPath: string,
  writeRoots?: readonly string[],
  net?: boolean,
): string[];
