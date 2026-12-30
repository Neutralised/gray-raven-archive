# 灰羽档案 · Gray Archive

这套博客提供三种部署方式，共用阅读页面、归档时间线、搜索、Markdown、KaTeX 和主题动效。[灰羽档案](https://neuze.icu/) 使用社区模式。复用主题时请使用自己的站名、域名和备案信息。

| 选择 | 适合谁 | 最小运行条件 | 配置示例 |
| --- | --- | --- | --- |
| 静态 | 在本地写 Markdown，发布到静态托管 | 构建时使用 Hexo 工程，发布后只需文件托管 | [静态示例](deploy/static.env.example) |
| 个人 | 通过浏览器管理和发布文章，可邀请少量协作者 | Node、SQLite 持久目录、GitHub OAuth | [个人示例](deploy/personal.env.example) |
| 社区 | 需要读者账号、评论、点赞、通知和审核 | 个人模式的基础设施，加独立社区库和站点策略 | [社区示例](deploy/community.env.example) |

以下命令在仓库根目录执行，建议使用 Node.js 22.22.3 或兼容版本。把所选示例复制到本机 `.env.static`、`.env.personal` 或 `.env.community`，替换占位符。不要覆盖已有配置或将私密文件放进公开目录。在线模式先执行 `npm ci --prefix server`。其中 sharp 用于图片处理，短信 SDK 随锁文件安装，仅在启用手机验证时加载。请保留 sharp 的平台依赖。纯静态公开稿件构建无需安装服务端包。

## 浏览时间线

首页的「最近文章」和归档列表单击直达正文。归档切换到「时间线」后，背景铺满视口。可用滚轮、触屏横滑或方向键浏览节点，选中后在右侧或手机底部预览文章。公开文章有至少两个二级标题时列出前八节，点击标题可跳读，按 Esc 关闭大纲。受保护文章仅显示公开信息，进入正文时仍按原流程解锁。

社区模式站长可在「站点设置 → 站点访问 → 时间线背景」单独保存或恢复默认。横屏与竖屏分别取景，浏览器只上传两张 JPEG 裁剪图（1600 × 900 和 900 × 1600），图片随 SQLite 备份。两张图均公开，展示蒙层不遮蔽原始裁剪内容。只在浏览归档时间线时请求当前方向的图片。默认背景继续使用主题的三角面和等高线。

## 静态发布

已有 Hexo 站点可[直接安装主题](docs/部署与协作.md#仅使用静态-hexo-主题)，使用工程的 `_config.yml`。也可用独立发布命令，要求可信的 Hexo 工程已安装依赖，包含 `source/_posts`。下例迁移同时校验旧 `public/` 中的日期式链接。

```sh
node --env-file=.env.static tools/publish-static.cjs hexo ../blog
```

全新 Markdown 工程可将 `hexo` 换为 `source`。旧址匹配失败时请先修复原工程。导出社区库可改用 `site 路径/快照.sqlite`，只读提取可公开的已发布版本。运行 `node tools/publish-static.cjs verify 发布目录`，再按终端打印的命令预览。仅上传本次发布目录里的 `public/`，确认搜索、旧址和图片可用。回滚时切回上一份完整目录。[迁移说明](docs/旧站迁移.md)

## 个人写作

注册 GitHub OAuth App，回调地址填写 `GRAY_ORIGIN` 加 `/auth/callback`。`GRAY_OWNER` 使用本人 GitHub 数字 ID。默认单人使用，`GRAY_TEAM=1` 可按 GitHub 数字 ID 授权作者与编辑。若需导入文章，先按[导入说明](docs/部署与协作.md#a2-私人在线后台)在空目录完成导入，然后启动服务。

```sh
node --env-file=.env.personal server/app.cjs
```

打开 `http://127.0.0.1:8787/studio/`，登录后保存一篇草稿，确认访客看不到，发布后再用访客窗口核对。数据库位于 `GRAY_DATA/archive.sqlite`。迁移前停服备份整个数据目录，恢复时用同一站长身份。

## 社区部署

使用独立的 OAuth App 和数据目录。默认示例使用 `dev` 预设，新库关闭注册、写作申请和收录。已有数据库以站点设置为准。首次启动前可用 `tools/deploy-community.cjs import` 导入旧站或 `restore` 恢复快照，目标必须为空。

```sh
node --env-file=.env.community tools/deploy-community.cjs check
node --env-file=.env.community server/community-site.cjs
```

访问 `http://127.0.0.1:8788/`，确认访客阅读、站长登录与站点设置。`check` 不会测试外部服务。正式环境使用 HTTPS 反代并保留 Host，只有受信任的本机代理覆盖 `X-Real-IP` 时才能开启代理信任。手机验证与邮箱验证互斥，启用后须妥善保管原配置和密钥。独立运行 `node --env-file=.env.community tools/rotate-backups.cjs watch` 开启定期快照，通过 `status` 检查。请定期异机备份，在新目录演练恢复。[上线与回退](docs/阿里云部署.md)

## 开发原则

优先改善阅读和写作。新增能力需要明确使用场景，复用现有模块，避免给其他模式增加安装步骤、配置和常驻开销。保留现有排期等低频功能，暂缓扩展。所有 `preview-*` 和身份切换演示仅供本机测试，严禁暴露到公网。

[框架精简计划](docs/框架精简计划.md) · [设计准则](design/设计准则.md) · [性能记录](docs/性能优化计划.md) · [历史版本记录](HISTORY.md)

## 目录

| 位置 | 维护内容 |
| --- | --- |
| `design/` | 各版 HTML 入口及设计记录。`site-preview.html`、`author-preview.html` 和 `cover-preview.html` 由工具生成。 |
| `design/blog/` | 阅读页面、归档、导航、站内搜索和封面图鉴。`design/reading-preview.html` 提供整站共用的页面骨架和置顶示例。 |
| `design/author/` | 写作台模板、文章管理、表单、分类与标签推荐。 |
| `design/shared/` | `catalog.js` 提供示例，`library.js` 维护草稿及展示版本。另含共享样式、背景动效、封面与按需加载的 Markdown 和 KaTeX 资源。 |
| `design/art/`、`design/katex/` | 图形插画和预排版示例使用的数学字体。 |
| `design/community/` | 头像菜单、个人资料、评论、通知与举报。 |
| `server/` | 身份与会话、文章存储、可选的社区数据表及账号逻辑。 |
| `tools/` | 启动审阅服务、社区快照、构建预览和公式排版。 |
| `tests/` | 浏览器回归测试、截图脚本和独立的性能采样脚本。 |
| `docs/性能优化计划.md` | 实测基线、优化目标、验收方法与各版本复测记录。 |
| `docs/screenshots/` | 各阶段的设计截图。 |
| `ref/` | 本地参考图，不纳入 Git。 |

## 构建与测试

```sh
node tools/build-site.cjs
node tests/run.cjs
```

构建只需 Node.js。测试使用可被 Node 解析的 Playwright 和本机 Microsoft Edge，自动创建隔离的测试环境。`node tests/test-management.cjs --screenshots` 可重新生成后台预览图，`node tests/test-workspace.cjs --screenshots` 可重新生成双入口与统一按钮预览图。测试不会读写实际浏览器配置。使用 `node tests/run.cjs --review` 可在同一轮回归中生成 v0.8 移动端截图。失败的测试文件统一列在末尾，修复后可单独重跑对应文件。

## 开发中的性能复查

v0.8 整站预览按需创建各页内容，时间线只加载附近的封面。后续开发触及资源、页面渲染、数据加载或动效时，在 [性能优化计划](docs/性能优化计划.md) 更新对应目标、证据与下一步。版本验收时补充同条件复测记录，保留旧数据供比较。

运行 `node tests/profile-site.cjs` 可单独测试首页、长文和 10 轮切页。使用 `--long` 扩展到 30 轮，`--mobile` 模拟手机视口，`--reduced` 测试减少动态效果。使用 `--scenario=reading`、`--scenario=timeline`、`--scenario=search` 或 `--scenario=idle` 可拆开测量。`--cooldown` 在每个会话结束前额外静置 60 秒采样，`--first-open` 单独测首次打开各面板的同步处理和布局时间。脚本只在测试时运行，不随主题加载。

## 可选个人名片

默认关闭。社区部署在环境文件设置 `GRAY_USER_CARDS=1`，按需另设 `GRAY_CARD_BIO=1`，重启生效。个人部署只需前一项。静态发布工具还可用 `GRAY_NAME` 提供缺失的署名。Hexo 在站点 `_config.yml` 设置 `gray_user_cards: true` 和公开的 `author` 后重新构建。静态与个人版只读公开目录，不加载账号接口，不会从社区库导出读者简介或头像。

社区文章、评论和通知中有公开内容的用户可打开名片。右上角仍为账号菜单。个人主页可预览本人名片、修改昵称、上传头像。开启简介后，点击本人名片中的介绍即可编辑。失焦或按 Enter 保存，Esc 取消，仅首尾空白变化时不提交。保存后公开，最多 32 个可见字符，禁止链接和引流，留空显示“请多多指教”。手机验证站点填写前须绑定手机。举报简介由站长在消息通知的举报记录中处理。关闭简介隐藏展示和编辑并保留已有记录，重新开启前请核对站点的公开说明。当前公开文章及可见评论、回复的非自赞计入总量，加密内容不计入。

关闭名片后保留原作者链接。首次打开名片才请求对话框代码和样式。先备份再更新服务，勿单独替换前端脚本。隔离验证可运行 `node tests/test-public-cards.cjs`。
