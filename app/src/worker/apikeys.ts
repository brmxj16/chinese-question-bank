// API Key 管理（站长 2026-12-18 定）：给 Muse / 外部工具留接口。
// 拿着 api_key 就能调 /api/* 选题、出卷、录题，不用网页 cookie，也不必直连 D1。
// 安全口径：
// - 明文 key 只在创建时返回一次，库里只存 SHA-256 哈希 + 前缀（列表只显前缀）；
// - scopes 分权：read（查题/查卷，含答案）/ papers:write（选题篮+组卷）/
//   questions:write（录题改题/发布/回收站恢复/词表）/ backup（备份快照）；
// - key 管理接口只允许网页登录（cookie）调用，api_key 不能增发/吊销 key，防盗用扩权；
// - 可设有效期、可随时吊销，记录最近使用时间；审计 actor 记 key 名。
import type { Context } from "hono";
import type { AppEnv, AuthInfo, Env } from "./types";
import { now } from "./types";

type Ctx = Context<AppEnv>;

export const API_SCOPES = ["read", "papers:write", "questions:write", "backup"] as const;
export const SCOPE_LABELS: Record<string, string> = {
  read: "只读（查题/查卷，含答案）",
  "papers:write": "选题出卷（选题篮/建卷/插题）",
  "questions:write": "录题管理（增删改/发布/词表）",
  backup: "数据备份（快照）",
};

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
export const sha256hex = async (str: string) => hex(await crypto.subtle.digest("SHA-256", enc.encode(str)));

function base64url(bytes: Uint8Array) {
  let s = "";
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** 生成新 key：qb_live_ + 32 字节随机（base64url）。明文只返回这一次。 */
export async function generateApiKey(): Promise<{ plain: string; prefix: string; hash: string }> {
  const plain = "qb_live_" + base64url(crypto.getRandomValues(new Uint8Array(32)));
  return { plain, prefix: plain.slice(0, 16), hash: await sha256hex(plain) };
}

export interface ApiKeyRow {
  id: number; name: string; key_prefix: string; scopes: string; status: string;
  expires_at: string | null; last_used_at: string | null; created_at: string; revoked_at: string | null;
}

const publicKey = (r: ApiKeyRow) => ({
  id: r.id,
  name: r.name,
  key_prefix: r.key_prefix,
  scopes: safeScopes(r.scopes),
  status: r.status === "active" && r.expires_at && r.expires_at < now() ? "expired" : r.status,
  expires_at: r.expires_at,
  last_used_at: r.last_used_at,
  created_at: r.created_at,
  revoked_at: r.revoked_at,
});

export function safeScopes(raw: unknown): string[] {
  try {
    const arr = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (Array.isArray(arr)) return [...new Set(arr.filter((s) => (API_SCOPES as readonly string[]).includes(s)))];
  } catch { /* 坏数据按无权限 */ }
  return [];
}

/** 从请求头取 api_key：Authorization: Bearer <key> 或 X-API-Key: <key>。 */
export function apiKeyFromRequest(req: Request): string | null {
  const auth = req.headers.get("authorization") || "";
  const m = auth.match(/^Bearer\s+(.+)$/i);
  if (m) return m[1].trim();
  const x = req.headers.get("x-api-key");
  return x ? x.trim() : null;
}

/**
 * 校验 api_key：查哈希、状态 active、未过期。
 * 成功返回 AuthInfo 并节流更新 last_used_at（距上次 >60 秒才写，省 D1 写额度）。
 * 表不存在（迁移未跑）时返回 null，不放行也不报错。
 */
export async function verifyApiKey(env: Env, plain: string): Promise<AuthInfo | null> {
  if (!plain.startsWith("qb_live_") || plain.length < 24) return null;
  const hash = await sha256hex(plain);
  const row = await env.DB.prepare(
    "SELECT id,name,scopes,status,expires_at,last_used_at FROM api_keys WHERE key_hash=?",
  ).bind(hash).first<any>().catch(() => null);
  if (!row || row.status !== "active") return null;
  if (row.expires_at && row.expires_at < now()) return null;
  const scopes = safeScopes(row.scopes);
  if (!scopes.length) return null;
  const last = row.last_used_at ? Date.parse(row.last_used_at) : 0;
  if (Date.now() - last > 60_000) {
    await env.DB.prepare("UPDATE api_keys SET last_used_at=? WHERE id=?").bind(now(), row.id).run().catch(() => {});
  }
  return { type: "api_key", key_id: row.id, key_name: row.name, scopes };
}

/** 该请求需要的 scope；null 表示只允许网页登录（key 管理接口）。 */
export function requiredScope(method: string, pathname: string): string | null {
  if (pathname === "/api/api-keys" || pathname.startsWith("/api/api-keys/")) return null;
  // 原文公开链接生成/撤销只允许网页登录，api_key 不能开公开链接（防 key 泄露扩散原文）
  if (/^\/api\/source-files\/\d+\/public-link$/.test(pathname)) return null;
  if (pathname === "/api/backup") return "backup";
  if (method === "GET" || method === "HEAD") return "read";
  if (pathname === "/api/basket" || pathname === "/api/papers" || pathname.startsWith("/api/papers/")) return "papers:write";
  return "questions:write";
}

const cookieOnly = (c: Ctx) =>
  c.get("auth")?.type === "cookie"
    ? null
    : c.json({ error: "API Key 管理只允许网页登录后操作，api_key 不能增发或吊销 key" }, 403);

/** GET /api/api-keys 列表（只显前缀，永不返回明文/哈希） */
export async function listApiKeys(c: Ctx) {
  const deny = cookieOnly(c); if (deny) return deny;
  const rows = (await c.env.DB.prepare(
    "SELECT id,name,key_prefix,scopes,status,expires_at,last_used_at,created_at,revoked_at FROM api_keys ORDER BY id DESC",
  ).all().catch(() => ({ results: [] }))).results as ApiKeyRow[];
  c.header("cache-control", "no-store");
  return c.json({ keys: rows.map(publicKey), scopes: API_SCOPES, scope_labels: SCOPE_LABELS });
}

/** POST /api/api-keys 新建：{name, scopes[], expires_days?} 明文只在这次响应出现。 */
export async function createApiKey(c: Ctx) {
  const deny = cookieOnly(c); if (deny) return deny;
  const body = (await c.req.json().catch(() => ({}))) as any;
  const name = String(body.name ?? "").trim().slice(0, 60);
  if (!name) return c.json({ error: "请给 key 起个名字（如 Muse）" }, 400);
  const scopes = safeScopes(body.scopes);
  if (!scopes.length) return c.json({ error: "至少选一个权限范围" }, 400);
  if (!scopes.includes("read")) scopes.unshift("read"); // 写权限必然能读，否则调不通
  const days = body.expires_days == null ? null : Math.round(+body.expires_days);
  if (days != null && (!Number.isFinite(days) || days < 1 || days > 3650))
    return c.json({ error: "有效期天数不合法（1-3650，或留空永不过期）" }, 400);
  const expiresAt = days ? new Date(Date.now() + days * 864e5).toISOString() : null;
  const { plain, prefix, hash } = await generateApiKey();
  const row = await c.env.DB.prepare(
    `INSERT INTO api_keys(name,key_prefix,key_hash,scopes,status,expires_at,created_at,created_by)
     VALUES(?,?,?,?,'active',?,?,'站长') RETURNING id`,
  ).bind(name, prefix, hash, JSON.stringify(scopes), expiresAt, now()).first<any>();
  await c.env.DB.prepare(
    "INSERT INTO audit_log(entity_type,entity_id,action,detail_json,actor,created_at) VALUES('api_key',?,'create',?,'站长',?)",
  ).bind(row.id, JSON.stringify({ name, key_prefix: prefix, scopes, expires_at: expiresAt }), now()).run().catch(() => {});
  c.header("cache-control", "no-store");
  return c.json({
    ok: true,
    api_key: plain,
    warning: "明文只显示这一次，请立即复制保存；丢了只能吊销重建。",
    key: { id: row.id, name, key_prefix: prefix, scopes, status: "active", expires_at: expiresAt, created_at: now() },
  }, 201);
}

/** POST /api/api-keys/:id/revoke 吊销（立即失效，不可恢复） */
export async function revokeApiKey(c: Ctx) {
  const deny = cookieOnly(c); if (deny) return deny;
  const id = +c.req.param("id")!;
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: "key 不存在" }, 404);
  const row = await c.env.DB.prepare("SELECT id,name,status FROM api_keys WHERE id=?").bind(id).first<any>().catch(() => null);
  if (!row) return c.json({ error: "key 不存在" }, 404);
  if (row.status !== "active") return c.json({ ok: true, already: row.status });
  await c.env.DB.prepare("UPDATE api_keys SET status='revoked',revoked_at=? WHERE id=?").bind(now(), id).run();
  await c.env.DB.prepare(
    "INSERT INTO audit_log(entity_type,entity_id,action,detail_json,actor,created_at) VALUES('api_key',?,'revoke',?,'站长',?)",
  ).bind(id, JSON.stringify({ name: row.name }), now()).run().catch(() => {});
  return c.json({ ok: true, id, status: "revoked" });
}

/** GET /api/whoami 验 key / 看当前身份与权限（Muse 接入时先调这个确认通不通） */
export async function whoami(c: Ctx) {
  const auth = c.get("auth");
  return c.json({
    ok: true,
    env: c.env.ENV_NAME || "prod",
    auth: auth?.type === "api_key"
      ? { type: "api_key", key_name: auth.key_name, scopes: auth.scopes }
      : { type: "cookie", scopes: [...API_SCOPES] },
  });
}

/** GET /api/docs 接口说明（给 Muse / 外部工具看的端点清单，不含任何密钥） */
export async function apiDocs(c: Ctx) {
  return c.json({
    name: "语文题库 API",
    auth: "请求头 Authorization: Bearer <api_key>（或 X-API-Key: <api_key>）。key 在网页「API 接口」页创建，明文只显示一次。",
    scopes: SCOPE_LABELS,
    notes: [
      "read 含题目答案与解析，key 等同题库钥匙，不要外发；泄露立即在网页吊销。",
      "api_key 不能管理 key 本身（增发/吊销只允许网页登录），也不能生成/撤销原文公开链接（只允许网页登录）。",
      "录题时把原卷文件经 POST /api/source-files 上传并带 batch_id（整卷导入返回的 import_batch_id），管理页每题可查看原文；公开链接默认不开。",
      "选题出卷典型流程：GET /api/meta 看目录域 → GET /api/questions?catalog=&kp=&qtype=&diff=&q= 筛题 → POST /api/papers 建卷 → POST /api/papers/:id/items 批量插题（自动冻结快照、去重、算总分）→ GET /api/papers/:id 取卷 / GET /preview/:id?version=student|teacher 预览。",
      "录题典型流程：整卷用 POST /api/import 一次导入（materials+questions+groups，题目带 stem_html 富文本、knowledge_names 按域建词、默认 draft）→ 站长确认后 POST /api/questions/batch-publish 批量发布。单题也可用 POST /api/questions（带 stem_html/material_id/knowledge_names），复合题 POST /api/groups 可内联 material 与 children。富文本只保留排版标签与 emphasis-dot/punct-blank/poem-center 三个 class，服务端清洗。",
    ],
    endpoints: [
      ["GET", "/api/whoami", "read", "验 key、看身份与权限"],
      ["GET", "/api/meta", "read", "目录树/知识点/标签/统计"],
      ["GET", "/api/profile", "read", "个人信息（姓名/任教年级/科目/学期模式+当前生效册别；学期 auto 按北京时间 8-1月上册、2-7月下册）"],
      ["PUT", "/api/profile", "questions:write", "保存个人信息 {name,grade,subject,semester_mode:auto|上册|下册}，浏览/管理默认选中该科目年级册别"],
      ["GET", "/api/questions?catalog=&kp=&qtype=&diff=&tag=&q=&manage=1", "read", "筛题搜索（manage=1 含草稿）"],
      ["GET", "/api/questions/:id", "read", "单题详情"],
      ["POST", "/api/questions", "questions:write", "录单题（默认 draft）"],
      ["PUT", "/api/questions/:id", "questions:write", "改题（留修订版）"],
      ["DELETE", "/api/questions/:id", "questions:write", "软删（进回收站）"],
      ["POST", "/api/questions/batch-publish", "questions:write", "批量发布 {question_ids,group_ids}"],
      ["GET", "/api/recycle", "read", "回收站列表"],
      ["POST", "/api/questions/:id/restore", "questions:write", "恢复单题"],
      ["POST", "/api/groups", "questions:write", "组复合题"],
      ["PUT", "/api/groups/:id", "questions:write", "改复合题（状态级联子题）"],
      ["DELETE", "/api/groups/:id", "questions:write", "软删整组"],
      ["POST", "/api/groups/:id/restore", "questions:write", "恢复整组"],
      ["POST", "/api/knowledge", "questions:write", "新建知识点（分域、近似拦截）"],
      ["POST", "/api/tags", "questions:write", "新建标签（全局、近似拦截）"],
      ["GET", "/api/attachments/:id", "read", "附件下载"],
      ["GET", "/api/basket", "read", "选题篮"],
      ["POST", "/api/basket", "papers:write", "保存选题篮 {items}"],
      ["GET", "/api/papers", "read", "试卷列表"],
      ["POST", "/api/papers", "papers:write", "建卷（可带 items 一步插题）"],
      ["GET", "/api/papers/:id", "read", "试卷详情（含快照）"],
      ["PUT", "/api/papers/:id", "papers:write", "改卷名/状态"],
      ["DELETE", "/api/papers/:id", "papers:write", "删卷"],
      ["POST", "/api/papers/:id/items", "papers:write", "批量插题 {items}（去重+冻结快照）"],
      ["DELETE", "/api/papers/:id/items/:itemId", "papers:write", "移除卷内题"],
      ["GET", "/preview/:id?version=student|teacher", "read", "学生版/教师版预览 HTML"],
      ["POST", "/api/materials", "questions:write", "新建阅读材料 {title,body_text,body_html}"],
      ["GET", "/api/materials/:id", "read", "材料详情+附件清单"],
      ["PUT", "/api/materials/:id", "questions:write", "编辑材料"],
      ["POST", "/api/catalog", "questions:write", "补目录节点 {parent_id,name,node_type}"],
      ["PUT", "/api/catalog/:id", "questions:write", "改目录节点"],
      ["POST", "/api/attachments", "questions:write", "上传附件 base64 {owner_type,owner_id,file_name,data_base64}"],
      ["POST", "/api/source-files", "questions:write", "上传录题原文 base64（≤30MB）{file_name,mime_type,data_base64,batch_id,preview_base64?,preview_mime_type?}，挂导入批次供查看原文；DOCX 等不可渲染格式带 PDF 预览版"],
      ["GET", "/api/questions/:id/source", "read", "该题原文信息（文件名/原卷题号/页码/view_url/has_public_link）"],
      ["GET", "/api/groups/:id/source", "read", "复合题原文信息"],
      ["GET", "/api/source-files/:id/file", "read", "登录后查看原文（默认 PDF 预览版 inline 浏览器内打开；?download=1 下载原文件）"],
      ["POST", "/api/source-files/:id/public-link", "cookie-only", "生成/取回原文公开链接（只允许网页登录，api_key 403）"],
      ["DELETE", "/api/source-files/:id/public-link", "cookie-only", "撤销原文公开链接（只允许网页登录）"],
      ["PUT", "/api/source-files/:id/preview", "questions:write", "给已有原文补传 PDF 预览版 {preview_base64,preview_mime_type}"],
      ["GET", "/public/source/:token", "public", "免登录查看原文（默认预览 inline，?download=1 原文件；token 无效/已撤销 404）"],
      ["POST", "/api/import", "questions:write", "整卷批量导入 {source_file,materials,questions,groups}，题目/组可带 section 板块"],
      ["POST", "/api/questions/tags", "questions:write", "批量打标签 {question_ids,group_ids,tags}，标签口径来源+用途+特色"],
      ["POST", "/api/questions/section", "questions:write", "批量定板块 {question_ids,group_ids,section}，板块固定7个：字词练习/句子练习/积累背诵/阅读理解/口语交际/习作表达/综合实践"],
      ["POST", "/api/papers/:id/usage", "papers:write", "使用记录回写+试卷状态"],
      ["GET", "/api/backup", "backup", "备份状态"],
      ["POST", "/api/backup", "backup", "立即全量快照到 R2"],
    ].map(([method, path, scope, desc]) => ({ method, path, scope, desc })),
  });
}
