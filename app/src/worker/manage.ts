// 题目管理（站长手动纠错入口）：增删改查。批量录题仍由 Muse 对话完成。
// 删除为软删除（deleted_at），编号永不复用；已入试卷的题目靠 paper_items 快照不受影响。
import type { Context } from "hono";
import type { AppEnv, Env } from "./types";
import { actorOf, esc, now, resolveSectionId } from "./types";
import { questionsWithOptions } from "./db";
import { domainLabel, domainOfCatalog, normalizeTerm, publishVocabForQuestions, similarTerms } from "./vocab";
import { sanitizeHtml } from "./sanitize";

type Ctx = Context<AppEnv>;

const STATUSES = ["draft", "published", "retired"];

async function tableColumns(db: D1Database, table: string): Promise<Set<string>> {
  const rows = (await db.prepare(`PRAGMA table_info(${table})`).all()).results as any[];
  return new Set(rows.map((r) => r.name));
}

async function audit(db: D1Database, entityId: number, action: string, detail: any, actor = "站长") {
  await db
    .prepare("INSERT INTO audit_log(entity_type,entity_id,action,detail_json,actor,created_at) VALUES('question',?,?,?,?,?)")
    .bind(entityId, action, JSON.stringify(detail), actor, now())
    .run()
    .catch(() => {});
}

async function fingerprint(text: string) {
  const norm = text.replace(/[\s\p{P}]/gu, "");
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(norm));
  return [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

interface QuestionInput {
  stem_text: string;
  stem_html: string;
  answer_html: string;
  material_id: number | null;
  section_id: number | null;
  section_raw: any;
  knowledge_names: string[];
  source_type: string;
  extra_json: string | null;
  answer_text: string;
  explanation: string;
  qtype: string;
  difficulty: number;
  ability_level: string;
  default_score: number;
  est_minutes: number | null;
  status: string;
  catalog_node_id: number | null;
  knowledge_ids: number[];
  tags: string[];
  options: { label: string; content_text: string; content_html: string; is_correct: number }[];
  source_ref: string;
}

function parseInput(body: any): { input?: QuestionInput; error?: string } {
  const stem = String(body.stem_text ?? "").trim();
  if (!stem) return { error: "题干不能为空" };
  const qtype = String(body.qtype ?? "").trim();
  if (!qtype) return { error: "题型不能为空" };
  const difficulty = Math.min(5, Math.max(1, Math.round(+body.difficulty || 3)));
  if (body.status != null && body.status !== "" && !STATUSES.includes(body.status)) return { error: "状态不合法（只能是待审/已发布/已退役，删除请走回收站）" };
  const status = STATUSES.includes(body.status) ? body.status : "draft";
  const options = (Array.isArray(body.options) ? body.options : [])
    .map((o: any, i: number) => ({
      label: String(o.label || "ABCDEFGH"[i] || i + 1).trim(),
      content_text: String(o.content_text ?? "").trim(),
      content_html: o.content_html ? sanitizeHtml(o.content_html) : "",
      is_correct: o.is_correct ? 1 : 0,
    }))
    .filter((o: any) => o.content_text);
  return {
    input: {
      stem_text: stem,
      stem_html: body.stem_html ? sanitizeHtml(body.stem_html) : "",
      answer_html: body.answer_html ? sanitizeHtml(body.answer_html) : "",
      material_id: body.material_id ? +body.material_id : null,
      section_id: null,
      section_raw: body.section_id ?? body.section ?? null,
      knowledge_names: [...new Set<string>((Array.isArray(body.knowledge_names) ? body.knowledge_names : []).map((x: any) => String(x).trim()).filter(Boolean))],
      source_type: String(body.source_type ?? "").trim(),
      extra_json: body.extra_json == null ? null : (typeof body.extra_json === "string" ? body.extra_json : JSON.stringify(body.extra_json)),
      answer_text: String(body.answer_text ?? "").trim(),
      explanation: String(body.explanation ?? "").trim(),
      qtype,
      difficulty,
      ability_level: String(body.ability_level ?? "").trim(),
      default_score: Math.max(0, +body.default_score || 5),
      est_minutes: body.est_minutes == null || body.est_minutes === "" ? null : Math.max(0, +body.est_minutes || 0),
      status,
      catalog_node_id: body.catalog_node_id ? +body.catalog_node_id : null,
      knowledge_ids: [...new Set<number>((Array.isArray(body.knowledge_ids) ? body.knowledge_ids : []).map((x: any) => +x).filter(Boolean))],
      tags: [...new Set<string>((Array.isArray(body.tags) ? body.tags : []).map((x: any) => String(x).trim()).filter(Boolean))],
      options,
      source_ref: String(body.source_ref ?? "").trim(),
    },
  };
}

/**
 * 知识点域校验：题目所属域由其目录归属决定（跨课文/迁移题以主归属目录的域为准），
 * 所选知识点必须全部属于该域；域间知识点完全独立，不能跨域挂词。
 */
async function validateKnowledgeDomain(db: D1Database, input: QuestionInput): Promise<string | null> {
  if (!input.knowledge_ids.length) return null;
  const domainId = await domainOfCatalog(db, input.catalog_node_id);
  if (!domainId) return "请先选择目录归属（课文/单元），知识点按所属域（学科+年级+学期）选择";
  const rows = (
    await db
      .prepare(`SELECT id,name,domain_catalog_id FROM knowledge_points WHERE id IN (${input.knowledge_ids.map(() => "?").join(",")})`)
      .bind(...input.knowledge_ids)
      .all()
      .catch(() => ({ results: [] as any[] }))
  ).results as any[];
  if (rows.length !== input.knowledge_ids.length) return "所选知识点不存在，请刷新后重试";
  const bad = rows.filter((r) => r.domain_catalog_id !== domainId);
  if (bad.length) {
    const label = await domainLabel(db, domainId);
    return `知识点 ${bad.map((r) => `「${r.name}」`).join("、")} 不属于本题所属域「${label}」；域间知识点独立，请在本域词表中选择（需要同名词请先在本域新建）`;
  }
  return null;
}

async function syncRelations(db: D1Database, qid: number, input: QuestionInput): Promise<string[]> {
  const warnings: string[] = [];
  const stmts: D1PreparedStatement[] = [
    db.prepare("DELETE FROM question_options WHERE question_id=?").bind(qid),
    db.prepare("DELETE FROM question_knowledge WHERE question_id=?").bind(qid),
    db.prepare("DELETE FROM question_tags WHERE question_id=?").bind(qid),
  ];
  input.options.forEach((o, i) =>
    stmts.push(
      db
        .prepare("INSERT INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) VALUES(?,?,?,?,?,?)")
        .bind(qid, o.label, o.content_html || esc(o.content_text), o.content_text, o.is_correct, i),
    ),
  );
  input.knowledge_ids.forEach((kid, i) =>
    stmts.push(
      db.prepare("INSERT OR IGNORE INTO question_knowledge(question_id,knowledge_id,is_primary) VALUES(?,?,?)").bind(qid, kid, i === 0 ? 1 : 0),
    ),
  );
  await db.batch(stmts);
  // 标签：全局受控词表——同名（归一化后）直接复用已有词；新建时若与已有词近似，给出提示防词表膨胀
  const existingTags = (await db.prepare("SELECT id,name FROM tags").all().catch(() => ({ results: [] as any[] }))).results as any[];
  for (const name of input.tags) {
    let tag = existingTags.find((t) => normalizeTerm(t.name) === normalizeTerm(name));
    if (!tag) {
      const near = existingTags.filter((t) => similarTerms(t.name, name));
      if (near.length) warnings.push(`新标签「${name}」与已有标签 ${near.map((t) => `「${t.name}」`).join("、")} 近似，已新建；下次请优先复用已有词`);
      await db.prepare("INSERT OR IGNORE INTO tags(name,status) VALUES(?,'draft')").bind(name).run()
        .catch(async () => { await db.prepare("INSERT OR IGNORE INTO tags(name) VALUES(?)").bind(name).run().catch(() => {}); });
      tag = await db.prepare("SELECT id,name FROM tags WHERE name=?").bind(name).first<any>();
      if (tag) existingTags.push(tag);
    }
    if (tag) await db.prepare("INSERT OR IGNORE INTO question_tags(question_id,tag_id) VALUES(?,?)").bind(qid, tag.id).run();
  }
  // 目录归属关联表与主归属保持一致
  await db.prepare("DELETE FROM question_catalogs WHERE question_id=? AND is_primary=1").bind(qid).run().catch(() => {});
  if (input.catalog_node_id) {
    await db
      .prepare("INSERT OR IGNORE INTO question_catalogs(question_id,catalog_node_id,is_primary) VALUES(?,?,1)")
      .bind(qid, input.catalog_node_id)
      .run()
      .catch(() => {});
  }
  return warnings;
}

async function nextQuestionCode(db: D1Database): Promise<string> {
  const seqRow = await db.prepare("SELECT next_value FROM code_sequences WHERE prefix='YW-'").first<any>().catch(() => null);
  let seq: number;
  if (seqRow) {
    seq = seqRow.next_value;
    await db.prepare("UPDATE code_sequences SET next_value=next_value+1 WHERE prefix='YW-'").run();
  } else {
    const row = await db
      .prepare("SELECT COALESCE(MAX(CAST(substr(code,4) AS INTEGER)),0) AS n FROM questions WHERE code LIKE 'YW-%'")
      .first<any>();
    seq = (row?.n || 0) + 1;
  }
  return "YW-" + String(seq).padStart(4, "0");
}

async function fullQuestion(db: D1Database, id: number) {
  const row = await db
    .prepare("SELECT q.*, c.name AS catalog_name FROM questions q LEFT JOIN catalog_nodes c ON c.id=q.catalog_node_id WHERE q.id=?")
    .bind(id)
    .first<any>();
  if (!row) return null;
  const [full] = await questionsWithOptions(db, [row]);
  return full;
}


/** knowledge_names 按题目所属域解析：同域同名复用，缺失则新建 draft 词（有界词典由调用方清单确认把关）。 */
async function resolveKnowledgeNames(db: D1Database, input: QuestionInput, actor: string): Promise<string | null> {
  if (!input.knowledge_names.length) return null;
  const domainId = await domainOfCatalog(db, input.catalog_node_id);
  if (!domainId) return "用 knowledge_names 录题须先定目录归属（知识点按域解析）";
  for (const name of input.knowledge_names) {
    let row = await db.prepare("SELECT id FROM knowledge_points WHERE domain_catalog_id=? AND name=?").bind(domainId, name).first<any>();
    if (!row) {
      row = await db.prepare(
        "INSERT INTO knowledge_points(parent_id,domain_catalog_id,name,description,sort_order,status,created_at,updated_at,created_by) VALUES(NULL,?,?,'',0,'draft',?,?,?) RETURNING id",
      ).bind(domainId, name, now(), now(), actor).first<any>();
      await db.prepare("INSERT INTO audit_log(entity_type,entity_id,action,detail_json,actor,created_at) VALUES('knowledge_point',?,'create',?,?,?)")
        .bind(row.id, JSON.stringify({ name, domain_catalog_id: domainId, via: "knowledge_names" }), actor, now()).run().catch(() => {});
    }
    if (!input.knowledge_ids.includes(row.id)) input.knowledge_ids.push(row.id);
  }
  return null;
}

/** POST /api/questions 新增题目（手动纠错入口的单题新增；Muse 录题可带 stem_html/material_id/knowledge_names） */
export async function createQuestionCore(
  db: D1Database, body: any, actor: string,
): Promise<{ question?: any; warnings?: string[]; error?: string; status?: number }> {
  const { input, error } = parseInput(body);
  if (error || !input) return { error, status: 400 };
  if (input.catalog_node_id) {
    const node = await db.prepare("SELECT id FROM catalog_nodes WHERE id=?").bind(input.catalog_node_id).first();
    if (!node) return { error: "目录节点不存在", status: 400 };
  }
  if (input.material_id) {
    const mat = await db.prepare("SELECT id FROM materials WHERE id=? AND deleted_at IS NULL").bind(input.material_id).first();
    if (!mat) return { error: "材料不存在", status: 400 };
  }
  const sec = await resolveSectionId(db, { section: input.section_raw });
  if (sec.error) return { error: sec.error, status: 400 };
  input.section_id = sec.id ?? null;
  const nameError = await resolveKnowledgeNames(db, input, actor);
  if (nameError) return { error: nameError, status: 400 };
  const kpError = await validateKnowledgeDomain(db, input);
  if (kpError) return { error: kpError, status: 400 };
  const cols = await tableColumns(db, "questions");
  const code = await nextQuestionCode(db);
  const ts = now();
  const values: Record<string, any> = {
    code,
    material_id: input.material_id,
    section_id: input.section_id,
    catalog_node_id: input.catalog_node_id,
    qtype: input.qtype,
    stem_html: input.stem_html || `<p>${esc(input.stem_text)}</p>`,
    stem_text: input.stem_text,
    answer_html: input.answer_html || (input.answer_text ? `<p>${esc(input.answer_text)}</p>` : ""),
    answer_text: input.answer_text,
    explanation: input.explanation,
    difficulty: input.difficulty,
    ability_level: input.ability_level,
    default_score: input.default_score,
    est_minutes: input.est_minutes,
    status: input.status,
    version: 1,
    source_type: input.source_type || "手动录入",
    source_ref: input.source_ref,
    extra_json: input.extra_json,
    created_by: actor,
    created_at: ts,
    updated_at: ts,
  };
  if (cols.has("stem_fingerprint")) values.stem_fingerprint = await fingerprint(input.stem_text);
  const keys = Object.keys(values).filter((k) => cols.has(k));
  const row = await db
    .prepare(`INSERT INTO questions(${keys.join(",")}) VALUES(${keys.map(() => "?").join(",")}) RETURNING id`)
    .bind(...keys.map((k) => values[k]))
    .first<any>();
  const warnings = await syncRelations(db, row.id, input);
  if (input.status === "published") await publishVocabForQuestions(db, [row.id]);
  await audit(db, row.id, "create", { code }, actor);
  return { question: await fullQuestion(db, row.id), warnings };
}

export async function createQuestion(c: Ctx) {
  const body = (await c.req.json().catch(() => ({}))) as any;
  const r = await createQuestionCore(c.env.DB, body, actorOf(c.get("auth")));
  if (r.error) return c.json({ error: r.error }, (r.status || 400) as any);
  return c.json({ question: r.question, warnings: r.warnings }, 201);
}

/** PUT /api/questions/:id 编辑题目（试卷快照不受影响；旧版进 question_revisions） */
export async function updateQuestion(c: Ctx) {
  const id = +c.req.param("id")!;
  const db = c.env.DB;
  const old = await fullQuestion(db, id);
  if (!old || old.deleted_at) return c.json({ error: "题目不存在" }, 404);
  const body = (await c.req.json().catch(() => ({}))) as any;
  const { input, error } = parseInput(body);
  if (error || !input) return c.json({ error }, 400);
  if (input.catalog_node_id) {
    const node = await db.prepare("SELECT id FROM catalog_nodes WHERE id=?").bind(input.catalog_node_id).first();
    if (!node) return c.json({ error: "目录节点不存在" }, 400);
  }
  const sec = await resolveSectionId(db, { section: input.section_raw });
  if (sec.error) return c.json({ error: sec.error }, 400);
  input.section_id = sec.id ?? old.section_id ?? null;
  const nameError = await resolveKnowledgeNames(db, input, actorOf(c.get("auth")));
  if (nameError) return c.json({ error: nameError }, 400);
  const kpError = await validateKnowledgeDomain(db, input);
  if (kpError) return c.json({ error: kpError }, 400);
  // 修订留痕：先存旧版快照（表不存在时跳过，不阻断编辑）
  await db
    .prepare("INSERT INTO question_revisions(question_id,version,snapshot_json,changed_by,change_note,created_at) VALUES(?,?,?,?,?,?)")
    .bind(id, old.version || 1, JSON.stringify(old), actorOf(c.get("auth")), "题目管理手动编辑", now())
    .run()
    .catch(() => {});
  const cols = await tableColumns(db, "questions");
  const values: Record<string, any> = {
    material_id: input.material_id ?? old.material_id ?? null,
    section_id: input.section_id,
    catalog_node_id: input.catalog_node_id,
    qtype: input.qtype,
    stem_html: input.stem_html || `<p>${esc(input.stem_text)}</p>`,
    stem_text: input.stem_text,
    answer_html: input.answer_html || (input.answer_text ? `<p>${esc(input.answer_text)}</p>` : ""),
    answer_text: input.answer_text,
    explanation: input.explanation,
    difficulty: input.difficulty,
    ability_level: input.ability_level,
    default_score: input.default_score,
    est_minutes: input.est_minutes,
    status: input.status,
    source_ref: input.source_ref,
    updated_at: now(),
  };
  if (cols.has("version")) values.version = (old.version || 1) + 1;
  if (cols.has("stem_fingerprint")) values.stem_fingerprint = await fingerprint(input.stem_text);
  const keys = Object.keys(values).filter((k) => cols.has(k));
  await db
    .prepare(`UPDATE questions SET ${keys.map((k) => `${k}=?`).join(",")} WHERE id=?`)
    .bind(...keys.map((k) => values[k]), id)
    .run();
  const warnings = await syncRelations(db, id, input);
  if (input.status === "published") await publishVocabForQuestions(db, [id]);
  await audit(db, id, "update", { code: old.code, version: values.version }, actorOf(c.get("auth")));
  return c.json({ question: await fullQuestion(db, id), warnings });
}

/** DELETE /api/questions/:id 软删除（编号保留、试卷快照保留） */
export async function deleteQuestion(c: Ctx) {
  const id = +c.req.param("id")!;
  const db = c.env.DB;
  const row = await db.prepare("SELECT id,code FROM questions WHERE id=? AND deleted_at IS NULL").bind(id).first<any>();
  if (!row) return c.json({ error: "题目不存在" }, 404);
  const cols = await tableColumns(db, "questions");
  const sets = ["deleted_at=?"];
  const bind: any[] = [now()];
  if (cols.has("updated_at")) { sets.push("updated_at=?"); bind.push(now()); }
  await db.prepare(`UPDATE questions SET ${sets.join(",")} WHERE id=?`).bind(...bind, id).run();
  await db.prepare("DELETE FROM basket_items WHERE question_id=?").bind(id).run().catch(() => {});
  // 小题被删：移出所属复合题，并清掉引用该整组的选题篮条目，避免篮内残留
  const membership = await db.prepare("SELECT group_id FROM question_group_items WHERE question_id=?").bind(id).first<any>().catch(() => null);
  if (membership?.group_id) {
    await db.prepare("DELETE FROM basket_items WHERE group_id=?").bind(membership.group_id).run().catch(() => {});
    await db.prepare("DELETE FROM question_group_items WHERE question_id=?").bind(id).run().catch(() => {});
    const rest = (await db.prepare("SELECT question_id FROM question_group_items WHERE group_id=? ORDER BY sort_order").bind(membership.group_id).all().catch(() => ({ results: [] }))).results as any[];
    if (rest.length) await db.batch(rest.map((x, i) =>
      db.prepare("UPDATE question_group_items SET sort_order=?,sub_label=? WHERE group_id=? AND question_id=?").bind(i, `（${i + 1}）`, membership.group_id, x.question_id))).catch(() => {});
  }
  await audit(db, id, "delete", { code: row.code }, actorOf(c.get("auth")));
  return c.json({ ok: true, code: row.code });
}

function parseIdList(v: any): number[] | null {
  if (v == null) return [];
  if (!Array.isArray(v) || v.length > 500) return null;
  const ids = v.map((x: any) => Number(x));
  if (ids.some((x) => !Number.isInteger(x) || x <= 0)) return null;
  return [...new Set(ids)];
}

/**
 * POST /api/questions/batch-publish 题目管理批量发布（站长 2026-12-18 要求）。
 * 入参 { question_ids, group_ids }（各自去重校验）：
 * - 单题/子题 draft/retired → published（version+1、audit batch_publish）；已发布跳过。
 * - 复合题组 → published 且级联全部子题 published（组状态同步规则）；
 *   组已发布但仍有未发布子题时，子题照样级联发布，组本身计跳过。
 * - 子题单独发布不反向改组状态。
 * 全部更新与 audit 在一个 db.batch（事务）内完成；同一子题被直选+组级联只发布一次。
 */
export async function batchPublish(c: Ctx) {
  const body = (await c.req.json().catch(() => null)) as any;
  if (!body || typeof body !== "object") return c.json({ error: "请求体须为 JSON 对象" }, 400);
  const questionIds = parseIdList(body.question_ids);
  const groupIds = parseIdList(body.group_ids);
  if (!questionIds || !groupIds) return c.json({ error: "question_ids/group_ids 须为正整数 id 数组（每类最多 500 个）" }, 400);
  if (!questionIds.length && !groupIds.length) return c.json({ error: "请先勾选要发布的题目" }, 400);
  const db = c.env.DB;
  const ts = now();

  // 选中的组（软删不算）与其全部子题
  let groups: any[] = [];
  let groupChildren: any[] = [];
  if (groupIds.length) {
    const has = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='question_groups'").first().catch(() => null);
    if (!has) return c.json({ error: "复合题结构尚未迁移" }, 400);
    groups = (await db.prepare(
      `SELECT id,code,status FROM question_groups WHERE id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL`,
    ).bind(JSON.stringify(groupIds)).all()).results as any[];
    if (groups.length) {
      groupChildren = (await db.prepare(
        `SELECT i.group_id,q.id,q.code,q.status FROM question_group_items i JOIN questions q ON q.id=i.question_id
         WHERE i.group_id IN (SELECT value FROM json_each(?)) AND q.deleted_at IS NULL ORDER BY i.group_id,i.sort_order`,
      ).bind(JSON.stringify(groups.map((g) => g.id))).all()).results as any[];
    }
  }
  // 直选题目
  let direct: any[] = [];
  if (questionIds.length) {
    direct = (await db.prepare(
      `SELECT id,code,status FROM questions WHERE id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL`,
    ).bind(JSON.stringify(questionIds)).all()).results as any[];
  }

  const groupById = new Map(groups.map((g) => [g.id, g]));
  // 待发布题目集合：id -> { code, from, direct, via_groups[] }
  const toPublish = new Map<number, { code: string; from: string; direct: boolean; via: string[] }>();
  const mark = (q: any, directSel: boolean, viaCode?: string) => {
    if (q.status === "published") return;
    const cur = toPublish.get(q.id) || { code: q.code, from: q.status, direct: false, via: [] as string[] };
    if (directSel) cur.direct = true;
    if (viaCode && !cur.via.includes(viaCode)) cur.via.push(viaCode);
    toPublish.set(q.id, cur);
  };
  direct.forEach((q) => mark(q, true));
  groupChildren.forEach((q) => mark(q, false, groupById.get(q.group_id)?.code));

  const groupsToPublish = groups.filter((g) => g.status !== "published");
  const skippedGroups = groupIds.length - groupsToPublish.length; // 已发布 + 不存在/已删
  const directPublished = direct.filter((q) => q.status === "published").length;
  const skippedQuestions = directPublished + (questionIds.length - direct.length); // 已发布 + 不存在/已删
  const cascadedIds = [...toPublish.entries()].filter(([, v]) => v.via.length).map(([id]) => id);

  const stmts: D1PreparedStatement[] = [];
  if (toPublish.size) {
    const ids = [...toPublish.keys()];
    stmts.push(db.prepare(
      `UPDATE questions SET status='published',version=version+1,updated_at=? WHERE id IN (SELECT value FROM json_each(?)) AND status<>'published' AND deleted_at IS NULL`,
    ).bind(ts, JSON.stringify(ids)));
    for (const [id, v] of toPublish) {
      stmts.push(db.prepare(
        "INSERT INTO audit_log(entity_type,entity_id,action,detail_json,actor,created_at) VALUES('question',?,'batch_publish',?,?,?)",
      ).bind(id, JSON.stringify({ code: v.code, from: v.from, to: "published", direct: v.direct, via_groups: v.via }), actorOf(c.get("auth")), ts));
    }
  }
  if (groupsToPublish.length) {
    const ids = groupsToPublish.map((g) => g.id);
    stmts.push(db.prepare(
      `UPDATE question_groups SET status='published',version=version+1,updated_at=? WHERE id IN (SELECT value FROM json_each(?)) AND status<>'published' AND deleted_at IS NULL`,
    ).bind(ts, JSON.stringify(ids)));
  }
  for (const g of groups) {
    const changedKids = groupChildren.filter((q) => q.group_id === g.id && toPublish.has(q.id)).map((q) => q.id);
    if (g.status === "published" && !changedKids.length) continue; // 整组已发布且子题全发布：纯跳过，不写 audit
    stmts.push(db.prepare(
      "INSERT INTO audit_log(entity_type,entity_id,action,detail_json,actor,created_at) VALUES('question_group',?,'batch_publish',?,?,?)",
    ).bind(g.id, JSON.stringify({ code: g.code, from: g.status, to: "published", cascaded_child_ids: changedKids }), actorOf(c.get("auth")), ts));
  }
  if (stmts.length) await db.batch(stmts);
  // 发布同步关联待发布知识点/标签（站长 2026-12-18 定）
  // 已发布题被再次勾选发布时，其关联待发布词也应转正（题目本身计跳过）
  const vocabQids = [...new Set([...toPublish.keys(),
    ...direct.filter((q) => q.status === "published").map((q) => q.id),
    ...groupChildren.filter((q) => q.status === "published").map((q) => q.id)])];
  const vocab = await publishVocabForQuestions(db, vocabQids, groups.map((g) => g.id));

  return c.json({
    published_knowledge: vocab.knowledge,
    published_tags: vocab.tags,
    ok: true,
    published_questions: toPublish.size,
    published_groups: groupsToPublish.length,
    cascaded_children: cascadedIds.length,
    skipped_questions: skippedQuestions,
    skipped_groups: skippedGroups,
    skipped: skippedQuestions + skippedGroups,
    requested: { question_ids: questionIds.length, group_ids: groupIds.length },
  });
}

/**
 * GET /api/recycle 回收站（站长 2026-12-18 定）：软删单题 + 软删复合题整组（含子题）。
 * 恢复口径：清 deleted_at，状态恢复删除前原状态（软删不改 status）；编号不复用；
 * 单独删除的子题已移出复合题，恢复为单题；整组恢复连带恢复组内被删子题。
 * 每月 cron 清理删除超过 7 天的数据（cleanup.ts），回收站只保留近一周可恢复窗口。
 */
export async function listRecycle(c: Ctx) {
  const db = c.env.DB;
  const params = new URL(c.req.url).searchParams;
  const kw = (params.get("q") || "").trim().toLowerCase();
  const catalogId = params.get("catalog") ? +params.get("catalog")! : null;
  const qtype = params.get("qtype") || "";
  const diff = params.get("diff") || "";
  const kpId = params.get("kp") ? +params.get("kp")! : null;
  const tagName = params.get("tag") || "";
  let catalogSet: Set<number> | null = null;
  if (catalogId) {
    const rows = (await db.prepare(
      `WITH RECURSIVE sub(id) AS (SELECT ? UNION ALL SELECT n.id FROM catalog_nodes n JOIN sub ON n.parent_id=sub.id) SELECT id FROM sub`,
    ).bind(catalogId).all().catch(() => ({ results: [] as any[] }))).results as any[];
    catalogSet = new Set(rows.map((r) => r.id));
  }
  const diffOk = (d: number) => !diff || (diff === "基础" ? d <= 2 : diff === "提升" ? d === 3 : d >= 4);
  const groups = (await db.prepare(
    `SELECT g.id,g.code,g.title,g.status,g.deleted_at,g.catalog_node_id,c.name AS catalog_name
     FROM question_groups g LEFT JOIN catalog_nodes c ON c.id=g.catalog_node_id
     WHERE g.deleted_at IS NOT NULL ORDER BY g.deleted_at DESC`,
  ).all().catch(() => ({ results: [] as any[] }))).results as any[];
  // 子题单遍查询（禁止逐组 N+1）
  const recycleKids = groups.length ? (await db.prepare(
    `SELECT i.group_id,q.id,q.code,q.status,q.deleted_at,q.stem_text,q.qtype,q.default_score,q.difficulty,q.catalog_node_id
     FROM question_group_items i JOIN questions q ON q.id=i.question_id JOIN question_groups g ON g.id=i.group_id
     WHERE i.group_id IN (SELECT value FROM json_each(?)) AND q.deleted_at IS NOT NULL AND q.deleted_at=g.deleted_at
     ORDER BY i.group_id,i.sort_order`,
  ).bind(JSON.stringify(groups.map((g) => g.id))).all().catch(() => ({ results: [] as any[] }))).results as any[] : [];
  for (const g of groups) {
    g.kind = "group";
    g.children = recycleKids.filter((k) => k.group_id === g.id);
    g.child_count = g.children.length;
  }
  const singles = (await db.prepare(
    `SELECT q.id,q.code,q.status,q.deleted_at,q.stem_text,q.qtype,q.default_score,q.difficulty,q.catalog_node_id,c.name AS catalog_name
     FROM questions q LEFT JOIN catalog_nodes c ON c.id=q.catalog_node_id
     WHERE q.deleted_at IS NOT NULL
       AND NOT EXISTS(SELECT 1 FROM question_group_items i JOIN question_groups g ON g.id=i.group_id
                      WHERE i.question_id=q.id AND g.deleted_at IS NOT NULL AND q.deleted_at=g.deleted_at)
     ORDER BY q.deleted_at DESC`,
  ).all()).results as any[];
  // 知识点/标签筛选需要关联映射（回收站量小，JS 过滤）
  const allQids = [...singles.map((q) => q.id), ...groups.flatMap((g) => g.children.map((q: any) => q.id))];
  const kpMap = new Map<number, Set<number>>(); const tagMap = new Map<number, Set<string>>();
  if (allQids.length && (kpId || tagName)) {
    for (const r of (await db.prepare("SELECT question_id,knowledge_id FROM question_knowledge WHERE question_id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(allQids)).all().catch(() => ({ results: [] }))).results as any[]) {
      if (!kpMap.has(r.question_id)) kpMap.set(r.question_id, new Set());
      kpMap.get(r.question_id)!.add(r.knowledge_id);
    }
    for (const r of (await db.prepare("SELECT qt.question_id,t.name FROM question_tags qt JOIN tags t ON t.id=qt.tag_id WHERE qt.question_id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(allQids)).all().catch(() => ({ results: [] }))).results as any[]) {
      if (!tagMap.has(r.question_id)) tagMap.set(r.question_id, new Set());
      tagMap.get(r.question_id)!.add(r.name);
    }
  }
  const groupTagMap = new Map<number, Set<string>>();
  if (groups.length && tagName) {
    for (const r of (await db.prepare("SELECT gt.group_id,t.name FROM question_group_tags gt JOIN tags t ON t.id=gt.tag_id WHERE gt.group_id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(groups.map((g) => g.id))).all().catch(() => ({ results: [] }))).results as any[]) {
      if (!groupTagMap.has(r.group_id)) groupTagMap.set(r.group_id, new Set());
      groupTagMap.get(r.group_id)!.add(r.name);
    }
  }
  const qOk = (q: any) =>
    (!qtype || qtype === "composite" || q.qtype === qtype) && diffOk(+q.difficulty || 3)
    && (!kpId || kpMap.get(q.id)?.has(kpId)) && (!tagName || tagMap.get(q.id)?.has(tagName));
  const textOk = (...parts: any[]) => !kw || parts.some((x) => String(x ?? "").toLowerCase().includes(kw));
  const outGroups = groups.filter((g) =>
    (!catalogSet || catalogSet.has(g.catalog_node_id) || g.children.some((q: any) => catalogSet!.has(q.catalog_node_id)))
    && (textOk(g.code, g.title) || g.children.some((q: any) => textOk(q.code, q.stem_text)))
    && ((!qtype && !diff && !kpId && !tagName) || g.children.some(qOk) || (!!tagName && groupTagMap.get(g.id)?.has(tagName))));
  const outSingles = singles.filter((q) =>
    qtype !== "composite"
    && (!catalogSet || catalogSet.has(q.catalog_node_id))
    && textOk(q.code, q.stem_text) && qOk(q));
  return c.json({ groups: outGroups, singles: outSingles.map((q) => ({ ...q, kind: "single" })) });
}

/** POST /api/questions/:id/restore 恢复软删单题（原状态，编号不变） */
export async function restoreQuestion(c: Ctx) {
  const id = +c.req.param("id")!;
  const db = c.env.DB;
  const row = await db.prepare("SELECT id,code,status,deleted_at FROM questions WHERE id=? AND deleted_at IS NOT NULL").bind(id).first<any>();
  if (!row) return c.json({ error: "回收站里没有这道题" }, 404);
  const mem = await db.prepare(
    `SELECT i.group_id,g.code AS group_code,g.deleted_at AS group_deleted_at FROM question_group_items i
     JOIN question_groups g ON g.id=i.group_id WHERE i.question_id=?`,
  ).bind(id).first<any>().catch(() => null);
  if (mem?.group_deleted_at && mem.group_deleted_at === row.deleted_at) {
    return c.json({ error: `这道题随复合题 ${mem.group_code} 整组删除，请在回收站恢复整组` }, 409);
  }
  if (mem?.group_deleted_at) {
    // 单独删除在先、整组删除在后：恢复为单题并脱离已删复合题，避免恢复后挂在已删组上
    await db.prepare("DELETE FROM question_group_items WHERE question_id=?").bind(id).run().catch(() => {});
  }
  await db.prepare("UPDATE questions SET deleted_at=NULL,updated_at=? WHERE id=? AND deleted_at IS NOT NULL").bind(now(), id).run();
  await audit(db, id, "restore", { code: row.code, status: row.status, deleted_at: row.deleted_at }, actorOf(c.get("auth")));
  return c.json({ ok: true, code: row.code, status: row.status });
}

/** POST /api/groups/:id/restore 恢复软删复合题整组（连带组内被删子题，各回原状态） */
export async function restoreGroup(c: Ctx) {
  const id = +c.req.param("id")!;
  const db = c.env.DB;
  const group = await db.prepare("SELECT id,code,status,deleted_at FROM question_groups WHERE id=? AND deleted_at IS NOT NULL").bind(id).first<any>().catch(() => null);
  if (!group) return c.json({ error: "回收站里没有这组复合题" }, 404);
  const kids = (await db.prepare(
    `SELECT q.id,q.code,q.status FROM question_group_items i JOIN questions q ON q.id=i.question_id
     WHERE i.group_id=? AND q.deleted_at IS NOT NULL AND q.deleted_at=?`,
  ).bind(id, group.deleted_at).all()).results as any[];
  const ts = now();
  const stmts: D1PreparedStatement[] = [
    db.prepare("UPDATE question_groups SET deleted_at=NULL,updated_at=? WHERE id=? AND deleted_at IS NOT NULL").bind(ts, id),
  ];
  if (kids.length) {
    stmts.push(db.prepare("UPDATE questions SET deleted_at=NULL,updated_at=? WHERE id IN (SELECT value FROM json_each(?)) AND deleted_at IS NOT NULL").bind(ts, JSON.stringify(kids.map((k) => k.id))));
  }
  await db.batch(stmts);
  await db.prepare("INSERT INTO audit_log(entity_type,entity_id,action,detail_json,actor,created_at) VALUES('question_group',?,'restore',?,?,?)")
    .bind(id, JSON.stringify({ code: group.code, status: group.status, child_ids: kids.map((k) => k.id), deleted_at: group.deleted_at }), actorOf(c.get("auth")), ts)
    .run().catch(() => {});
  return c.json({ ok: true, code: group.code, status: group.status, restored_children: kids.length });
}
