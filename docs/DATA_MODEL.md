# 语文题库数据结构设计（D1 / SQLite）

版本：v1.4。目标：先服务小学语文，结构上预留横向拓展——扩年级、扩册别、扩教材版本、扩学科、扩题型、阅读材料带小题、配图附件、多班级使用记录——都不改表结构，只加数据。

## 设计原则
1. **分类不写死在题目表里**：年级/册别/单元/课文是“目录树”节点，题目挂节点；新增年级、换教材版本只是加节点。
2. **多对多一律拆关联表**：一题多个知识点、一个知识点多道题；一题多个标签。禁止逗号拼接存一格。
3. **材料与题目分离**：阅读短文、古诗、图片说明是 material，一篇材料挂多道小题；无材料题 material_id 为空。
4. **选项独立成表**：选择题选项逐行存，支持单选/多选/判断/排序共用；改选项顺序不动题干。
5. **富文本双存**：stem_html（保留加粗/下划线/拼音/填空线）+ stem_text（纯文本，供搜索去重）。答案、解析同理可扩展。
6. **编号与主键分离**：id 为内部自增主键永不外露改动；code 为业务编号（如 YW-0001）唯一、永不复用，退役题保留编号。
7. **状态机**：题目 draft（待审）→ published（可用）→ retired（退役）；Muse 新录入默认 draft，用户确认后 published，网页端只选 published。
8. **试卷存快照**：paper_items 存确认时的题干/选项/答案快照 JSON，题库后续修改不影响已确认试卷。
9. **软删除+审计**：deleted_at 软删；created_at/updated_at/created_by 全表标配；关键变更进 audit_log。
10. **附件只存引用**：文件本体在 R2，D1 存 r2_key、校验和、类型、大小；换存储只改引用层。
11. **预留扩展字段**：questions.extra_json 存题型特有参数（如朗读题评分项、写作字数），新题型先用它验证，稳定后再升为正式列。
12. **迁移有版本号**：schema_migrations 记录每次结构变更；备份 JSON 带 schema_version。

## 表清单（13 张）

### 1. catalog_nodes 目录树（年级/册别/单元/课文/教材版本）
id, parent_id, node_type(subject/grade/volume/unit/lesson/edition…), name, sort_order, extra_json, created_at, updated_at
- 例：语文 → 六年级 → 上册 → 第四单元 → 《桥》；换教材版本在 subject 下加 edition 分支，题目挂到具体 lesson 节点。
- 索引：(parent_id, sort_order)

### 2. knowledge_points 知识点（受控词表，可分级）
id, parent_id, name（唯一）, description, sort_order, status
- 例：环境描写 → 环境描写·短句 / 环境描写·拟人 / 环境烘托人物。

### 3. materials 阅读材料
id, title, body_html, body_text, source, extra_json, created_at, updated_at, deleted_at

### 4. questions 题目（核心表）
id, code（唯一）, material_id（可空）, catalog_node_id（所属课文/单元节点）,
qtype（choice/fill/sort/short/reading/writing/judge/match…，词表可扩）,
stem_html, stem_text, answer_html, answer_text, explanation,
difficulty（1-5 整数，现 ★=2、★★=3、★★★=4 映射，两头各留一档给更易/更难的题；Workers 界面默认仍按基础/提升/拓展三档筛选）,
ability_level（识记/理解/品析/分析/迁移/运用…）,
default_score, est_minutes（预计用时）,
status(draft/published/retired), version（修订号）,
source_type（自创/试卷拆题/练习拆题/教材…）, source_ref（来源文件/页码）,
extra_json, created_by, created_at, updated_at, deleted_at
- 索引：code 唯一；(catalog_node_id,status)；(qtype,difficulty)；stem_text 全文检索（FTS5 虚表 questions_fts 同步 stem_text/answer_text）。

### 5. question_options 选项
id, question_id, label(A/B/C/D 或 ①②③), content_html, content_text, is_correct, sort_order
- 排序题的待排项也存这里，answer_text 存正确顺序。

### 6. question_knowledge 题目-知识点（多对多）
question_id, knowledge_id, is_primary；主键 (question_id, knowledge_id)

### 7. tags + question_tags 自由标签
tags: id, name 唯一；question_tags: question_id, tag_id
- 与知识点分工：知识点是受控体系，标签是随手标记（如“易错”“期末重点”“秋季用过”）。

### 8. attachments 附件（R2 引用）
id, owner_type(question/material/paper), owner_id, r2_key, file_name, mime_type, size_bytes, sha256, sort_order, created_at

### 9. papers 试卷
id, code（如 SJ-0001）, title, status(draft/confirmed/exported/used), total_score,
class_name（使用班级，可空）, purpose（小测/作业/考试…）, scheduled_date,
created_at, confirmed_at, exported_at, extra_json

### 10. paper_items 试卷题目（快照）
id, paper_id, question_id, question_code, sort_order, score,
snapshot_json（确认时题干/选项/答案/解析全量快照）, section（大题分区，如“选择题”）
- 索引：(paper_id, sort_order)

### 11. basket_items 选题篮（Workers 持久化）
id, question_id, sort_order, score, added_at
- 单用户先一张表；将来多用户加 owner 列即可。

### 12. usage_records 使用记录
id, question_id, paper_id, used_at, class_name, note
- 选题时提示“某班某日用过”，防重复；由 papers 导出/使用时自动写入。

### 13. import_batches + audit_log + schema_migrations + meta
- import_batches：id, source_file, imported_by, question_count, status, created_at（Muse 拆题入库批次，可整批回滚核查）
- audit_log：id, entity_type, entity_id, action, detail_json, actor, created_at
- schema_migrations：version, applied_at, description
- meta：key, value（last_backup_at 等）

## 横向拓展对照
| 将来想扩 | 怎么做 | 改表？ |
|---|---|---|
| 新课文/新单元/下册/其他年级 | catalog_nodes 加节点 | 否 |
| 换教材版本（人教/部编/苏教） | subject 下加 edition 分支 | 否 |
| 扩到数学/英语 | subject 加节点，code 前缀区分（SX-/YY-），题型词表加值 | 否 |
| 新题型（连线/判断/听力） | qtype 加值 + extra_json 存特有参数 | 否 |
| 阅读理解一篇带 5 小题 | materials 1 行 + questions 5 行挂 material_id | 否 |
| 题目配图/音频 | attachments + R2 | 否 |
| 多班级/多老师 | papers/usage_records 已有 class_name；basket 加 owner 列 | 小改 |
| 学生答题与成绩 | 新增 attempts/answers 表挂 paper_items | 加表不改旧表 |
| 难度/能力体系细化 | difficulty 已是 1-5；ability_level 词表扩充 | 否 |

## 环境隔离：开发库 + 生产库（可选）
- 默认单环境起步：一个 D1 + 一个 R2 桶（默认名 `chinese-question-bank`，可改名）。
- 进阶双库：生产库 D1/R2 `chinese-question-bank` 存正式数据；开发库
  `chinese-question-bank-dev` 同结构，横向拓展验收与结构迁移演练先在开发库做，
  测试数据绝不进生产库。
- 结构变更流程（双库时）：先开发库迁移+验收，用户确认后再对生产库执行同一迁移；
  `schema_migrations` 两库分别记录。单库时迁移前先做定向快照（见 BACKUP.md）。

## 横向拓展验收标准（用户 强调，建库后逐项验证）
以下场景必须只加数据、不改表结构即可完成，建库验证时逐项实测：
1. 新增一个年级（如五年级）及其册别/单元/课文，并录入一道题、能筛选到。
2. 新增一个教材版本分支，同一课文在两个版本下并存、互不干扰。
3. 新增一个学科节点（如数学），录入一道选择题，编号前缀独立。
4. 新增一种题型（如连线题），用 qtype 新值 + extra_json 存特有参数，能选题组卷。
5. 一篇阅读材料挂 3 道小题，组卷时材料与小题成组出现。
6. 一道题挂 2 个知识点、2 个标签，按任一知识点/标签都能筛到。
7. 给题目加一个 R2 附件引用，预览能取到。
8. 试卷分大题分区（选择/阅读/写作），分区顺序与分值正确汇总。


## v1.1 复核补强

复核样例题时发现四处 v1 没兜住的地方，补强如下；其余 13 表不变。

1. **一题可挂多个目录节点**：例如一道《桥》《穷人》《青山不老》三篇比较的单元整合题，单个 catalog_node_id 装不下。新增关联表 `question_catalogs(question_id, catalog_node_id, is_primary)`：questions.catalog_node_id 保留为“主归属”（决定默认筛选与统计口径），跨课文/单元整合题再往关联表加行。筛选任一课文都能捞到它，统计不重复计数。
2. **大题分区独立成表**：`paper_sections(id, paper_id, title, instruction, sort_order)`，paper_items 用 section_id 引用，替代 v1 的 section 自由文本。分区说明（如“每题 5 分，共 30 分”）、分区小计、整区拖动排序都靠它；不分区的卷子建一个默认分区即可，导出模板统一。**建议：预留，现在就建。** 后加要迁已确认试卷的快照，成本高得多。
3. **难度存 1–5、界面看三档**：底层 1–5 级，现有 ★/★★/★★★ 映射为 2/3/4，两头留给送分题与压轴题；Workers 筛选界面默认仍显示基础/提升/拓展三档，不增加选题负担。**建议：按此定。**
4. **去重指纹与编号发号器**：questions 加 `stem_fingerprint`（题干纯文本去空白标点后的哈希，建索引），Muse 拆题入库时先按指纹+近似文本查重复，再请用户确认；新增 `code_sequences(prefix, next_value)` 统一发号（YW-/SJ-…），保证编号永不复用、并发录入不撞号。
5. **班级独立成表**：`classes(id, name, grade_label, school_year, status)`，papers/usage_records 改存 class_id（class_name 仅作快照显示）。换学年、班级改名时使用记录不断链，防重复提示才可靠。
6. **修订留痕**：`question_revisions(id, question_id, version, snapshot_json, changed_by, change_note, created_at)`，题目每次实质修改存一份旧版；papers 快照管“卷子不变”，revisions 管“题改错了能回滚”，两者不互相替代。
7. **约定**：时间一律 UTC ISO8601 存储、界面转本地；布尔用 0/1；所有外键开 ON DELETE RESTRICT（软删优先，禁止级联硬删题目）；全文检索先验证 D1 的 FTS5 支持情况，不支持则 stem_text 用 LIKE+指纹兜底，表结构不变。

补强后在原 13 组表基础上新增 question_catalogs、paper_sections、classes、question_revisions 四张表，code_sequences 并入 meta 类小表。横向拓展结论不变：扩年级/册别/教材/学科/题型仍只加数据；新增的跨课文整合题、多分区试卷、多班级防重复也都不再需要改表。

## v1.2 知识点分域 + 有界词典

1. **域**：域 = 学科+年级+学期，即 catalog_nodes 册别（volume）节点。`knowledge_points` 新增 `domain_catalog_id`（FK→catalog_nodes），唯一性由全局 `name` 唯一改为 `(domain_catalog_id, name)` 域内唯一；不同域知识点完全独立、可同名、互不引用。迁移脚本 `migrations/0002_knowledge_domains.sql`（双表重建法，同一事务内执行并开 `defer_foreign_keys`）。
2. **题目所属域**由主归属目录 `catalog_node_id` 向上找册别节点决定；跨课文/迁移题以主归属域为准，知识点只能选本域词表（后端保存校验，跨域 400）。
3. **标签不分域**：全局受控词表（`tags.name` 全局唯一），因标签是跨册复用标记；与知识点同属有界词典——同名复用、近似词（归一化相等/包含/编辑距离≤1）提示确认后才新建（`POST /api/knowledge`、`POST /api/tags`；题目保存新标签近似返回 warnings）。
4. 录题规则（先判域、先读本域词表、优先复用、命名规范）见 Skill 录题系统协议 `skill/chinese_question_bank/SKILL.md`。备份快照 schema_version 升为 2。

## v1.3 复合题

1. **复合题独立实体**：新增 `question_groups(id, code FH- 唯一, title, stem_html/stem_text 主题干, material_id 可空, catalog_node_id, status, version, source_type/source_ref, extra_json, created_by, 时间戳, deleted_at)` 与 `question_group_items(group_id, question_id 唯一, sort_order, sub_label)`、`question_group_tags(group_id, tag_id)`。迁移脚本 `migrations/0003_composite_questions.sql`，schema_migrations=3。
2. **小题仍是独立题**：保留 YW 编号、题型、难度、知识点、标签、状态、分值与使用记录，可独立搜索/筛选/加入选题篮；一道小题同时只能属于一个复合题。搜索/筛选以小题为命中单位，命中时整卡展示并高亮小题，可切换只看命中小题。
3. **选题与组卷**：`basket_items` 增加 `group_id`（与 question_id 二选一，question_id 改可空），整组与单小题防重复合并；`paper_items`/`usage_records` 增加 `group_id`，整组入卷为一个条目，快照 `{kind:"composite", group, material, children[]}`，单小题入卷带材料，旧快照兼容。
4. **统计口径**：题目单元 = 单题 + 复合题；小题总数单独报。备份快照 schema_version 升为 3，含 question_groups/question_group_items/question_group_tags。

## v1.4 词表发布状态

1. **知识点/标签发布状态**：`knowledge_points` 与 `tags` 新增 `status`
   （draft/published，迁移 `migrations/0004_vocab_status.sql`，存量默认 published）。
   真正新建的词先标 draft；本来就存在且已发布的词不降级。发布题目时只把关联的
   draft 词同步转 published。这样录题写入的题目/知识点/标签全是未发布态，
   用户发布题目即整批转正，坏数据不污染已发布词表。
2. **软删除/回收站**：题目/复合题删除为软删（deleted_at，编号不复用、试卷快照保留）；
   回收站可恢复回删除前原状态；Worker cron 每月 1 日清理 deleted_at 超 7 天的数据
   （硬删题目/组及关联行，audit 保留，paper_items 快照保留仅断链）。
3. 备份快照 schema_version 升为 4。

## API Key（迁移 0005）

`api_keys(id, name, key_prefix, key_hash, scopes, status, expires_at,
last_used_at, created_at, revoked_at, created_by)`：明文 key 只在创建时返回
一次，库里只存 SHA-256 哈希与前缀；scopes 分 `read` / `papers:write` /
`questions:write` / `backup`；key 管理接口只允许网页登录。备份快照
schema_version 5 且不导出 api_keys（哈希也不进快照），恢复后需在网页重建 key。
回滚：删 `api_keys` 表即可，全部 key 立即失效，业务数据不受影响。
