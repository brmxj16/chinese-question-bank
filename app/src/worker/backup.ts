import type { Context } from "hono";
import type { AppEnv, Env } from "./types";
import { now } from "./types";

type Ctx = Context<AppEnv>;

const TABLES = [
  "catalog_nodes",
  "knowledge_points",
  "materials",
  "question_groups",
  "question_group_items",
  "question_group_tags",
  "questions",
  "question_options",
  "question_knowledge",
  "question_catalogs",
  "tags",
  "question_tags",
  "attachments",
  "papers",
  "paper_sections",
  "paper_items",
  "basket_items",
  "usage_records",
  "code_sequences",
  "schema_migrations",
  "audit_log",
  "classes",
  "import_batches",
  "question_revisions",
  "meta",
  "sections",
  // 原文文件元数据（迁移 008）：只存元数据行，R2 对象本身不进快照；
  // public_token 不进快照（见下方剥离），恢复后公开链接需重新生成。
  "source_files",
];

/** POST /api/backup 全量快照写 R2 backups/question-bank-YYYY-MM-DD.json */
export async function createBackup(c: Ctx) {
  // schema_version 7：新增 source_files 原文元数据（R2 对象不进快照、public_token 剥离）；
  // v6 新增 sections 板块表；api_keys 表，但快照不导出 key（哈希也不进快照，防泄露；恢复后需重建 key）
  const snapshot: Record<string, any> = {
    schema_version: 7, exported_at: now(), env: c.env.ENV_NAME || "prod", api_keys_excluded: true,
    source_files_metadata_only: true, // 原文 R2 对象不进快照，恢复需另行同步 R2 source-files/ 前缀
  };
  for (const t of TABLES) {
    try {
      snapshot[t] = (await c.env.DB.prepare(`SELECT * FROM ${t}`).all()).results;
    } catch {
      snapshot[t] = [];
    }
  }
  // 公开链接 token 等同免登录凭证，不进快照
  snapshot.source_files = (snapshot.source_files || []).map(({ public_token, ...rest }: any) => rest);
  // 与旧快照格式兼容的别名
  snapshot.catalog = snapshot.catalog_nodes;
  snapshot.selection = snapshot.basket_items;
  const key = `backups/question-bank-${new Date().toISOString().slice(0, 10)}.json`;
  await c.env.BUCKET.put(key, JSON.stringify(snapshot), {
    httpMetadata: { contentType: "application/json; charset=utf-8" },
  });
  await c.env.DB.prepare(
    "INSERT INTO meta(key,value) VALUES('last_backup_at',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
  )
    .bind(snapshot.exported_at)
    .run()
    .catch(() => {});
  return c.json({ ok: true, key, schema_version: 7, questions: snapshot.questions.length, groups: snapshot.question_groups.length, papers: snapshot.papers.length });
}

/** GET /api/backup 最近备份状态 */
export async function backupStatus(c: Ctx) {
  const row = await c.env.DB.prepare("SELECT value FROM meta WHERE key='last_backup_at'").first<any>().catch(() => null);
  const list = await c.env.BUCKET.list({ prefix: "backups/" });
  return c.json({
    last_backup_at: row?.value || null,
    snapshots: list.objects.map((o) => ({ key: o.key, size: o.size, uploaded: o.uploaded })),
  });
}
