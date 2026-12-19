import type { Context } from "hono";
import type { AppEnv, Env } from "./types";
import { questionsWithOptions } from "./db";
import { hasGroups, loadGroups } from "./groups";

type Ctx = Context<AppEnv>;

/** GET /api/meta 筛选项与环境（含各节点/知识点/标签题量与总览统计，供管理后台只读展示） */
export async function meta(c: Ctx) {
  const db = c.env.DB;
  const sections = await db.prepare(
    `SELECT s.id,s.code,s.name,s.sort_order,
       (SELECT COUNT(*) FROM questions q WHERE q.section_id=s.id AND q.status='published' AND q.deleted_at IS NULL) AS question_count
     FROM sections s WHERE s.status='active' ORDER BY s.sort_order`).all()
    .catch(() => ({ results: [] as any[] }));
  const [catalog, kp, qtypes, tags, stats] = await Promise.all([
    db
      .prepare(
        `SELECT n.id,n.parent_id,n.node_type,n.name,n.sort_order,n.extra_json,
           (SELECT COUNT(*) FROM questions q WHERE q.status='published' AND q.deleted_at IS NULL
              AND (q.catalog_node_id IN (WITH RECURSIVE sub(id) AS (SELECT n.id UNION ALL SELECT c.id FROM catalog_nodes c JOIN sub ON c.parent_id=sub.id) SELECT id FROM sub)
                OR EXISTS(SELECT 1 FROM question_catalogs qc WHERE qc.question_id=q.id AND qc.catalog_node_id IN
                  (WITH RECURSIVE sub2(id) AS (SELECT n.id UNION ALL SELECT c.id FROM catalog_nodes c JOIN sub2 ON c.parent_id=sub2.id) SELECT id FROM sub2)))) AS question_count
         FROM catalog_nodes n ORDER BY n.parent_id,n.sort_order,n.id`,
      )
      .all(),
    db
      .prepare(
        `SELECT k.id,k.parent_id,k.domain_catalog_id,k.name,COALESCE(k.status,'published') AS status,
           (SELECT COUNT(*) FROM question_knowledge qk JOIN questions q ON q.id=qk.question_id
             WHERE qk.knowledge_id=k.id AND q.status='published' AND q.deleted_at IS NULL) AS question_count
         FROM knowledge_points k ORDER BY k.domain_catalog_id,k.sort_order,k.id`,
      )
      .all()
      .catch(async () =>
        // 迁移 002 前的旧结构兜底（生产同步时先迁移再部署，正常不走这里）
        db.prepare("SELECT id,parent_id,NULL AS domain_catalog_id,name,0 AS question_count FROM knowledge_points ORDER BY sort_order,id").all(),
      ),
    db.prepare("SELECT DISTINCT qtype FROM questions WHERE deleted_at IS NULL ORDER BY qtype").all(),
    db
      .prepare(
        `SELECT t.name,COALESCE(t.status,'published') AS status,
           (SELECT COUNT(*) FROM question_tags qt JOIN questions q ON q.id=qt.question_id
             WHERE qt.tag_id=t.id AND q.status='published' AND q.deleted_at IS NULL) AS question_count
         FROM tags t ORDER BY t.name`,
      )
      .all()
      .catch(() => db.prepare(
        `SELECT t.name,'published' AS status,
           (SELECT COUNT(*) FROM question_tags qt JOIN questions q ON q.id=qt.question_id
             WHERE qt.tag_id=t.id AND q.status='published' AND q.deleted_at IS NULL) AS question_count
         FROM tags t ORDER BY t.name`).all()),
    db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM questions WHERE status='published' AND deleted_at IS NULL) AS questions,
           (SELECT COUNT(*) FROM papers) AS papers,
           (SELECT COUNT(*) FROM basket_items) AS basket,
           (SELECT COUNT(*) FROM materials) AS materials,
           (SELECT COUNT(*) FROM question_groups WHERE status='published' AND deleted_at IS NULL) AS groups,
           (SELECT COUNT(*) FROM question_group_items gi JOIN question_groups g ON g.id=gi.group_id
              JOIN questions q ON q.id=gi.question_id
              WHERE g.status='published' AND g.deleted_at IS NULL AND q.status='published' AND q.deleted_at IS NULL) AS group_children`,
      )
      .first<any>()
      .catch(() => db.prepare(`SELECT
           (SELECT COUNT(*) FROM questions WHERE status='published' AND deleted_at IS NULL) AS questions,
           (SELECT COUNT(*) FROM papers) AS papers,
           (SELECT COUNT(*) FROM basket_items) AS basket,
           (SELECT COUNT(*) FROM materials) AS materials, 0 AS groups, 0 AS group_children`).first<any>()),
  ]);
  // 域列表：册别节点 + 「学科 年级 册别」显示名（知识点按域划分，域间独立）
  const catalogRows = catalog.results as any[];
  const byId = new Map(catalogRows.map((n) => [n.id, n]));
  const labelOf = (id: number) => {
    const parts: string[] = [];
    let cur = byId.get(id);
    while (cur) { parts.unshift(cur.name); cur = cur.parent_id != null ? byId.get(cur.parent_id) : undefined; }
    return parts.join(" ");
  };
  const domains = catalogRows
    .filter((n) => n.node_type === "volume")
    .map((n) => ({ id: n.id, label: labelOf(n.id), question_count: n.question_count ?? 0 }));
  const knowledge = (kp.results as any[]).map((k) => ({
    ...k,
    domain_label: k.domain_catalog_id ? labelOf(k.domain_catalog_id) : "",
  }));
  return c.json({
    env: c.env.ENV_NAME || "prod",
    catalog: catalog.results,
    domains,
    knowledge,
    sections: sections.results,
    qtypes: [...new Set([...(qtypes.results as any[]).map((r) => r.qtype), ...((stats?.groups || 0) > 0 ? ["composite"] : [])])],
    tags: (tags.results as any[]).filter((r) => (r.status || 'published') !== 'draft').map((r) => r.name),
    tag_counts: tags.results,
    stats: stats ? { ...stats, units: (stats.questions || 0) - (stats.group_children || 0) + (stats.groups || 0) }
      : { questions: 0, papers: 0, basket: 0, materials: 0, groups: 0, group_children: 0, units: 0 },
  });
}

/** GET /api/questions?catalog=&kp=&qtype=&diff=&tag=&q=
 *  题目管理加 manage=1：含 draft/retired（仍排除软删），可再传 status= 精确筛选。
 *  复合题：搜索/筛选以小题为命中单位，返回 units（单题 + 复合题整卡）；
 *  questions 仍返回命中小题/单题（兼容旧调用），groups 返回命中的复合题全量。 */
export async function listQuestions(c: Ctx) {
  const p = new URL(c.req.url).searchParams;
  const manage = p.get("manage") === "1";
  const db = c.env.DB;
  const grouped = await hasGroups(db);
  const where = manage ? ["q.deleted_at IS NULL"] : ["q.status='published'", "q.deleted_at IS NULL"];
  const bind: any[] = [];
  if (manage && p.get("status")) {
    // 状态可命中复合题整组状态或小题自身状态
    where.push(grouped
      ? "(q.status=? OR EXISTS(SELECT 1 FROM question_group_items gi JOIN question_groups g ON g.id=gi.group_id WHERE gi.question_id=q.id AND g.deleted_at IS NULL AND g.status=?))"
      : "q.status=?");
    bind.push(p.get("status"), ...(grouped ? [p.get("status")] : []));
  }
  if (p.get("catalog")) {
    where.push(
      `(q.catalog_node_id IN (WITH RECURSIVE sub(id) AS (SELECT ? UNION ALL SELECT n.id FROM catalog_nodes n JOIN sub ON n.parent_id=sub.id) SELECT id FROM sub)
        OR EXISTS(SELECT 1 FROM question_catalogs qc WHERE qc.question_id=q.id AND qc.catalog_node_id IN
          (WITH RECURSIVE sub2(id) AS (SELECT ? UNION ALL SELECT n.id FROM catalog_nodes n JOIN sub2 ON n.parent_id=sub2.id) SELECT id FROM sub2))
        ${grouped ? `OR EXISTS(SELECT 1 FROM question_group_items gi JOIN question_groups g ON g.id=gi.group_id
          WHERE gi.question_id=q.id AND g.deleted_at IS NULL AND g.catalog_node_id IN
          (WITH RECURSIVE sub3(id) AS (SELECT ? UNION ALL SELECT n.id FROM catalog_nodes n JOIN sub3 ON n.parent_id=sub3.id) SELECT id FROM sub3))` : ""})`,
    );
    bind.push(+p.get("catalog")!, +p.get("catalog")!, ...(grouped ? [+p.get("catalog")!] : []));
  }
  if (p.get("section")) {
    where.push("(q.section_id=? OR EXISTS(SELECT 1 FROM question_group_items gi JOIN question_groups g ON g.id=gi.group_id WHERE gi.question_id=q.id AND g.deleted_at IS NULL AND g.section_id=?))");
    bind.push(+p.get("section")!, +p.get("section")!);
  }
  if (p.get("kp")) {
    where.push("EXISTS(SELECT 1 FROM question_knowledge qk WHERE qk.question_id=q.id AND qk.knowledge_id=?)");
    bind.push(+p.get("kp")!);
  }
  const qtype = p.get("qtype") || "";
  if (qtype === "composite") {
    where.push(grouped ? "EXISTS(SELECT 1 FROM question_group_items gi JOIN question_groups g ON g.id=gi.group_id WHERE gi.question_id=q.id AND g.deleted_at IS NULL)" : "1=0");
  } else if (qtype) {
    where.push("q.qtype=?");
    bind.push(qtype);
  }
  if (p.get("diff")) {
    const d = p.get("diff");
    if (d === "基础") where.push("q.difficulty IN (1,2)");
    else if (d === "提升") where.push("q.difficulty=3");
    else if (d === "拓展") where.push("q.difficulty IN (4,5)");
  }
  if (p.get("tag")) {
    where.push(grouped
      ? `(EXISTS(SELECT 1 FROM question_tags qt JOIN tags t ON t.id=qt.tag_id WHERE qt.question_id=q.id AND t.name=?)
         OR EXISTS(SELECT 1 FROM question_group_items gi JOIN question_group_tags gt ON gt.group_id=gi.group_id
           JOIN tags t2 ON t2.id=gt.tag_id WHERE gi.question_id=q.id AND t2.name=?))`
      : "EXISTS(SELECT 1 FROM question_tags qt JOIN tags t ON t.id=qt.tag_id WHERE qt.question_id=q.id AND t.name=?)");
    bind.push(p.get("tag"), ...(grouped ? [p.get("tag")] : []));
  }
  let sql = `SELECT q.*, c.name AS catalog_name,
    (SELECT COUNT(*) FROM usage_records u WHERE u.question_id=q.id) AS used_count,
    (SELECT MAX(u.used_at) FROM usage_records u WHERE u.question_id=q.id) AS last_used
    FROM questions q LEFT JOIN catalog_nodes c ON c.id=q.catalog_node_id WHERE ${where.join(" AND ")}`;
  const kw = (p.get("q") || "").trim();
  if (kw) {
    const like = "%" + kw + "%";
    sql += ` AND (q.stem_text LIKE ? OR q.code LIKE ? OR q.answer_text LIKE ? OR q.explanation LIKE ?
      OR EXISTS(SELECT 1 FROM question_knowledge qk JOIN knowledge_points kp ON kp.id=qk.knowledge_id WHERE qk.question_id=q.id AND kp.name LIKE ?)
      OR EXISTS(SELECT 1 FROM question_tags qt JOIN tags t ON t.id=qt.tag_id WHERE qt.question_id=q.id AND t.name LIKE ?)
      OR EXISTS(SELECT 1 FROM sections sec WHERE sec.id=q.section_id AND sec.name LIKE ?)
      OR EXISTS(SELECT 1 FROM materials m WHERE m.id=q.material_id AND (m.title LIKE ? OR m.body_text LIKE ?))
      ${grouped ? `OR EXISTS(SELECT 1 FROM question_group_items gi JOIN question_groups g ON g.id=gi.group_id
        LEFT JOIN materials gm ON gm.id=g.material_id
        WHERE gi.question_id=q.id AND g.deleted_at IS NULL
          AND (g.code LIKE ? OR g.title LIKE ? OR g.stem_text LIKE ? OR gm.title LIKE ? OR gm.body_text LIKE ?))` : ""})`;
    bind.push(like, like, like, like, like, like, like, like, like, ...(grouped ? [like, like, like, like, like] : []));
  }
  sql += " ORDER BY q.code LIMIT 500";
  const rows = (await db.prepare(sql).bind(...bind).all()).results as any[];
  const matched = await questionsWithOptions(db, rows, { publishedVocabOnly: !manage });
  const matchedIds = matched.map((q) => q.id);
  const hasFilter = !!(kw || qtype || p.get("catalog") || p.get("kp") || p.get("diff") || p.get("tag") || (manage && p.get("status")));
  let groups: any[] = [];
  if (grouped) {
    const all = await loadGroups(db, { manage });
    groups = hasFilter
      ? all.filter((g) => g.children.some((q: any) => matchedIds.includes(q.id)))
      : all;
    for (const g of groups) {
      g.matched_child_ids = hasFilter ? g.children.filter((q: any) => matchedIds.includes(q.id)).map((q: any) => q.id) : g.child_ids;
      g.matched_count = g.matched_child_ids.length;
    }
  }
  const groupedChildIds = new Set(groups.flatMap((g) => g.child_ids));
  const singles = matched.filter((q) => !groupedChildIds.has(q.id)).map((q) => ({ ...q, kind: "single" }));
  const units = [...groups, ...singles].sort((a, b) => String(a.code).localeCompare(String(b.code)));
  return c.json({
    questions: matched,
    groups,
    units,
    matched_question_ids: matchedIds,
    stats: {
      matched_questions: matched.length,
      matched_groups: groups.length,
      matched_singles: singles.length,
      units: units.length,
    },
  });
}

/** GET /api/questions/:id */
export async function getQuestion(c: Ctx) {
  const row = await c.env.DB.prepare(
    "SELECT q.*, c.name AS catalog_name FROM questions q LEFT JOIN catalog_nodes c ON c.id=q.catalog_node_id WHERE q.id=? AND q.deleted_at IS NULL",
  )
    .bind(+c.req.param("id")!)
    .first<any>();
  if (!row) return c.json({ error: "题目不存在" }, 404);
  const [full] = await questionsWithOptions(c.env.DB, [row], { publishedVocabOnly: true });
  return c.json({ question: full });
}

/** GET /api/attachments/:id 从 R2 取附件 */
export async function getAttachment(c: Ctx) {
  const att = await c.env.DB.prepare("SELECT * FROM attachments WHERE id=?").bind(+c.req.param("id")!).first<any>();
  if (!att) return c.json({ error: "附件不存在" }, 404);
  const obj = await c.env.BUCKET.get(att.r2_key);
  if (!obj) return c.json({ error: "附件文件不存在" }, 404);
  return new Response(obj.body, {
    headers: { "content-type": att.mime_type || "application/octet-stream", "cache-control": "private, no-store" },
  });
}
