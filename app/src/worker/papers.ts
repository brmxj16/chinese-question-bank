import type { Context } from "hono";
import type { AppEnv, Env } from "./types";
import { actorOf, now } from "./types";
import { questionsWithOptions } from "./db";
import { groupSnapshot, hasGroups, loadGroups } from "./groups";
import { qtypeLabel } from "../shared/qtype";

type Ctx = Context<AppEnv>;

async function auditPaper(db: D1Database, paperId: number, action: string, detail: any, actor = "站长") {
  await db
    .prepare("INSERT INTO audit_log(entity_type,entity_id,action,detail_json,actor,created_at) VALUES('paper',?,?,?,?,?)")
    .bind(paperId, action, JSON.stringify(detail), actor, now())
    .run()
    .catch(() => {});
}

async function recalcPaperTotal(db: D1Database, paperId: number) {
  const row = await db
    .prepare("SELECT COALESCE(SUM(score),0) AS total, COUNT(*) AS n FROM paper_items WHERE paper_id=?")
    .bind(paperId)
    .first<any>();
  await db.prepare("UPDATE papers SET total_score=? WHERE id=?").bind(row?.total || 0, paperId).run();
  return { total_score: row?.total || 0, item_count: row?.n || 0 };
}


/** 把选题条目（单题/复合题整组）冻结成试卷条目；已在卷内的小题/整组自动跳过。 */
async function insertItems(db: D1Database, paperId: number, items: any[]) {
  const grouped = await hasGroups(db);
  const existing = (await db.prepare(
    grouped ? "SELECT question_id,group_id,question_code,snapshot_json FROM paper_items WHERE paper_id=?"
            : "SELECT question_id,NULL AS group_id,question_code,snapshot_json FROM paper_items WHERE paper_id=?",
  ).bind(paperId).all()).results as any[];
  const existingQ = new Set<number>();
  const existingG = new Set<number>();
  for (const e of existing) {
    if (e.question_id) existingQ.add(e.question_id);
    if (e.group_id) existingG.add(e.group_id);
    try {
      const snap = JSON.parse(e.snapshot_json || "{}");
      if (snap.kind === "composite") (snap.children || []).forEach((q: any) => q.id && existingQ.add(q.id));
    } catch { /* 旧快照解析失败不阻断 */ }
  }
  const groupIds = [...new Set(items.filter((i) => i.kind === "group" || i.group_id).map((i) => +i.group_id).filter(Boolean))];
  const groups = grouped && groupIds.length ? await loadGroups(db, { ids: groupIds }) : [];
  const groupById = new Map(groups.map((g) => [g.id, g]));
  const singleIds = [...new Set(items.filter((i) => !(i.kind === "group" || i.group_id)).map((i) => +i.question_id).filter(Boolean))];
  const rows = singleIds.length
    ? ((await db.prepare("SELECT * FROM questions WHERE id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL").bind(JSON.stringify(singleIds)).all()).results as any[])
    : [];
  const full = await questionsWithOptions(db, rows, { publishedVocabOnly: true });
  const byId = Object.fromEntries(full.map((r) => [r.id, r]));

  const planned: { kind: string; question_id: number | null; group_id: number | null; code: string; score: number; snapshot: any; section: string }[] = [];
  const plannedQ = new Set<number>();
  let skipped = 0;
  for (const it of items) {
    if ((it.kind === "group" || it.group_id) && grouped) {
      const g = groupById.get(+it.group_id);
      if (!g || existingG.has(g.id) || g.child_ids.some((id: number) => existingQ.has(id) || plannedQ.has(id))) { skipped++; continue; }
      g.child_ids.forEach((id: number) => plannedQ.add(id));
      const score = +it.score || g.total_score;
      planned.push({ kind: "group", question_id: null, group_id: g.id, code: g.code, score,
        snapshot: groupSnapshot(g, score), section: it.section || "阅读题" });
    } else {
      const q = byId[+it.question_id];
      if (!q || existingQ.has(q.id) || plannedQ.has(q.id)) { skipped++; continue; }
      plannedQ.add(q.id);
      planned.push({ kind: "single", question_id: q.id, group_id: null, code: q.code,
        score: +it.score || q.default_score || 5,
        snapshot: { ...q, kind: "single" }, section: it.section || qtypeLabel(q.qtype) });
    }
  }
  if (!planned.length) return { added: 0, skipped };

  const secs = (await db.prepare("SELECT id,title,sort_order FROM paper_sections WHERE paper_id=? ORDER BY sort_order").bind(paperId).all()).results as any[];
  const sectionIds: Record<string, number> = {};
  secs.forEach((x) => (sectionIds[x.title] = x.id));
  let nextSectionOrder = secs.length ? Math.max(...secs.map((x) => x.sort_order)) + 1 : 0;
  for (const name of [...new Set(planned.map((i) => i.section))]) {
    if (sectionIds[name]) continue;
    const sec = await db.prepare("INSERT INTO paper_sections(paper_id,title,instruction,sort_order) VALUES(?,?,?,?) RETURNING id")
      .bind(paperId, name, "", nextSectionOrder++).first<any>();
    sectionIds[name] = sec.id;
  }
  const maxRow = await db.prepare("SELECT COALESCE(MAX(sort_order),-1) AS m FROM paper_items WHERE paper_id=?").bind(paperId).first<any>();
  let order = (maxRow?.m ?? -1) + 1;
  await db.batch(planned.map((it) => grouped
    ? db.prepare("INSERT INTO paper_items(paper_id,question_id,group_id,question_code,sort_order,score,snapshot_json,section_id) VALUES(?,?,?,?,?,?,?,?)")
        .bind(paperId, it.question_id, it.group_id, it.code, order++, it.score, JSON.stringify(it.snapshot), sectionIds[it.section] || null)
    : db.prepare("INSERT INTO paper_items(paper_id,question_id,question_code,sort_order,score,snapshot_json,section_id) VALUES(?,?,?,?,?,?,?)")
        .bind(paperId, it.question_id, it.code, order++, it.score, JSON.stringify(it.snapshot), sectionIds[it.section] || null)));
  return { added: planned.length, skipped };
}

/** POST /api/papers 新建试卷。items 可为空（先建卷、后去题库浏览批量选题插入）；
 *  带 items 时兼容旧流程（快照 + 大题分区一次保存）。 */
export async function savePaper(c: Ctx) {
  const body = (await c.req.json().catch(() => ({}))) as any;
  const items: any[] = body.items || [];
  const title = String(body.title || "").trim();
  if (!title && !items.length) return c.json({ error: "请填写试卷名称" }, 400);
  const total = 0;
  const seqRow = await c.env.DB.prepare("SELECT next_value FROM code_sequences WHERE prefix='SJ-'")
    .first<any>()
    .catch(() => null);
  let seq = seqRow ? seqRow.next_value : null;
  if (seq == null) {
    const cnt = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM papers").first<any>();
    seq = (cnt?.n || 0) + 1;
  }
  const code = "SJ-" + String(seq).padStart(4, "0");
  const status = body.status === "confirmed" ? "confirmed" : "draft";
  const ts = now();
  const paper = await c.env.DB.prepare(
    "INSERT INTO papers(code,title,status,total_score,purpose,class_name,created_at,confirmed_at) VALUES(?,?,?,?,?,?,?,?) RETURNING id",
  )
    .bind(code, body.title || "未命名试卷", status, total, body.purpose || "", body.class_name || "", ts, status === "confirmed" ? ts : null)
    .first<any>();
  const pid = paper.id;

  let inserted = { added: 0, skipped: 0 };
  if (items.length) inserted = await insertItems(c.env.DB, pid, items);
  if (seqRow) await c.env.DB.prepare("UPDATE code_sequences SET next_value=next_value+1 WHERE prefix='SJ-'").run();
  const totals = await recalcPaperTotal(c.env.DB, pid);
  await auditPaper(c.env.DB, pid, "create", { code, title: body.title || "未命名试卷", items: inserted.added, skipped: inserted.skipped }, actorOf(c.get("auth")));
  return c.json({ id: pid, code, total_score: totals.total_score, status, item_count: totals.item_count, added: inserted.added, skipped: inserted.skipped });
}

/** GET /api/papers */
export async function listPapers(c: Ctx) {
  const rows = (
    await c.env.DB.prepare(
      "SELECT p.*, COUNT(pi.id) AS item_count FROM papers p LEFT JOIN paper_items pi ON pi.paper_id=p.id GROUP BY p.id ORDER BY p.id DESC LIMIT 100",
    ).all()
  ).results;
  return c.json({ papers: rows });
}

/** GET /api/papers/:id */
export async function getPaper(c: Ctx) {
  const id = +c.req.param("id")!;
  const paper = await c.env.DB.prepare("SELECT * FROM papers WHERE id=?").bind(id).first<any>();
  if (!paper) return c.json({ error: "试卷不存在" }, 404);
  const items = (await c.env.DB.prepare("SELECT * FROM paper_items WHERE paper_id=? ORDER BY sort_order").bind(id).all())
    .results as any[];
  const sections = (await c.env.DB.prepare("SELECT * FROM paper_sections WHERE paper_id=? ORDER BY sort_order").bind(id).all())
    .results;
  return c.json({
    paper,
    items: items.map((i) => ({ ...i, snapshot: JSON.parse(i.snapshot_json || "{}") })),
    sections,
  });
}

/** DELETE /api/papers/:id */
export async function deletePaper(c: Ctx) {
  const id = +c.req.param("id")!;
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM paper_items WHERE paper_id=?").bind(id),
    c.env.DB.prepare("DELETE FROM paper_sections WHERE paper_id=?").bind(id),
    c.env.DB.prepare("DELETE FROM papers WHERE id=?").bind(id),
  ]);
  return c.json({ ok: true });
}

/** PUT /api/papers/:id 修改试卷名称/用途/班级/状态 */
export async function updatePaper(c: Ctx) {
  const id = +c.req.param("id")!;
  const body = (await c.req.json().catch(() => ({}))) as any;
  const paper = await c.env.DB.prepare("SELECT * FROM papers WHERE id=?").bind(id).first<any>();
  if (!paper) return c.json({ error: "试卷不存在" }, 404);
  const title = String(body.title ?? paper.title).trim();
  if (!title) return c.json({ error: "请填写试卷名称" }, 400);
  const status = ["draft", "confirmed", "exported", "used"].includes(body.status) ? body.status : paper.status;
  await c.env.DB.prepare("UPDATE papers SET title=?,purpose=?,class_name=?,status=?,confirmed_at=? WHERE id=?")
    .bind(
      title,
      body.purpose ?? paper.purpose ?? "",
      body.class_name ?? paper.class_name ?? "",
      status,
      status === "confirmed" && !paper.confirmed_at ? now() : paper.confirmed_at,
      id,
    )
    .run();
  await auditPaper(c.env.DB, id, "update", { title, status }, actorOf(c.get("auth")));
  const updated = await c.env.DB.prepare("SELECT * FROM papers WHERE id=?").bind(id).first<any>();
  return c.json({ paper: updated });
}


/** POST /api/papers/:id/items 批量插入题目到已有试卷（先建卷后选题）。
 *  已在卷内的题目自动跳过；插入时冻结快照，之后改题不影响本卷。 */
export async function addPaperItems(c: Ctx) {
  const id = +c.req.param("id")!;
  const body = (await c.req.json().catch(() => ({}))) as any;
  const items: any[] = Array.isArray(body.items) ? body.items : [];
  if (!items.length) return c.json({ error: "请先勾选题目" }, 400);
  const db = c.env.DB;
  const paper = await db.prepare("SELECT * FROM papers WHERE id=?").bind(id).first<any>();
  if (!paper) return c.json({ error: "试卷不存在" }, 404);

  const inserted = await insertItems(db, id, items);
  const totals = await recalcPaperTotal(db, id);
  await auditPaper(db, id, "add_items", inserted, actorOf(c.get("auth")));
  return c.json({ ok: true, ...inserted, ...totals });
}

/** DELETE /api/papers/:id/items/:itemId 从试卷移除一道题 */
export async function removePaperItem(c: Ctx) {
  const id = +c.req.param("id")!;
  const itemId = +c.req.param("itemId")!;
  const db = c.env.DB;
  const item = await db.prepare("SELECT id,question_code FROM paper_items WHERE id=? AND paper_id=?").bind(itemId, id).first<any>();
  if (!item) return c.json({ error: "试卷内题目不存在" }, 404);
  await db.prepare("DELETE FROM paper_items WHERE id=? AND paper_id=?").bind(itemId, id).run();
  const totals = await recalcPaperTotal(db, id);
  await auditPaper(db, id, "remove_item", { question_code: item.question_code }, actorOf(c.get("auth")));
  return c.json({ ok: true, ...totals });
}
