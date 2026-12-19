-- 样例题种子：20 道（YW-0001..YW-0020），六年级上册第四单元《桥》《穷人》
-- 《青山不老》及单元整合，演示选题/组卷/导出，可按需删除。
-- 前置：已执行 migrations/0001-0004 与 seed/catalog.sql（知识点挂六年级上册域，
-- 目录节点 id 依赖 catalog.sql 的种子 id：第四单元=4、11 桥=5、12 穷人=6、17* 青山不老=7）。
-- 知识点/标签均为 published；题目 status=published；INSERT OR IGNORE 幂等。
-- 难度映射：★=2、★★=3、★★★=4（1-5 级）。

-- 知识点（六年级上册域，domain_catalog_id=3）
INSERT OR IGNORE INTO knowledge_points(domain_catalog_id,name,sort_order,status,created_at,updated_at,created_by) VALUES(3,'文体常识',1,'published','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z','seed');
INSERT OR IGNORE INTO knowledge_points(domain_catalog_id,name,sort_order,status,created_at,updated_at,created_by) VALUES(3,'情节梳理',2,'published','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z','seed');
INSERT OR IGNORE INTO knowledge_points(domain_catalog_id,name,sort_order,status,created_at,updated_at,created_by) VALUES(3,'情节概括',3,'published','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z','seed');
INSERT OR IGNORE INTO knowledge_points(domain_catalog_id,name,sort_order,status,created_at,updated_at,created_by) VALUES(3,'字词理解',4,'published','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z','seed');
INSERT OR IGNORE INTO knowledge_points(domain_catalog_id,name,sort_order,status,created_at,updated_at,created_by) VALUES(3,'环境描写·短句',5,'published','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z','seed');
INSERT OR IGNORE INTO knowledge_points(domain_catalog_id,name,sort_order,status,created_at,updated_at,created_by) VALUES(3,'修辞辨析',6,'published','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z','seed');
INSERT OR IGNORE INTO knowledge_points(domain_catalog_id,name,sort_order,status,created_at,updated_at,created_by) VALUES(3,'环境描写·顺序',7,'published','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z','seed');
INSERT OR IGNORE INTO knowledge_points(domain_catalog_id,name,sort_order,status,created_at,updated_at,created_by) VALUES(3,'人物·神态',8,'published','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z','seed');
INSERT OR IGNORE INTO knowledge_points(domain_catalog_id,name,sort_order,status,created_at,updated_at,created_by) VALUES(3,'人物·语言',9,'published','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z','seed');
INSERT OR IGNORE INTO knowledge_points(domain_catalog_id,name,sort_order,status,created_at,updated_at,created_by) VALUES(3,'人物·动作',10,'published','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z','seed');
INSERT OR IGNORE INTO knowledge_points(domain_catalog_id,name,sort_order,status,created_at,updated_at,created_by) VALUES(3,'环境烘托人物',11,'published','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z','seed');
INSERT OR IGNORE INTO knowledge_points(domain_catalog_id,name,sort_order,status,created_at,updated_at,created_by) VALUES(3,'阅读方法',12,'published','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z','seed');
INSERT OR IGNORE INTO knowledge_points(domain_catalog_id,name,sort_order,status,created_at,updated_at,created_by) VALUES(3,'对比阅读',13,'published','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z','seed');
INSERT OR IGNORE INTO knowledge_points(domain_catalog_id,name,sort_order,status,created_at,updated_at,created_by) VALUES(3,'朗读指导',14,'published','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z','seed');
INSERT OR IGNORE INTO knowledge_points(domain_catalog_id,name,sort_order,status,created_at,updated_at,created_by) VALUES(3,'人物品质',15,'published','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z','seed');
INSERT OR IGNORE INTO knowledge_points(domain_catalog_id,name,sort_order,status,created_at,updated_at,created_by) VALUES(3,'环境描写·拟人',16,'published','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z','seed');
INSERT OR IGNORE INTO knowledge_points(domain_catalog_id,name,sort_order,status,created_at,updated_at,created_by) VALUES(3,'写作运用',17,'published','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z','seed');

-- 标签（全局词表）
INSERT OR IGNORE INTO tags(name,created_at,status) VALUES('样例题','2026-01-01T00:00:00.000Z','published');
INSERT OR IGNORE INTO tags(name,created_at,status) VALUES('桥','2026-01-01T00:00:00.000Z','published');
INSERT OR IGNORE INTO tags(name,created_at,status) VALUES('穷人','2026-01-01T00:00:00.000Z','published');
INSERT OR IGNORE INTO tags(name,created_at,status) VALUES('青山不老','2026-01-01T00:00:00.000Z','published');
INSERT OR IGNORE INTO tags(name,created_at,status) VALUES('单元整合','2026-01-01T00:00:00.000Z','published');

-- YW-0001 《桥》 选择题
INSERT OR IGNORE INTO questions(code,catalog_node_id,qtype,stem_html,stem_text,stem_fingerprint,answer_html,answer_text,explanation,difficulty,ability_level,default_score,status,version,source_type,source_ref,created_by,created_at,updated_at) VALUES('YW-0001',5,'choice','<p>《桥》在文体上属于（　）。</p>','《桥》在文体上属于（　）。','b98f1f119a556a950bade5e4859afae6af5b89de5e95170f2c849af06fd72317','<p>C</p>','C','篇幅短小、情节集中、冲击力强，是微型小说的典型特征。',2,'识记',5,'published',1,'样例题','教学设计·环节一','seed','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'A','<p>长篇小说</p>','长篇小说',0,1 FROM questions WHERE code='YW-0001' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='A');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'B','<p>中篇小说</p>','中篇小说',0,2 FROM questions WHERE code='YW-0001' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='B');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'C','<p>微型小说（小小说）</p>','微型小说（小小说）',1,3 FROM questions WHERE code='YW-0001' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='C');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'D','<p>散文</p>','散文',0,4 FROM questions WHERE code='YW-0001' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='D');
INSERT OR IGNORE INTO question_knowledge(question_id,knowledge_id,is_primary) SELECT q.id,k.id,1 FROM questions q JOIN knowledge_points k ON k.domain_catalog_id=3 AND k.name='文体常识' WHERE q.code='YW-0001';
INSERT OR IGNORE INTO question_catalogs(question_id,catalog_node_id,is_primary) SELECT id,5,1 FROM questions WHERE code='YW-0001';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='样例题' WHERE q.code='YW-0001';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='桥' WHERE q.code='YW-0001';

-- YW-0002 《桥》 排序题
INSERT OR IGNORE INTO questions(code,catalog_node_id,qtype,stem_html,stem_text,stem_fingerprint,answer_html,answer_text,explanation,difficulty,ability_level,default_score,status,version,source_type,source_ref,created_by,created_at,updated_at) VALUES('YW-0002',5,'sort','<p>把下列情节按课文顺序排列：①祭奠亲人 ②组织撤离 ③山洪暴发 ④桥塌人逝。</p>','把下列情节按课文顺序排列：①祭奠亲人 ②组织撤离 ③山洪暴发 ④桥塌人逝。','b587ceceb6a951bc61025ce49c5cd4cf464b7fb36fcb4fb425b0d8069c767f72','<p>③→②→④→①</p>','③→②→④→①','山洪暴发后老支书组织村民撤离，桥塌后老汉与儿子牺牲，事后祭奠亲人。',2,'理解',5,'published',1,'样例题','教学设计·环节二','seed','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z');
INSERT OR IGNORE INTO question_knowledge(question_id,knowledge_id,is_primary) SELECT q.id,k.id,1 FROM questions q JOIN knowledge_points k ON k.domain_catalog_id=3 AND k.name='情节梳理' WHERE q.code='YW-0002';
INSERT OR IGNORE INTO question_catalogs(question_id,catalog_node_id,is_primary) SELECT id,5,1 FROM questions WHERE code='YW-0002';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='样例题' WHERE q.code='YW-0002';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='桥' WHERE q.code='YW-0002';

-- YW-0003 《桥》 填空题
INSERT OR IGNORE INTO questions(code,catalog_node_id,qtype,stem_html,stem_text,stem_fingerprint,answer_html,answer_text,explanation,difficulty,ability_level,default_score,status,version,source_type,source_ref,created_by,created_at,updated_at) VALUES('YW-0003',5,'fill','<p>用一句话串联故事：那一夜，一位老支书＿＿＿＿＿＿＿＿＿＿＿＿。</p>','用一句话串联故事：那一夜，一位老支书＿＿＿＿＿＿＿＿＿＿＿＿。','e5908f694c6b3bcbc0296e4370dd72ca24e96016f770583c8f4d2c00f79840d7','<p>示例：在山洪暴发时组织村民过桥撤离，自己和儿子却被洪水吞没。</p>','示例：在山洪暴发时组织村民过桥撤离，自己和儿子却被洪水吞没。','要素齐全（人物、事件、结果）即可，表述不唯一。',2,'概括',5,'published',1,'样例题','教学设计·环节二','seed','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z');
INSERT OR IGNORE INTO question_knowledge(question_id,knowledge_id,is_primary) SELECT q.id,k.id,1 FROM questions q JOIN knowledge_points k ON k.domain_catalog_id=3 AND k.name='情节概括' WHERE q.code='YW-0003';
INSERT OR IGNORE INTO question_catalogs(question_id,catalog_node_id,is_primary) SELECT id,5,1 FROM questions WHERE code='YW-0003';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='样例题' WHERE q.code='YW-0003';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='桥' WHERE q.code='YW-0003';

-- YW-0004 《桥》 选择题
INSERT OR IGNORE INTO questions(code,catalog_node_id,qtype,stem_html,stem_text,stem_fingerprint,answer_html,answer_text,explanation,difficulty,ability_level,default_score,status,version,source_type,source_ref,created_by,created_at,updated_at) VALUES('YW-0004',5,'choice','<p>“势不可当”在文中的意思是（　）。</p>','“势不可当”在文中的意思是（　）。','ad63726a8040b2a9f9e52cc7cf8c00a120cefc7c22fa7fc0ce72f7ca7255c673','<p>B</p>','B','结合“山洪咆哮着，像一群受惊的野马，从山谷里狂奔而来”理解。',2,'理解',5,'published',1,'样例题','教学设计·环节三','seed','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'A','<p>势力很大</p>','势力很大',0,1 FROM questions WHERE code='YW-0004' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='A');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'B','<p>来势凶猛，无法抵挡</p>','来势凶猛，无法抵挡',1,2 FROM questions WHERE code='YW-0004' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='B');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'C','<p>不能当面说</p>','不能当面说',0,3 FROM questions WHERE code='YW-0004' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='C');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'D','<p>姿势不正确</p>','姿势不正确',0,4 FROM questions WHERE code='YW-0004' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='D');
INSERT OR IGNORE INTO question_knowledge(question_id,knowledge_id,is_primary) SELECT q.id,k.id,1 FROM questions q JOIN knowledge_points k ON k.domain_catalog_id=3 AND k.name='字词理解' WHERE q.code='YW-0004';
INSERT OR IGNORE INTO question_catalogs(question_id,catalog_node_id,is_primary) SELECT id,5,1 FROM questions WHERE code='YW-0004';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='样例题' WHERE q.code='YW-0004';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='桥' WHERE q.code='YW-0004';

-- YW-0005 《桥》 选择题
INSERT OR IGNORE INTO questions(code,catalog_node_id,qtype,stem_html,stem_text,stem_fingerprint,answer_html,answer_text,explanation,difficulty,ability_level,default_score,status,version,source_type,source_ref,created_by,created_at,updated_at) VALUES('YW-0005',5,'choice','<p>“黎明的时候，雨突然大了。像泼。像倒。”连用短句的主要作用是（　）。</p>','“黎明的时候，雨突然大了。像泼。像倒。”连用短句的主要作用是（　）。','abf9154d461a960fcf87d3e31f4e8ed90edb0082cf5f80ea30d2f25bc892ff22','<p>B</p>','B','短句停顿干脆、语速紧，营造危急压境之感。',3,'品析',5,'published',1,'样例题','教学设计·环节三','seed','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'A','<p>写雨景优美</p>','写雨景优美',0,1 FROM questions WHERE code='YW-0005' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='A');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'B','<p>节奏急促，突出雨势凶猛、灾难突至</p>','节奏急促，突出雨势凶猛、灾难突至',1,2 FROM questions WHERE code='YW-0005' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='B');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'C','<p>交代时间</p>','交代时间',0,3 FROM questions WHERE code='YW-0005' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='C');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'D','<p>引出下文人物</p>','引出下文人物',0,4 FROM questions WHERE code='YW-0005' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='D');
INSERT OR IGNORE INTO question_knowledge(question_id,knowledge_id,is_primary) SELECT q.id,k.id,1 FROM questions q JOIN knowledge_points k ON k.domain_catalog_id=3 AND k.name='环境描写·短句' WHERE q.code='YW-0005';
INSERT OR IGNORE INTO question_catalogs(question_id,catalog_node_id,is_primary) SELECT id,5,1 FROM questions WHERE code='YW-0005';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='样例题' WHERE q.code='YW-0005';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='桥' WHERE q.code='YW-0005';

-- YW-0006 《桥》 选择题
INSERT OR IGNORE INTO questions(code,catalog_node_id,qtype,stem_html,stem_text,stem_fingerprint,answer_html,answer_text,explanation,difficulty,ability_level,default_score,status,version,source_type,source_ref,created_by,created_at,updated_at) VALUES('YW-0006',5,'choice','<p>“山洪咆哮着，像一群受惊的野马，从山谷里狂奔而来，势不可当。”运用的修辞是（　）。</p>','“山洪咆哮着，像一群受惊的野马，从山谷里狂奔而来，势不可当。”运用的修辞是（　）。','5cf305204b218d68d3e48a5e60a1baacc51591e5e7b175433a718deecc073604','<p>B</p>','B','把山洪比作受惊的野马，突出其凶猛失控、不可阻挡。',2,'理解',5,'published',1,'样例题','教学设计·环节三','seed','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'A','<p>拟人</p>','拟人',0,1 FROM questions WHERE code='YW-0006' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='A');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'B','<p>比喻</p>','比喻',1,2 FROM questions WHERE code='YW-0006' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='B');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'C','<p>夸张</p>','夸张',0,3 FROM questions WHERE code='YW-0006' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='C');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'D','<p>排比</p>','排比',0,4 FROM questions WHERE code='YW-0006' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='D');
INSERT OR IGNORE INTO question_knowledge(question_id,knowledge_id,is_primary) SELECT q.id,k.id,1 FROM questions q JOIN knowledge_points k ON k.domain_catalog_id=3 AND k.name='修辞辨析' WHERE q.code='YW-0006';
INSERT OR IGNORE INTO question_catalogs(question_id,catalog_node_id,is_primary) SELECT id,5,1 FROM questions WHERE code='YW-0006';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='样例题' WHERE q.code='YW-0006';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='桥' WHERE q.code='YW-0006';

-- YW-0007 《桥》 选择题
INSERT OR IGNORE INTO questions(code,catalog_node_id,qtype,stem_html,stem_text,stem_fingerprint,answer_html,answer_text,explanation,difficulty,ability_level,default_score,status,version,source_type,source_ref,created_by,created_at,updated_at) VALUES('YW-0007',5,'choice','<p>“近一米高的洪水已经在路面上跳舞了。”运用的修辞是（　）。</p>','“近一米高的洪水已经在路面上跳舞了。”运用的修辞是（　）。','1ab00537c650bd37a4f395b30808b35419925213819fade66ebefa16f4db22aa','<p>B</p>','B','赋予洪水人的动作“跳舞”，写其肆虐破坏的可怕。',2,'理解',5,'published',1,'样例题','教学设计·环节三','seed','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'A','<p>比喻</p>','比喻',0,1 FROM questions WHERE code='YW-0007' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='A');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'B','<p>拟人</p>','拟人',1,2 FROM questions WHERE code='YW-0007' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='B');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'C','<p>反问</p>','反问',0,3 FROM questions WHERE code='YW-0007' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='C');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'D','<p>对偶</p>','对偶',0,4 FROM questions WHERE code='YW-0007' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='D');
INSERT OR IGNORE INTO question_knowledge(question_id,knowledge_id,is_primary) SELECT q.id,k.id,1 FROM questions q JOIN knowledge_points k ON k.domain_catalog_id=3 AND k.name='修辞辨析' WHERE q.code='YW-0007';
INSERT OR IGNORE INTO question_catalogs(question_id,catalog_node_id,is_primary) SELECT id,5,1 FROM questions WHERE code='YW-0007';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='样例题' WHERE q.code='YW-0007';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='桥' WHERE q.code='YW-0007';

-- YW-0008 《桥》 简答题
INSERT OR IGNORE INTO questions(code,catalog_node_id,qtype,stem_html,stem_text,stem_fingerprint,answer_html,answer_text,explanation,difficulty,ability_level,default_score,status,version,source_type,source_ref,created_by,created_at,updated_at) VALUES('YW-0008',5,'short','<p>文中的环境描写能不能颠倒顺序？为什么？</p>','文中的环境描写能不能颠倒顺序？为什么？','15711d584b886e4a2f9f455ab11abf74a57ef810597a9a617851733fc4ef8454','<p>不能。雨势、水位、危险程度由弱到强层层升级：骤雨→山洪奔涌→洪水舔腰→狞笑逼近→白茫茫一片，顺序即灾难逼近的过程。</p>','不能。雨势、水位、危险程度由弱到强层层升级：骤雨→山洪奔涌→洪水舔腰→狞笑逼近→白茫茫一片，顺序即灾难逼近的过程。','答出“由弱到强／层层推进”并举例说明即可。',3,'分析',5,'published',1,'样例题','教学设计·环节三','seed','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z');
INSERT OR IGNORE INTO question_knowledge(question_id,knowledge_id,is_primary) SELECT q.id,k.id,1 FROM questions q JOIN knowledge_points k ON k.domain_catalog_id=3 AND k.name='环境描写·顺序' WHERE q.code='YW-0008';
INSERT OR IGNORE INTO question_catalogs(question_id,catalog_node_id,is_primary) SELECT id,5,1 FROM questions WHERE code='YW-0008';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='样例题' WHERE q.code='YW-0008';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='桥' WHERE q.code='YW-0008';

-- YW-0009 《桥》 简答题
INSERT OR IGNORE INTO questions(code,catalog_node_id,qtype,stem_html,stem_text,stem_fingerprint,answer_html,answer_text,explanation,difficulty,ability_level,default_score,status,version,source_type,source_ref,created_by,created_at,updated_at) VALUES('YW-0009',5,'short','<p>“老汉清瘦的脸上淌着雨水。他不说话，盯着乱哄哄的人们。他像一座山。”与“像泼。像倒”的急雨对照，写出了老汉怎样的形象？</p>','“老汉清瘦的脸上淌着雨水。他不说话，盯着乱哄哄的人们。他像一座山。”与“像泼。像倒”的急雨对照，写出了老汉怎样的形象？','911cad90ac3af97ae5aa2e44706a0056cf349a6a519ba9c0a844d2332c19955b','<p>沉着镇定、遇事不慌。</p>','沉着镇定、遇事不慌。','环境一狂一静对照：雨越急，人越稳。',3,'品析',5,'published',1,'样例题','教学设计·环节四','seed','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z');
INSERT OR IGNORE INTO question_knowledge(question_id,knowledge_id,is_primary) SELECT q.id,k.id,1 FROM questions q JOIN knowledge_points k ON k.domain_catalog_id=3 AND k.name='人物·神态' WHERE q.code='YW-0009';
INSERT OR IGNORE INTO question_catalogs(question_id,catalog_node_id,is_primary) SELECT id,5,1 FROM questions WHERE code='YW-0009';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='样例题' WHERE q.code='YW-0009';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='桥' WHERE q.code='YW-0009';

-- YW-0010 《桥》 简答题
INSERT OR IGNORE INTO questions(code,catalog_node_id,qtype,stem_html,stem_text,stem_fingerprint,answer_html,answer_text,explanation,difficulty,ability_level,default_score,status,version,source_type,source_ref,created_by,created_at,updated_at) VALUES('YW-0010',5,'short','<p>老汉喊道：“桥窄！排成一队，不要挤！党员排在后边！”这句话短而有力，体现了什么？</p>','老汉喊道：“桥窄！排成一队，不要挤！党员排在后边！”这句话短而有力，体现了什么？','e38073505fd3bd9cb4c673426b6aa938a096a82a48f4da5000ae7f1d1fa2eb93','<p>形势越危急，老汉的话越简短坚定、指令越清楚，体现先人后己、秩序为先的担当。</p>','形势越危急，老汉的话越简短坚定、指令越清楚，体现先人后己、秩序为先的担当。','结合当时洪水已舔到人们腰部的险情作答更完整。',3,'品析',5,'published',1,'样例题','教学设计·环节四','seed','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z');
INSERT OR IGNORE INTO question_knowledge(question_id,knowledge_id,is_primary) SELECT q.id,k.id,1 FROM questions q JOIN knowledge_points k ON k.domain_catalog_id=3 AND k.name='人物·语言' WHERE q.code='YW-0010';
INSERT OR IGNORE INTO question_catalogs(question_id,catalog_node_id,is_primary) SELECT id,5,1 FROM questions WHERE code='YW-0010';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='样例题' WHERE q.code='YW-0010';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='桥' WHERE q.code='YW-0010';

-- YW-0011 《桥》 选择题
INSERT OR IGNORE INTO questions(code,catalog_node_id,qtype,stem_html,stem_text,stem_fingerprint,answer_html,answer_text,explanation,difficulty,ability_level,default_score,status,version,source_type,source_ref,created_by,created_at,updated_at) VALUES('YW-0011',5,'choice','<p>“老汉突然冲上前，从队伍里揪出一个小伙子，吼道……”中“冲、揪、吼”三个动词写出了老汉（　）。</p>','“老汉突然冲上前，从队伍里揪出一个小伙子，吼道……”中“冲、揪、吼”三个动词写出了老汉（　）。','00c103d89f538ad172be3f94b8bb238398986932d6e8c9570551530212e7f8e3','<p>B</p>','B','险情逼人时动作毫不留情，映照公正严明。',3,'品析',5,'published',1,'样例题','教学设计·环节四','seed','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'A','<p>脾气暴躁</p>','脾气暴躁',0,1 FROM questions WHERE code='YW-0011' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='A');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'B','<p>果断有力、不徇私情</p>','果断有力、不徇私情',1,2 FROM questions WHERE code='YW-0011' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='B');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'C','<p>惊慌失措</p>','惊慌失措',0,3 FROM questions WHERE code='YW-0011' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='C');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'D','<p>动作迟缓</p>','动作迟缓',0,4 FROM questions WHERE code='YW-0011' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='D');
INSERT OR IGNORE INTO question_knowledge(question_id,knowledge_id,is_primary) SELECT q.id,k.id,1 FROM questions q JOIN knowledge_points k ON k.domain_catalog_id=3 AND k.name='人物·动作' WHERE q.code='YW-0011';
INSERT OR IGNORE INTO question_catalogs(question_id,catalog_node_id,is_primary) SELECT id,5,1 FROM questions WHERE code='YW-0011';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='样例题' WHERE q.code='YW-0011';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='桥' WHERE q.code='YW-0011';

-- YW-0012 《桥》 简答题
INSERT OR IGNORE INTO questions(code,catalog_node_id,qtype,stem_html,stem_text,stem_fingerprint,answer_html,answer_text,explanation,difficulty,ability_level,default_score,status,version,source_type,source_ref,created_by,created_at,updated_at) VALUES('YW-0012',5,'short','<p>结尾“一片白茫茫的世界”为什么能反衬老汉形象的伟大？</p>','结尾“一片白茫茫的世界”为什么能反衬老汉形象的伟大？','9129714fc3a1955f120ca74431935271c0f5372ef312c86ea02a1e4222cbe029','<p>白茫茫是苍白、空旷、沉寂的；老汉把生的希望留给村民、把死亡留给自己，人物形象在这片苍白中更显伟大。</p>','白茫茫是苍白、空旷、沉寂的；老汉把生的希望留给村民、把死亡留给自己，人物形象在这片苍白中更显伟大。','答出“环境苍白沉寂”与“人物伟大”的反衬关系。',4,'分析',5,'published',1,'样例题','教学设计·环节四','seed','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z');
INSERT OR IGNORE INTO question_knowledge(question_id,knowledge_id,is_primary) SELECT q.id,k.id,1 FROM questions q JOIN knowledge_points k ON k.domain_catalog_id=3 AND k.name='环境烘托人物' WHERE q.code='YW-0012';
INSERT OR IGNORE INTO question_catalogs(question_id,catalog_node_id,is_primary) SELECT id,5,1 FROM questions WHERE code='YW-0012';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='样例题' WHERE q.code='YW-0012';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='桥' WHERE q.code='YW-0012';

-- YW-0013 《桥》 填空题
INSERT OR IGNORE INTO questions(code,catalog_node_id,qtype,stem_html,stem_text,stem_fingerprint,answer_html,answer_text,explanation,difficulty,ability_level,default_score,status,version,source_type,source_ref,created_by,created_at,updated_at) VALUES('YW-0013',5,'fill','<p>读小说时，除了关注情节和人物，还要关注＿＿＿＿描写，它能＿＿＿＿人物形象。</p>','读小说时，除了关注情节和人物，还要关注＿＿＿＿描写，它能＿＿＿＿人物形象。','61bb448be2244313998379efa2f57ac2578c2f68123c7117aa5a228dc3dfba37','<p>环境；烘托（衬托）</p>','环境；烘托（衬托）','本课核心阅读方法：环境与人物对照着读。',3,'概括',5,'published',1,'样例题','教学设计·环节六','seed','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z');
INSERT OR IGNORE INTO question_knowledge(question_id,knowledge_id,is_primary) SELECT q.id,k.id,1 FROM questions q JOIN knowledge_points k ON k.domain_catalog_id=3 AND k.name='阅读方法' WHERE q.code='YW-0013';
INSERT OR IGNORE INTO question_catalogs(question_id,catalog_node_id,is_primary) SELECT id,5,1 FROM questions WHERE code='YW-0013';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='样例题' WHERE q.code='YW-0013';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='桥' WHERE q.code='YW-0013';

-- YW-0014 《穷人》 简答题
INSERT OR IGNORE INTO questions(code,catalog_node_id,qtype,stem_html,stem_text,stem_fingerprint,answer_html,answer_text,explanation,difficulty,ability_level,default_score,status,version,source_type,source_ref,created_by,created_at,updated_at) VALUES('YW-0014',6,'short','<p>“海上正起着风暴，外面又黑又冷，这间渔家的小屋里却温暖而舒适。”这样的环境衬托了桑娜夫妇怎样的形象？</p>','“海上正起着风暴，外面又黑又冷，这间渔家的小屋里却温暖而舒适。”这样的环境衬托了桑娜夫妇怎样的形象？','d4fd2ee40fa5c99bb510127bef11b87b25e471e1b3ca16c0bd0e19ec90ec1f16','<p>善良、勤劳，在穷苦的日子里依然把家打理得温暖。</p>','善良、勤劳，在穷苦的日子里依然把家打理得温暖。','恶劣环境与小屋温暖形成对照。',3,'迁移',5,'published',1,'样例题','教学设计·环节五','seed','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z');
INSERT OR IGNORE INTO question_knowledge(question_id,knowledge_id,is_primary) SELECT q.id,k.id,1 FROM questions q JOIN knowledge_points k ON k.domain_catalog_id=3 AND k.name='环境烘托人物' WHERE q.code='YW-0014';
INSERT OR IGNORE INTO question_catalogs(question_id,catalog_node_id,is_primary) SELECT id,6,1 FROM questions WHERE code='YW-0014';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='样例题' WHERE q.code='YW-0014';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='穷人' WHERE q.code='YW-0014';

-- YW-0015 《青山不老》 简答题
INSERT OR IGNORE INTO questions(code,catalog_node_id,qtype,stem_html,stem_text,stem_fingerprint,answer_html,answer_text,explanation,difficulty,ability_level,default_score,status,version,source_type,source_ref,created_by,created_at,updated_at) VALUES('YW-0015',7,'short','<p>晋西北干旱、霜冻、沙尘暴肆虐的险恶环境，衬托了瘦小老头怎样的形象？</p>','晋西北干旱、霜冻、沙尘暴肆虐的险恶环境，衬托了瘦小老头怎样的形象？','912ff949580667173acd66679563616a6d90b9dbb1994ec8a9a5f6c4801adb00','<p>不畏艰难、坚持不懈、无私奉献、造福后代。</p>','不畏艰难、坚持不懈、无私奉献、造福后代。','他在险恶山沟里创造出一块绿洲。',3,'迁移',5,'published',1,'样例题','教学设计·环节五','seed','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z');
INSERT OR IGNORE INTO question_knowledge(question_id,knowledge_id,is_primary) SELECT q.id,k.id,1 FROM questions q JOIN knowledge_points k ON k.domain_catalog_id=3 AND k.name='环境烘托人物' WHERE q.code='YW-0015';
INSERT OR IGNORE INTO question_catalogs(question_id,catalog_node_id,is_primary) SELECT id,7,1 FROM questions WHERE code='YW-0015';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='样例题' WHERE q.code='YW-0015';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='青山不老' WHERE q.code='YW-0015';

-- YW-0016 单元整合 简答题
INSERT OR IGNORE INTO questions(code,catalog_node_id,qtype,stem_html,stem_text,stem_fingerprint,answer_html,answer_text,explanation,difficulty,ability_level,default_score,status,version,source_type,source_ref,created_by,created_at,updated_at) VALUES('YW-0016',4,'short','<p>比较《桥》《穷人》《青山不老》三篇课文的环境描写：环境各有什么特点？分别衬托了怎样的人物形象？</p>','比较《桥》《穷人》《青山不老》三篇课文的环境描写：环境各有什么特点？分别衬托了怎样的人物形象？','3065d314decf99928a8a39ed8f0fe55463ff60071caf1f83f6658ada6422ff9d','<p>《桥》洪水狂暴凶险→老汉沉着担当；《穷人》风暴寒冷→桑娜夫妇内心温暖善良；《青山不老》环境险恶荒凉→老人坚守奉献。</p>','《桥》洪水狂暴凶险→老汉沉着担当；《穷人》风暴寒冷→桑娜夫妇内心温暖善良；《青山不老》环境险恶荒凉→老人坚守奉献。','三组对照各答对一组得一分，表述合理即可。',4,'分析',5,'published',1,'样例题','教学设计·环节五','seed','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z');
INSERT OR IGNORE INTO question_knowledge(question_id,knowledge_id,is_primary) SELECT q.id,k.id,1 FROM questions q JOIN knowledge_points k ON k.domain_catalog_id=3 AND k.name='对比阅读' WHERE q.code='YW-0016';
INSERT OR IGNORE INTO question_catalogs(question_id,catalog_node_id,is_primary) SELECT id,4,1 FROM questions WHERE code='YW-0016';
INSERT OR IGNORE INTO question_catalogs(question_id,catalog_node_id,is_primary) SELECT id,5,0 FROM questions WHERE code='YW-0016';
INSERT OR IGNORE INTO question_catalogs(question_id,catalog_node_id,is_primary) SELECT id,6,0 FROM questions WHERE code='YW-0016';
INSERT OR IGNORE INTO question_catalogs(question_id,catalog_node_id,is_primary) SELECT id,7,0 FROM questions WHERE code='YW-0016';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='样例题' WHERE q.code='YW-0016';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='单元整合' WHERE q.code='YW-0016';

-- YW-0017 《桥》 朗读题
INSERT OR IGNORE INTO questions(code,catalog_node_id,qtype,stem_html,stem_text,stem_fingerprint,answer_html,answer_text,explanation,difficulty,ability_level,default_score,status,version,source_type,source_ref,created_by,created_at,updated_at) VALUES('YW-0017',5,'reading','<p>朗读“黎明的时候，雨突然大了。像泼。像倒。”时，怎样读才能读出危急感？</p>','朗读“黎明的时候，雨突然大了。像泼。像倒。”时，怎样读才能读出危急感？','6628028d84eb8aaf0fef1a903df2003833dafa7c930820894f8e040e868eb552','<p>停顿干脆，声音稍紧、稍快，“像泼”“像倒”重读并砸下来。</p>','停顿干脆，声音稍紧、稍快，“像泼”“像倒”重读并砸下来。','可现场朗读评价：停顿、语速、重音三项。',2,'运用',5,'published',1,'样例题','教学设计·环节三','seed','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z');
INSERT OR IGNORE INTO question_knowledge(question_id,knowledge_id,is_primary) SELECT q.id,k.id,1 FROM questions q JOIN knowledge_points k ON k.domain_catalog_id=3 AND k.name='朗读指导' WHERE q.code='YW-0017';
INSERT OR IGNORE INTO question_catalogs(question_id,catalog_node_id,is_primary) SELECT id,5,1 FROM questions WHERE code='YW-0017';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='样例题' WHERE q.code='YW-0017';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='桥' WHERE q.code='YW-0017';

-- YW-0018 《桥》 选择题
INSERT OR IGNORE INTO questions(code,catalog_node_id,qtype,stem_html,stem_text,stem_fingerprint,answer_html,answer_text,explanation,difficulty,ability_level,default_score,status,version,source_type,source_ref,created_by,created_at,updated_at) VALUES('YW-0018',5,'choice','<p>下列哪一项不是老汉身上体现出的品质？（　）</p>','下列哪一项不是老汉身上体现出的品质？（　）','1ab03354a3c5badcbf832fb17c3e002422e227e3e4a7329c026e3374bd016fed','<p>D</p>','D','老汉把生的希望留给村民，与“明哲保身”相反。',2,'概括',5,'published',1,'样例题','教学设计·环节四','seed','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'A','<p>沉着镇定</p>','沉着镇定',0,1 FROM questions WHERE code='YW-0018' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='A');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'B','<p>先人后己</p>','先人后己',0,2 FROM questions WHERE code='YW-0018' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='B');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'C','<p>公正无私</p>','公正无私',0,3 FROM questions WHERE code='YW-0018' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='C');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'D','<p>明哲保身</p>','明哲保身',1,4 FROM questions WHERE code='YW-0018' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='D');
INSERT OR IGNORE INTO question_knowledge(question_id,knowledge_id,is_primary) SELECT q.id,k.id,1 FROM questions q JOIN knowledge_points k ON k.domain_catalog_id=3 AND k.name='人物品质' WHERE q.code='YW-0018';
INSERT OR IGNORE INTO question_catalogs(question_id,catalog_node_id,is_primary) SELECT id,5,1 FROM questions WHERE code='YW-0018';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='样例题' WHERE q.code='YW-0018';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='桥' WHERE q.code='YW-0018';

-- YW-0019 《桥》 选择题
INSERT OR IGNORE INTO questions(code,catalog_node_id,qtype,stem_html,stem_text,stem_fingerprint,answer_html,answer_text,explanation,difficulty,ability_level,default_score,status,version,source_type,source_ref,created_by,created_at,updated_at) VALUES('YW-0019',5,'choice','<p>“死亡在洪水的狞笑声中逼近。”“狞笑”一词写出了洪水（　）。</p>','“死亡在洪水的狞笑声中逼近。”“狞笑”一词写出了洪水（　）。','41887cce85379b0f319aa3455f3a6d7cc6d3f33b193084bf00a7ae338c79dd54','<p>B</p>','B','拟人手法把洪水写成恶魔，突出死亡逼近的压迫感。',3,'品析',5,'published',1,'样例题','教学设计·环节三','seed','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'A','<p>欢快活泼</p>','欢快活泼',0,1 FROM questions WHERE code='YW-0019' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='A');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'B','<p>像恶魔一样步步逼近，令人恐惧</p>','像恶魔一样步步逼近，令人恐惧',1,2 FROM questions WHERE code='YW-0019' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='B');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'C','<p>声音悦耳</p>','声音悦耳',0,3 FROM questions WHERE code='YW-0019' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='C');
INSERT OR IGNORE INTO question_options(question_id,label,content_html,content_text,is_correct,sort_order) SELECT id,'D','<p>逐渐退去</p>','逐渐退去',0,4 FROM questions WHERE code='YW-0019' AND NOT EXISTS(SELECT 1 FROM question_options WHERE question_id=questions.id AND label='D');
INSERT OR IGNORE INTO question_knowledge(question_id,knowledge_id,is_primary) SELECT q.id,k.id,1 FROM questions q JOIN knowledge_points k ON k.domain_catalog_id=3 AND k.name='环境描写·拟人' WHERE q.code='YW-0019';
INSERT OR IGNORE INTO question_catalogs(question_id,catalog_node_id,is_primary) SELECT id,5,1 FROM questions WHERE code='YW-0019';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='样例题' WHERE q.code='YW-0019';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='桥' WHERE q.code='YW-0019';

-- YW-0020 《桥》 写作题
INSERT OR IGNORE INTO questions(code,catalog_node_id,qtype,stem_html,stem_text,stem_fingerprint,answer_html,answer_text,explanation,difficulty,ability_level,default_score,status,version,source_type,source_ref,created_by,created_at,updated_at) VALUES('YW-0020',5,'writing','<p>仿照《桥》“环境烘托人物”的写法，写一个片段（150字左右）：先写一处紧张或恶劣的环境，再写人物在其中的表现，突出人物品质。</p>','仿照《桥》“环境烘托人物”的写法，写一个片段（150字左右）：先写一处紧张或恶劣的环境，再写人物在其中的表现，突出人物品质。','ed11cb86b9be050921b2299aca6e4ffe6323ae0d4c757cdd607c96854978bd3e','<p>示例略。评分：环境描写具体（2分）、人物表现与环境形成对照（2分）、品质鲜明（1分）。</p>','示例略。评分：环境描写具体（2分）、人物表现与环境形成对照（2分）、品质鲜明（1分）。','鼓励用短句、比喻、拟人等本课学过的方法。',4,'运用',5,'published',1,'样例题','自创·拓展','seed','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z');
INSERT OR IGNORE INTO question_knowledge(question_id,knowledge_id,is_primary) SELECT q.id,k.id,1 FROM questions q JOIN knowledge_points k ON k.domain_catalog_id=3 AND k.name='写作运用' WHERE q.code='YW-0020';
INSERT OR IGNORE INTO question_catalogs(question_id,catalog_node_id,is_primary) SELECT id,5,1 FROM questions WHERE code='YW-0020';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='样例题' WHERE q.code='YW-0020';
INSERT OR IGNORE INTO question_tags(question_id,tag_id) SELECT q.id,t.id FROM questions q JOIN tags t ON t.name='桥' WHERE q.code='YW-0020';

-- 编号发号器推进到样例题之后（不回退已有更大的 next_value）
INSERT OR IGNORE INTO code_sequences(prefix,next_value) VALUES('YW-',21);
UPDATE code_sequences SET next_value=MAX(next_value,21) WHERE prefix='YW-';

-- FTS5 外部内容索引重建（无触发器同步，批量导入后必须执行）
INSERT INTO questions_fts(questions_fts) VALUES('rebuild');
