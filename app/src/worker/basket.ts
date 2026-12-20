import type { Context } from "hono";
import type { AppEnv, Env } from "./types";
import { now } from "./types";
import { hasGroups, loadGroups } from "./groups";

type Ctx = Context<AppEnv>;

/** GET /api/basket：条目区分 single/group，同一小题不会重复出现。 */
export async function getBasket(c: Ctx) {
  const db = c.env.DB;
  const grouped = await hasGroups(db);
  const rows = (await db.prepare(
    grouped
      ? `SELECT b.id,b.question_id,b.group_id,b.sort_order,b.score,b.section_title,
           q.code AS q_code,g.code AS g_code,g.title AS g_title
         FROM basket_items b LEFT JOIN questions q ON q.id=b.question_id
         LEFT JOIN question_groups g ON g.id=b.group_id ORDER BY b.sort_order`
      : `SELECT b.id,b.question_id,NULL AS group_id,b.sort_order,b.score,b.section_title,q.code AS q_code,NULL AS g_code,NULL AS g_title
         FROM basket_items b LEFT JOIN questions q ON q.id=b.question_id ORDER BY b.sort_order`,
  ).all()).results as any[];
  const groupIds = rows.map((r) => r.group_id).filter(Boolean);
  const groups = groupIds.length ? await loadGroups(db, { ids: groupIds }) : [];
  const byGroup = new Map(groups.map((g) => [g.id, g]));
  // 单小题所属复合题标注
  const qids = rows.map((r) => r.question_id).filter(Boolean);
  let membership: Record<number, any> = {};
  if (grouped && qids.length) {
    const mr = (await db.prepare(
      `SELECT gi.question_id,gi.group_id,g.code AS group_code,g.title AS group_title
       FROM question_group_items gi JOIN question_groups g ON g.id=gi.group_id AND g.deleted_at IS NULL
       WHERE gi.question_id IN (SELECT value FROM json_each(?))`,
    ).bind(JSON.stringify(qids)).all()).results as any[];
    membership = Object.fromEntries(mr.map((x) => [x.question_id, x]));
  }
  const items = rows.map((r) => r.group_id
    ? {
        kind: "group", group_id: r.group_id, question_id: null,
        code: r.g_code || byGroup.get(r.group_id)?.code || "",
        title: r.g_title || byGroup.get(r.group_id)?.title || "",
        child_ids: byGroup.get(r.group_id)?.child_ids || [],
        child_count: byGroup.get(r.group_id)?.child_count || 0,
        score: r.score, section: r.section_title || "阅读题", sort_order: r.sort_order,
      }
    : {
        kind: "single", question_id: r.question_id, group_id: null,
        code: r.q_code || "", title: "",
        parent_group_id: membership[r.question_id]?.group_id ?? null,
        parent_group_code: membership[r.question_id]?.group_code ?? null,
        parent_group_title: membership[r.question_id]?.group_title ?? null,
        child_ids: [r.question_id], child_count: 1,
        score: r.score, section: r.section_title || "题目", sort_order: r.sort_order,
      });
  return c.json({ items });
}

/** POST /api/basket {items:[{kind,question_id?,group_id?,score,section}]} 全量替换。
 *  防重复：整组条目覆盖其全部小题，同组单小题条目自动合并掉。 */
export async function setBasket(c: Ctx) {
  const db = c.env.DB;
  const { items = [] } = (await c.req.json().catch(() => ({ items: [] }))) as any;
  const grouped = await hasGroups(db);
  const groupIds = [...new Set((items as any[]).filter((i) => i.kind === "group" || i.group_id).map((i) => +i.group_id).filter(Boolean))];
  const groups = grouped && groupIds.length ? await loadGroups(db, { ids: groupIds }) : [];
  const covered = new Set(groups.flatMap((g) => g.child_ids));
  const seenQ = new Set<number>();
  const seenG = new Set<number>();
  const clean: any[] = [];
  for (const it of items as any[]) {
    if ((it.kind === "group" || it.group_id) && grouped) {
      const gid = +it.group_id;
      const g = groups.find((x) => x.id === gid);
      if (!g || seenG.has(gid)) continue;
      seenG.add(gid);
      clean.push({ kind: "group", group_id: gid, question_id: null, score: it.score ?? g.total_score, section: it.section || "阅读题" });
    } else {
      const qid = +it.question_id;
      if (!qid || seenQ.has(qid) || covered.has(qid)) continue;
      seenQ.add(qid);
      clean.push({ kind: "single", question_id: qid, group_id: null, score: it.score ?? 5, section: it.section || "题目" });
    }
  }
  const stmts = [db.prepare("DELETE FROM basket_items")];
  clean.forEach((it, i) => stmts.push(grouped
    ? db.prepare("INSERT INTO basket_items(question_id,group_id,sort_order,score,section_title,added_at) VALUES(?,?,?,?,?,?)")
        .bind(it.question_id, it.group_id, i, it.score, it.section, now())
    : db.prepare("INSERT INTO basket_items(question_id,sort_order,score,section_title,added_at) VALUES(?,?,?,?,?)")
        .bind(it.question_id, i, it.score, it.section, now())));
  await db.batch(stmts);
  return getBasket(c);
}
