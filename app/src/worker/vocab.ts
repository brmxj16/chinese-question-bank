// 有界词典：知识点（按域受控）与标签（全局受控）的新增入口。
// 域 = 学科+年级+学期，即 catalog_nodes 的册别（volume）节点；
// knowledge_points.domain_catalog_id 指向册别节点，(域,名称) 唯一，域间完全独立。
// 标签保持全局词表：标签多为跨册复用的标记（如「易错」「期末重点」），分域反而碎片化；
// 但同样受控——同名复用、近似词提示，避免无限扩张。
import type { Context } from "hono";
import type { AppEnv, Env } from "./types";
import { actorOf, now } from "./types";

type Ctx = Context<AppEnv>;

/**
 * 发布题目时同步发布关联的待发布知识点/标签（站长 2026-12-18 定）：
 * Muse 录题新建词先标 draft，题目发布（单题/批量/组级联）时关联 draft 词转 published。
 * tags.status 列迁移 004 前不存在时静默跳过标签部分。
 */
export async function publishVocabForQuestions(db: D1Database, questionIds: number[], groupIds: number[] = []) {
  const qids = [...new Set(questionIds.filter(Boolean))];
  const gids = [...new Set(groupIds.filter(Boolean))];
  if (!qids.length && !gids.length) return { knowledge: 0, tags: 0 };
  let knowledge = 0, tags = 0;
  if (qids.length) {
    const r = await db.prepare(
      `UPDATE knowledge_points SET status='published',updated_at=? WHERE status='draft'
       AND id IN (SELECT knowledge_id FROM question_knowledge WHERE question_id IN (SELECT value FROM json_each(?)))`,
    ).bind(now(), JSON.stringify(qids)).run().catch(() => null);
    knowledge += r?.meta?.changes ?? 0;
    const r2 = await db.prepare(
      `UPDATE tags SET status='published' WHERE status='draft'
       AND id IN (SELECT tag_id FROM question_tags WHERE question_id IN (SELECT value FROM json_each(?)))`,
    ).bind(JSON.stringify(qids)).run().catch(() => null);
    tags += r2?.meta?.changes ?? 0;
  }
  if (gids.length) {
    const r = await db.prepare(
      `UPDATE tags SET status='published' WHERE status='draft'
       AND id IN (SELECT tag_id FROM question_group_tags WHERE group_id IN (SELECT value FROM json_each(?)))`,
    ).bind(JSON.stringify(gids)).run().catch(() => null);
    tags += r?.meta?.changes ?? 0;
  }
  return { knowledge, tags };
}

/** 归一化词面：去空白/标点、全角转半角、转小写，用于查重比对。 */
export function normalizeTerm(s: string): string {
  return s
    .replace(/[！-～]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[\s\p{P}]/gu, "")
    .toLowerCase();
}

/** 近似词判定：归一化后相等、互为包含（短词≥2字），或编辑距离≤1（长词）。 */
export function similarTerms(a: string, b: string): boolean {
  const x = normalizeTerm(a), y = normalizeTerm(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  if (short.length >= 2 && long.includes(short)) return true;
  if (Math.abs(x.length - y.length) <= 1 && x.length >= 3) {
    let diff = 0;
    const n = Math.max(x.length, y.length);
    for (let i = 0; i < n; i++) if (x[i] !== y[i]) diff++;
    if (diff <= 1) return true;
  }
  return false;
}

/** 由目录节点向上找所属域（册别 volume 节点 id）；节点在册别之上或不存在时返回 null。 */
export async function domainOfCatalog(db: D1Database, catalogNodeId: number | null): Promise<number | null> {
  if (!catalogNodeId) return null;
  const row = await db
    .prepare(
      `WITH RECURSIVE anc(id,parent_id,node_type) AS (
         SELECT id,parent_id,node_type FROM catalog_nodes WHERE id=?
         UNION ALL SELECT n.id,n.parent_id,n.node_type FROM catalog_nodes n JOIN anc ON n.id=anc.parent_id)
       SELECT id FROM anc WHERE node_type='volume' LIMIT 1`,
    )
    .bind(catalogNodeId)
    .first<any>()
    .catch(() => null);
  return row?.id ?? null;
}

/** 域的显示名：学科 年级 册别（如「语文 六年级 上册」）。 */
export async function domainLabel(db: D1Database, domainId: number): Promise<string> {
  const rows = (
    await db
      .prepare(
        `WITH RECURSIVE anc(id,parent_id,name,depth) AS (
           SELECT id,parent_id,name,0 FROM catalog_nodes WHERE id=?
           UNION ALL SELECT n.id,n.parent_id,n.name,anc.depth+1 FROM catalog_nodes n JOIN anc ON n.id=anc.parent_id)
         SELECT name FROM anc ORDER BY depth DESC`,
      )
      .bind(domainId)
      .all()
      .catch(() => ({ results: [] }))
  ).results as any[];
  return rows.map((r) => r.name).join(" ");
}

/**
 * POST /api/knowledge 新增知识点（有界词典入口）
 * body: { name, domain_catalog_id, parent_id?, description?, force? }
 * 同域同名 → 409 返回已有词（应复用）；同域近似词 → 409 返回候选，force=1 才新建。
 */
export async function createKnowledge(c: Ctx) {
  const body = (await c.req.json().catch(() => ({}))) as any;
  const name = String(body.name ?? "").trim();
  const domainId = body.domain_catalog_id ? +body.domain_catalog_id : null;
  if (!name) return c.json({ error: "知识点名称不能为空" }, 400);
  if (!domainId) return c.json({ error: "知识点必须归属一个域（学科+年级+学期），请先选教材册" }, 400);
  const db = c.env.DB;
  const vol = await db
    .prepare("SELECT id FROM catalog_nodes WHERE id=? AND node_type='volume'")
    .bind(domainId)
    .first<any>()
    .catch(() => null);
  if (!vol) return c.json({ error: "域不存在（须为册别节点）" }, 400);
  const existing = (
    await db.prepare("SELECT id,parent_id,name,COALESCE(status,'published') AS status FROM knowledge_points WHERE domain_catalog_id=?").bind(domainId).all()
  ).results as any[];
  const exact = existing.find((k) => normalizeTerm(k.name) === normalizeTerm(name));
  if (exact) {
    return c.json(
      { error: `本域已有知识点「${exact.name}」，请直接复用，不要重复建词`, existing: exact, code: "duplicate" },
      409,
    );
  }
  const similar = existing.filter((k) => similarTerms(k.name, name));
  if (similar.length && !body.force) {
    return c.json(
      {
        error: `本域已有近似知识点：${similar.map((k) => `「${k.name}」`).join("、")}。优先复用；确需新建请确认后重试`,
        similar,
        code: "similar",
      },
      409,
    );
  }
  let parentId: number | null = body.parent_id ? +body.parent_id : null;
  if (parentId && !existing.some((k) => k.id === parentId)) parentId = null; // 父级必须同域
  const row = await db
    .prepare(
      `INSERT INTO knowledge_points(parent_id,domain_catalog_id,name,description,sort_order,status,created_at,updated_at,created_by)
       VALUES(?,?,?,?,0,'draft',?,?,?) RETURNING id`,
    )
    .bind(parentId, domainId, name, String(body.description ?? ""), now(), now(), actorOf(c.get("auth")))
    .first<any>();
  await db
    .prepare("INSERT INTO audit_log(entity_type,entity_id,action,detail_json,actor,created_at) VALUES('knowledge_point',?,'create',?,?,?)")
    .bind(row.id, JSON.stringify({ name, domain_catalog_id: domainId }), actorOf(c.get("auth")), now())
    .run()
    .catch(() => {});
  return c.json({ knowledge: { id: row.id, name, domain_catalog_id: domainId, parent_id: parentId, status: 'draft' } }, 201);
}

/**
 * POST /api/tags 新增标签（全局受控词表）
 * 同名 → 200 返回已有（复用）；近似 → 409 候选，force=1 才新建。
 */
export async function createTag(c: Ctx) {
  const body = (await c.req.json().catch(() => ({}))) as any;
  const name = String(body.name ?? "").trim();
  if (!name) return c.json({ error: "标签名称不能为空" }, 400);
  const db = c.env.DB;
  const existing = (await db.prepare("SELECT id,name,COALESCE(status,'published') AS status FROM tags").all().catch(() => db.prepare("SELECT id,name FROM tags").all())).results as any[];
  const exact = existing.find((t) => normalizeTerm(t.name) === normalizeTerm(name));
  if (exact) return c.json({ tag: exact, reused: true });
  const similar = existing.filter((t) => similarTerms(t.name, name));
  if (similar.length && !body.force) {
    return c.json(
      {
        error: `已有近似标签：${similar.map((t) => `「${t.name}」`).join("、")}。优先复用；确需新建请确认后重试`,
        similar,
        code: "similar",
      },
      409,
    );
  }
  // 新建标签先标 draft（未发布），随关联题目发布同步转 published（站长 2026-12-18 定）
  const row = await db
    .prepare("INSERT INTO tags(name,status,created_at) VALUES(?,'draft',?) RETURNING id")
    .bind(name, now())
    .first<any>()
    .catch(async () => db.prepare("INSERT INTO tags(name,created_at) VALUES(?,?) RETURNING id")
      .bind(name, now()).first<any>()
      .catch(async () => db.prepare("INSERT INTO tags(name) VALUES(?) RETURNING id").bind(name).first<any>()));
  return c.json({ tag: { id: row.id, name, status: 'draft' }, reused: false }, 201);
}
