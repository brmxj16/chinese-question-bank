-- 0001 初始 schema（语文题库 v1.1）
-- 由现行生产库 schema 逆推：本文件为 0002（知识点分域）/0003（复合题）/
-- 0004（知识点/标签发布状态）执行前的初始形态，迁移须按
-- 0001 -> 0002 -> 0003 -> 0004 顺序执行，之后再导入 seed/。
-- 含全部业务表、索引与 FTS5 全文索引（questions_fts，外部内容表，
-- 无触发器同步，批量导入后执行 INSERT INTO questions_fts(questions_fts)
-- VALUES('rebuild') 重建索引）。
-- 不含任何密码/密钥：登录密码由部署者自行设置为 Cloudflare Secret。

CREATE TABLE catalog_nodes (id INTEGER PRIMARY KEY AUTOINCREMENT, parent_id INTEGER REFERENCES catalog_nodes(id) ON DELETE RESTRICT, node_type TEXT NOT NULL, name TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0, extra_json TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by TEXT);
CREATE TABLE knowledge_points (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  parent_id INTEGER REFERENCES knowledge_points(id) ON DELETE RESTRICT,
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT,
  updated_at TEXT,
  created_by TEXT
);
CREATE TABLE materials (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, body_html TEXT, body_text TEXT, source TEXT, extra_json TEXT, created_at TEXT, updated_at TEXT, created_by TEXT, deleted_at TEXT);
CREATE TABLE questions (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, material_id INTEGER REFERENCES materials(id) ON DELETE RESTRICT, catalog_node_id INTEGER REFERENCES catalog_nodes(id) ON DELETE RESTRICT, qtype TEXT NOT NULL, stem_html TEXT, stem_text TEXT NOT NULL, stem_fingerprint TEXT, answer_html TEXT, answer_text TEXT, explanation TEXT, difficulty INTEGER NOT NULL DEFAULT 3 CHECK(difficulty BETWEEN 1 AND 5), ability_level TEXT, default_score REAL DEFAULT 5, est_minutes REAL, status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','retired')), version INTEGER NOT NULL DEFAULT 1, source_type TEXT, source_ref TEXT, extra_json TEXT, created_by TEXT, created_at TEXT, updated_at TEXT, deleted_at TEXT);
CREATE TABLE question_options (id INTEGER PRIMARY KEY AUTOINCREMENT, question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE RESTRICT, label TEXT, content_html TEXT, content_text TEXT, is_correct INTEGER NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0);
CREATE TABLE question_knowledge (
  question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE RESTRICT,
  knowledge_id INTEGER NOT NULL REFERENCES knowledge_points(id) ON DELETE RESTRICT,
  is_primary INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(question_id, knowledge_id)
);
CREATE TABLE question_catalogs (question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE RESTRICT, catalog_node_id INTEGER NOT NULL REFERENCES catalog_nodes(id) ON DELETE RESTRICT, is_primary INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(question_id, catalog_node_id));
CREATE TABLE tags (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, created_at TEXT);
CREATE TABLE question_tags (question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE RESTRICT, tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE RESTRICT, PRIMARY KEY(question_id, tag_id));
CREATE TABLE attachments (id INTEGER PRIMARY KEY AUTOINCREMENT, owner_type TEXT NOT NULL, owner_id INTEGER NOT NULL, r2_key TEXT NOT NULL, file_name TEXT, mime_type TEXT, size_bytes INTEGER, sha256 TEXT, sort_order INTEGER NOT NULL DEFAULT 0, created_at TEXT, created_by TEXT);
CREATE TABLE classes (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, grade_label TEXT, school_year TEXT, status TEXT NOT NULL DEFAULT 'active', created_at TEXT, updated_at TEXT);
CREATE TABLE papers (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','confirmed','exported','used')), total_score REAL DEFAULT 0, class_id INTEGER REFERENCES classes(id) ON DELETE RESTRICT, class_name TEXT, purpose TEXT, scheduled_date TEXT, created_at TEXT, confirmed_at TEXT, exported_at TEXT, extra_json TEXT, created_by TEXT, updated_at TEXT, deleted_at TEXT);
CREATE TABLE paper_sections (id INTEGER PRIMARY KEY AUTOINCREMENT, paper_id INTEGER NOT NULL REFERENCES papers(id) ON DELETE RESTRICT, title TEXT NOT NULL, instruction TEXT, sort_order INTEGER NOT NULL DEFAULT 0);
CREATE TABLE paper_items (id INTEGER PRIMARY KEY AUTOINCREMENT, paper_id INTEGER NOT NULL REFERENCES papers(id) ON DELETE RESTRICT, section_id INTEGER REFERENCES paper_sections(id) ON DELETE RESTRICT, question_id INTEGER REFERENCES questions(id) ON DELETE RESTRICT, question_code TEXT, sort_order INTEGER NOT NULL DEFAULT 0, score REAL DEFAULT 5, snapshot_json TEXT);
CREATE TABLE basket_items (id INTEGER PRIMARY KEY AUTOINCREMENT, question_id INTEGER NOT NULL UNIQUE REFERENCES questions(id) ON DELETE RESTRICT, sort_order INTEGER NOT NULL DEFAULT 0, score REAL DEFAULT 5, section_title TEXT, added_at TEXT);
CREATE TABLE usage_records (id INTEGER PRIMARY KEY AUTOINCREMENT, question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE RESTRICT, paper_id INTEGER REFERENCES papers(id) ON DELETE RESTRICT, used_at TEXT, class_id INTEGER REFERENCES classes(id) ON DELETE RESTRICT, class_name TEXT, note TEXT);
CREATE TABLE code_sequences (prefix TEXT PRIMARY KEY, next_value INTEGER NOT NULL);
CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT, description TEXT);
CREATE TABLE audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, entity_type TEXT, entity_id INTEGER, action TEXT, detail_json TEXT, actor TEXT, created_at TEXT);
CREATE TABLE import_batches (id INTEGER PRIMARY KEY AUTOINCREMENT, source_file TEXT, imported_by TEXT, question_count INTEGER DEFAULT 0, status TEXT DEFAULT 'done', created_at TEXT, note TEXT);
CREATE TABLE question_revisions (id INTEGER PRIMARY KEY AUTOINCREMENT, question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE RESTRICT, version INTEGER NOT NULL, snapshot_json TEXT, changed_by TEXT, change_note TEXT, created_at TEXT);
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);
CREATE VIRTUAL TABLE questions_fts USING fts5(stem_text, answer_text, content='questions', content_rowid='id');

CREATE INDEX idx_catalog_parent ON catalog_nodes(parent_id, sort_order);
CREATE INDEX idx_q_catalog_status ON questions(catalog_node_id, status);
CREATE INDEX idx_q_status ON questions(status);
CREATE INDEX idx_q_type_diff ON questions(qtype, difficulty);
CREATE INDEX idx_q_fingerprint ON questions(stem_fingerprint);
CREATE INDEX idx_opt_q ON question_options(question_id, sort_order);
CREATE INDEX idx_att_owner ON attachments(owner_type, owner_id);
CREATE INDEX idx_section_paper ON paper_sections(paper_id, sort_order);
CREATE INDEX idx_pitem_paper ON paper_items(paper_id, sort_order);
CREATE INDEX idx_usage_q ON usage_records(question_id, used_at);

-- 初始行：编号发号器（YW- 题目 / SJ- 试卷 / SX- 选题篮或练习，FH- 复合题由 0003 加入）
INSERT OR IGNORE INTO code_sequences(prefix, next_value) VALUES('YW-', 1);
INSERT OR IGNORE INTO code_sequences(prefix, next_value) VALUES('SJ-', 1);
INSERT OR IGNORE INTO code_sequences(prefix, next_value) VALUES('SX-', 1);
INSERT OR IGNORE INTO meta(key, value) VALUES('schema_version', '1');
INSERT OR IGNORE INTO schema_migrations(version, applied_at, description)
VALUES(1, strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  'v1.1 initial schema: catalog/knowledge/materials/questions/options/tags/papers/basket/usage/attachments/classes/revisions/code_sequences/meta + FTS5');
