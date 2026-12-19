import { DIFF } from "./types";

/** 给题目行补选项、知识点、材料、难度标签。publishedVocabOnly 时（浏览/组卷）不暴露待发布知识点/标签。 */
export async function questionsWithOptions(db: D1Database, rows: any[], options: { publishedVocabOnly?: boolean } = {}) {
  if (!rows.length) return rows;
  const ids = rows.map((r) => r.id);
  const ph = ids.map(() => "?").join(",");
  const opts = (
    await db
      .prepare(`SELECT * FROM question_options WHERE question_id IN (${ph}) ORDER BY question_id, sort_order`)
      .bind(...ids)
      .all()
  ).results as any[];
  const kps = (
    await db
      .prepare(
        `SELECT qk.question_id, qk.knowledge_id, kp.name, COALESCE(kp.status,'published') AS status FROM question_knowledge qk JOIN knowledge_points kp ON kp.id=qk.knowledge_id WHERE qk.question_id IN (${ph}) ${options.publishedVocabOnly ? "AND COALESCE(kp.status,'published')<>'draft'" : ""}`,
      )
      .bind(...ids)
      .all()
  ).results as any[];
  const tagRows = (
    await db
      .prepare(
        `SELECT qt.question_id, t.name, COALESCE(t.status,'published') AS status FROM question_tags qt JOIN tags t ON t.id=qt.tag_id WHERE qt.question_id IN (${ph}) ${options.publishedVocabOnly ? "AND COALESCE(t.status,'published')<>'draft'" : ""} ORDER BY t.name`,
      )
      .bind(...ids)
      .all()
      .catch(async () => db.prepare(
        `SELECT qt.question_id, t.name FROM question_tags qt JOIN tags t ON t.id=qt.tag_id WHERE qt.question_id IN (${ph}) ORDER BY t.name`,
      ).bind(...ids).all().catch(() => ({ results: [] })))
  ).results as any[];
  const mats = [...new Set(rows.map((r) => r.material_id).filter(Boolean))];
  let materials: Record<number, any> = {};
  if (mats.length) {
    const mr = (
      await db
        .prepare(`SELECT id,title,body_html,body_text FROM materials WHERE id IN (${mats.map(() => "?").join(",")})`)
        .bind(...mats)
        .all()
    ).results as any[];
    materials = Object.fromEntries(mr.map((m) => [m.id, m]));
  }
  // 小题所属复合题（独立题身份不变，仅标注归属）
  let membership: Record<number, any> = {};
  try {
    const gr = (await db.prepare(
      `SELECT gi.question_id,gi.group_id,gi.sub_label,gi.sort_order,g.code AS group_code,g.title AS group_title
       FROM question_group_items gi JOIN question_groups g ON g.id=gi.group_id AND g.deleted_at IS NULL
       WHERE gi.question_id IN (${ph})`).bind(...ids).all()).results as any[];
    membership = Object.fromEntries(gr.map((x) => [x.question_id, x]));
  } catch { /* 迁移 003 前无复合题表 */ }
  for (const r of rows) {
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
  }
  return rows;
}
