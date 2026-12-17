# 灰域档案 · Hexo 主题原型

## v0.15 第一阶段 · 云端阅读性能与发布验收

阿里云实例已运行 `b3b4464a99ff`。备案处于管局审核阶段，服务仍限服务器内部使用。社区阅读页合并固定脚本和样式，按内容更新缓存。文章、账号、目录和搜索继续独立加载。开机服务、备份与版本切换见[阿里云部署](docs/阿里云部署.md)，采样结果见[性能优化计划](docs/性能优化计划.md)。

## v0.14 第三阶段 · 阿里云部署

[云端服务已部署并完成内部验收](docs/阿里云部署.md)。后续以云端为主，待备案与正式域名确认后再切换公网。下方本机试运行记录供迁移核对，两个数据库不会自动同步。

## v0.14 第二阶段 · 公网联调与外观菜单（历史记录）

[联调站](https://dev-blog.neuze.icu/) 已通过 Cloudflare Tunnel 接入本机社区服务。公开文章可直接阅读，注册、写作申请和搜索引擎收录保持关闭。站长已完成 GitHub 登录验证。重启社区服务后需重新登录。

页头「外观」菜单已在阅读页、写作台和管理页统一。使用方向键移动，Enter 选择，Esc 返回。菜单在窄屏保留图标，并会避开屏幕边缘。

[外观测试](tests/test-appearance.cjs) · [邀请注册到投稿发布的隔离测试](tests/test-invited-author.cjs)

### 站点设置与本机体验

运行 `node tools/preview-community.cjs 18914` 后，打开[独立体验站](http://127.0.0.1:18914/)，选择「登录 → 站长 → 头像 → 站点设置」。邀请制保存后可生成一次性邀请码。体验站允许切换身份，维护模式仅在有站长登录入口的正式服务上启用。请勿公开体验端口。

[开发断点与本机重启步骤](docs/v0.14-开发断点.md) · [联调手册](docs/v0.14-域名与隧道联调.md) · [设置回归测试](tests/test-site-settings.cjs)

## v0.13 · 深色外观与沉浸阅读审阅版

在页头点半明半暗的圆形「外观」，可选浅色、深色或跟随系统。初次访问为浅色。偏好保存在当前浏览器，同源的博客、写作台和管理页共享选择。窄屏保留圆形图标。选择只在当前设备生效。

打开文章，在桌面目录上方或手机章节栏最右侧点四角图标进入沉浸阅读。再次点击或按 Esc 退出。目录和弹窗展开时，Esc 优先关闭当前层。切换时保留原正文、播放状态、阅读进度和字号。离开阅读页后恢复导航。

- 本地样稿可直接打开 [站点](design/site-preview.html) 和 [写作台](design/author-preview.html)。修改模板后运行 `node tools/build-site.cjs`。
- 真实旧文用下方发布命令生成，在输出的预览命令末尾添加端口 `18805`。另开终端运行 `node tools/preview-community.cjs 18806` 体验临时社区，选择「登录 → 站长」查看写作台与后台。两个端口各自保存外观，演示数据只存内存。
- [设计准则](design/设计准则.md) · [外观和阅读测试](tests/test-appearance.cjs) · [v0.14 域名与 Cloudflare Tunnel 联调准备](docs/v0.14-域名与隧道联调.md)

## v0.12 · 静态阅读版与传输优化

运行 `node tools/publish-static.cjs hexo ../blog`，再运行终端打印的预览命令，打开[静态阅读版](http://127.0.0.1:8804/)。只发布本次生成的 `public/` 内容。该版本提供时间线、搜索、公式、专辑封面和旧址跳转，适合暂时没有常驻服务器的站点。

已在旧站之外继续写 Markdown 时使用 `source ../blog`，通过写作台更新文章时使用 `site 数据库或快照路径`。每次生成独立版本，校验公开文件的 SHA-256，排除在线上锁文章和未发布内容。静态快照需要重新生成和发布才能同步变动。[完整命令、发布边界和回退](docs/静态发布与部署.md) · [性能记录](docs/性能优化计划.md)

## v0.11 第四、五阶段 · 正式联调与部署准备

[配置模板](deploy/community.env.example) · [账号、邮件、Compose 与自动备份操作手册](docs/静态发布与部署.md) · [容器定义](compose.yaml)

`tools/site-probe.cjs` 可核对正式入口和本机 GitHub 跳转，真实测试邮件需要明确运行 `send-test`。`tools/rotate-backups.cjs` 提供独立的快照轮换进程。默认每 24 小时生成一份，保留最近 7 份，仅在启动进程后生效。现有手动快照仍可独立使用。

## v0.11 第三阶段 · 旧文与社区账号联调

运行 `node tools/preview-migration.cjs --accounts ../blog`，打开[读者预览](http://127.0.0.1:8803/)。点「注册 → 获取验证码 → 查看模拟邮件」，使用测试密码注册后，可以在旧文下留言、查看「我的评论」，也可以申请写作。GitHub 与邮件均为本机模拟。需要体验站长时，使用下方第一阶段的独立副本。

正式 B+ 站点使用 `tools/deploy-community.cjs` 从 Hexo 导入公开文章，支持部署前检查和快照恢复。使用前请阅读[首次导入与恢复](docs/旧站迁移.md#b-社区站首次导入与恢复)及[正式账号配置](docs/账号与访问控制.md#b-独立社区配置)。

## v0.11 第二阶段 · 正文兼容与音乐卡片，已确认

用下方迁移命令打开副本，或重新打开第一阶段的演练库。两种版本都能将原站网易云单曲显示为音乐卡片，保留旧目录链接。在写作台点 ♫ 插入歌曲，收起时自动显示专辑图。把光标放到播放器代码前，点「图片」可指定自己的封面。自动取图失败时保留默认唱片，阅读页展开后才加载官方播放器。

引用和普通段落兼容闭合星号前的空格。静态构建、在线正文与写作预览共用 HTML 排版规则。[可用标签、音乐和封面示例](docs/旧站迁移.md#正文与音乐卡片) · [设计记录](design/设计记录.md) · [性能记录](docs/性能优化计划.md)

## v0.11 第一阶段 · 旧站迁移演练，已确认

运行 `node tools/preview-migration.cjs ../blog` 后，打开[迁移核对](http://127.0.0.1:8800/migration/)或[副本首页](http://127.0.0.1:8800/)。标题打开新址，「旧址试读」检查日期链接，「章节定位」使用原站的章节标识。可以在首页登录体验站长，进入文章管理修改副本。仅限本机使用。

每次指定源目录会建立独立副本。重新打开已有副本时使用启动日志中的 `--resume` 命令。演练会核对旧站公开页面、建立快照、在试验库撤回文章，再从快照恢复到审阅库。不会回写原博客或连接正式账号。详见[迁移和回滚](docs/旧站迁移.md)。

## v0.10.7 在线文章密码保护，已确认

在项目根目录运行 `node tools/preview-protected.cjs`，打开[本机预览](http://127.0.0.1:8799/)。首页和时间线用各篇原封面的高斯模糊副本叠加半透明单色锁。示例文章[山谷里的第二条路径](http://127.0.0.1:8799/posts/valley/)的初始密码为 `valley-0617`。这个端口仅供本机体验，数据单独保存在 `.gray/protected-preview/community.sqlite`。请使用演示密码。

- 在线文章解锁后没有单篇阅读时限。当前会话中刷新或返回文章可继续阅读，点「重新上锁」可结束授权。选择「登录 → 读者」后，从[消息通知](http://127.0.0.1:8799/#messages)打开回复，解锁后会滚动到对应楼层。
- 选择「登录 → 站长」，从头像菜单进入[写作台](http://127.0.0.1:8799/studio/?edit=valley)或[文章管理](http://127.0.0.1:8799/studio/#manage)。点击「阅读权限」或标题下的权限文字，设置密码后更新发布。体验库会保留改动，重启不会还原初始密码。
- [静态加密对照](http://127.0.0.1:8799/posts/ridge/)的口令为 `ridge-0617`。在线保护由服务器验证，数据库和导出文件仍含可读正文。[使用与边界](docs/账号评论与文章加密.md#在线文章密码保护) · [设计与截图](design/设计记录.md) · [性能记录](docs/性能优化计划.md)

## v0.10.6 邮箱验证与密码找回，已确认

运行 `node tools/preview-accounts.cjs --verify` 并打开[本机预览](http://127.0.0.1:8798/)。从「注册」获取验证码，点「查看模拟邮件」填入，使用专用测试密码注册。在[个人主页](http://127.0.0.1:8798/#me)检查「账号安全」，退出后通过「登录 → 忘记密码」设置新密码，再用原账号登录。

模拟邮箱随浏览器分配，不会对外发信。每个浏览器配置文件对应一个地址，另开独立隐私窗口可体验另一个地址。数据保存在 `.gray/verification-preview/community.sqlite`。原账号和长讨论实例仍各自独立。

[注册验证](docs/screenshots/v0106-mail.png) · [找回密码](docs/screenshots/v0106-reset.png) · [手机找回](docs/screenshots/v0106-mobile.png) · [启用条件与验证范围](docs/账号与访问控制.md#邮箱验证与密码找回)

## v0.10.5 长讨论与图片空间审阅版

首次使用在线服务，在 `server` 目录运行 `npm ci`，再回到项目根目录运行 `node tools/preview-community.cjs --long`。静态 Hexo 主题无需安装这个子目录的依赖。

- 打开[长讨论中的第 77 条回复](http://127.0.0.1:8797/posts/sample-wave/#comment-77)，点浅蓝引用回到第一条，再试「下一页」和「最新」。
- 选择「登录 → 读者」，打开[消息通知](http://127.0.0.1:8797/#messages)。首次读取 26 条中的 20 条后还剩 6 条未读。到[我的评论](http://127.0.0.1:8797/#my-comments)筛选回复，或到[个人主页](http://127.0.0.1:8797/#me)更换头像查看图片空间。切换为站长后可体验[举报记录](http://127.0.0.1:8797/#moderation)。
- 仅供本机体验，虚构身份和数据保存在 `.gray/discussion-preview/community.sqlite`。与下方实例隔离，重启后保留改动。

[桌面通知](docs/screenshots/v0105-inbox.png) · [手机讨论](docs/screenshots/v0105-mobile.png) · [图片空间](docs/screenshots/v0105-space.png) · [使用与配置](docs/账号评论与文章加密.md#长讨论与图片空间) · [性能采样](docs/性能优化计划.md)

## v0.10.4 账号与访问控制审阅版

运行 `node tools/preview-accounts.cjs`，打开[账号预览](http://127.0.0.1:8796/)。在页头注册专用测试账号，密码至少 12 位。进入[个人主页](http://127.0.0.1:8796/#me)的「账号安全」体验修改密码、模拟绑定 GitHub、查看和退出其他设备。此实例没有角色选择器，模拟授权只使用当前浏览器的本机身份。账号保存在独立数据库中，重启后需重新登录。

[登录窗](docs/screenshots/v0104-login.png) · [账号安全](docs/screenshots/v0104-security.png) · [手机个人主页](docs/screenshots/v0104-mobile.png) · [修改密码](docs/screenshots/v0104-password.png) · [体验与配置说明](docs/账号与访问控制.md)

B+ 社区入口 `server/community-site.cjs` 需单独配置 GitHub OAuth 和站长编号，使用全新数据库。默认的私人站点及下方演示入口保持独立。请勿把带有模拟身份的预览服务公开。

## v0.10.3 社区审阅 · 本机保存与备份

运行 `node tools/preview-community.cjs --persist`，打开[持久化预览](http://127.0.0.1:8795/)。在右上角注册试用账号或选择体验身份。[个人主页](http://127.0.0.1:8795/#me)可查看站内编号、更换头像、申请写作。[我的评论](http://127.0.0.1:8795/#my-comments)和[消息通知](http://127.0.0.1:8795/#messages)可直达文章中的讨论。评论与回复通过本地规则检查后立即发布。[加密示例](http://127.0.0.1:8795/posts/ridge/)口令为 `ridge-0617`。

- **保留改动**　账号、头像、申请、授权、工作稿、评论、举报和通知保存在 `.gray/community-preview/community.sqlite`。重启后需重新登录。运行 `node tools/backup-community.cjs` 创建并校验独立快照。[备份与恢复说明](docs/账号评论与文章加密.md#备份与恢复)
- **临时体验**　运行 `node tools/preview-community.cjs` 打开[临时预览](http://127.0.0.1:8792/)。关闭服务后清空数据。旧的临时实例和持久化实例相互独立。
- **仅限本机**　能连接预览服务的人都可以选择站长身份。请使用专用测试密码，勿将服务或数据目录公开。正式入口保持 GitHub 登录与原有权限设置。

[登录提示](docs/screenshots/v0103-login.png) · [手机个人主页](docs/screenshots/v0103-profile.png) · [评论汇总](docs/screenshots/v010-history.png) · [消息通知](docs/screenshots/v010-notifications.png) · [手机定位](docs/screenshots/v010-located.png) · [举报记录](docs/screenshots/v010-reports.png)

[体验方法、静态加密配置与后续计划](docs/账号评论与文章加密.md) · [头像菜单](docs/screenshots/v010-menu.png) · [手机主页](docs/screenshots/v010-profile-mobile.png) · [头像裁剪](docs/screenshots/v010-crop.png) · [成员管理](docs/screenshots/v010-members.png) · [搜索](docs/screenshots/v010-search.png) · [全屏弹窗](docs/screenshots/v010-unlock.png)


## v0.9 审阅版 · 先私人写作，再邀请协作

[部署与协作指南](docs/部署与协作.md) · [访客首页](docs/screenshots/v09-guest.png) · [成员管理](docs/screenshots/v09-members.png) · [审核队列](docs/screenshots/v09-review.png) · [手机投稿](docs/screenshots/v09-author.png)

运行 `node tools/preview-team.cjs`，打开 [A2 私人博客](http://127.0.0.1:8790/) 或 [B 邀请协作](http://127.0.0.1:8791/)。从页脚「成员登录」进入。演示使用独立的虚构身份和临时数据，重启即清空。正式服务使用 `node --env-file=.env server/app.cjs`，默认只有指定站长可登录。请勿将演示服务暴露在公网。

`scripts/gray.js` 是 Hexo 主题入口，`theme/` 负责读取和构建公开文章，`server/` 负责身份、授权与持久化。`tests/test-hexo.cjs` 需要可解析的 Hexo 安装，设置 `GRAY_HEXO` 指向现有工程时也会进行只读兼容检查。使用 Node.js 22.22.3、Hexo 8.1.1、Playwright 和 Edge 验收。

## v0.8 浏览器本地原型

[v0.8 交互审阅](docs/review-v08.html) · [博客首页](design/site-preview.html) · [文章管理](design/author-preview.html#manage) · [写作台](design/author-preview.html) · [设计记录](design/设计记录.md) · [界面设计准则](design/设计准则.md) · [性能优化计划](docs/性能优化计划.md)

在同一个浏览器中打开整站预览，在右上角直接选择「文章管理」或「写作台」。长文目录和搜索框底部也有这两个入口，正文还可选择「编辑本文」。管理与编辑之间切换后，点击「返回原页」即可回到离开时的位置。预览支持直接打开本地 HTML，跨页面共享本地数据已在 Edge 测试。若浏览器隔离本地文件存储，可在仓库根目录运行 `python -m http.server 8080 --bind 127.0.0.1 --directory design`，访问 `http://127.0.0.1:8080/site-preview.html`。不同来源的浏览器存储彼此独立。

## 体验 v0.8

在[审阅页](docs/review-v08.html)切换长文、写作台、归档时间线，选择 320、390、736 px 或可用全宽。宽度受当前窗口限制，标尺显示实际尺寸。也可以在桌面浏览器直接打开各预览 HTML。使用上面的本地服务器时，网页根目录是 `design/`，审阅页需另外从文件系统打开。

- **阅读**　在正文前切换字号。吸顶目录右侧的左右箭头可跳到相邻章节。
- **写作**　选择「收起设置」腾出正文空间，切换到实时预览后再返回。试写时请新建文章，编辑器会自动保存。
- **归档**　在列表与横向时间线之间切换。卡片区支持滚轮或触摸横滑，键盘聚焦后可使用方向键、Home 和 End。

## 文章如何流转

1. 写作台自动保存本地工作稿。用「加入博客预览」或「更新博客预览」展示当前版本。已经打开的其他博客标签页刷新后可见。
2. 在管理页按状态、关键词、分类筛选文章。勾选后可设置优先级、替换分类、追加标签、更新展示版本、转为草稿或放入回收站。切换筛选会清空勾选。批量修改元数据不会同步未完成的正文。
3. 优先级为 0 到 99 的整数。首页展示优先级最高的文章，同级优先选择日期较新的文章。时间线仍按日期排序。回收站可还原文章，彻底删除需要再次确认。
4. 分类可输入新名称。标签用回车、逗号或顿号分隔。上下方向键选择推荐项，回车确认。导出的 Markdown 包含日期、分类、标签、优先级和封面设置。`priority` 是此原型采用的字段，接入 Hexo 后由主题读取。

所有操作都保存在当前浏览器，未连接远端账号、真实文章目录或发布服务。清除浏览器站点数据会丢失本地改动。请导出重要文章并单独保存自选封面。对预览自带的示例执行删除只影响当前浏览器的文章库，仓库中的示例源文件保持不变。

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
