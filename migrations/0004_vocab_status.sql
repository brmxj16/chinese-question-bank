-- 0004 知识点/标签发布状态
-- 录题新建的知识点/标签先标 draft（未发布），发布题目时同步转 published；
-- 存量词默认 published。knowledge_points 已有 status 列（旧值 active），统一改为 published；
-- tags 新增 status 列。回滚：status 列保留不用即可，无数据破坏。
UPDATE knowledge_points SET status='published' WHERE status IS NULL OR status<>'draft';
ALTER TABLE tags ADD COLUMN status TEXT NOT NULL DEFAULT 'published';
INSERT OR IGNORE INTO schema_migrations(version,applied_at,description) VALUES (4, datetime('now'), 'knowledge_points/tags status draft/published');
