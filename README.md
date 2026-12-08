# 日历足迹 Calendar Atlas

把 ICS 日历整理成地点清单、地图、时间轴、排行、旅行行程和年度回顾。

## 开始使用

- **Windows** 安装 Node.js 22 或更新版本。把 `calendar.ics`、`place.csv`、`config.json` 放进项目的 `atlas-data/`，双击 `日历足迹.cmd`，选 `1` 同时启动桌面版并打开浏览器、启动手机局域网预览（终端会打印局域网地址），选 `2` 一并停止，选 `3` 查看状态。默认地址为 `http://127.0.0.1:8787/`。
- **手机** 打开网页并导入 ICS，即可查看事件和时间分布。地点表与配置可在「设置 → 数据」按需导入。浏览器保存导入副本。 [打开网页版](https://myronxie.github.io/calendar-atlas/)
- **验证** 运行 `npm test`。需要真实 DOM 的冒烟测试时，先 `npm install --include=dev`，再 `npm run test:dom`（不影响最终应用，仅开发期使用）。测试和构建直接使用仓库中的依赖。提交前运行 `npm run check`。涉及地图、触屏或发布时，使用系统 Edge 运行 `npm run verify:all`。合成数据和启动步骤见维护文档。

## 文档

- [使用说明](docs/使用说明.md) · 数据维护、筛选、触屏手势、行程和回顾
- [维护与备份](docs/维护与备份.md) · 测试、代码入口、构建、发布与恢复
- [控件参数清单](docs/控件参数清单.md) · 布局、尺寸、颜色和交互约定
- [地点维护流程](docs/地点维护流程.md) · 地点匹配、核验与写回
- [AGENTS.md](AGENTS.md) · 接手检查和改动约定

私人数据留在 `atlas-data/`，临时报告留在 `temps/`，移动构建输出到 `mobile/`。公开发布使用 `--data-less`。
