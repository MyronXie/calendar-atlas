# 日历足迹 Calendar Atlas

把 ICS 日历整理成地点清单、地图、时间轴、排行、旅行行程和年度回顾。

## 开始使用

- **Windows** 安装 Node.js 22 或更新版本。把 `calendar.ics`、`place.csv`、`config.json` 放进项目的 `atlas-data/`，双击 `日历足迹.cmd` 后选 `1`：首次同时启动桌面版（默认 `http://127.0.0.1:8787/`）和手机局域网预览（终端打印局域网地址），之后保留正在运行的本项目桌面版、只重建无私人数据的手机预览，并在本项目预览已运行时重新启动它；改完源码再次选 `1`，手机在同一网络刷新 8790 页面即可获取界面更新。选 `2` 一并停止，选 `3` 重启两端。局域网预览不会更新已安装的线上 Pages PWA，也不会自动同步私人日历和地点等数据。
- **手机** 首次打开网页可从电脑导入数据包，也可以只导入 ICS 查看事件和时间分布。地点表与配置可在「设置 → 数据」按需导入。浏览器保存导入副本。 [打开网页版](https://myronxie.github.io/calendar-atlas/)
- **验证** 运行 `npm test`（默认基础 core 档，免安装）。需要真实 DOM 的冒烟测试时，先 `npm install --include=dev`，再 `npm run test:dom`（不影响最终应用，仅开发期使用）。测试和构建直接使用仓库中的依赖。提交前运行 `npm run check`。涉及地图、触屏或发布时，使用系统 Edge 运行 `npm run verify`（日常 core 验证；旧名 `verify:all` 兼容）；需要完整覆盖时运行 `npm run verify:full`（单元、DOM、地图 E2E、共享控件专项与 PWA 全量）。统一入口为 `test:unit`、`test:dom`、`test:e2e`、`test:pwa` 及其 `:full`，`test:controls` 为共享控件专项；旧 PWA 名保留兼容，显式 `--core`/`--full` 优先于环境变量。合成数据和启动步骤见维护文档。

## 文档

- [使用说明](docs/使用说明.md) · 数据维护、筛选、触屏手势、行程和回顾
- [维护与备份](docs/维护与备份.md) · 测试、代码入口、构建、发布与恢复
- [控件参数清单](docs/控件参数清单.md) · 布局、尺寸、颜色和交互约定
- [地点维护流程](docs/地点维护流程.md) · 地点匹配、核验与写回
- [项目交接](docs/项目交接.md) · 当前版本状态、改版进度与产品决策
- [AGENTS.md](AGENTS.md) · 接手检查和改动约定

地点主库 `place.csv` 采用 10 列格式，`firstShown`/`lastShown` 已移除，界面上的首次记录与最近记录由应用按当前导入日历计算；旧的 12 列文件仍可读取，迁移前先备份 `atlas-data/place.csv`。

私人数据留在 `atlas-data/`，临时报告留在 `temps/`，移动构建输出到 `mobile/`。公开发布使用 `--data-less`。
