/** page / dev server / MCP で共有する capability 契約。実行時に依存を持たせない。 */
export const AGENT_PROTOCOL = 2;

export type CapabilityName = 'write' | 'scaffold' | 'codeGen' | 'evalPage' | 'evalNode';

export interface ServerCapabilityState {
  write: boolean;
  scaffold: boolean;
  codeGen: boolean;
  evalPage: boolean;
  evalNode: boolean;
}

export interface PageCapabilities {
  clientId?: string;
  /** ページのリロードごとに変わる識別子。古い能力を混ぜないために使う。 */
  bootId?: string;
  protocol: number;
  kinds: string[];
  hasExportBuild: boolean;
  updatedAt?: number;
}

export interface CapabilitiesPayload {
  protocol: number;
  server: ServerCapabilityState & { roots: string[]; exportDir: string };
  page: PageCapabilities | null;
  /** TTL 切れで page を null にした場合の診断情報。 */
  pageStale?: { clientId?: string; ageMs: number };
}

export const CAPABILITY_LABELS: Record<CapabilityName, string> = {
  write: 'STORYCANVAS_ALLOW_WRITE=1',
  scaffold: 'STORYCANVAS_ALLOW_SCAFFOLD=1',
  codeGen: 'STORYCANVAS_ALLOW_CODE_GEN=1',
  evalPage: 'STORYCANVAS_ALLOW_EVAL_PAGE=1',
  evalNode: 'STORYCANVAS_ALLOW_EVAL_NODE=1',
};
