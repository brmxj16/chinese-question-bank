-- 迁移 0002：知识点分域（域 = 学科+年级+学期，即 catalog 册别 volume 节点）
-- 执行顺序：在 0001 之后、0003 之前执行。
-- 效果：knowledge_points 增加 domain_catalog_id（指向册别节点），
--       唯一性由全局 name 唯一改为 (domain_catalog_id, name) 域内唯一；
--       现有知识点全部归入「语文 六年级 上册」域（存量数据归入的册别）。
-- 标签保持全局受控词表（name 全局唯一不变），不分域。
-- 方法：双表重建——新建 knowledge_points_v2 与 question_knowledge_v2 并复制数据，
--       再依次替换旧表。D1 不支持 SQL BEGIN、legacy_alter_table 不生效
--       （实测会被外键检查回滚），
--       故每条语句提交时外键都必须成立：先让关联表改指新表，再清空删除旧知识点表，
--       最后改名新表（改名会自动更新自引用与关联表的外键指向）。id 原样保留。
-- 前置核查：引用 knowledge_points 的表应只有 question_knowledge 与其自身 parent_id。

CREATE TABLE knowledge_points_v2 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  parent_id INTEGER REFERENCES knowledge_points_v2(id) ON DELETE RESTRICT,
  domain_catalog_id INTEGER REFERENCES catalog_nodes(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT,
  updated_at TEXT,
  created_by TEXT,
  UNIQUE(domain_catalog_id, name)
);
INSERT INTO knowledge_points_v2(id,parent_id,domain_catalog_id,name,description,sort_order,status,created_at,updated_at,created_by)
SELECT id,parent_id,
  (SELECT v.id FROM catalog_nodes v
     JOIN catalog_nodes g ON g.id=v.parent_id AND g.node_type='grade' AND g.name='六年级'
     JOIN catalog_nodes s ON s.id=g.parent_id AND s.node_type='subject' AND s.name='语文'
    WHERE v.node_type='volume' AND v.name='上册'),
  name,description,sort_order,status,created_at,updated_at,created_by
FROM knowledge_points ORDER BY id;
CREATE TABLE question_knowledge_v2 (
  question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE RESTRICT,
  knowledge_id INTEGER NOT NULL REFERENCES knowledge_points_v2(id) ON DELETE RESTRICT,
  is_primary INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(question_id, knowledge_id)
);
INSERT INTO question_knowledge_v2(question_id,knowledge_id,is_primary)
SELECT question_id,knowledge_id,is_primary FROM question_knowledge;
DROP TABLE question_knowledge;
ALTER TABLE question_knowledge_v2 RENAME TO question_knowledge;
UPDATE knowledge_points SET parent_id=NULL;
DELETE FROM knowledge_points;
DROP TABLE knowledge_points;
ALTER TABLE knowledge_points_v2 RENAME TO knowledge_points;
CREATE INDEX idx_kp_domain ON knowledge_points(domain_catalog_id, sort_order);
INSERT INTO schema_migrations(version,applied_at,description)
VALUES(2, strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  'knowledge_points domain_catalog_id (subject+grade+volume), unique(domain,name); existing kp -> 语文六年级上册; tags stay global');
