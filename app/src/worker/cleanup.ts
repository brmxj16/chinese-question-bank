// 回收站月清理（2026-12-18 定）：软删除可恢复，Worker cron 每月 1 次
// 硬删 deleted_at 超过 7 天的题目/复合题及关联行；audit_log 保留，
// paper_items 快照保留（仅把 question_id/group_id 置空断链），编号永不复用。
import type { Env } from "./types";
import { now } from "./types";

const DAY = 24 * 60 * 60 * 1000;

export async function purgeDeleted(db: D1Database, at: Date = new Date(), bucket?: R2Bucket) {
  const cutoff = new Date(at.getTime() - 7 * DAY).toISOString();
  // datetime() 归一化比较：deleted_at 可能为 ISO(T) 或 SQLite datetime(空格) 两种格式，
  // 直接字符串比较会在同日边界误判；严格 < cutoff 即删除满 7 天才清理。
  const groups = (await db.prepare(
    "SELECT id,code,material_id FROM question_groups WHERE deleted_at IS NOT NULL AND datetime(deleted_at)<datetime(?)",
  ).bind(cutoff).all().catch(() => ({ results: [] as any[] }))).results as any[];
  const gids = groups.map((g) => g.id);
  const questions = (await db.prepare(
    "SELECT id,code,material_id FROM questions WHERE deleted_at IS NOT NULL AND datetime(deleted_at)<datetime(?)",
  ).bind(cutoff).all()).results as any[];
  const qids = questions.map((q) => q.id);
  if (!qids.length && !gids.length) return { purged_questions: 0, purged_groups: 0, cutoff };

  // 附件 R2 对象与材料孤儿清理的候选（硬删后复查引用再删）
  let attachmentKeys: string[] = [];
  if (qids.length) {
    const ph = qids.map(() => "?").join(",");
    attachmentKeys = ((await db.prepare(`SELECT r2_key FROM attachments WHERE question_id IN (${ph})`)
      .bind(...qids).all().catch(() => ({ results: [] }))).results as any[]).map((r) => r.r2_key).filter(Boolean);
  }
  const materialIds = [...new Set([...questions, ...groups].map((x) => x.material_id).filter(Boolean))];
  // 存活复合题因小题被硬删需重新编号
  let affectedGroupIds: number[] = [];
  if (qids.length) {
    const ph = qids.map(() => "?").join(",");
    affectedGroupIds = ((await db.prepare(
      `SELECT DISTINCT i.group_id FROM question_group_items i JOIN question_groups g ON g.id=i.group_id
       WHERE i.question_id IN (${ph}) AND g.deleted_at IS NULL`,
    ).bind(...qids).all().catch(() => ({ results: [] }))).results as any[]).map((r) => r.group_id);
  }

  const stmts: D1PreparedStatement[] = [];
  const chunk = (ids: number[], fn: (ph: string, part: number[]) => D1PreparedStatement) => {
    for (let i = 0; i < ids.length; i += 100) {
      const part = ids.slice(i, i + 100);
      stmts.push(fn(part.map(() => "?").join(","), part));
    }
  };
  if (qids.length) {
    chunk(qids, (ph, part) => db.prepare(`UPDATE paper_items SET question_id=NULL WHERE question_id IN (${ph})`).bind(...part));
    chunk(qids, (ph, part) => db.prepare(`UPDATE usage_records SET question_id=NULL WHERE question_id IN (${ph})`).bind(...part));
    for (const t of ["question_options", "question_knowledge", "question_tags", "question_catalogs",
                     "question_revisions", "basket_items", "question_group_items", "attachments"]) {
      chunk(qids, (ph, part) => db.prepare(`DELETE FROM ${t} WHERE question_id IN (${ph})`).bind(...part));
    }
    chunk(qids, (ph, part) => db.prepare(`DELETE FROM questions WHERE id IN (${ph})`).bind(...part));
  }
  if (gids.length) {
    chunk(gids, (ph, part) => db.prepare(`UPDATE paper_items SET group_id=NULL WHERE group_id IN (${ph})`).bind(...part));
    chunk(gids, (ph, part) => db.prepare(`UPDATE usage_records SET group_id=NULL WHERE group_id IN (${ph})`).bind(...part));
    for (const t of ["question_group_items", "question_group_tags", "basket_items"]) {
      chunk(gids, (ph, part) => db.prepare(`DELETE FROM ${t} WHERE group_id IN (${ph})`).bind(...part));
    }
    chunk(gids, (ph, part) => db.prepare(`DELETE FROM question_groups WHERE id IN (${ph})`).bind(...part));
  }
  stmts.push(db.prepare(
    "INSERT INTO audit_log(entity_type,entity_id,action,detail_json,actor,created_at) VALUES('system',0,'purge_deleted',?,'cron',?)",
  ).bind(JSON.stringify({
    cutoff,
    question_codes: questions.map((q) => q.code),
    group_codes: groups.map((g) => g.code),
  }), now()));
  // 原子执行：任一语句失败整批回滚并抛错（cron 日志可见），不写假 audit、不半删。
  // 语句过多时分批（每批仍原子，失败即停，后续月份幂等续清）。
  for (let i = 0; i < stmts.length; i += 100) {
    await db.batch(stmts.slice(i, i + 100));
  }
  // 存活组小题重新编号
  for (const gid of affectedGroupIds) {
    const rest = (await db.prepare("SELECT question_id FROM question_group_items WHERE group_id=? ORDER BY sort_order")
      .bind(gid).all().catch(() => ({ results: [] }))).results as any[];
    if (rest.length) await db.batch(rest.map((x, i) =>
      db.prepare("UPDATE question_group_items SET sort_order=?,sub_label=? WHERE group_id=? AND question_id=?")
        .bind(i, `（${i + 1}）`, gid, x.question_id))).catch(() => {});
  }
  // 材料孤儿：仅删本次硬删引用过、且已无任何题目/组引用的材料
  if (materialIds.length) {
    const ph = materialIds.map(() => "?").join(",");
    await db.prepare(
      `DELETE FROM materials WHERE id IN (${ph})
       AND NOT EXISTS(SELECT 1 FROM questions WHERE material_id=materials.id)
       AND NOT EXISTS(SELECT 1 FROM question_groups WHERE material_id=materials.id)`,
    ).bind(...materialIds).run().catch(() => {});
  }
  // 附件 R2 对象（DB 行已删，对象删除失败仅日志，不回滚）
  if (bucket && attachmentKeys.length) {
    for (const key of attachmentKeys) await bucket.delete(key).catch(() => {});
  }
  return { purged_questions: qids.length, purged_groups: gids.length, cutoff };
}

/** Worker scheduled 入口：每月 1 日清理（wrangler triggers.crons 配置） */
export async function scheduledCleanup(env: Env) {
  const r = await purgeDeleted(env.DB, new Date(), env.BUCKET);
  console.log("purge_deleted", JSON.stringify(r));
  return r;
}
