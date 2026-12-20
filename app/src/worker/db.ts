import { DIFF } from "./types";

/** D1 单语句变量上限 100，IN 查询按 90 分片。 */
export async function queryIn(db: D1Database, sql: string, ids: number[]): Promise<any[]> {
  const out: any[] = [];
  for (let i = 0; i < ids.length; i += 90) {
    const part = ids.slice(i, i + 90);
    const r = await db.prepare(sql.replace("{ph}", part.map(() => "?").join(","))).bind(...part).all();
    out.push(...(r.results as any[]));
  }
  return out;
}

/** 给题目行补选项、知识点、材料、难度标签。publishedVocabOnly 时（浏览/组卷）不暴露待发布知识点/标签。 */
export async function questionsWithOptions(db: D1Database, rows: any[], options: { publishedVocabOnly?: boolean } = {}) {
  if (!rows.length) return rows;
  const ids = rows.map((r) => r.id);
  const opts = await queryIn(db, "SELECT * FROM question_options WHERE question_id IN ({ph}) ORDER BY question_id, sort_order", ids);
  const kps = await queryIn(db,
    `SELECT qk.question_id, qk.knowledge_id, kp.name, COALESCE(kp.status,'published') AS status FROM question_knowledge qk JOIN knowledge_points kp ON kp.id=qk.knowledge_id WHERE qk.question_id IN ({ph}) ${options.publishedVocabOnly ? "AND COALESCE(kp.status,'published')<>'draft'" : ""}`, ids);
  const tagRows = await queryIn(db,
    `SELECT qt.question_id, t.name, COALESCE(t.status,'published') AS status FROM question_tags qt JOIN tags t ON t.id=qt.tag_id WHERE qt.question_id IN ({ph}) ${options.publishedVocabOnly ? "AND COALESCE(t.status,'published')<>'draft'" : ""} ORDER BY t.name`, ids)
    .catch(() => queryIn(db, "SELECT qt.question_id, t.name FROM question_tags qt JOIN tags t ON t.id=qt.tag_id WHERE qt.question_id IN ({ph}) ORDER BY t.name", ids).catch(() => []));
  const mats = [...new Set(rows.map((r) => r.material_id).filter(Boolean))];
  let materials: Record<number, any> = {};
  if (mats.length) {
    const mr = await queryIn(db, "SELECT id,title,body_html,body_text FROM materials WHERE id IN ({ph})", mats);
    materials = Object.fromEntries(mr.map((m) => [m.id, m]));
  }
  // 小题所属复合题（独立题身份不变，仅标注归属）
  let membership: Record<number, any> = {};
  try {
    const gr = await queryIn(db,
      `SELECT gi.question_id,gi.group_id,gi.sub_label,gi.sort_order,g.code AS group_code,g.title AS group_title
       FROM question_group_items gi JOIN question_groups g ON g.id=gi.group_id AND g.deleted_at IS NULL
       WHERE gi.question_id IN ({ph})`, ids);
    membership = Object.fromEntries(gr.map((x) => [x.question_id, x]));
  } catch { /* 迁移 003 前无复合题表 */ }
  let sectionNames: Record<number, string> = {};
  try {
    const sr = (await db.prepare("SELECT id,name FROM sections").all()).results as any[];
    sectionNames = Object.fromEntries(sr.map((x) => [x.id, x.name]));
  } catch { /* 迁移 006 前 */ }
  // 图片附件（题目/材料）：卡片与试卷预览直接渲染 /api/attachments/:id
  let attRows: any[] = [];
  try {
    const qAtt = await queryIn(db,
      "SELECT id,owner_type,owner_id,file_name,mime_type,sort_order FROM attachments WHERE owner_type='question' AND owner_id IN ({ph}) ORDER BY sort_order,id", ids);
    const mAtt = mats.length ? await queryIn(db,
      "SELECT id,owner_type,owner_id,file_name,mime_type,sort_order FROM attachments WHERE owner_type='material' AND owner_id IN ({ph}) ORDER BY sort_order,id", mats) : [];
    attRows = [...qAtt, ...mAtt];
  } catch { /* 无附件表兜底 */ }
  // 使用记录单遍聚合（禁止逐行相关子查询，行读随题量放大）
  let usageMap: Record<number, any> = {};
  try {
    const ur = await queryIn(db,
      "SELECT question_id, COUNT(*) AS used_count, MAX(used_at) AS last_used FROM usage_records WHERE question_id IN ({ph}) GROUP BY question_id", ids);
    usageMap = Object.fromEntries(ur.map((u) => [u.question_id, u]));
  } catch { /* 无使用记录表兜底 */ }
  for (const m of Object.values(materials) as any[])
    m.attachments = attRows.filter((a) => a.owner_type === "material" && a.owner_id === m.id);
  for (const r of rows) {
    r.attachments = attRows.filter((a) => a.owner_type === "question" && a.owner_id === r.id);
    r.section = r.section_id ? sectionNames[r.section_id] || null : null;
    const m = membership[r.id];
    r.group_id = m?.group_id ?? null;
    r.group_code = m?.group_code ?? null;
    r.group_title = m?.group_title ?? null;
    r.sub_label = m?.sub_label ?? null;
    r.options = opts.filter((o) => o.question_id === r.id);
    r.knowledge = kps.filter((k) => k.question_id === r.id).map((k) => k.name);
    r.knowledge_ids = kps.filter((k) => k.question_id === r.id).map((k) => k.knowledge_id);
    r.tags = tagRows.filter((t) => t.question_id === r.id).map((t) => t.name);
    r.material = r.material_id ? materials[r.material_id] || null : null;
    r.difficulty_label = DIFF[r.difficulty] || "";
    r.used_count = usageMap[r.id]?.used_count || 0;
    r.last_used = usageMap[r.id]?.last_used || null;
  }
  return rows;
}
