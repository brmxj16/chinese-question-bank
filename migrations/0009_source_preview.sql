-- 009: 原文 PDF 预览版（站长 2026-12-20 定）
-- DOCX 等浏览器不可渲染的原文配 PDF 预览版，查看原文默认出预览 inline 打开，
-- ?download=1 出原文件。preview_r2_key 存 R2 对象键，preview_mime_type 一般 application/pdf。
-- 回滚：ALTER TABLE source_files DROP COLUMN preview_r2_key; DROP COLUMN preview_mime_type（R2 预览对象手动清理）。
ALTER TABLE source_files ADD COLUMN preview_r2_key TEXT;
ALTER TABLE source_files ADD COLUMN preview_mime_type TEXT;
INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES (9, datetime('now'));
