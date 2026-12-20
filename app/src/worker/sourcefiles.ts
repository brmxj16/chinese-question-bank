// 原文文件 / 查看原文（站长 2026-12-20 定）：
// 录题原卷（PDF/DOCX 等）存 R2 并关联导入批次，题目经 extra_json.import_batch_id 定位原文。
// 默认登录后查看（cookie 或 api_key read）；特殊情况站长可在网页生成公开链接
// /public/source/<token> 免登录查看，可随时撤销。公开链接的生成/撤销只允许网页登录，
// api_key 一律 403（防 key 泄露后被用来开公开链接），见 apikeys.requiredScope。
import type { Context} from "hono";
import type { AppEnv} from "./types";
import { actorOf, now} from "./types";

type Ctx = Context<AppEnv>;

const MAX_BYTES = 30 * 1024 * 1024; // 原文 ≤30MB

function decodeBase64(b64: string): Uint8Array | null {
if (!b64 || b64.length > Math.ceil(MAX_BYTES / 3) * 4 + 4) return null;
try {
const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
return bytes.length > MAX_BYTES? null: bytes;
} catch { return null;}
}

async function audit(db: D1Database, id: number, action: string, detail: any, actor: string) {
await db.prepare("INSERT INTO audit_log(entity_type,entity_id,action,detail_json,actor,created_at) VALUES('source_file',?,?,?,?,?)")
.bind(id, action, JSON.stringify(detail), actor, now()).run().catch(() => {});
}

function parseExtra(raw: unknown): any {
if (!raw) return {};
if (typeof raw === "object") return raw;
try { return JSON.parse(String(raw));} catch { return {};}
}
const batchOf = (row: any): number | null => {
const b = +parseExtra(row?.extra_json).import_batch_id;
return Number.isInteger(b) && b > 0? b: null;
};
const pageOf = (row: any): number | null => {
const e = parseExtra(row?.extra_json);
const p = +(e.source_page?? e.page);
return Number.isInteger(p) && p > 0? p: null;
};

async function sourceByBatch(db: D1Database, batchId: number | null) {
if (!batchId) return null;
return db.prepare(
"SELECT id,batch_id,file_name,mime_type,size_bytes,public_token,preview_r2_key,preview_mime_type,created_at FROM source_files WHERE batch_id=? ORDER BY id DESC LIMIT 1",
).bind(batchId).first<any>().catch(() => db.prepare(
"SELECT id,batch_id,file_name,mime_type,size_bytes,public_token,created_at FROM source_files WHERE batch_id=? ORDER BY id DESC LIMIT 1",
).bind(batchId).first<any>().catch(() => null));
}

const sourceInfo = (sf: any, extra: { source_ref?: string; source_no?: any; page?: number | null}) => ({
id: sf.id,
batch_id: sf.batch_id,
file_name: sf.file_name,
mime_type: sf.mime_type,
size_bytes: sf.size_bytes,
source_ref: extra.source_ref || "",
source_no: extra.source_no?? null,
page: extra.page?? null,
has_public_link:!!sf.public_token,
has_preview:!!sf.preview_r2_key,
view_url: `/api/source-files/${sf.id}/file`,
download_url: `/api/source-files/${sf.id}/file?download=1`,
});

/**
* 给题目/复合题批量标注 has_source（+ source_file_id / has_public_link）。
* 按 extra_json.import_batch_id 收集批次，json_each 单参数查询（D1 变量上限，禁止未分片 IN）。
* 表不存在（迁移 008 前）时全部标 false，不报错。
*/
export async function annotateHasSource(db: D1Database, questions: any[], groups: any[] = []) {
const allQ = [...questions,...groups.flatMap((g) => g.children || [])];
const batchIds = [...new Set([
...allQ.map(batchOf),
...groups.map(batchOf),
].filter(Boolean))] as number[];
const byBatch = new Map<number, any>();
if (batchIds.length) {
const rows = (await db.prepare(
"SELECT id,batch_id,public_token FROM source_files WHERE batch_id IN (SELECT value FROM json_each(?)) ORDER BY id",
).bind(JSON.stringify(batchIds)).all().catch(() => ({ results: []}))).results as any[];
for (const r of rows) byBatch.set(r.batch_id, r); // 同批次多份取最新（id 最大）
}
const mark = (row: any, batchId: number | null) => {
const sf = batchId? byBatch.get(batchId): null;
row.has_source =!!sf;
row.source_file_id = sf?.id?? null;
row.has_public_link =!!sf?.public_token;
};
for (const q of allQ) mark(q, batchOf(q));
for (const g of groups) {
// 组本身 extra 无批次时用首个小题的批次定位
mark(g, batchOf(g)?? (g.children?.length? batchOf(g.children[0]): null));
if (!g.has_source && (g.children || []).some((ch: any) => ch.has_source)) {
const ch = g.children.find((x: any) => x.has_source);
g.has_source = true; g.source_file_id = ch.source_file_id; g.has_public_link = ch.has_public_link;
}
}
}

/** POST /api/source-files 上传原文（base64，≤30MB）：{file_name,mime_type,data_base64,batch_id?} */
export async function uploadSourceFile(c: Ctx) {
const body = (await c.req.json().catch(() => ({}))) as any;
const b64 = String(body.data_base64?? "");
if (!b64 || b64.length > Math.ceil(MAX_BYTES / 3) * 4 + 4)
return c.json({ error: "data_base64 必填且文件 ≤30MB"}, 400);
let bytes: Uint8Array;
try { bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));}
catch { return c.json({ error: "data_base64 不是合法 base64"}, 400);}
if (bytes.length > MAX_BYTES) return c.json({ error: "文件 ≤30MB"}, 400);
const batchId = body.batch_id? +body.batch_id: null;
if (batchId!= null) {
if (!Number.isInteger(batchId) || batchId <= 0) return c.json({ error: "batch_id 不合法"}, 400);
const batch = await c.env.DB.prepare("SELECT id FROM import_batches WHERE id=?").bind(batchId).first().catch(() => null);
if (!batch) return c.json({ error: "导入批次不存在"}, 404);
}
const fileName = String(body.file_name?? "原文").replace(/[^\w.\-\u4e00-\u9fa5（）()《》]+/g, "_").slice(0, 120) || "原文";
const mime = String(body.mime_type?? "application/octet-stream").slice(0, 100);
const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
const sha256 = [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, "0")).join("");
const actor = actorOf(c.get("auth"));
const row = await c.env.DB.prepare(
"INSERT INTO source_files(batch_id,r2_key,file_name,mime_type,size_bytes,sha256,created_at,created_by) VALUES(?,?,?,?,?,?,?,?) RETURNING id",
).bind(batchId, "", fileName, mime, bytes.length, sha256, now(), actor).first<any>();
const r2Key = `source-files/${row.id}/${fileName}`;
await c.env.BUCKET.put(r2Key, bytes, { httpMetadata: { contentType: mime}});
await c.env.DB.prepare("UPDATE source_files SET r2_key=? WHERE id=?").bind(r2Key, row.id).run();
// 可选 PDF 预览版（DOCX 等浏览器不可渲染格式）：一并上传，查看原文默认出预览
let hasPreview = false;
if (body.preview_base64) {
const pv = decodeBase64(String(body.preview_base64));
if (!pv) return c.json({ error: "preview_base64 不是合法 base64 或文件 >30MB"}, 400);
const pvMime = String(body.preview_mime_type?? "application/pdf").slice(0, 100);
const pvKey = `source-files/${row.id}/preview-${fileName.replace(/\.[^.]+$/, "")}.pdf`;
await c.env.BUCKET.put(pvKey, pv, { httpMetadata: { contentType: pvMime}});
await c.env.DB.prepare("UPDATE source_files SET preview_r2_key=?,preview_mime_type=? WHERE id=?").bind(pvKey, pvMime, row.id).run();
hasPreview = true;
}
await audit(c.env.DB, row.id, "upload", { batch_id: batchId, file_name: fileName, size_bytes: bytes.length, has_preview: hasPreview}, actor);
return c.json({
source_file: { id: row.id, batch_id: batchId, file_name: fileName, mime_type: mime, size_bytes: bytes.length, sha256, has_public_link: false, has_preview: hasPreview, view_url: `/api/source-files/${row.id}/file`, download_url: `/api/source-files/${row.id}/file?download=1`},
}, 201);
}

/** GET /api/questions/:id/source 该题原文信息（无原文 404 说明） */
export async function getQuestionSource(c: Ctx) {
const id = +c.req.param("id")!;
const q = await c.env.DB.prepare("SELECT id,code,source_ref,extra_json FROM questions WHERE id=? AND deleted_at IS NULL")
.bind(id).first<any>();
if (!q) return c.json({ error: "题目不存在"}, 404);
const sf = await sourceByBatch(c.env.DB, batchOf(q));
if (!sf) return c.json({ error: "这道题没有挂原文文件（录题时未上传原卷，或非整卷导入）", has_source: false}, 404);
const e = parseExtra(q.extra_json);
return c.json({ source: sourceInfo(sf, { source_ref: q.source_ref, source_no: e.source_no?? null, page: pageOf(q)})});
}

/** GET /api/groups/:id/source 复合题原文信息（组 extra 或首个小题批次定位） */
export async function getGroupSource(c: Ctx) {
const id = +c.req.param("id")!;
const g = await c.env.DB.prepare("SELECT id,code,source_ref,extra_json FROM question_groups WHERE id=? AND deleted_at IS NULL")
.bind(id).first<any>().catch(() => null);
if (!g) return c.json({ error: "复合题不存在"}, 404);
let batchId = batchOf(g);
let sourceNo: any = parseExtra(g.extra_json).source_no?? null;
let page = pageOf(g);
if (!batchId) {
const child = await c.env.DB.prepare(
`SELECT q.extra_json FROM question_group_items i JOIN questions q ON q.id=i.question_id
WHERE i.group_id=? AND q.deleted_at IS NULL ORDER BY i.sort_order LIMIT 1`,
).bind(id).first<any>().catch(() => null);
if (child) {
batchId = batchOf(child);
sourceNo = parseExtra(child.extra_json).source_no?? sourceNo;
page = page?? pageOf(child);
}
}
const sf = await sourceByBatch(c.env.DB, batchId);
if (!sf) return c.json({ error: "这组复合题没有挂原文文件（录题时未上传原卷，或非整卷导入）", has_source: false}, 404);
return c.json({ source: sourceInfo(sf, { source_ref: g.source_ref, source_no: sourceNo, page})});
}

async function serveSourceFile(c: Ctx, sf: any) {
const download = new URL(c.req.url).searchParams.get("download") === "1";
// 默认出 PDF 预览版 inline 浏览器内打开（DOCX 原文件浏览器无法渲染会触发下载）；
// ?download=1 出原文件 attachment。无预览时回退原文件 inline。
const usePreview = !download && !!sf.preview_r2_key;
const key = usePreview? sf.preview_r2_key: sf.r2_key;
const obj = await c.env.BUCKET.get(key);
if (!obj) return c.json({ error: "原文文件不存在（R2 对象缺失）"}, 404);
const fileName = usePreview? sf.file_name.replace(/\.[^.]+$/, "") + ".pdf": sf.file_name;
return new Response(obj.body, {
headers: {
"content-type": (usePreview? sf.preview_mime_type: sf.mime_type) || "application/octet-stream",
"content-disposition": `${download? "attachment": "inline"}; filename*=UTF-8''${encodeURIComponent(fileName)}`,
"cache-control": "private, no-store",
"x-content-type-options": "nosniff",
},
});
}

/** PUT /api/source-files/:id/preview 给已有原文补传 PDF 预览版（questions:write） */
export async function uploadSourcePreview(c: Ctx) {
const id = +c.req.param("id")!;
const sf = await c.env.DB.prepare("SELECT id,file_name FROM source_files WHERE id=?").bind(id).first<any>().catch(() => null);
if (!sf) return c.json({ error: "原文不存在"}, 404);
const body = (await c.req.json().catch(() => ({}))) as any;
const pv = decodeBase64(String(body.preview_base64?? body.data_base64?? ""));
if (!pv) return c.json({ error: "preview_base64 必填且文件 ≤30MB"}, 400);
const pvMime = String(body.preview_mime_type?? body.mime_type?? "application/pdf").slice(0, 100);
const pvKey = `source-files/${id}/preview-${sf.file_name.replace(/\.[^.]+$/, "")}.pdf`;
await c.env.BUCKET.put(pvKey, pv, { httpMetadata: { contentType: pvMime}});
await c.env.DB.prepare("UPDATE source_files SET preview_r2_key=?,preview_mime_type=? WHERE id=?").bind(pvKey, pvMime, id).run();
await audit(c.env.DB, id, "preview_upload", { file_name: sf.file_name, size_bytes: pv.length}, actorOf(c.get("auth")));
return c.json({ ok: true, id, has_preview: true, view_url: `/api/source-files/${id}/file`});
}

/** GET /api/source-files/:id/file 登录后查看原文（cookie 或 api_key read） */
export async function getSourceFile(c: Ctx) {
const id = +c.req.param("id")!;
const sf = await c.env.DB.prepare("SELECT * FROM source_files WHERE id=?").bind(id).first<any>().catch(() => null);
if (!sf) return c.json({ error: "原文不存在"}, 404);
return serveSourceFile(c, sf);
}

function base64url(bytes: Uint8Array) {
let s = "";
bytes.forEach((b) => (s += String.fromCharCode(b)));
return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
* POST /api/source-files/:id/public-link 生成（或取回已有）公开链接。
* 只允许网页登录 cookie；api_key 在 requireAuth 层已被 403，这里再兜底校验。
*/
export async function createPublicLink(c: Ctx) {
if (c.get("auth")?.type!== "cookie")
return c.json({ error: "公开链接只允许网页登录后生成，api_key 不能开公开链接"}, 403);
const id = +c.req.param("id")!;
const sf = await c.env.DB.prepare("SELECT id,file_name,public_token FROM source_files WHERE id=?").bind(id).first<any>().catch(() => null);
if (!sf) return c.json({ error: "原文不存在"}, 404);
let token = sf.public_token as string | null;
if (!token) {
token = base64url(crypto.getRandomValues(new Uint8Array(32)));
await c.env.DB.prepare("UPDATE source_files SET public_token=? WHERE id=?").bind(token, id).run();
await audit(c.env.DB, id, "public_link_create", { file_name: sf.file_name}, actorOf(c.get("auth")));
}
c.header("cache-control", "no-store");
return c.json({ ok: true, id, has_public_link: true, public_url: `/public/source/${token}`});
}

/** DELETE /api/source-files/:id/public-link 撤销公开链接（只允许网页登录） */
export async function revokePublicLink(c: Ctx) {
if (c.get("auth")?.type!== "cookie")
return c.json({ error: "公开链接只允许网页登录后撤销，api_key 不能操作公开链接"}, 403);
const id = +c.req.param("id")!;
const sf = await c.env.DB.prepare("SELECT id,file_name,public_token FROM source_files WHERE id=?").bind(id).first<any>().catch(() => null);
if (!sf) return c.json({ error: "原文不存在"}, 404);
if (sf.public_token) {
await c.env.DB.prepare("UPDATE source_files SET public_token=NULL WHERE id=?").bind(id).run();
await audit(c.env.DB, id, "public_link_revoke", { file_name: sf.file_name}, actorOf(c.get("auth")));
}
return c.json({ ok: true, id, has_public_link: false});
}

/** GET /public/source/:token 免登录查看原文（token 无效/已撤销 404） */
export async function getPublicSource(c: Ctx) {
const token = String(c.req.param("token") || "");
if (token.length < 32) return c.json({ error: "链接无效或已撤销"}, 404);
const sf = await c.env.DB.prepare("SELECT * FROM source_files WHERE public_token=?").bind(token).first<any>().catch(() => null);
if (!sf) return c.json({ error: "链接无效或已撤销"}, 404);
return serveSourceFile(c, sf);
}
