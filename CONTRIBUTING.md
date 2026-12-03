# 贡献指南

使用 Node.js 24.9+、npm 和可由 Playwright 启动的 Google Chrome。在仓库根目录运行以下命令。

```sh
npm ci
npm test
npm run check
```

## 修改场景或检查器

- 新起点放在 `templates/<类型>/`，在 `src/plan.js` 中登记，并更新 `src/project.js`、工具的场景类型说明和 README。起点应能导出为独立 Vite 工程。
- `examples/bedroom/` 含手写回归场景，其中的 `viewer.js`、`kit.js`、`mounts.js` 和入口文件也供各类起点共用。修改它们后，请检查已有工程和新起点。
- 在 `test/` 添加可复现的几何案例。给出预期状态、对象名、测量或容差。提报误判时附上最小计划与场景源码、实际报告和触发命令；涉及外观时附同机位截图。

## 验证发行包

`npm pack` 生成的 tgz 是交付给 DSH 的文件。在独立的 DSH profile 中安装该文件，检查配置含 `three-js-scenes`，并运行工作台检查。CI 在两个声明支持的宿主版本上验证打包和配置加载，上传验证通过的安装包供下载。
