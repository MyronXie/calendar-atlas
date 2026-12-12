# Vendored dependencies

这些库以源码内联放在 `vendor/`，用于离线运行（无 npm 运行时依赖）。升级时请同时更新本表，并运行 `npm test`（含 `tests/vendor-version-test.mjs`）。

| 依赖 | 文件 | 版本 | 许可证 | 上游 |
| --- | --- | --- | --- | --- |
| Leaflet | `leaflet.js`, `leaflet.css` | **1.9.4** | BSD-2-Clause | https://leafletjs.com |
| Leaflet.markercluster | `leaflet.markercluster.js`, `MarkerCluster.css` | 未在文件内标注（随 Leaflet 1.9.x 使用） | MIT | https://github.com/Leaflet/Leaflet.markercluster |
| Leaflet.heat | `leaflet-heat.js` | **1.0.1** | MIT | https://github.com/Leaflet/Leaflet.heat |
| ical.js | `ical.min.js` | 未在文件内标注 | MPL-2.0 | https://github.com/kewisch/ical.js |
| topojson-client | `topojson-client.mjs` | 未在文件内标注 | ISC | https://github.com/topojson/topojson-client |
| pinyin-pro | `pinyin-pro.mjs` | 未在文件内标注 | MIT | https://github.com/zh-lx/pinyin-pro |
| Fuse.js | `fuse.mjs` | **7.5.0** | Apache-2.0 | https://fusejs.io |
| gcoord | `gcoord.global.prod.js`（随附 `gcoord.LICENSE`） | **1.0.7** | MIT | https://github.com/hujiulong/gcoord |
| qrcode-terminal | `qrcode-terminal/`（`package.json` 标注） | **0.12.0** | Apache-2.0 | https://github.com/gtanner/qrcode-terminal |

| Polylabel | `polylabel.mjs` | **2.0.1** | ISC | https://github.com/mapbox/polylabel |
| TinyQueue | `tinyqueue.mjs` | **3.0.0** | ISC | https://github.com/mourner/tinyqueue |

## 说明

- 能内联进 bundle 的版号已在文件中出现，`tests/vendor-version-test.mjs` 会断言这些版号。
- `leaflet.markercluster`、`ical.min.js`、`topojson-client.mjs`、`pinyin-pro.mjs` 的构建产物**未带版本号**，升级时应记录并核验来源（建议固定到具体 release 的 dist 文件，并附 SHA-256）。
- 许可证：`gcoord.LICENSE` 已随附 MIT 全文；其余以各上游仓库为准（Leaflet BSD-2-Clause、Leaflet.markercluster MIT、Leaflet.heat MIT、ical.js MPL-2.0、topojson-client ISC、pinyin-pro MIT、Fuse.js Apache-2.0、qrcode-terminal Apache-2.0）。
- 这些文件同时被桌面端静态白名单与移动构建使用，见 `tools/assets-manifest.mjs`（新增/替换 vendor 资产时需同步）。
