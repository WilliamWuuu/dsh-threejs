# DSH Three.js 场景插件

在 DeepSeek Harness 的对话中生成可编辑的 Three.js 小世界。模型用 DSH 自带的文件工具编写空间计划和场景代码，本插件提供组件检索、离线浏览器渲染、机位截图和可复现的空间与交互检查。示例是一间可以走到窗边、点亮床头灯、拉开抽屉的傍晚卧室。

## 打开卧室

在项目根目录运行以下命令。最后一行会打印独立 HTML 的绝对路径，在支持 WebGL 2 的浏览器里打开即可。渲染库、场景源码和素材均随网页嵌入。

```sh
npm ci
npm run demo
```

底部按钮切换门口、窗边和床头机位。拖动可绕观察点环视，滚轮可缩放，WASD 或方向键可移动。切到「床头细节」，点击灯罩、抽屉正面或拉手，再点一次即可复位。

## 在 DSH 中使用

插件清单锁定已联调的 DSH **0.2.2-rc.1**。工具运行在 DSH 主机上，需要该主机可启动 Google Chrome。安装依赖后，在使用的 Web 配置中加载本地仓库并重启 DSH。

```sh
dsh --version
dsh plugin --profile web add /Users/wyx/Code/dsh-three-js
dsh --profile web --dump-config
dsh --profile web
```

配置输出应包含 `# == dsh-three-js` 和 `id: three-js-scenes`。若这台 Mac 上的 `dsh --version` 没有输出，可先执行 `export PATH="/opt/homebrew/bin:$PATH"`。本机的 Homebrew Node 26.13.1 已通过联调。

开发时也可从仓库根目录通过 `dsh --profile web --patch ./dev.patch.yml` 加载源码。在插件已安装的配置中直接重启即可。要移除安装的 bundle，可运行 `dsh plugin --profile web remove dsh-three-js`。

在 DSH 里选择一个可写工作区，向模型发送以下请求。

> 请生成一间有人居住的傍晚卧室，用米建模。先用 scene_catalog 查询 procedural 模式的组件，在 my-room 中写 scene-plan.json 和 scene.js。安排门口、窗边、床头三个机位，留出走到窗边的通路，给台灯和抽屉做可逆交互。用 scene_preview 出图，运行 scene_check，按返回的对象 ID 修改源码并重新检查。最后给我 HTML 和源码位置。

| 工具 | 输入 | 结果 |
|---|---|---|
| `scene_catalog` | `mode`，可选关键字 `query`，可选 `includeExample` | 可调用的组件、尺寸、支撑面、可动部件、示例计划。请求完整示例时也会返回 JS |
| `scene_preview` | 相对当前会话目录的 `directory`，可选 `includeImages` | 各机位 PNG、相机坐标、独立 HTML、内容哈希、浏览器错误。文件由 DSH 附件服务保存，本地后端会返回路径 |
| `scene_check` | 同一个 `directory` | 物体 ID、支撑间隙、阻路位置、交互前后及复位测量值、可见像素变化量 |

文本模型使用默认的文字结果。对支持图像输入的模型，可以显式设置 `includeImages: true` 以接收截图。插件自身不调用模型 API。

## 编写场景

`scene-plan.json` 定义 `mode`、房间宽高深、相机、物体 ID、支撑关系、二维行走路线和交互探针。坐标原点在地板中心，Y 轴向上。`scene.js` 导出 `buildScene({ THREE, scene, kit, plan, interact })`。把生成的对象加入场景，在 `Object3D.name` 上写入计划使用的唯一 ID，并通过 `interact(id, callback)` 注册点击。可直接参考 [卧室计划](examples/bedroom/scene-plan.json) 和 [卧室源码](examples/bedroom/scene.js)。

- **纯代码模式**使用 `procedural`。可自由编写几何和程序纹理，也可调用 `kit.wood`、`kit.panel`、`kit.nightstand`。
- **单件素材模式**使用 `assets`。在相同工具上增加 `kit.asset('cup')`，加载版本 1 的独立陶瓷杯网格。单件素材的来源、授权、尺寸、原点和朝向记录在 [目录](assets/catalog.json) 中。示例用同一份 JS 切换杯子，便于比较。
- 浏览器提供 `three`、`three/orbit`、`three/rounded` 模块。每个场景目录由一份 JS 和一份 JSON 组成。外部 URL 和自定义相对路径模块不属于这个离线格式。

## 检查与复现

```sh
npm test
node src/cli.js preview examples/bedroom procedural
node src/cli.js check examples/bedroom procedural
node src/cli.js preview examples/bedroom assets
node src/cli.js check examples/bedroom assets
```

CLI 将 HTML、截图和 JSON 报告写入 `out/<场景>/<模式>/<内容哈希前12位>/`。哈希覆盖计划、代码、资源和查看器。检查失败会返回非零退出码。CLI 可用 `CHROME_PATH` 指定浏览器路径。DSH 可在插件行的 `config` 中设置 `executablePath`、`channel` 和 `timeoutMs`。

空间检查基于声明对象的世界坐标包围盒。支撑检查比对水平重合与垂直间隙，容差为 1.5 厘米。通行检查让相机沿指定路径用与键盘相同的移动逻辑前进，步长最多 8 厘米，行人半径 20 厘米。碰撞对象由 `solid` 声明。复杂曲面、未声明的障碍和自由环视时的镜头碰撞超出这项检查的覆盖范围。

交互检查在指定机位对物体中心进行可见性拾取，发送真实鼠标事件，再检查灯的有效强度或抽屉的世界坐标。报告同时记录相对初始画面的变化像素数（96 × 64 采样）。自动检查适合发现对象级问题，构图、材质真实感和整体偏好仍需看图或实机走查。

## 比较模型生成质量

建议将狭长单卧、双床客房、阁楼、儿童房、无障碍卧室和小开间作为六个独立题目。每题分别运行两种素材模式。每个模式保留三组结果，即 V4-Pro 配标准 DSH 工具、V4-Pro 配本插件、对照模型配相同插件。固定提示、Three.js 版本、可用资源、设备、生成预算与修改次数。标准工具组在交付后用同一检查器计分。

按题目和组别保存首次生成与最终版本、检查报告、耗时和实际费用。隐藏组名并随机展示作品，让评审完成同一条路线、开关灯和抽屉后投胜、平或负。分别报告可运行率、交互通过率、偏好票和每个合格场景的成本，把失败尝试计入分母。仓库中的手写卧室用于回归测试，模型对照实验需要独立生成样本。

## 打包与规范

```sh
npm pack
git log --oneline
```

本包直接分发可执行的 ESM 源码。`package.json` 声明 `dsh.bundle.patch` 和兼容版本，安装补丁用包名引用入口。`apply(ctx)` 声明服务注入并通过 `ctx.tools.register(defineTool(...))` 注册工具。工作区读取走 DSH 文件服务，产物走附件服务，调用取消或插件卸载会终止浏览器工作。具体约定见 [官方工具开发指南](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/tool.md) 和 [官方插件打包指南](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/publish.md)。
