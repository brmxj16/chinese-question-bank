# 语文题库（Chinese Question Bank）

一套**私有**的语文题库：部署在你自己的 Cloudflare 账号上（Workers + D1 + R2），
密码登录、答案不公开。网页端供你筛选勾选、组卷预览、手动纠错；批量录题不用在
网页上敲——把试卷 PDF / Word / 图片发给 Muse，它按内置的录题 Skill 协议拆题、
打知识点与标签、查重复后入库，你确认发布即可。

> 一句话部署：把本仓库地址发给你的 Muse，说「帮我部署这个题库」。
> 也可以自己跑 `npm run setup`。两条路见下方「一键部署」。

## 功能介绍

- **题库浏览与选题**：按科目 / 年级 / 册别 / 单元 / 课文目录筛选，按题型、难度、
  知识点、标签、关键词搜索；批量勾选进选题篮，插入目标试卷，改分值、调顺序，
  实时看题量与总分。
- **复合题（材料题）**：一篇阅读材料带 N 个小题整卡展示，可整组加入，也可只选
  某一个小题；小题可独立搜索/筛选，命中时整卡展示并高亮。
- **组卷与导出预览**：先新增试卷、再选题插入，插入时冻结快照（之后改题不影响
  已确认试卷）；学生版（无答案、无解析、无题库编号）与教师版（带答案解析与编号）
  预览打印。版式想精修，直接对话让 Muse 从数据库取回改到满意。
- **题目管理（手动纠错）**：单题增删改查（弹窗表单）、多选批量发布、软删除
  回收站可恢复、编号永不复用、行着色判状态（已发布/待审/已退役）。
- **Muse 录题（Skill 协议）**：判域（学科+年级+学期）→ 取该域教材目录与
  知识点/标签词表 → 拆题打标查重复 → 清单给你确认 → 入库为未发布，你发布后
  才可选题。知识点按域完全独立、标签全局一份，均为有界词典优先复用，不无限造词。
- **格式保真**：加粗/下划线/加点字、分项（1）（2）（3）换行、古诗居中、
  待填标点用 □ 占位、选项与题干对齐；题型只显示中文。
- **API 接口（给 Muse 留的门）**：网页「API 接口」页生成 api_key，Muse 拿 key
  调接口选题、出卷、录题，不必直连数据库；权限分只读/选题出卷/录题管理/备份
  四档，明文只显示一次、库里只存哈希，可设有效期、随时吊销。
- **数据安全**：软删除回收站（每月自动清理删除超 7 天数据）、批量发布二次确认、
  录题未发布隔离、风险操作前定向快照。详见 [docs/BACKUP.md](docs/BACKUP.md)。
- **横向拓展**：扩年级/册别/教材版本/学科/题型只加数据、不改表结构。
  详见 [docs/DATA_MODEL.md](docs/DATA_MODEL.md)。

## 架构

```
用户（老师）──发试卷材料──▶ Muse（对话 + Skill 录题协议）──api_key 调接口──▶ Workers API
     │                                                                          ▲
     └────────────── 浏览器（密码登录）──▶ Workers 网页端 + API ─────────────────┘
```

| 部件 | 用途 |
|---|---|
| Cloudflare Workers | 网页端 + API：选题组卷、试卷预览、题目管理 |
| Cloudflare D1 | 主库：题目、目录、知识点、标签、试卷快照、审计 |
| Cloudflare R2 | 附件、导出文件、定向备份快照 |
| Muse + Skill | 批量录题、目录维护、导出精修、备份与批量修正 |

分工原则：规则明确、重复执行的活交给代码；不规则、要判断的活交给 Muse；
拍板的是你。详见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 前置条件（Cloudflare）

1. **Cloudflare 账号**（免费即可）：https://dash.cloudflare.com 注册。
2. **开通 R2**：控制台 → R2 → 开通。可能需要绑定支付方式；题库量级在免费额度内
   通常不产生费用。**没开通 R2，部署会在建桶一步失败**，开通后重跑即可。
3. **workers.dev 子域**：没有自有域名完全可以，首次部署时按提示注册一个
   `workers.dev` 子域，站点地址形如 `https://<worker名>.<你的子域>.workers.dev`。
   有域名也可以之后再绑自定义域名。
4. 走脚本部署时另需本机 **Node.js 18+**。

---

> ## ⚠️ 登录密码必须设为 Secret 类型（最容易踩的坑）
>
> `LOGIN_PASSWORD` 必须设置为 **Secret（secret_text）类型**：
> 在 Cloudflare 控制台添加时选「Secret / 加密」，**不要选普通「变量」**——
> 普通变量会被每次部署覆盖，密码反复消失、登录不上。
> 也可以用命令交互设置（类型自动为 Secret）：
>
> ```bash
> cd app && npx wrangler secret put LOGIN_PASSWORD
> ```
>
> 密码只由你本人设置：不要写进仓库、不要发到聊天里、不要让任何人代设临时密码。
> 部署与脚本都不会覆盖已设置的 Secret。

---

## 一键部署

### 路径一：Muse 代部署（主推）

适合已经在用 Muse 的老师——这正是本套题库的诞生方式，成功率最高。

1. 先完成上方前置条件（Cloudflare 账号 + 开通 R2）。
2. 把本仓库地址发给你的 Muse，说：**「帮我部署这个题库」**。
3. Muse 会按 Skill 协议的「首次部署」章节操作：建 D1 与 R2、回填配置、
   执行迁移与目录种子、部署 Worker，并验证未登录拦截（根路径跳 `/login`、
   `/api/*` 返回 401）。
4. 中途需要你做的只有两件事：批准 Muse 的 Cloudflare 操作；**亲自设置
   `LOGIN_PASSWORD` 为 Secret 类型**（见上方警告，Muse 不索取、不代设密码）。
5. Muse 把站点地址给你，你输入密码登录确认，即可开始录题。

### 路径二：脚本部署（npm run setup）

```bash
git clone <本仓库地址>
cd chinese-question-bank
cd app && npx wrangler login && cd ..   # 登录你自己的 Cloudflare 账号
npm run setup                            # 等价于 bash scripts/setup.sh
```

`npm run setup`（`scripts/setup.sh`）会依次：

1. 检查 Node 与 wrangler 登录状态，安装依赖；
2. 建 D1 数据库与 R2 存储桶（默认名 `chinese-question-bank`，已存在则复用）；
3. 把 D1 的 `database_id` 回填到 `app/wrangler.jsonc` 的 `__D1_DATABASE_ID__` 占位符；
4. 按序执行 `migrations/*.sql`（已执行的自动跳过），导入 `seed/catalog.sql` 目录种子；
5. 提醒并（在你确认未设置时）交互设置 `LOGIN_PASSWORD` Secret；
6. 构建并部署 Worker，输出站点地址。

脚本幂等谨慎：可重跑续上、不重复建资源、不覆盖已有 `database_id`、
不碰已设置的 Secret；每步远程写入前有确认（`npm run setup -- --yes` 可跳过确认）。
改名部署可用环境变量：`DB_NAME=我的库名 BUCKET_NAME=我的桶名 npm run setup`。

> 注意：回填后的 `app/wrangler.jsonc` 含有你自己的 `database_id`，
> 不要把这份配置提交回公开仓库。

## Skill 安装（Muse 录题协议）

部署好网页只是空题库；让 Muse 会录题，要安装录题 Skill：

- 把仓库里的 `skill/chinese_question_bank/`（含 `SKILL.md` 与 `skill.yaml`）
  安装为你的 Muse 自定义 Skill（在 Muse 里说「把这个仓库的
  skill/chinese_question_bank 装成我的 Skill」即可，或按你的 Muse 客户端的
  自定义 Skill 导入方式操作）。
- 之后每次录题、组卷、维护前，Muse 会先读这份协议：判域、目录归属、有界词典、
  复合题、格式规范、备份与密码硬规则都在里面；协议可自我生长——你的新偏好与
  纠正会沉淀回协议，下次不再重犯。

## API 接口与 api_key

- 部署后登录网页，顶栏「API 接口」页生成 key（起名、选权限、选有效期）。
  明文只显示一次，请立即复制；库里只存 SHA-256 哈希，丢了只能吊销重建。
- 权限四档：`read` 查题查卷（含答案）/ `papers:write` 选题出卷 /
  `questions:write` 录题管理 / `backup` 备份快照。给 Muse 的 key 默认前三档。
  key 管理本身只允许网页登录，api_key 不能增发或吊销 key。
- 调用带请求头 `Authorization: Bearer <api_key>`（或 `X-API-Key`）；
  先调 `GET /api/whoami` 验身份，端点清单看 `GET /api/docs`。
- 把 key 交给 Muse 时走安全录入（Secure Vault），不要明文发在聊天里；
  开发/生产环境的 key 各自独立。备份快照不导出 key，恢复后需重建。

## 教材目录种子

- `seed/catalog.sql` 内置**部编版（人教版）小学语文一至六年级上下册**教材目录：
  12 个域（年级×册别）、册别→单元→课文/子篇目/习作/口语交际/语文园地/期中/期末，
  选读课文带 `*` 标记。导入是幂等的，重复导入不产生重复节点。
- 其他教材版本、年级或学科：目录只是数据，按 Skill 协议让 Muse 补充节点即可，
  不改表结构。目录以你给定的教材目录为准，Muse 维护、网页只读查看。

## 样例题

- 部署完成时题库为空（只有教材目录），这是正常的；`npm run setup` 不会自动导入样例题。
- 仓库附带 20 道样例题 `seed/sample-questions.sql`（六年级上册《桥》单元，
  已发布状态），想先体验选题组卷可手动导入（幂等）：
  `cd app && npx wrangler d1 execute chinese-question-bank --remote --file ../seed/sample-questions.sql`。
  它只是演示数据，体验完可在网页删除（软删除，编号不复用，不影响后续录题）。
- 真正的题目来源是你的试卷：把 PDF / Word / 图片发给 Muse，按协议拆题入库；
  也可以在网页「题目管理」手动新增单题。

## 双库（开发/生产）可选进阶

默认单环境降低门槛。想先在开发站验收新功能/迁移、确认后再同步生产，可以加双库：

- 再建一套 D1 + R2（如 `chinese-question-bank-dev`），在 `app/wrangler.jsonc`
  里加 `env.dev` / `env.prod` 两套绑定（D1 与 R2 必须成对分开）；
- 验收、迁移、新功能先开发后生产，测试数据不进生产库；生产同步在你确认开发站
  无误之后进行；
- 两个环境的 `LOGIN_PASSWORD` 分别设置，均为 Secret 类型，互不覆盖。

## 仓库结构

```
chinese-question-bank/
├── README.md                  # 本文件
├── LICENSE                    # MIT
├── app/                       # Workers 全栈应用（网页端 + API）
│   ├── src/                   #   client / worker / shared
│   └── wrangler.jsonc         #   模板：database_id 占位符，setup 时回填
├── migrations/                # 数据库迁移（0001 建表 … 按序执行）
├── seed/
│   ├── catalog.sql            # 教材目录种子（部编版一至六年级上下册，幂等）
│   └── sample-questions.sql   # 20 道样例题（可选导入，演示用）
├── scripts/setup.sh           # 一键部署脚本（npm run setup）
├── skill/chinese_question_bank/
│   ├── SKILL.md               # Muse 录题系统协议（通用版）
│   └── skill.yaml
└── docs/
    ├── ARCHITECTURE.md        # 架构与分工
    ├── DATA_MODEL.md          # 数据结构与拓展方式
    └── BACKUP.md              # 备份与删除恢复
```

## 常见问题

- **部署后登录提示密码未配置？** `LOGIN_PASSWORD` 没设，或设成了普通「变量」
  被部署覆盖。按上方警告改设为 Secret 类型，再刷新登录页。
- **建 R2 桶失败？** 账号还没开通 R2。控制台开通后重跑 `npm run setup`，
  已完成的步骤会自动跳过。
- **没有域名能用吗？** 能，用 `workers.dev` 子域即可，之后可再绑自定义域名。
- **题目会公开吗？** 不会。站点私有、密码登录，数据在你自己的 Cloudflare
  账号里；学生版导出不带答案与题库编号。
- **换教材/扩学科要改代码吗？** 不用。目录、知识点、题型都是数据，
  按 Skill 协议补充即可。

## License

[MIT](LICENSE)
