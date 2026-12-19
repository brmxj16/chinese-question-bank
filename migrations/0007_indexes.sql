-- 007: 关联表索引，避免 EXISTS 逐行全表扫（D1 行读额度，2026-12-19 审计）
CREATE INDEX IF NOT EXISTS idx_qk_q ON question_knowledge(question_id);
CREATE INDEX IF NOT EXISTS idx_qk_k ON question_knowledge(knowledge_id);
CREATE INDEX IF NOT EXISTS idx_qt_q ON question_tags(question_id);
CREATE INDEX IF NOT EXISTS idx_qt_t ON question_tags(tag_id);
CREATE INDEX IF NOT EXISTS idx_qcat_q ON question_catalogs(question_id);
CREATE INDEX IF NOT EXISTS idx_qcat_c ON question_catalogs(catalog_node_id);
CREATE INDEX IF NOT EXISTS idx_qgi_q ON question_group_items(question_id);
CREATE INDEX IF NOT EXISTS idx_qgt_g ON question_group_tags(group_id);
CREATE INDEX IF NOT EXISTS idx_q_deleted_status ON questions(deleted_at, status);
INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES (7, datetime('now'));
