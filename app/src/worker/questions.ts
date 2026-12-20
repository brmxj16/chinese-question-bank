import type { Context } from "hono";
import type { AppEnv, Env } from "./types";
import { questionsWithOptions } from "./db";
import { hasGroups, loadGroups } from "./groups";
import { annotateHasSource } from "./sourcefiles";

type Ctx = Context<AppEnv>;

/** GET /api/meta 筛选项与环境。计数全部单遍聚合+JS 汇总子树，避免每节点递归子查询
 *  把 D1 免费额度（500 万行读/天）一次刷爆（2026-12-19 事故）；结果 isolate 内缓存 60 秒。 */
let metaCache: { at: number; body: any } | null = null;
export async function meta(c: Ctx) {
  if (metaCache && Date.now() - metaCache.at < 60_000) return c.json(metaCache.body);
  const db = c.env.DB;
  const [sections, catalog, kp, qtypes, tags, stats, qCat, qcCat, secCnt, kpCnt, tagCnt] = await Promise.all([
    db.prepare("SELECT id,code,name,sort_order FROM sections WHERE status='active' ORDER BY sort_order").all()
      .catch(() => ({ results: [] as any[] })),
    db.prepare("SELECT id,parent_id,node_type,name,sort_order,extra_json FROM catalog_nodes ORDER BY parent_id,sort_order,id").all(),
    db.prepare("SELECT id,parent_id,domain_catalog_id,name,COALESCE(status,'published') AS status FROM knowledge_points ORDER BY domain_catalog_id,sort_order,id").all()
      .catch(() => db.prepare("SELECT id,parent_id,NULL AS domain_catalog_id,name,'published' AS status FROM knowledge_points ORDER BY sort_order,id").all()),
    db.prepare("SELECT DISTINCT qtype FROM questions WHERE deleted_at IS NULL ORDER BY qtype").all(),
    db.prepare("SELECT id,name,COALESCE(status,'published') AS status FROM tags ORDER BY name").all()
      .catch(() => db.prepare("SELECT id,name,'published' AS status FROM tags ORDER BY name").all()),
    db.prepare(`SELECT
           (SELECT COUNT(*) FROM questions WHERE status='published' AND deleted_at IS NULL) AS questions,
           (SELECT COUNT(*) FROM papers) AS papers,
           (SELECT COUNT(*) FROM basket_items) AS basket,
           (SELECT COUNT(*) FROM materials) AS materials,
           (SELECT COUNT(*) FROM question_groups WHERE status='published' AND deleted_at IS NULL) AS groups,
           (SELECT COUNT(*) FROM question_group_items gi JOIN question_groups g ON g.id=gi.group_id
              JOIN questions q ON q.id=gi.question_id
              WHERE g.status='published' AND g.deleted_at IS NULL AND q.status='published' AND q.deleted_at IS NULL) AS group_children`)
      .first<any>().catch(() => null),
    db.prepare("SELECT catalog_node_id AS node, COUNT(*) AS n FROM questions WHERE status='published' AND deleted_at IS NULL AND catalog_node_id IS NOT NULL GROUP BY catalog_node_id").all()
      .catch(() => ({ results: [] as any[] })),
    db.prepare(`SELECT qc.catalog_node_id AS node, COUNT(DISTINCT qc.question_id) AS n FROM question_catalogs qc
      JOIN questions q ON q.id=qc.question_id WHERE q.status='published' AND q.deleted_at IS NULL GROUP BY qc.catalog_node_id`).all()
      .catch(() => ({ results: [] as any[] })),
    db.prepare("SELECT section_id AS k, COUNT(*) AS n FROM questions WHERE status='published' AND deleted_at IS NULL AND section_id IS NOT NULL GROUP BY section_id").all()
      .catch(() => ({ results: [] as any[] })),
    db.prepare(`SELECT qk.knowledge_id AS k, COUNT(*) AS n FROM question_knowledge qk JOIN questions q ON q.id=qk.question_id
      WHERE q.status='published' AND q.deleted_at IS NULL GROUP BY qk.knowledge_id`).all()
      .catch(() => ({ results: [] as any[] })),
    db.prepare(`SELECT qt.tag_id AS k, COUNT(*) AS n FROM question_tags qt JOIN questions q ON q.id=qt.question_id
      WHERE q.status='published' AND q.deleted_at IS NULL GROUP BY qt.tag_id`).all()
      .catch(() => ({ results: [] as any[] })),
  ]);
  const catalogRows = catalog.results as any[];
  const byId = new Map(catalogRows.map((n) => [n.id, n]));
  // 子树题量：直挂计数沿父链上卷（近似去重口径与旧版一致到节点层级）
  const direct = new Map<number, number>();
  for (const r of [...(qCat.results as any[]), ...(qcCat.results as any[])])
    direct.set(r.node, (direct.get(r.node) || 0) + r.n);
  for (const n of catalogRows) {
    let cur: any = n; const add = direct.get(n.id) || 0;
    while (cur) { cur.question_count = (cur.question_count || 0) + add; cur = cur.parent_id != null ? byId.get(cur.parent_id) : undefined; }
  }
  const cnt = (rows: any[]) => new Map(rows.map((r) => [r.k, r.n]));
  const secMap = cnt(secCnt.results as any[]), kpMap = cnt(kpCnt.results as any[]), tagMap = cnt(tagCnt.results as any[]);
  const labelOf = (id: number) => {
    const parts: string[] = [];
    let cur = byId.get(id);
    while (cur) { parts.unshift(cur.name); cur = cur.parent_id != null ? byId.get(cur.parent_id) : undefined; }
    return parts.join(" ");
  };
  const domains = catalogRows.filter((n) => n.node_type === "volume")
    .map((n) => ({ id: n.id, label: labelOf(n.id), question_count: n.question_count ?? 0 }));
  const knowledge = (kp.results as any[]).map((k) => ({
    ...k, question_count: kpMap.get(k.id) || 0,
    domain_label: k.domain_catalog_id ? labelOf(k.domain_catalog_id) : "",
  }));
  const tagRows = (tags.results as any[]).map((t) => ({ name: t.name, status: t.status, question_count: tagMap.get(t.id) || 0 }));
  const body = {
    env: c.env.ENV_NAME || "prod",
    catalog: catalogRows,
    domains,
    knowledge,
    sections: (sections.results as any[]).map((x) => ({ ...x, question_count: secMap.get(x.id) || 0 })),
    qtypes: [...new Set([...(qtypes.results as any[]).map((r) => r.qtype), ...((stats?.groups || 0) > 0 ? ["composite"] : [])])],
    tags: tagRows.filter((r) => (r.status || "published") !== "draft").map((r) => r.name),
    tag_counts: tagRows,
    stats: stats ? { ...stats, units: (stats.questions || 0) - (stats.group_children || 0) + (stats.groups || 0) }
      : { questions: 0, papers: 0, basket: 0, materials: 0, groups: 0, group_children: 0, units: 0 },
  };
  metaCache = { at: Date.now(), body };
  return c.json(body);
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
    // 子树只算一次（json_each 传参），禁止在逐行 EXISTS 里重复递归扫目录（行读额度）
    const sub = (await db.prepare(
      "WITH RECURSIVE sub(id) AS (SELECT ? UNION ALL SELECT n.id FROM catalog_nodes n JOIN sub ON n.parent_id=sub.id) SELECT id FROM sub",
    ).bind(+p.get("catalog")!).all()).results as any[];
    const subJson = JSON.stringify(sub.map((x) => x.id));
    where.push(
      `(q.catalog_node_id IN (SELECT value FROM json_each(?))
        OR EXISTS(SELECT 1 FROM question_catalogs qc WHERE qc.question_id=q.id AND qc.catalog_node_id IN (SELECT value FROM json_each(?)))
        ${grouped ? `OR EXISTS(SELECT 1 FROM question_group_items gi JOIN question_groups g ON g.id=gi.group_id
          WHERE gi.question_id=q.id AND g.deleted_at IS NULL AND g.catalog_node_id IN (SELECT value FROM json_each(?)))` : ""})`,
    );
    bind.push(subJson, subJson, ...(grouped ? [subJson] : []));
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
    // 有筛选时只载入命中小题所属的组，不全量载入所有复合题
    const hitGroupIds = hasFilter ? [...new Set(matched.map((q: any) => q.group_id).filter(Boolean))] : undefined;
    const all = hasFilter && !hitGroupIds!.length ? [] : await loadGroups(db, { manage, ids: hitGroupIds });
    groups = hasFilter
      ? all.filter((g) => g.children.some((q: any) => matchedIds.includes(q.id)))
      : all;
    for (const g of groups) {
      g.matched_child_ids = hasFilter ? g.children.filter((q: any) => matchedIds.includes(q.id)).map((q: any) => q.id) : g.child_ids;
      g.matched_count = g.matched_child_ids.length;
    }
  }
  // 查看原文：每题/每组标注 has_source（按导入批次关联 source_files，json_each 批量查）
  await annotateHasSource(db, matched, groups);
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
  await annotateHasSource(c.env.DB, [full]);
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
