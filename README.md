# DSH Three.js 场景插件

在 DeepSeek Harness 的对话中生成可编辑的 Three.js 场景。模型选择起点、编写空间计划与场景代码，插件用真实浏览器验证几何，并从固定机位返回灰模和最终材质图。仓库中的手写卧室用于回归测试。新工程与组件目录默认打开中性场景。

| `sceneType` | 生成起点 | 适用场景 |
|---|---|---|
| `general`（默认） | 中性地面和基础光照 | 展品、装置、自定义世界。非步行场景可以使用空路线 `[]` |
| `interior` | 带窗洞、灰泥、日光的空房壳 | 展厅、工作室、居住空间 |
| `landscape` | 可编辑的高度场、分层土石材质、实例化岩群、远中近三个机位 | 山谷、荒原、行星地表 |

每种起点都支持 `procedural` 和 `assets`。两者控制可用素材，独立于场景类型。

## 打开卧室

仓库里的 `examples/bedroom/` 就是一个完整的 Three.js + Vite 项目。使用 Node.js 22.12+ 或 20.19+（20.x），在场景目录里运行下列命令，再打开终端打印的本机地址。

```sh
cd examples/bedroom
npm ci
npm run dev
```

可以把整个场景目录复制到其他位置独立开发。构建和预览部署版本时，在同一目录运行 `npm run build`、`npm run preview`。静态站点在 `dist/`。入口和资源目录的组织参考 [Three.js 安装手册](https://threejs.org/manual/pages/installation.html) 和 [Vite 静态资源指南](https://vite.dev/guide/assets.html)。

底部按钮切换门口、窗边和床头机位。拖动可绕观察点环视，滚轮可缩放，WASD 或方向键可移动。

## 在 DSH 中使用

插件支持 DSH **0.2.2-rc.1** 和 **0.2.2-rc.5**。桌面版请在插件管理中安装本地目录，选择包含本插件 `package.json` 的项目根目录。工具运行在 DSH 主机上，需要该主机可启动 Google Chrome。安装依赖后，在使用的 Web 配置中加载本地仓库并重启 DSH。

```sh
dsh --version
dsh plugin --profile web add /Users/wyx/Code/dsh-three-js
dsh --profile web --dump-config
dsh --profile web
```

配置输出应包含 `# == dsh-three-js` 和 `id: three-js-scenes`。若这台 Mac 上的 `dsh --version` 没有输出，可先执行 `export PATH="/opt/homebrew/bin:$PATH"`。本机的 Homebrew Node 26.13.1 已通过联调。

开发时也可从仓库根目录通过 `dsh --profile web --patch ./dev.patch.yml` 加载源码。在插件已安装的配置中直接重启即可。要移除安装的 bundle，可运行 `dsh plugin --profile web remove dsh-three-js`。

在 DSH 里选择一个可写工作区，向模型发送以下请求。

> 请生成一处黄昏时的火星科考站。用 scene_init 在 mars-station 建立 landscape 场景，采用 procedural 模式。用 scene_catalog 查询地形与岩石组件。沿登陆点、坑口、探测车安排三个机位，声明要走过的地面和需要贴地的车轮。用 scene_check 检查路线、车轮接触和天空。用 scene_preview 的 both 模式比较三个机位的灰模和材质图。修正后用原机位再验证，最后给出项目目录和启动命令。

| 工具 | 输入 | 结果 |
|---|---|---|
| `scene_init` | `directory`、`mode`，可选 `sceneType` | 建立独立 Vite 项目。重复调用会采用已保存的场景类型，补齐缺失文件并保留已有编辑 |
| `scene_catalog` | `mode`，可选 `sceneType`、`query`、`includeExample` | 按类型浏览组件，或按关键词跨类型查询。返回所选类型的示例计划，可附上对应 JS |
| `scene_preview` | `directory`，可选 `previewPass`、`includeImages` | `beauty` 为原场景，`clay` 为中性光照灰模，`both` 为同机位配对图。每张带机位、类型及可取得的绘制次数、三角形数 |
| `scene_check` | 同一个 `directory` | 物件支撑、障碍、真实地表采样、坡度、接触误差以及机位天空远端裁切 |

文本模型使用默认的文字结果。对支持图像输入的模型，可以显式设置 `includeImages: true` 以接收截图。插件自身不调用模型 API。

## 编写场景

```text
my-room/
├── index.html          # 浏览器入口，加载 main.js
├── main.js             # 导入计划与场景，加载素材，启动查看器
├── scene.js            # 模型编写的几何、材质和灯光
├── scene-plan.json     # 布局、机位和检查项
├── viewer.js           # 相机控制、路线和支撑检查
├── kit.js              # 可复用的建模组件
├── landscape.js        # createTerrain 和 scatterRocks
├── materials.js        # plaster 和 wovenFabric
├── package.json        # three、vite 和 dev/build/preview 命令
├── package-lock.json   # npm ci 使用的锁文件
└── public/             # scene_init 在素材模式下生成
    └── models/         # cup.json 和授权说明
```

素材的网页路径省略 `public` 前缀。例如文件 `public/models/cup.json` 对应 `/models/cup.json`。需要纹理时可以添加 `public/textures/`。

`scene-plan.json` 定义 `mode`、场景范围（宽、高、深）、相机、物体 ID、支撑关系、二维行走路线。坐标原点在地板中心，Y 轴向上。`scene.js` 导出 `buildScene({ THREE, scene, kit, plan })`。把生成的对象加入场景，在 `Object3D.name` 上写入计划使用的唯一 ID。可直接参考 [卧室计划](examples/bedroom/scene-plan.json) 和 [卧室源码](examples/bedroom/scene.js)。

- **纯代码模式**使用 `procedural`。可自由编写几何和程序纹理，也可调用 `kit.wood`、`kit.panel`、`kit.nightstand`。
- **单件素材模式**使用 `assets`。在相同工具上增加 `kit.asset('cup')`，加载版本 1 的独立陶瓷杯网格。单件素材的来源、授权、尺寸、原点和朝向记录在 [目录](assets/catalog.json) 中。示例用同一份 JS 切换杯子，便于比较。
- 场景使用标准 `three` 和 `three/addons/...` 导入。DSH 直接读取根目录中的 JS、CSS、`src/` 和 `public/`，在隔离浏览器中打开项目的 `index.html`。模板用原生 ES 模块，两种预览共用源码。在独立项目里增加的 Vite 专用转换或第三方 npm 包，需要用 Vite 验证。
- 旧版目录只有 `scene.js` 和 `scene-plan.json` 时，仍可预览和导出单文件 HTML。旧计划中的交互声明会被忽略，检查报告只包含空间结果。要补齐 Vite 文件，在原目录调用相同模式的 `scene_init`。旧代码若使用 `three/orbit` 或 `three/rounded`，请把导入改为 `three/addons/controls/OrbitControls.js` 或 `three/addons/geometries/RoundedBoxGeometry.js`。

## 检查与复现

```sh
npm test
node src/cli.js preview examples/bedroom procedural
node src/cli.js check examples/bedroom procedural
node src/cli.js preview examples/bedroom assets
node src/cli.js check examples/bedroom assets
```

从插件根目录运行 `npm run demo` 会导出示例项目，并打印可复制的场景目录。CLI 将 Vite 源文件、截图和 JSON 报告写入 `out/<场景>/<模式>/<内容哈希前12位>/`。哈希覆盖计划、代码、资源和查看器。检查失败会返回非零退出码。CLI 可用 `CHROME_PATH` 指定浏览器路径。DSH 可在插件行的 `config` 中设置 `executablePath`、`channel` 和 `timeoutMs`。

### 地表与相机

在计划中用 `ground.surfaces` 指定网格或组的名称。也可在代码里标记 `mesh.userData.ground = true`。这让检查器可以区分步道、屋顶、水面与装饰。旧工程里的大型水平细分平面可自动识别，报告的 `checked.ground.source` 会标为 `inferred`。旧计划若无法识别地表，结果为 `none` 且采样数为零。新计划声明步行路线时，无法找到地面会产生问题。

```json
{
  "ground": {
    "surfaces": ["terrain"],
    "coverage": [-18, -20, 18, 20],
    "maxSlopeDegrees": 35,
    "contactTolerance": 0.05
  },
  "objects": [{"id": "left_wheel", "grounded": true}],
  "route": [[-8, -14], [-5, 4], [5, 6]]
}
```

- 路线地表检测向下投射射线，目标间距为 0.25 米，每段最多 256 步。可选的 `coverage` 按 5 × 5 个点采样指定矩形。`ground_missing` 与 `ground_slope` 给出一处出错坐标，报告包含命中数、总采样数及地表的真实包围盒。
- 对 `grounded` 接触件，检测比较其世界包围盒底部与中心正下方的地面。建议分别命名轮胎或支脚。默认坡度上限是 35°，默认接触容差是 5 厘米。普通桌面支撑继续使用 `supportedBy`，容差为 1.5 厘米。旧有的障碍检查仍沿路线每隔最多 8 厘米检查声明为 `solid` 的物件。
- 天空球可设置 `userData.sky = true`。检查器也识别常见的旧版内向大球体，并从各机位对中心和上半幅采样，返回遭遇远端裁切的机位与深度。场景背景纹理直接由渲染器绘制，无需设置天空球。
- `createTerrain` 返回同一地形网格上的 `heightAt(x,z)`。在 `buildScene` 返回 `{groundHeight: terrain.heightAt}` 后，新查看器会随地形调整行走高度。

比较材质与灰模可以运行 `node src/cli.js preview <项目目录> procedural both`。按机位保存 `id.png` 和 `id.clay.png`。灰模适合查看几何轮廓，依赖定制顶点着色器的形变可能与最终材质图有差异。

自动检查适合发现对象级问题，构图、材质真实感和整体偏好仍需看图或实机走查。

## 比较模型生成质量

建议选取展品、室内工作间、带坡度的峡谷、火星站等不同题目，在固定机位查看全景、行人视角和近景。每题分别运行两种素材模式。每个模式保留三组结果，即 V4-Pro 配标准 DSH 工具、V4-Pro 配本插件、对照模型配相同插件。固定提示、Three.js 版本、可用资源、设备、生成预算与修改次数。标准工具组在交付后用同一检查器计分。

按题目和组别保存首次生成与最终版本、检查报告、耗时和实际费用。隐藏组名并随机展示作品，让评审完成同一条路线并查看指定机位后投胜、平或负。分别报告可运行率、空间检查通过率、偏好票和每个合格场景的成本，把失败尝试计入分母。仓库中的手写卧室用于回归测试，模型对照实验需要独立生成样本。

## 打包与规范

```sh
npm pack
git log --oneline
```

本包直接分发可执行的 ESM 源码。`package.json` 声明 `dsh.bundle.patch` 和兼容版本，安装补丁用包名引用入口。`apply(ctx)` 声明服务注入并通过 `ctx.tools.register(defineTool(...))` 注册工具。工作区读写走 DSH 文件服务，截图走附件服务，调用取消或插件卸载会终止浏览器工作。具体约定见 [官方工具开发指南](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/tool.md) 和 [官方插件打包指南](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/publish.md)。
