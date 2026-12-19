export interface Env {
  DB: D1Database;
  BUCKET: R2Bucket;
  ASSETS: Fetcher;
  ENV_NAME?: string;
  LOGIN_PASSWORD?: string;
}

/** 鉴权身份：网页登录 cookie，或 API Key（给 Muse / 外部工具调接口用）。 */
export type AuthInfo =
  | { type: "cookie" }
  | { type: "api_key"; key_id: number; key_name: string; scopes: string[] };

export interface AppEnv {
  Bindings: Env;
  Variables: { auth: AuthInfo };
}

/** audit_log 的 actor：网页操作记「owner」，接口操作记 key 名，便于追溯是谁调的。 */
export const actorOf = (auth: AuthInfo | undefined): string =>
  auth?.type === "api_key" ? `api:${auth.key_name}` : "owner";

export const now = () => new Date().toISOString();
export const DIFF: Record<number, string> = { 1: "基础", 2: "基础", 3: "提升", 4: "拓展", 5: "拓展" };
export const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
