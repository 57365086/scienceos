# ScienceOS

Universal Interdisciplinary Science Learning Operating System —— 个人科学知识操作系统。

本仓库是 ScienceOS 的**可运行 MVP**：Phase 1–11 全部完成，并在不引入题库/考试功能的前提下，参考 Anki / Mochi / Obsidian / Logseq / Joplin / HedgeDoc / Zotero / OpenAlex 等开源项目补充了记忆卡片、Markdown 双向链接笔记与文献元数据能力。

## 重要说明：技术栈替代决策

Master Prompt 指定的目标栈为 **Kotlin Multiplatform + Compose Multiplatform + Ktor + PostgreSQL**。
本机开发环境实际检查结果（如实记录）：

| 需求工具 | 状态 |
|---------|------|
| JDK / JVM | ✅ 可用（便携安装于 `~/.scienceos/tools`，用于原生客户端构建） |
| Gradle | ✅ 可用（便携安装于 `~/.scienceos/tools`） |
| Kotlin | ✅ 可用（随 Gradle 原生构建） |
| Android SDK | ✅ 可用（便携安装于 `~/.scienceos/tools`，用于 Android APK 构建） |
| PostgreSQL | ❌ 未安装 |
| Docker | ❌ 未安装 |
| Node.js v26 / npm | ✅ 可用 |
| SQLite（`node:sqlite` 内置） | ✅ 可用 |

按 Master Prompt 原则第 5 条「遇到技术限制优先采用合法、稳定、可维护的替代实现」、第 17 条「对外部平台不可实现的能力如实说明」，本阶段采用：

- **语言**：TypeScript（严格模式）
- **服务端**：Node.js + Express
- **数据库**：SQLite（`node:sqlite`，真实数据库 + 持久化 + 外键 + 索引）
- **前端**：原生 JS SPA（hash 路由，无构建步骤，离线可用）

架构上已按「接口与仓储分离」组织（`repos/` + `services/` + `routes/`），后续可平滑迁移到 Ktor/PostgreSQL 与 Compose Multiplatform，无需推倒数据模型。

## 目录结构

```
src/
  models/types.ts          # 领域类型（与 SQL schema 对应）
  db/schema.ts             # SQL DDL（表 + 索引）
  db/database.ts           # 连接 + 迁移执行器 + 行映射
  lib/util.ts              # id / 时间 / JSON 工具
  repos/                   # 数据访问层（course/chapter/knowledge/focus/learning/user）
  services/                # 业务逻辑（番茄状态机、Dashboard 聚合）
  routes/                  # REST API 路由
  app.ts / server.ts       # Express 应用与入口
  test/e2e.test.ts         # 端到端测试（node:test）
  scripts/seed.ts          # 可选演示数据
public/                    # 前端 SPA（index.html / styles.css / app.js）
```

## 已实现功能（Phase 1 + Phase 2）

- 数据模型：users / subjects / courses / chapters / knowledge_points / focus_tasks /
  focus_sessions / focus_interruptions / learning_events / app_state（含版本化迁移机制 schema_migrations）。
- 真实业务逻辑：番茄任务状态机（NOT_STARTED → IN_PROGRESS → PAUSED/INTERRUPTED → COMPLETED/ABANDONED），
  计时按「累计专注秒数」持久化，重启后可恢复；完成时写入 focus_session + learning_event（追加式）+ XP。
- **Phase 2 课程体系**：数学/物理/化学课程树（138 门，真实课程名，本科至博士层级），
  先修关系（跨学科引用）、分类、层级、难度、预计学时、课程目标；支持课程/知识点**编辑（PATCH）**、
  **筛选**与**知识搜索**（`/api/curriculum`、`/api/search`、`/api/courses?subject=&level=&category=&kind=&q=`）。
- **Phase 3 知识图谱**：`graph_edges` 统一图边（PREREQUISITE_OF / PART_OF / APPLIED_IN / RELATED_TO 等 14 种关系），
  从课程先修、结构归属与 PART 3 跨学科示例物化 365 条边；支持**节点邻居**、**先修闭包**、**后续方向**、
  **跨学科联系**与**拓扑排序学习路径**（SQLite 递归 CTE + Kahn 算法，等价 PostgreSQL 递归查询）。
  API：`/api/graph/overview`、`/api/graph/node/:type/:id`、`/api/graph/prerequisites/:id`、`/api/graph/next/:id`、
  `/api/graph/path/:id`、`/api/graph/cross`、`/api/graph/edges`（增/查/删）。
- **Phase 5 B站接入**：统一 `CourseProvider` 接口 + `BilibiliProvider`（链接解析/短链跳转/公开元数据/
  官方嵌入播放器），平台接入与业务解耦；`external_courses`/`external_videos` 持久化、按 BV 去重、
  多 P 目录、官方 iframe 播放器 + 「在 B 站打开」合法备用方案。
  API：`/api/providers`、`/api/imports`（POST 导入/GET 列表/GET 详情/DELETE）、`/api/imports/:id/player`。
- **Phase 6 自动课程导入**：导入任务状态机（PENDING→FETCHING_METADATA→…→AWAITING_REVIEW/COMPLETED/FAILED），
  阶段日志、重试、断点恢复（重启自动重跑未完成任务）、幂等去重；内容分析（标题/简介/分P/用户材料）做
  **确定性术语匹配**（最长优先 + 跨度去重，无 AI 幻觉），匹配置信度 HIGH/MEDIUM/LOW，先修关联建议；
  生成学习路径，匹配项可**人工采纳/驳回**。无字幕/讲义时整体标记低置信度；练习/题库匹配尚未实现，教材清单已建立（`/api/textbooks`），但自动教材匹配尚未接入导入任务（如实标注）。
  API：`/api/imports/:id/analyze`、`/api/imports/:id/jobs`、`/api/import-jobs/:id`(+retry)、
  `/api/knowledge-matches/:id`(PATCH)、`/api/analyze-text`。
- **Phase 7 AI 科学导师**：统一 AI Gateway（OpenAI 兼容 Provider，密钥从服务端环境变量读取、不落客户端，
  预算 token 上限、调用记录 `ai_calls`、错误处理）；RAG 检索（确定性术语匹配 + 先修/后续/跨学科富化）；
  无密钥时**确定性知识库回退**（不编造），有密钥时基于 RAG 上下文调用大模型；答案区分**已验证事实/数学推论/
  模型假设/合理推断/开放研究问题**，附来源与免责声明。解释深度四档（初学者/本科严谨/硕士高级/博士研究级）。
  API：`/api/ai`、`/api/ai/calls`、`/api/tutor`。
- **Phase 8 学习计划与间隔复习**：FSRS-lite 间隔复习（指数遗忘曲线 R=exp(-t/S) + 评级驱动稳定性/难度更新，
  记录 Stability/Difficulty/Retrievability/LastReview/NextReview/ReviewHistory）；**多维掌握度**（概念/回忆/计算/
  推导/应用/迁移/长期保持 7 维）；**动态学习计划**（按可用分钟重排、复习优先 + 学习路径先修在前、时间预算贪心、
  滚动替换不累积逾期）。API：`/api/reviews`(+due/+:kpId/review)、`/api/mastery/:kpId`、`/api/planner`(+generate/today/tasks/:id/complete)。
- **Phase 9 督学与通知**：连续学习 Streak（里程碑 1/3/7/14/30/60/100/180/365 + 冻结保护）、XP/等级/学科等级、
  成就徽章（首次学习/连续/累计 XP/复习次数等，唯一发放防刷分）、周/月挑战、学习热力图、每日目标、休息日、
  忙碌/假期模式、游戏化可关闭；**通知中心**（每日/复习到期/连续/成就提醒，尊重偏好/安静时段/免打扰/休息日、
  完成目标即停止、同类型每日去重）。API：`/api/gamification/*`、`/api/notifications/*`。
- **Phase 10 科研工作台**：研究项目（研究问题/假设/方法/结果/结论结构化 + 进度/状态）、文献管理（BibTeX 生成、
  阅读状态、标签）、研究记录（笔记/实验/知识卡片/数据集/问题，含 LaTeX 公式）、项目关联多学科与知识点；
  不擅自抓取/保存论文全文（仅存用户录入的元数据）。API：`/api/research/{projects,papers,records}`。
- **教材库**：`/api/textbooks` 与课程详情中的教材关联，仅收录合法开放/免费教材清单（不涉及盗版）。
- **开源启发增强（不涉及题库/考试）**：
  - **记忆卡片 SM-2**（参考 Anki / Mochi）：`flashcards` 表（迁移 11），支持重来/困难/记得/简单四档评级、ease factor、间隔天数、遗忘次数与复习历史；可从知识点一键生成卡片。API：`/api/cards`（GET/POST/PATCH/DELETE、`/due`、`/from-kp/:kpId`、`/:id/review`）。与既有 FSRS-lite 知识点复习并存、互不替代。
  - **Markdown 笔记与双向链接**（参考 Obsidian / Logseq / Joplin / HedgeDoc）：`notes` + `note_links` 表（迁移 12），本地优先保存 Markdown，支持 `[[Wiki 链接]]` / `[[目标|别名]]` 大小写不敏感解析与反向链接，支持整库/单篇 Markdown 导出。API：`/api/notes`（GET/POST/PATCH/DELETE、`/export/markdown`、`/:id/markdown`）。
  - **文献元数据与 BibTeX 库导出**（参考 Zotero / OpenAlex）：`GET /api/research/openalex?doi=...` 按 DOI 获取公开元数据（标题/作者/年份/期刊/摘要/被引次数），`POST /api/research/projects/:id/papers/openalex` 一键导入文献；`GET /api/research/biblio` 导出全库 BibTeX（重复 citekey 自动去重），`GET /api/research/papers/:id/bibtex` 导出单篇。仅保存公开元数据，不下载论文全文。
  - **Android 本地同构**：Android 端 `LocalDb` 升到 v10，`LocalHttpServer` 实现上述全部 `/api/cards`、`/api/notes`、`/api/research/biblio|openalex|papers|records` 接口（OpenAlex 需要联网，其余离线可用）；Android WebView 导出改为可复制的导出面板，避免 Blob 下载受限。
  - **Android 番茄钟通知**：`WebActivity` 启动时请求 Android 13+ `POST_NOTIFICATIONS` 权限（设置页可再次请求/打开系统通知设置），进行中的番茄任务以常驻通知显示任务名、剩余倒计时（系统 Chronometer）、计划时长与中断次数；暂停/中断/完成时同步更新，倒计时结束显示完成提醒。
- **Phase 11 质量与发布**：用户数据全量导出 `/api/export`（PART 21）、端到端测试（含数据安全级联删除、
  错误恢复任务重跑、学习路径性能）、PART 23 验收清单见 [ACCEPTANCE.md](./ACCEPTANCE.md)。
- REST API：`/api/health`、`/api/subjects`、`/api/dashboard`、`/api/courses`（增/查/PATCH/章节/知识点）、
  `/api/knowledge-points`（查/PATCH）、`/api/curriculum`、`/api/search`、`/api/graph/*`、`/api/providers`、
  `/api/imports/*`、`/api/focus-tasks`、`/api/learning-events`。
- 前端：Dashboard、课程体系（课程树 + 搜索）、课程详情（先修/难度/学时/目标 + 编辑）、知识点详情、
  知识图谱（SVG ego 网络 + 跨学科链 + 学习路径）、**B站课程（导入 + 课程锁定页：官方播放器 + 分P目录）**、
  专注番茄页、设置（深/浅色）。
- 端到端演示流：创建课程 → 章节 → 知识点 → 25 分钟番茄任务 → 启动 → 暂停 → （关闭/重开）→ 恢复 → 完成 → 保存学习记录 → Dashboard 展示。

> 课程树仅录入「课程名 + 分类 + 层级 + 先修关系」（真实课程名，非编造）；章节/知识点/公式等具体内容
> 未编造，内容覆盖率 content_coverage=0、审核状态 DRAFT，待后续来源审核后补充。

## 运行

```bash
npm install          # 安装依赖（express / typescript / tsx / @types）
npm run build        # 编译 TypeScript -> dist/
npm test             # 运行端到端测试
npm start            # 启动服务（默认 http://127.0.0.1:4173）
npm run dev          # 开发模式（tsx watch）
npm run seed         # 写入演示课程（可选）
```

环境变量：`PORT`、`HOST`、`SCIENCEOS_DB`（默认 `data/scienceos.db`）。

## 原生客户端（Android/Desktop · KMP + Compose Multiplatform）

`native/` 目录为原生客户端（共享 Compose UI + API 客户端，desktop/android 双目标）。
**Desktop(JVM) 目标已在本机验证：编译成功 + `gradle :composeApp:run` 启动并连接后端**；Android 目标使用 `WebActivity` 加载打包的 Web 前端 + 本地 `LocalHttpServer`/SQLite（无需远程后端，已支持记忆卡片、Markdown 笔记、BibTeX 与 OpenAlex 导入）。
工具链已便携安装到 `~/.scienceos/tools`（JDK 17 + Gradle 8.10.2，因 Maven Central 直连超时改用镜像源）。
详见 [native/README.md](./native/README.md)。

## 当前限制（如实列出）

- 尚未实现：题库/考试、云同步、PDF 标注、多用户/鉴权（Phase 11 质量与发布阶段收尾）。
- 课程树仅含「课程名 + 层级 + 先修」；除服务启动时为微积分等已内置课程灌入少量章节/知识点外，多数课程具体内容未灌入（未编造）。
- 自动分析仅基于标题/简介/分P/用户文字（无字幕/讲义），整体低置信度；教材清单已建立但自动教材匹配未接入导入任务，题库未建立，相关匹配为空（未编造）。
- AI 导师：默认**未配置大模型**（无 API Key），回退为知识库检索回答；配置 `SCIENCEOS_AI_API_KEY`（或 `OPENAI_API_KEY`）
  后可启用 OpenAI 兼容模型（`SCIENCEOS_AI_BASE_URL`/`SCIENCEOS_AI_MODEL`/`SCIENCEOS_AI_BUDGET_TOKENS`）。
- 复习算法为 **FSRS-lite**（指数遗忘曲线 + 分级稳定性），非完整 FSRS v5 优化器。
- 通知为**应用内**通知（无 Android WorkManager/桌面系统通知）；不承诺 OS 休眠期间严格准点送达。
- 科研工作台不抓取/保存论文全文，仅管理用户录入的元数据；PDF 标注未实现（无 PDF 解析依赖）。
- 记忆卡片使用经典 **SM-2**（与既有 FSRS-lite 知识点复习并存）；不含 Anki 的牌组层级、图片/音频挖空或 FSRS 优化器；不包含题库/考试。
- Markdown 笔记渲染支持标题、列表、引用、代码块、强调、链接、Wiki 链接与 `$LaTeX$`，非完整 CommonMark；暂不支持附件上传；导出在 Android WebView 中以可复制面板呈现。
- OpenAlex 查询为可选联网能力（`SCIENCEOS_OPENALEX_BASE_URL` 可覆盖），离线或上游失败时返回错误且不编造文献；仅保存公开元数据。
- B 站接入仅覆盖公开视频元数据与官方嵌入播放器；不集成任何视频下载/去水印行为。
- 原生客户端位于 `native/`：Desktop(JVM) 目标已验证构建/运行；Android 目标可构建签名 APK，但未在真机/模拟器上完成完整运行验证。
- LaTeX 通过 KaTeX CDN 渲染；离线时退化为原文显示。
- 单用户（默认用户 `learner`）。

## 下一阶段计划

当前仓库状态：Phase 1–11 已完成（可运行 MVP + 12 次版本化迁移 + 26 个端到端测试），并包含上述开源启发增强。后续可选方向：
教材自动匹配、题库/考试（PART 8，当前明确不做）、云同步与多用户/鉴权（PART 19/21）、严格/受控专注（需 OS 权限）、PDF 标注。
