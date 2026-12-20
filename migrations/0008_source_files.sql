-- 008: 原文文件（查看原文，站长 2026-12-20 定）
-- 录题原卷（PDF/DOCX 等）存 R2，source_files 只存元数据并关联导入批次；
-- 题目经 extra_json.import_batch_id 定位原文。默认登录后查看；
-- public_token 非空时可免登录经 /public/source/<token> 查看，可撤销（置空）。
-- 回滚：DROP TABLE source_files（R2 对象 source-files/ 前缀手动清理）。
CREATE TABLE IF NOT EXISTS source_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id INTEGER,
  r2_key TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  size_bytes INTEGER NOT NULL DEFAULT 0,
  sha256 TEXT,
  public_token TEXT UNIQUE,
  created_at TEXT NOT NULL,
  created_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_source_files_batch ON source_files(batch_id);
INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES (8, datetime('now'));
