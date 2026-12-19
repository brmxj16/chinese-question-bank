-- 0005 API Key 管理（2026-12-18 定）
-- 给 Muse / 外部工具留接口：拿 api_key 调 /api/* 选题、出卷、录题，
-- 不再靠网页登录 cookie，也不必直连 D1 绕过业务逻辑。
-- 安全口径：明文 key 只在创建时返回一次，库里只存 SHA-256 哈希与前缀；
-- scopes 分权（read / papers:write / questions:write / backup）；
-- key 管理接口本身只允许网页登录调用，api_key 不能给自己增发新 key；
-- 备份快照不导出 api_keys（哈希也不进快照），恢复后旧 key 自然失效需重建。
-- 回滚：DROP TABLE api_keys 即可，业务数据无影响（所有 key 立即失效）。
CREATE TABLE IF NOT EXISTS api_keys (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  scopes TEXT NOT NULL DEFAULT '["read"]',
  status TEXT NOT NULL DEFAULT 'active',
  expires_at TEXT,
  last_used_at TEXT,
  created_at TEXT NOT NULL,
  revoked_at TEXT,
  created_by TEXT NOT NULL DEFAULT 'owner'
);
CREATE INDEX IF NOT EXISTS idx_api_keys_hash ON api_keys(key_hash);
CREATE INDEX IF NOT EXISTS idx_api_keys_status ON api_keys(status);
INSERT OR IGNORE INTO schema_migrations(version,applied_at,description) VALUES (5, datetime('now'), 'api_keys table for API key management');
