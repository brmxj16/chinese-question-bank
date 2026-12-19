-- 0003 复合题（材料题）：question_groups + question_group_items；小题仍是独立 questions。
-- basket_items/paper_items/usage_records 增加 group_id；备份 schema_version 升为 3。
-- 在 0002 之后、0004 之前执行。脚本幂等：重复执行不重建已有表/列由执行器逐条容错，
-- 但 basket_items 重建仅应在 question_id 仍为 NOT NULL 时执行（执行器先核查）。
CREATE TABLE IF NOT EXISTS question_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL DEFAULT '',
  stem_html TEXT,
  stem_text TEXT NOT NULL DEFAULT '',
  material_id INTEGER REFERENCES materials(id) ON DELETE RESTRICT,
  catalog_node_id INTEGER REFERENCES catalog_nodes(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','retired')),
  version INTEGER NOT NULL DEFAULT 1,
  source_type TEXT,
  source_ref TEXT,
  extra_json TEXT,
  created_by TEXT,
  created_at TEXT,
  updated_at TEXT,
  deleted_at TEXT
);
CREATE TABLE IF NOT EXISTS question_group_items (
  group_id INTEGER NOT NULL REFERENCES question_groups(id) ON DELETE RESTRICT,
  question_id INTEGER NOT NULL UNIQUE REFERENCES questions(id) ON DELETE RESTRICT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  sub_label TEXT,
  PRIMARY KEY(group_id, question_id)
);
CREATE TABLE IF NOT EXISTS question_group_tags (
  group_id INTEGER NOT NULL REFERENCES question_groups(id) ON DELETE RESTRICT,
  tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE RESTRICT,
  PRIMARY KEY(group_id, tag_id)
);
CREATE INDEX IF NOT EXISTS idx_qgroups_catalog_status ON question_groups(catalog_node_id,status);
CREATE INDEX IF NOT EXISTS idx_qgroup_items_group_order ON question_group_items(group_id,sort_order);
-- basket_items: question_id 改可空并加 group_id（二选一）。SQLite 需重建表。
CREATE TABLE IF NOT EXISTS basket_items_v3 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  question_id INTEGER UNIQUE REFERENCES questions(id) ON DELETE RESTRICT,
  group_id INTEGER UNIQUE REFERENCES question_groups(id) ON DELETE RESTRICT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  score REAL DEFAULT 5,
  section_title TEXT,
  added_at TEXT,
  CHECK((question_id IS NULL) <> (group_id IS NULL))
);
INSERT OR IGNORE INTO basket_items_v3(id,question_id,sort_order,score,section_title,added_at)
  SELECT id,question_id,sort_order,score,section_title,added_at FROM basket_items;
DROP TABLE basket_items;
ALTER TABLE basket_items_v3 RENAME TO basket_items;
ALTER TABLE paper_items ADD COLUMN group_id INTEGER REFERENCES question_groups(id) ON DELETE RESTRICT;
ALTER TABLE usage_records ADD COLUMN group_id INTEGER REFERENCES question_groups(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_paper_items_group ON paper_items(group_id);
CREATE INDEX IF NOT EXISTS idx_usage_group ON usage_records(group_id);
INSERT OR IGNORE INTO code_sequences(prefix,next_value) VALUES('FH-',1);
INSERT OR IGNORE INTO schema_migrations(version,applied_at,description)
  VALUES(3,datetime('now'),'composite question groups, basket/paper/usage group_id, backup schema v3');
