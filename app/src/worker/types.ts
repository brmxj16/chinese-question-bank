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
/** 板块固定清单（owner 2026-12-18 定，补充须owner明确提出）：单选、跨域。 */
export const SECTIONS = [
  { code: "words", name: "字词练习" }, { code: "sentences", name: "句子练习" },
  { code: "recitation", name: "积累背诵" }, { code: "reading", name: "阅读理解" },
  { code: "oral", name: "口语交际" }, { code: "writing", name: "习作表达" },
  { code: "practice", name: "综合实践" },
];
export async function resolveSectionId(db: D1Database, body: any): Promise<{ id?: number | null; error?: string }> {
  const raw = body.section_id ?? body.section ?? null;
  if (raw == null || raw === "") return { id: null };
  const row = typeof raw === "number" || /^\d+$/.test(String(raw))
    ? await db.prepare("SELECT id FROM sections WHERE id=?").bind(+raw).first<any>().catch(() => null)
    : await db.prepare("SELECT id FROM sections WHERE code=? OR name=?").bind(String(raw), String(raw)).first<any>().catch(() => null);
  if (!row) return { error: `板块不合法，只能选固定清单：${SECTIONS.map((x) => x.name).join("、")}` };
  return { id: row.id };
}
export const DIFF: Record<number, string> = { 1: "基础", 2: "基础", 3: "提升", 4: "拓展", 5: "拓展" };
export const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
