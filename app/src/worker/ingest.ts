// Muse 录题接口补齐（owner 2026-12-18 定）：材料新建/编辑、目录补节点、附件上传、
// 使用记录回写、整卷批量导入。网页不加菜单，仅供 api_key / 登录调用，scope 见 apikeys.ts。
import type { Context } from "hono";
import type { AppEnv } from "./types";
import { actorOf, now, resolveSectionId } from "./types";
import { sanitizeHtml } from "./sanitize";
import { createQuestionCore } from "./manage";
import { createGroupCore } from "./groups";
import { sha256hex } from "./apikeys";

type Ctx = Context<AppEnv>;

async function audit(db: D1Database, type: string, id: number, action: string, detail: any, actor: string) {
  await db.prepare("INSERT INTO audit_log(entity_type,entity_id,action,detail_json,actor,created_at) VALUES(?,?,?,?,?,?)")
    .bind(type, id, action, JSON.stringify(detail), actor, now()).run().catch(() => {});
}

/** POST /api/materials 新建阅读材料（body_html 经清洗，古诗用 poem-center 包裹） */
export async function createMaterial(c: Ctx) {
  const body = (await c.req.json().catch(() => ({}))) as any;
  if (!String(body.body_text ?? "").trim() && !String(body.body_html ?? "").trim())
    return c.json({ error: "材料正文不能为空" }, 400);
  const actor = actorOf(c.get("auth"));
  const row = await c.env.DB.prepare(
    "INSERT INTO materials(title,body_html,body_text,source,extra_json,created_at,updated_at,created_by) VALUES(?,?,?,?,?,?,?,?) RETURNING id",
  ).bind(String(body.title ?? ""), sanitizeHtml(body.body_html || ""), String(body.body_text ?? ""),
    String(body.source ?? ""), body.extra_json == null ? null : JSON.stringify(body.extra_json),
    now(), now(), actor).first<any>();
  await audit(c.env.DB, "material", row.id, "create", { title: body.title || "" }, actor);
  return c.json({ material: await getMaterialRow(c.env.DB, row.id) }, 201);
}

async function getMaterialRow(db: D1Database, id: number) {
  return db.prepare("SELECT * FROM materials WHERE id=? AND deleted_at IS NULL").bind(id).first<any>();
}

/** GET /api/materials/:id 材料详情（含附件清单） */
export async function getMaterial(c: Ctx) {
  const id = +c.req.param("id")!;
  const material = await getMaterialRow(c.env.DB, id);
  if (!material) return c.json({ error: "材料不存在" }, 404);
  const attachments = (await c.env.DB.prepare(
    "SELECT id,file_name,mime_type,size_bytes,sort_order FROM attachments WHERE owner_type='material' AND owner_id=? ORDER BY sort_order,id",
  ).bind(id).all().catch(() => ({ results: [] }))).results;
  return c.json({ material, attachments });
}

/** PUT /api/materials/:id 编辑材料（已入卷快照不受影响） */
export async function updateMaterial(c: Ctx) {
  const id = +c.req.param("id")!;
  const old = await getMaterialRow(c.env.DB, id);
  if (!old) return c.json({ error: "材料不存在" }, 404);
  const body = (await c.req.json().catch(() => ({}))) as any;
  await c.env.DB.prepare("UPDATE materials SET title=?,body_html=?,body_text=?,source=?,updated_at=? WHERE id=?")
    .bind(body.title ?? old.title,
      body.body_html != null ? sanitizeHtml(body.body_html) : old.body_html,
      body.body_text ?? old.body_text, body.source ?? old.source, now(), id).run();
  await audit(c.env.DB, "material", id, "update", {}, actorOf(c.get("auth")));
  return c.json({ material: await getMaterialRow(c.env.DB, id) });
}

const NODE_TYPES = ["subject", "grade", "volume", "unit", "lesson", "sub_lesson", "activity", "exam"];

/** POST /api/catalog 补目录节点（教材目录由 Muse 维护，网页只读） */
export async function createCatalogNode(c: Ctx) {
  const body = (await c.req.json().catch(() => ({}))) as any;
  const name = String(body.name ?? "").trim();
  const nodeType = String(body.node_type ?? "").trim();
  if (!name || !NODE_TYPES.includes(nodeType)) return c.json({ error: "name 必填，node_type 须为 subject/grade/volume/unit/lesson/sub_lesson/activity/exam" }, 400);
  const parentId = body.parent_id ? +body.parent_id : null;
  if (parentId) {
    const parent = await c.env.DB.prepare("SELECT id FROM catalog_nodes WHERE id=?").bind(parentId).first();
    if (!parent) return c.json({ error: "父节点不存在" }, 400);
  }
  const dup = await c.env.DB.prepare("SELECT id FROM catalog_nodes WHERE parent_id IS ? AND name=?").bind(parentId, name).first<any>();
  if (dup && !body.force) return c.json({ error: "同父节点下已有同名目录", existing_id: dup.id }, 409);
  let sort = body.sort_order != null ? +body.sort_order : null;
  if (sort == null) {
    const r = await c.env.DB.prepare("SELECT COALESCE(MAX(sort_order),0)+1 AS n FROM catalog_nodes WHERE parent_id IS ?").bind(parentId).first<any>();
    sort = r.n;
  }
  const row = await c.env.DB.prepare(
    "INSERT INTO catalog_nodes(parent_id,name,node_type,sort_order,extra_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?) RETURNING id",
  ).bind(parentId, name, nodeType, sort,
    body.extra_json == null ? null : JSON.stringify(body.extra_json), now(), now()).first<any>();
  await audit(c.env.DB, "catalog_node", row.id, "create", { name, node_type: nodeType, parent_id: parentId }, actorOf(c.get("auth")));
  return c.json({ node: { id: row.id, parent_id: parentId, name, node_type: nodeType, sort_order: sort } }, 201);
}

/** PUT /api/catalog/:id 改目录节点名/排序/父级 */
export async function updateCatalogNode(c: Ctx) {
  const id = +c.req.param("id")!;
  const old = await c.env.DB.prepare("SELECT * FROM catalog_nodes WHERE id=?").bind(id).first<any>();
  if (!old) return c.json({ error: "目录节点不存在" }, 404);
  const body = (await c.req.json().catch(() => ({}))) as any;
  await c.env.DB.prepare("UPDATE catalog_nodes SET name=?,parent_id=?,sort_order=?,extra_json=?,updated_at=? WHERE id=?")
    .bind(body.name ?? old.name, body.parent_id !== undefined ? (body.parent_id ? +body.parent_id : null) : old.parent_id,
      body.sort_order ?? old.sort_order,
      body.extra_json !== undefined ? (body.extra_json == null ? null : JSON.stringify(body.extra_json)) : old.extra_json,
      now(), id).run();
  await audit(c.env.DB, "catalog_node", id, "update", {}, actorOf(c.get("auth")));
  return c.json({ ok: true, id });
}

/** POST /api/attachments 上传附件（base64，≤5MB）：{owner_type:material|question|paper,owner_id,file_name,mime_type,data_base64} */
export async function uploadAttachment(c: Ctx) {
  const body = (await c.req.json().catch(() => ({}))) as any;
  const ownerType = String(body.owner_type ?? "");
  const ownerId = +body.owner_id;
  if (!["material", "question", "paper"].includes(ownerType) || !Number.isInteger(ownerId) || ownerId <= 0)
    return c.json({ error: "owner_type 须为 material/question/paper 且 owner_id 为正整数" }, 400);
  const table = { material: "materials", question: "questions", paper: "papers" }[ownerType];
  const owner = await c.env.DB.prepare(`SELECT id FROM ${table} WHERE id=?`).bind(ownerId).first();
  if (!owner) return c.json({ error: "附件所属对象不存在" }, 404);
  const b64 = String(body.data_base64 ?? "");
  if (!b64 || b64.length > 7_000_000) return c.json({ error: "data_base64 必填且文件 ≤5MB" }, 400);
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)); }
  catch { return c.json({ error: "data_base64 不是合法 base64" }, 400); }
  const fileName = String(body.file_name ?? "attachment").replace(/[^\w.\-\u4e00-\u9fa5]+/g, "_").slice(0, 80);
  const r2Key = `attachments/${ownerType}/${ownerId}/${Date.now()}-${fileName}`;
  await c.env.BUCKET.put(r2Key, bytes, { httpMetadata: { contentType: String(body.mime_type ?? "application/octet-stream") } });
  const actor = actorOf(c.get("auth"));
  const row = await c.env.DB.prepare(
    "INSERT INTO attachments(owner_type,owner_id,r2_key,file_name,mime_type,size_bytes,sha256,sort_order,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?) RETURNING id",
  ).bind(ownerType, ownerId, r2Key, fileName, String(body.mime_type ?? "application/octet-stream"),
    bytes.length, await sha256hex(b64), +body.sort_order || 0, now(), actor).first<any>();
  await audit(c.env.DB, "attachment", row.id, "upload", { owner_type: ownerType, owner_id: ownerId, file_name: fileName }, actor);
  return c.json({ attachment: { id: row.id, r2_key: r2Key, file_name: fileName, size_bytes: bytes.length } }, 201);
}

/** POST /api/papers/:id/usage 使用记录回写：卷内每题一条 usage_records，可同时改试卷状态 exported/used */
export async function recordPaperUsage(c: Ctx) {
  const id = +c.req.param("id")!;
  const paper = await c.env.DB.prepare("SELECT * FROM papers WHERE id=? AND deleted_at IS NULL").bind(id).first<any>();
  if (!paper) return c.json({ error: "试卷不存在" }, 404);
  const body = (await c.req.json().catch(() => ({}))) as any;
  const items = (await c.env.DB.prepare(
    "SELECT DISTINCT question_id FROM paper_items WHERE paper_id=? AND question_id IS NOT NULL",
  ).bind(id).all()).results as any[];
  const ts = String(body.used_at ?? now());
  if (items.length) {
    await c.env.DB.batch(items.map((it) => c.env.DB.prepare(
      "INSERT INTO usage_records(question_id,paper_id,used_at,class_name,note) VALUES(?,?,?,?,?)",
    ).bind(it.question_id, id, ts, String(body.class_name ?? paper.class_name ?? ""), String(body.note ?? ""))));
  }
  const status = ["exported", "used"].includes(body.status) ? body.status : null;
  if (status) {
    await c.env.DB.prepare("UPDATE papers SET status=?,exported_at=COALESCE(exported_at,?),updated_at=? WHERE id=?")
      .bind(status, now(), now(), id).run();
  }
  await audit(c.env.DB, "paper", id, "usage", { questions: items.length, status }, actorOf(c.get("auth")));
  return c.json({ ok: true, paper_id: id, usage_records: items.length, status: status || paper.status });
}

/**
 * POST /api/import 整卷批量导入（Muse 录题专用，网页无菜单）：
 * {source_file, note, materials:[{key,title,body_text,body_html,source}],
 *  questions:[{source_no,material_key,group_key,...questionInput}],
 *  groups:[{key,title,catalog_node_id,material_key,child_source_nos,tags,status,source_ref}]}
 * 全部先 draft（group/question 可自带 status）；返回编号映射与 warnings。
 * 中途失败已写入部分不回滚，响应带已完成清单便于续跑核查（编号不复用）。
 */
export async function importPaper(c: Ctx) {
  const body = (await c.req.json().catch(() => null)) as any;
  if (!body || !Array.isArray(body.questions) || !body.questions.length)
    return c.json({ error: "questions 必填且非空" }, 400);
  const db = c.env.DB;
  const actor = actorOf(c.get("auth"));
  const sourceRef = String(body.source_ref ?? body.source_file ?? "");
  const batch = await db.prepare(
    "INSERT INTO import_batches(source_file,imported_by,question_count,status,created_at,note) VALUES(?,?,0,'running',?,?) RETURNING id",
  ).bind(String(body.source_file ?? ""), actor, now(), String(body.note ?? "")).first<any>();
  const warnings: string[] = [];
  const materialIds: Record<string, number> = {};
  for (const m of Array.isArray(body.materials) ? body.materials : []) {
    const row = await db.prepare(
      "INSERT INTO materials(title,body_html,body_text,source,created_at,updated_at,created_by) VALUES(?,?,?,?,?,?,?) RETURNING id",
    ).bind(String(m.title ?? ""), sanitizeHtml(m.body_html || ""), String(m.body_text ?? ""),
      String(m.source ?? sourceRef), now(), now(), actor).first<any>();
    if (m.key) materialIds[m.key] = row.id;
  }
  const questionIds: Record<string, { id: number; code: string }> = {};
  const created: any[] = [];
  for (const q of body.questions) {
    const r = await createQuestionCore(db, {
      status: "draft", source_type: "Muse录题", source_ref: sourceRef, ...q,
      material_id: q.material_id ?? (q.material_key ? materialIds[q.material_key] : null),
      extra_json: { ...(typeof q.extra_json === "object" && q.extra_json ? q.extra_json : {}), import_batch_id: batch.id, source_no: q.source_no ?? null },
    }, actor);
    if (r.error) {
      await db.prepare("UPDATE import_batches SET status='failed',question_count=? WHERE id=?").bind(created.length, batch.id).run().catch(() => {});
      return c.json({ error: `题目 ${q.source_no ?? ""} 录入失败：${r.error}`, import_batch_id: batch.id, created, material_ids: materialIds }, 400);
    }
    if (q.source_no) questionIds[q.source_no] = { id: r.question.id, code: r.question.code };
    created.push({ source_no: q.source_no ?? null, id: r.question.id, code: r.question.code });
    warnings.push(...(r.warnings || []));
  }
  const groupsCreated: any[] = [];
  for (const g of Array.isArray(body.groups) ? body.groups : []) {
    const childIds = (g.child_source_nos || []).map((sn: string) => questionIds[sn]?.id).filter(Boolean);
    if (childIds.length !== (g.child_source_nos || []).length) {
      return c.json({ error: `复合题 ${g.key ?? g.title} 有小题未找到`, import_batch_id: batch.id, created, groups: groupsCreated }, 400);
    }
    const r = await createGroupCore(db, {
      status: "draft", source_type: "Muse录题", source_ref: sourceRef, ...g,
      material_id: g.material_id ?? (g.material_key ? materialIds[g.material_key] : null),
      child_ids: childIds,
    }, actor);
    if (r.error) return c.json({ error: `复合题 ${g.title} 组装失败：${r.error}`, import_batch_id: batch.id, created, groups: groupsCreated }, 400);
    groupsCreated.push({ key: g.key ?? null, id: r.group.id, code: r.group.code, child_ids: childIds });
    warnings.push(...(r.warnings || []));
  }
  await db.prepare("UPDATE import_batches SET status='done',question_count=? WHERE id=?").bind(created.length, batch.id).run();
  await audit(db, "import_batch", batch.id, "import", { source_file: body.source_file, questions: created.length, groups: groupsCreated.length }, actor);
  return c.json({
    ok: true, import_batch_id: batch.id, material_ids: materialIds,
    questions: created, groups: groupsCreated, warnings,
  }, 201);
}

/** POST /api/questions/section 批量定板块 {question_ids,group_ids,section}（组级联小题） */
export async function assignSection(c: Ctx) {
  const body = (await c.req.json().catch(() => ({}))) as any;
  const sec = await resolveSectionId(c.env.DB, body);
  if (sec.error || !sec.id) return c.json({ error: sec.error || "section 必填" }, 400);
  const qids: number[] = Array.isArray(body.question_ids) ? body.question_ids.map(Number).filter(Boolean) : [];
  const gids: number[] = Array.isArray(body.group_ids) ? body.group_ids.map(Number).filter(Boolean) : [];
  if (!qids.length && !gids.length) return c.json({ error: "question_ids/group_ids 至少给一个" }, 400);
  const db = c.env.DB;
  let questions = 0, groups = 0;
  for (let i = 0; i < qids.length; i += 90) {
    const part = qids.slice(i, i + 90);
    const r: any = await db.prepare(`UPDATE questions SET section_id=?,updated_at=? WHERE id IN (${part.map(() => "?").join(",")}) AND deleted_at IS NULL`)
      .bind(sec.id, now(), ...part).run();
    questions += r.meta?.changes || 0;
  }
  for (const gid of gids) {
    const r: any = await db.prepare("UPDATE question_groups SET section_id=?,updated_at=? WHERE id=? AND deleted_at IS NULL").bind(sec.id, now(), gid).run();
    groups += r.meta?.changes || 0;
    const kids = (await db.prepare("SELECT question_id FROM question_group_items WHERE group_id=?").bind(gid).all()).results as any[];
    for (let i = 0; i < kids.length; i += 90) {
      const part = kids.slice(i, i + 90).map((k) => k.question_id);
      await db.prepare(`UPDATE questions SET section_id=?,updated_at=? WHERE id IN (${part.map(() => "?").join(",")})`)
        .bind(sec.id, now(), ...part).run();
    }
  }
  await audit(db, "section", sec.id, "assign", { questions, groups }, actorOf(c.get("auth")));
  return c.json({ ok: true, section_id: sec.id, questions, groups });
}

/** POST /api/questions/tags 批量打标签 {question_ids,group_ids,tags}（追加不覆盖；组级联小题；
 *  标签口径：来源+用途+特色受控词表，每题至少一个；关联已发布题的标签同步转正） */
export async function assignTags(c: Ctx) {
  const body = (await c.req.json().catch(() => ({}))) as any;
  const names: string[] = [...new Set<string>((Array.isArray(body.tags) ? body.tags : []).map((x: any) => String(x).trim()).filter(Boolean))];
  if (!names.length) return c.json({ error: "tags 必填" }, 400);
  const qids: number[] = Array.isArray(body.question_ids) ? body.question_ids.map(Number).filter(Boolean) : [];
  const gids: number[] = Array.isArray(body.group_ids) ? body.group_ids.map(Number).filter(Boolean) : [];
  if (!qids.length && !gids.length) return c.json({ error: "question_ids/group_ids 至少给一个" }, 400);
  const db = c.env.DB;
  const actor = actorOf(c.get("auth"));
  const allQids = [...qids];
  for (const gid of gids) {
    const kids = (await db.prepare("SELECT question_id FROM question_group_items WHERE group_id=?").bind(gid).all()).results as any[];
    allQids.push(...kids.map((k) => k.question_id));
  }
  const uniqQids = [...new Set(allQids)];
  let anyPublished = false;
  for (let i = 0; i < uniqQids.length; i += 90) {
    const part = uniqQids.slice(i, i + 90);
    const r = await db.prepare(`SELECT COUNT(*) AS n FROM questions WHERE id IN (${part.map(() => "?").join(",")}) AND status='published' AND deleted_at IS NULL`)
      .bind(...part).first<any>();
    if (r?.n) anyPublished = true;
  }
  const tagIds: number[] = [];
  for (const name of names) {
    await db.prepare("INSERT OR IGNORE INTO tags(name,status) VALUES(?,'draft')").bind(name).run()
      .catch(async () => { await db.prepare("INSERT OR IGNORE INTO tags(name) VALUES(?)").bind(name).run().catch(() => {}); });
    const tag = await db.prepare("SELECT id FROM tags WHERE name=?").bind(name).first<any>();
    if (tag) tagIds.push(tag.id);
  }
  let assigned = 0;
  for (const tid of tagIds) {
    for (let i = 0; i < uniqQids.length; i += 90) {
      const part = uniqQids.slice(i, i + 90);
      const stmts = part.map((qid) => db.prepare("INSERT OR IGNORE INTO question_tags(question_id,tag_id) VALUES(?,?)").bind(qid, tid));
      const res: any[] = await db.batch(stmts);
      assigned += res.reduce((s, r) => s + (r.meta?.changes || 0), 0);
    }
    for (const gid of gids) {
      await db.prepare("INSERT OR IGNORE INTO question_group_tags(group_id,tag_id) VALUES(?,?)").bind(gid, tid).run().catch(() => {});
    }
    if (anyPublished) await db.prepare("UPDATE tags SET status='published' WHERE id=?").bind(tid).run().catch(() => {});
  }
  await audit(db, "tag", tagIds[0] || 0, "assign", { tags: names, questions: uniqQids.length, groups: gids.length, assigned }, actor);
  return c.json({ ok: true, tags: names, questions: uniqQids.length, groups: gids.length, assigned });
}
