/**
 * ツール / REST の失敗理由を表す安定コード。
 *
 * メッセージ文言は変わり得るが、ここの値は後方互換に保つ。テストや自動化は
 * 文言ではなくこのコードで失敗理由を判定する（README の表を参照）。
 */
export const ERROR_CODES = {
  /** 引数の形・必須項目が足りない。 */
  INVALID_ARGUMENT: 'E_INVALID_ARGUMENT',
  /** リクエスト本体（JSON）が不正。 */
  INVALID_BODY: 'E_INVALID_BODY',
  /** story / component spec の検証に失敗。 */
  INVALID_SPEC: 'E_INVALID_SPEC',
  /** 未知のツール名。 */
  UNKNOWN_TOOL: 'E_UNKNOWN_TOOL',
  /** 対象（story・mark など）が存在しない。 */
  NOT_FOUND: 'E_NOT_FOUND',
  /** キャンバス要素 id が現在の view に無い（再描画で無効化された場合を含む）。 */
  ELEMENT_NOT_FOUND: 'E_ELEMENT_NOT_FOUND',
  /** 書込先が許可ルート外・プロジェクト外。 */
  OUTSIDE_ROOT: 'E_OUTSIDE_ROOT',
  /** 書込禁止のパス要素・シンボリックリンク。 */
  FORBIDDEN_PATH: 'E_FORBIDDEN_PATH',
  /** Origin が許可リストに無い。 */
  FORBIDDEN_ORIGIN: 'E_FORBIDDEN_ORIGIN',
  /** 既に存在する（overwrite なし）。 */
  ALREADY_EXISTS: 'E_ALREADY_EXISTS',
  /** 生成ファイル（@generated）以外への編集。 */
  NOT_GENERATED_FILE: 'E_NOT_GENERATED_FILE',
  /** opt-in フラグ・機能が無効。 */
  DISABLED: 'E_DISABLED',
  /** 時間切れ（eval / ページ応答など）。 */
  TIMEOUT: 'E_TIMEOUT',
  /** ページとサーバーの protocol 不一致。 */
  UNSUPPORTED_PROTOCOL: 'E_UNSUPPORTED_PROTOCOL',
  /** HTTP メソッド違い。 */
  METHOD_NOT_ALLOWED: 'E_METHOD_NOT_ALLOWED',
  /** 本文・コードが上限を超えた。 */
  TOO_LARGE: 'E_TOO_LARGE',
  /** 拡張子がその操作では扱えない。 */
  UNSUPPORTED_EXT: 'E_UNSUPPORTED_EXT',
  /** export 形式が未登録。 */
  UNKNOWN_FORMAT: 'E_UNKNOWN_FORMAT',
  /** ページ（タブ）が接続されていない。 */
  NO_PAGE: 'E_NO_PAGE',
  /** ページ転送・結果取得の失敗。 */
  PAGE_ERROR: 'E_PAGE_ERROR',
  /** コード実行そのものが失敗。 */
  EXECUTION_FAILED: 'E_EXECUTION_FAILED',
  /** 上記に当てはまらない HTTP 失敗。 */
  HTTP_ERROR: 'E_HTTP_ERROR',
  /** 想定外のサーバー内部エラー。 */
  INTERNAL: 'E_INTERNAL',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export const ERROR_CODE_LIST: readonly ErrorCode[] = Object.values(ERROR_CODES);

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && (ERROR_CODE_LIST as readonly string[]).includes(value);
}

/** HTTP ステータスからのフォールバック。サーバーが明示コードを返した場合はそちらを優先する。 */
export function codeForStatus(status: number): ErrorCode {
  switch (status) {
    case 400:
      return ERROR_CODES.INVALID_ARGUMENT;
    case 404:
      return ERROR_CODES.NOT_FOUND;
    case 405:
      return ERROR_CODES.METHOD_NOT_ALLOWED;
    case 409:
      return ERROR_CODES.ALREADY_EXISTS;
    case 413:
      return ERROR_CODES.TOO_LARGE;
    case 422:
      return ERROR_CODES.INVALID_SPEC;
    default:
      return ERROR_CODES.HTTP_ERROR;
  }
}

/** Error に付いた `code`（Node の Errno や自作エラー）を取り出す。 */
export function errorCodeOf(error: unknown): ErrorCode | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  return isErrorCode(code) ? code : undefined;
}
