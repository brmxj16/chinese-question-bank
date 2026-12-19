import type { Context } from "hono";
import type { AppEnv, Env } from "./types";
import { actorOf, DIFF, esc, now, resolveSectionId } from "./types";
import { questionsWithOptions, queryIn } from "./db";
import { normalizeTerm, publishVocabForQuestions, similarTerms } from "./vocab";
import { sanitizeHtml } from "./sanitize";
import { createQuestionCore } from "./manage";

type Ctx = Context<AppEnv>;
const STATUSES = ["draft", "published", "retired"];

let hasGroupsCache: boolean | null = null;
export async function hasGroups(db: D1Database) {
  if (hasGroupsCache !== null) return hasGroupsCache;
  const r = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='question_groups'").first().catch(() => null);
  hasGroupsCache = !!r;
  return hasGroupsCache;
}

/** 载入复合题（含材料、小题全量、知识点/标签并集、总分）。manage=false 时只取已发布整组+已发布小题。 */
export async function loadGroups(db: D1Database, opts: { ids?: number[]; manage?: boolean } = {}) {
  if (!(await hasGroups(db))) return [];
  const where = ["g.deleted_at IS NULL"];
  const bind: any[] = [];
  if (!opts.manage) where.push("g.status='published'");
  if (opts.ids?.length) { where.push(`g.id IN (${opts.ids.map(() => "?").join(",")})`); bind.push(...opts.ids); }
  let sectionNames: Record<number, string> = {};
  try {
    const sr = (await db.prepare("SELECT id,name FROM sections").all()).results as any[];
    sectionNames = Object.fromEntries(sr.map((x) => [x.id, x.name]));
  } catch { /* 迁移 006 前 */ }
  const groups = (await db.prepare(
    `SELECT g.*, c.name AS catalog_name FROM question_groups g LEFT JOIN catalog_nodes c ON c.id=g.catalog_node_id WHERE ${where.join(" AND ")} ORDER BY g.code`,
  ).bind(...bind).all()).results as any[];
  if (!groups.length) return [];
  const gids = groups.map((g) => g.id);
  const ph = gids.map(() => "?").join(",");
  const items = await queryIn(db, "SELECT * FROM question_group_items WHERE group_id IN ({ph}) ORDER BY group_id,sort_order", gids);
  const qids = [...new Set(items.map((i) => i.question_id))];
  let children: any[] = [];
  if (qids.length) {
    const rows = (await db.prepare(
      `SELECT q.*, c.name AS catalog_name,
        (SELECT COUNT(*) FROM usage_records u WHERE u.question_id=q.id) AS used_count,
        (SELECT MAX(u.used_at) FROM usage_records u WHERE u.question_id=q.id) AS last_used
       FROM questions q LEFT JOIN catalog_nodes c ON c.id=q.catalog_node_id
       WHERE q.id IN (${qids.map(() => "?").join(",")}) AND q.deleted_at IS NULL ${opts.manage ? "" : "AND q.status='published'"}`,
    ).bind(...qids).all()).results as any[];
    children = await questionsWithOptions(db, rows, { publishedVocabOnly: !opts.manage });
  }
  const childById = new Map(children.map((q) => [q.id, q]));
  const mats = [...new Set(groups.map((g) => g.material_id).filter(Boolean))];
  const materials: Record<number, any> = mats.length
    ? Object.fromEntries((await queryIn(db, "SELECT id,title,body_html,body_text,source FROM materials WHERE id IN ({ph})", mats)).map((m) => [m.id, m]))
    : {};
  const tagRows = (await db.prepare(
    `SELECT gt.group_id,t.name FROM question_group_tags gt JOIN tags t ON t.id=gt.tag_id WHERE gt.group_id IN (${ph}) ${opts.manage ? "" : "AND COALESCE(t.status,'published')<>'draft'"} ORDER BY t.name`,
  ).bind(...gids).all().catch(async () => db.prepare(
    `SELECT gt.group_id,t.name FROM question_group_tags gt JOIN tags t ON t.id=gt.tag_id WHERE gt.group_id IN (${ph}) ORDER BY t.name`,
  ).bind(...gids).all().catch(() => ({ results: [] })))).results as any[];
  for (const g of groups) {
    g.kind = "group";
    g.material = g.material_id ? materials[g.material_id] || null : null;
    g.children = items.filter((i) => i.group_id === g.id)
      .map((i) => childById.get(i.question_id) ? { ...childById.get(i.question_id), sub_label: i.sub_label || "", sort_order: i.sort_order, group_id: g.id, group_code: g.code } : null)
      .filter(Boolean);
    g.section = g.section_id ? sectionNames[g.section_id] || null : null;
    if (g.material && !g.material.attachments) {
      try {
        g.material.attachments = ((await db.prepare(
          "SELECT id,owner_type,owner_id,file_name,mime_type,sort_order FROM attachments WHERE owner_type='material' AND owner_id=? ORDER BY sort_order,id",
        ).bind(g.material.id).all()).results as any[]);
      } catch { g.material.attachments = []; }
    }
    g.child_ids = g.children.map((q: any) => q.id);
    g.child_count = g.children.length;
    g.total_score = g.children.reduce((s: number, q: any) => s + (+q.default_score || 0), 0);
    // 复合题整体难度（owner 2026-12-18 定）：默认子题难度按分值加权平均四舍五入 1-5
    // （无分值则简单平均）；extra_json.difficulty_override 手动覆盖优先，不改表结构。
    let extra: any = {};
    try { extra = g.extra_json ? JSON.parse(g.extra_json) : {}; } catch { extra = {}; }
    const ov = Number(extra?.difficulty_override);
    g.difficulty_override = ov >= 1 && ov <= 5 ? Math.round(ov) : null;
    const wSum = g.children.reduce((s: number, q: any) => s + (+q.default_score || 0), 0);
    const raw = !g.children.length ? 3
      : wSum > 0
        ? g.children.reduce((s: number, q: any) => s + (Math.min(5, Math.max(1, +q.difficulty || 3))) * (+q.default_score || 0), 0) / wSum
        : g.children.reduce((s: number, q: any) => s + Math.min(5, Math.max(1, +q.difficulty || 3)), 0) / g.children.length;
    g.difficulty_auto = Math.min(5, Math.max(1, Math.round(raw)));
    g.difficulty = g.difficulty_override ?? g.difficulty_auto;
    g.difficulty_label = DIFF[g.difficulty] || "";
    g.knowledge = [...new Set(g.children.flatMap((q: any) => q.knowledge || []))];
    g.tags = [...new Set([...tagRows.filter((t) => t.group_id === g.id).map((t) => t.name), ...g.children.flatMap((q: any) => q.tags || [])])];
  }
  return groups.filter((g) => opts.manage || g.children.length > 0);
}

export function groupSnapshot(g: any, score?: number) {
  return {
    kind: "composite",
    code: g.code,
    title: g.title,
    stem_html: g.stem_html,
    stem_text: g.stem_text,
    catalog_node_id: g.catalog_node_id,
    catalog_name: g.catalog_name,
    status: g.status,
    source_type: g.source_type,
    source_ref: g.source_ref,
    material: g.material || null,
    knowledge: g.knowledge || [],
    tags: g.tags || [],
    total_score: score ?? g.total_score,
    difficulty: g.difficulty,
    difficulty_label: g.difficulty_label,
    children: (g.children || []).map((q: any) => ({ ...q, material: undefined })),
  };
}

async function auditGroup(db: D1Database, id: number, action: string, detail: any, actor = "owner") {
  await db.prepare("INSERT INTO audit_log(entity_type,entity_id,action,detail_json,actor,created_at) VALUES('question_group',?,?,?,?,?)")
    .bind(id, action, JSON.stringify(detail), actor, now()).run().catch(() => {});
}

async function syncGroupTags(db: D1Database, gid: number, names: string[]) {
  const warnings: string[] = [];
  await db.prepare("DELETE FROM question_group_tags WHERE group_id=?").bind(gid).run();
  const existing = (await db.prepare("SELECT id,name FROM tags").all()).results as any[];
  for (const name of [...new Set(names.map((x) => String(x).trim()).filter(Boolean))]) {
    let tag = existing.find((t) => normalizeTerm(t.name) === normalizeTerm(name));
    if (!tag) {
      const near = existing.filter((t) => similarTerms(t.name, name));
      if (near.length) warnings.push(`新标签「${name}」与已有标签 ${near.map((t) => `「${t.name}」`).join("、")} 近似，已新建；下次请优先复用已有词`);
      await db.prepare("INSERT OR IGNORE INTO tags(name,status) VALUES(?,'draft')").bind(name).run()
        .catch(async () => { await db.prepare("INSERT OR IGNORE INTO tags(name) VALUES(?)").bind(name).run().catch(() => {}); });
      tag = await db.prepare("SELECT id,name FROM tags WHERE name=?").bind(name).first<any>();
      if (tag) existing.push(tag);
    }
    if (tag) await db.prepare("INSERT OR IGNORE INTO question_group_tags(group_id,tag_id) VALUES(?,?)").bind(gid, tag.id).run();
  }
  return warnings;
}

async function nextGroupCode(db: D1Database) {
  await db.prepare("INSERT OR IGNORE INTO code_sequences(prefix,next_value) VALUES('FH-',1)").run();
  const row = await db.prepare("SELECT next_value FROM code_sequences WHERE prefix='FH-'").first<any>();
  const seq = row?.next_value || 1;
  await db.prepare("UPDATE code_sequences SET next_value=next_value+1 WHERE prefix='FH-'").run();
  return "FH-" + String(seq).padStart(4, "0");
}

function parseGroupInput(body: any) {
  return {
    title: String(body.title ?? "").trim(),
    stem_text: String(body.stem_text ?? "").trim(),
    stem_html: body.stem_html ? sanitizeHtml(body.stem_html) : "",
    material: body.material && typeof body.material === "object" ? body.material : null,
    children: Array.isArray(body.children) ? body.children : null,
    source_type: String(body.source_type ?? "").trim(),
    section_raw: body.section_id ?? body.section ?? null,
    status: STATUSES.includes(body.status) ? body.status : (body.status ? "__invalid__" : "published"),
    catalog_node_id: body.catalog_node_id ? +body.catalog_node_id : null,
    material_id: body.material_id ? +body.material_id : null,
    tags: Array.isArray(body.tags) ? body.tags.map((x: any) => String(x).trim()).filter(Boolean) : [],
    child_ids: [...new Set<number>((Array.isArray(body.child_ids) ? body.child_ids : []).map((x: any) => +x).filter(Boolean))],
    source_ref: String(body.source_ref ?? "").trim(),
    difficulty_override: body.difficulty_override == null || body.difficulty_override === ""
      ? null : Math.min(5, Math.max(1, Math.round(+body.difficulty_override) || 3)),
  };
}

async function validateChildren(db: D1Database, childIds: number[], selfGroupId?: number) {
  if (!childIds.length) return "复合题至少需要 1 个小题";
  const rows = (await db.prepare(`SELECT id FROM questions WHERE id IN (${childIds.map(() => "?").join(",")}) AND deleted_at IS NULL`).bind(...childIds).all()).results as any[];
  if (rows.length !== childIds.length) return "所选小题不存在或已删除";
  const taken = (await db.prepare(
    `SELECT question_id,group_id FROM question_group_items WHERE question_id IN (${childIds.map(() => "?").join(",")}) ${selfGroupId ? "AND group_id<>?" : ""}`,
  ).bind(...childIds, ...(selfGroupId ? [selfGroupId] : [])).all()).results as any[];
  if (taken.length) return "有小题已属于其他复合题，请先从原复合题移出";
  return null;
}

async function syncChildren(db: D1Database, gid: number, childIds: number[]) {
  const stmts = [db.prepare("DELETE FROM question_group_items WHERE group_id=?").bind(gid)];
  childIds.forEach((qid, i) => stmts.push(
    db.prepare("INSERT INTO question_group_items(group_id,question_id,sort_order,sub_label) VALUES(?,?,?,?)")
      .bind(gid, qid, i, `（${i + 1}）`),
  ));
  await db.batch(stmts);
}

/** 新增复合题核心：可带 material 内联新建材料、children 内联新建小题（Muse 录题用）。 */
export async function createGroupCore(
  db: D1Database, body: any, actor: string,
): Promise<{ group?: any; warnings?: string[]; child_ids?: number[]; material_id?: number | null; error?: string; status?: number }> {
  if (!(await hasGroups(db))) return { error: "复合题结构尚未迁移", status: 400 };
  const input = parseGroupInput(body);
  if (input.status === "__invalid__") return { error: "状态不合法（只能是待审/已发布/已退役，删除请走回收站）", status: 400 };
  if (!input.title && !input.stem_text) return { error: "请填写复合题标题或主题干", status: 400 };
  // 内联材料
  if (!input.material_id && input.material) {
    const m = input.material;
    const row = await db.prepare(
      "INSERT INTO materials(title,body_html,body_text,source,created_at,updated_at,created_by) VALUES(?,?,?,?,?,?,?) RETURNING id",
    ).bind(String(m.title ?? ""), sanitizeHtml(m.body_html || ""), String(m.body_text ?? ""),
      String(m.source ?? input.source_ref ?? ""), now(), now(), actor).first<any>();
    input.material_id = row.id;
  }
  // 内联小题：逐题建题，目录/材料/状态默认随组
  const createdWarnings: string[] = [];
  if (input.children?.length) {
    for (const child of input.children) {
      const r = await createQuestionCore(db, {
        status: input.status, catalog_node_id: input.catalog_node_id, section: input.section_raw,
        material_id: input.material_id, source_ref: input.source_ref, ...child,
      }, actor);
      if (r.error) return { error: `小题录入失败：${r.error}`, status: r.status || 400 };
      input.child_ids.push(r.question.id);
      createdWarnings.push(...(r.warnings || []));
    }
  }
  const sec = await resolveSectionId(db, { section: input.section_raw });
  if (sec.error) return { error: sec.error, status: 400 };
  const err = await validateChildren(db, input.child_ids);
  if (err) return { error: err, status: 400 };
  const code = await nextGroupCode(db);
  const ts = now();
  const row = await db.prepare(
    `INSERT INTO question_groups(code,title,stem_html,stem_text,material_id,catalog_node_id,section_id,status,version,source_type,source_ref,extra_json,created_by,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`,
  ).bind(code, input.title, input.stem_html || (input.stem_text ? `<p>${esc(input.stem_text)}</p>` : ""), input.stem_text,
    input.material_id, input.catalog_node_id, sec.id ?? null, input.status, 1, input.source_type || "手动组装", input.source_ref,
    input.difficulty_override != null ? JSON.stringify({ difficulty_override: input.difficulty_override }) : null,
    actor, ts, ts).first<any>();
  await syncChildren(db, row.id, input.child_ids);
  const warnings = [...createdWarnings, ...(await syncGroupTags(db, row.id, input.tags))];
  if (input.status === "published") {
    // 组已发布但子题仍待审时，只转正组标签与已发布子题的词，不提前转正待审子题的词
    const pubKids = ((await db.prepare(`SELECT id FROM questions WHERE id IN (${input.child_ids.map(() => "?").join(",")}) AND status='published' AND deleted_at IS NULL`).bind(...input.child_ids).all()).results as any[]).map((r) => r.id);
    await publishVocabForQuestions(db, pubKids, [row.id]);
  }
  await auditGroup(db, row.id, "create", { code, child_ids: input.child_ids }, actor);
  const [group] = await loadGroups(db, { ids: [row.id], manage: true });
  return { group, warnings, child_ids: input.child_ids, material_id: input.material_id };
}

export async function createGroup(c: Ctx) {
  const r = await createGroupCore(c.env.DB, await c.req.json().catch(() => ({})), actorOf(c.get("auth")));
  if (r.error) return c.json({ error: r.error }, (r.status || 400) as any);
  return c.json({ group: r.group, warnings: r.warnings }, 201);
}

/** PUT /api/groups/:id 编辑复合题（主题干/状态/目录/标签/小题顺序；材料只读） */
export async function updateGroup(c: Ctx) {
  const db = c.env.DB;
  const id = +c.req.param("id")!;
  const old = await db.prepare("SELECT * FROM question_groups WHERE id=? AND deleted_at IS NULL").bind(id).first<any>().catch(() => null);
  if (!old) return c.json({ error: "复合题不存在" }, 404);
  const body = await c.req.json().catch(() => ({})) as any;
  const input = parseGroupInput({ ...old, ...body, child_ids: body.child_ids ?? [] });
  if (input.status === "__invalid__") return c.json({ error: "状态不合法（只能是待审/已发布/已退役，删除请走回收站）" }, 400);
  if (!input.title && !input.stem_text) return c.json({ error: "请填写复合题标题或主题干" }, 400);
  if (body.child_ids != null) {
    const err = await validateChildren(db, input.child_ids, id);
    if (err) return c.json({ error: err }, 400);
  }
  let extraJson = old.extra_json ?? null;
  if ("difficulty_override" in body) {
    let extra: any = {};
    try { extra = old.extra_json ? JSON.parse(old.extra_json) : {}; } catch { extra = {}; }
    if (input.difficulty_override != null) extra.difficulty_override = input.difficulty_override;
    else delete extra.difficulty_override;
    extraJson = Object.keys(extra).length ? JSON.stringify(extra) : null;
  }
  await db.prepare(
    "UPDATE question_groups SET title=?,stem_html=?,stem_text=?,catalog_node_id=?,status=?,source_ref=?,extra_json=?,version=version+1,updated_at=? WHERE id=?",
  ).bind(input.title, input.stem_html || (input.stem_text ? `<p>${esc(input.stem_text)}</p>` : ""), input.stem_text,
    input.catalog_node_id, input.status, input.source_ref, extraJson, now(), id).run();
  if (body.child_ids != null) await syncChildren(db, id, input.child_ids);
  // 状态同步（owner 2026-12-18 定）：改组（主题干）状态时同步全部子题；改子题状态不反向改组（manage.ts 不触组）。
  let cascaded: number[] = [];
  if (old.status !== input.status) {
    const kids = (await db.prepare(
      "SELECT q.id,q.code,q.status FROM question_group_items i JOIN questions q ON q.id=i.question_id WHERE i.group_id=? AND q.deleted_at IS NULL",
    ).bind(id).all()).results as any[];
    cascaded = kids.map((k) => k.id);
    if (cascaded.length) {
      const ts = now();
      const ph = cascaded.map(() => "?").join(",");
      await db.batch([
        db.prepare(`UPDATE questions SET status=?,version=version+1,updated_at=? WHERE id IN (${ph})`).bind(input.status, ts, ...cascaded),
        ...kids.map((k) => db.prepare(
          "INSERT INTO audit_log(entity_type,entity_id,action,detail_json,actor,created_at) VALUES('question',?,'status_cascade_from_group',?,?,?)",
        ).bind(k.id, JSON.stringify({ code: k.code, group_code: old.code, from: k.status, to: input.status }), actorOf(c.get("auth")), ts)),
      ]);
    }
  }
  const warnings = body.tags != null ? await syncGroupTags(db, id, input.tags) : [];
  if (input.status === "published") {
    const kidIds = ((await db.prepare("SELECT q.id FROM question_group_items i JOIN questions q ON q.id=i.question_id WHERE i.group_id=? AND q.status='published' AND q.deleted_at IS NULL").bind(id).all()).results as any[]).map((r) => r.id);
    await publishVocabForQuestions(db, kidIds, [id]);
  }
  await auditGroup(db, id, "update", { code: old.code, child_ids: body.child_ids ?? undefined, status_from: old.status, status_to: input.status, cascaded_child_ids: cascaded }, actorOf(c.get("auth")));
  const [group] = await loadGroups(db, { ids: [id], manage: true });
  return c.json({ group, warnings });
}

/** DELETE /api/groups/:id 软删除整组及小题。复合题始终为一体（owner 2026-12-18 定），无解散操作，mode=dissolve 直接拒绝。 */
export async function deleteGroup(c: Ctx) {
  const db = c.env.DB;
  const id = +c.req.param("id")!;
  const mode = new URL(c.req.url).searchParams.get("mode");
  if (mode === "dissolve") return c.json({ error: "复合题始终为一体，不支持解散" }, 400);
  const group = await db.prepare("SELECT * FROM question_groups WHERE id=? AND deleted_at IS NULL").bind(id).first<any>().catch(() => null);
  if (!group) return c.json({ error: "复合题不存在" }, 404);
  const childIds = ((await db.prepare("SELECT question_id FROM question_group_items WHERE group_id=?").bind(id).all()).results as any[]).map((r) => r.question_id);
  const ts = now();
  const stmts: D1PreparedStatement[] = [
    db.prepare("UPDATE question_groups SET deleted_at=?,updated_at=? WHERE id=?").bind(ts, ts, id),
    db.prepare("DELETE FROM basket_items WHERE group_id=?").bind(id),
  ];
  if (childIds.length) {
    const ph = childIds.map(() => "?").join(",");
    stmts.push(db.prepare(`UPDATE questions SET deleted_at=?,updated_at=? WHERE id IN (${ph})`).bind(ts, ts, ...childIds));
    stmts.push(db.prepare(`DELETE FROM basket_items WHERE question_id IN (${ph})`).bind(...childIds));
  }
  await db.batch(stmts);
  await auditGroup(db, id, "delete", { code: group.code, child_ids: childIds }, actorOf(c.get("auth")));
  return c.json({ ok: true, code: group.code, child_ids: childIds });
}

/** DELETE /api/groups/:id/items/:questionId 把小题移出复合题（保留为单题） */
export async function removeGroupItem(c: Ctx) {
  const db = c.env.DB;
  const id = +c.req.param("id")!;
  const qid = +c.req.param("questionId")!;
  const r = await db.prepare("DELETE FROM question_group_items WHERE group_id=? AND question_id=?").bind(id, qid).run().catch(() => null);
  if (!r) return c.json({ error: "复合题结构尚未迁移" }, 400);
  // 重新编号剩余小题
  const rest = (await db.prepare("SELECT question_id FROM question_group_items WHERE group_id=? ORDER BY sort_order").bind(id).all()).results as any[];
  if (rest.length) await db.batch(rest.map((x, i) =>
    db.prepare("UPDATE question_group_items SET sort_order=?,sub_label=? WHERE group_id=? AND question_id=?").bind(i, `（${i + 1}）`, id, x.question_id)));
  await auditGroup(db, id, "remove_item", { question_id: qid }, actorOf(c.get("auth")));
  const [group] = await loadGroups(db, { ids: [id], manage: true });
  return c.json({ ok: true, group });
}
