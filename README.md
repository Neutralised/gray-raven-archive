# 灰域档案 · Hexo 主题原型

[博客首页](design/site-preview.html) · [文章管理](design/author-preview.html#manage) · [写作台](design/author-preview.html) · [设计记录](design/设计记录.md) · [界面设计准则](design/设计准则.md) · [性能优化计划](docs/性能优化计划.md)

在同一个浏览器中打开整站预览，在右上角直接选择「文章管理」或「写作台」。长文目录和搜索框底部也有这两个入口，正文还可选择「编辑本文」。管理与编辑之间切换后，点击「返回原页」即可回到离开时的位置。预览支持直接打开本地 HTML，跨页面共享本地数据已在 Edge 测试。若浏览器隔离本地文件存储，可在仓库根目录运行 `python -m http.server 8080 --bind 127.0.0.1 --directory design`，访问 `http://127.0.0.1:8080/site-preview.html`。不同来源的浏览器存储彼此独立。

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
| `tools/` | 生成预览、公式排版、早期单文件演示打包。 |
| `tests/` | 浏览器回归测试、截图脚本和独立的性能采样脚本。 |
| `docs/性能优化计划.md` | 实测基线、优化目标、验收方法与各版本复测记录。 |
| `docs/screenshots/` | 各阶段的设计截图。 |
| `ref/` | 本地参考图，不纳入 Git。 |

## 构建与测试

```sh
node tools/build-site.cjs
node tests/run.cjs
```

构建只需 Node.js。测试使用可被 Node 解析的 Playwright 和本机 Microsoft Edge，自动创建隔离的测试环境。`node tests/test-management.cjs --screenshots` 可重新生成后台预览图，`node tests/test-workspace.cjs --screenshots` 可重新生成双入口与统一按钮预览图。测试不会读写实际浏览器配置。

## 开发中的性能复查

v0.8 第一阶段沿用 v0.7.2 的视觉与交互，整站预览按需创建各页内容。后续开发触及资源、页面渲染、数据加载或动效时，在 [性能优化计划](docs/性能优化计划.md) 更新对应目标、证据与下一步。版本验收时补充同条件复测记录，保留旧数据供比较。

运行 `node tests/profile-site.cjs` 可单独测试首页、长文和 10 轮切页。使用 `--long` 扩展到 30 轮，`--mobile` 模拟手机视口，`--reduced` 测试减少动态效果。使用 `--scenario=reading`、`--scenario=timeline`、`--scenario=search` 或 `--scenario=idle` 可拆开测量。`--cooldown` 在每个会话结束前额外静置 60 秒采样，`--first-open` 单独测首次打开各面板的同步处理和布局时间。脚本只在测试时运行，不随主题加载。
