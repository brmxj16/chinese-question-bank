-- 006 板块（站长 2026-12-18 定）：固定清单、单选、跨域，与知识点（按域多选）/标签（全局多选）分工。
-- 板块补充只能由站长明确提出后加行，录题时只能从清单选，不能自创。
CREATE TABLE IF NOT EXISTS sections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT
);
INSERT OR IGNORE INTO sections(code,name,sort_order,created_at) VALUES
  ('words','字词练习',1,datetime('now')),
  ('sentences','句子练习',2,datetime('now')),
  ('recitation','积累背诵',3,datetime('now')),
  ('reading','阅读理解',4,datetime('now')),
  ('oral','口语交际',5,datetime('now')),
  ('writing','习作表达',6,datetime('now')),
  ('practice','综合实践',7,datetime('now'));
ALTER TABLE questions ADD COLUMN section_id INTEGER REFERENCES sections(id);
ALTER TABLE question_groups ADD COLUMN section_id INTEGER REFERENCES sections(id);
CREATE INDEX IF NOT EXISTS idx_q_section ON questions(section_id);
INSERT OR IGNORE INTO schema_migrations(version,applied_at,description) VALUES (6, datetime('now'), 'sections fixed list + questions/groups section_id');
