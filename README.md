# DSH Three.js 场景插件

在 DeepSeek Harness 的对话中生成可编辑的 Three.js 场景。模型选择起点、编写空间计划与场景代码，插件用真实浏览器验证几何，并从固定机位返回灰模和最终材质图。仓库中的手写卧室用于回归测试。新工程与组件目录默认打开中性场景。

## 先跑通一个场景

在仓库根目录使用 Node.js 24.9+ 和 Google Chrome。下列命令生成同一个室内工作台，检查桌脚、台灯底座与通行路线，再从三个机位各导出一对成片和灰模。

```sh
npm ci
npm run check
node src/cli.js preview --starter interior procedural both
```

第一次检查应显示 `Scene check: passed` 并以状态码 0 结束。终端会打印工程输出路径。目录里有可编辑的 `scene.js`、`scene-plan.json`、`check.json` 和截图。进入该目录执行 `npm ci`、`npm run dev` 可打开工程。Chrome 位于自定义目录时，将 `CHROME_PATH` 设为浏览器可执行文件的绝对路径。

| 工作台主视角 | 同机位灰模 |
|---|---|
| ![窗光下的桌面、便签和台灯](docs/images/workbench.jpg) | ![相同视点的灰模显示桌面和台灯的几何轮廓](docs/images/workbench-clay.jpg) |

在 DSH 中可以从这句需求开始：“做一间带窗的工作室，把台灯放在桌面上，检查桌脚和灯座，给我可编辑工程和一张桌边成图。”上图是仓库内置起点的实际渲染。

### 复现一只悬空的桌脚

复制上一步输出的工程。在副本的 `scene.js` 中找到 `const table = kit.table()`，紧接着加入一行：

```js
table.body.children.find(part => part.userData.mountContact === 'front_left').position.y += 0.06
```

回到插件根目录，运行 `node src/cli.js check <副本目录>`。检查应返回 `failed`（退出码 1），并指出 `table` 的 `front_left` 与 `floor` 相距 `0.06` 米。删去新增的一行再执行同一命令，应恢复为 `passed`。

## 选择起点

| `sceneType` | 生成起点 | 适用场景 |
|---|---|---|
| `general`（默认） | 中性地面和基础光照 | 展品、装置、自定义世界。非步行场景可以使用空路线 `[]` |
| `interior` | 带窗洞和日光的房间，四脚桌和台灯由安装关系定位 | 展厅、工作室、居住空间 |
| `bedroom` | 带入口、床和顶灯的卧室 | 验证通行、门把手、睡枕与毯面 |
| `landscape` | 可编辑的高度场、分层土石材质、实例化岩群、远中近三个机位 | 山谷、荒原、行星地表 |

每种起点都支持 `procedural` 和 `assets`。两者控制可用素材，独立于场景类型。

## 打开手写卧室回归样例

仓库里的 `examples/bedroom/` 是独立的 Three.js + Vite 工程。它保留了旧式组合家具，两种素材模式的检查预期均为 `unverified`（退出码 2）。如需全部通过的卧室示例，运行 `node src/cli.js check --starter bedroom`。使用 Node.js 22.12+ 或 20.19+（20.x），在场景目录里运行下列命令，再打开终端打印的本机地址。

```sh
cd examples/bedroom
npm ci
npm run dev
```

可以把整个场景目录复制到其他位置独立开发。构建和预览部署版本时，在同一目录运行 `npm run build`、`npm run preview`。静态站点在 `dist/`。入口和资源目录的组织参考 [Three.js 安装手册](https://threejs.org/manual/pages/installation.html) 和 [Vite 静态资源指南](https://vite.dev/guide/assets.html)。

底部按钮切换门口、窗边和床头机位。拖动可绕观察点环视，滚轮可缩放，WASD 或方向键可移动。

## 在 DSH 中使用

插件支持 DSH **0.2.2-rc.1** 和 **0.2.2-rc.5**。在安装了 DSH 和 pnpm 的主机上，从本版源码根目录打包并安装。已有 `dsh-threejs-0.10.0.tgz` 的用户可在文件所在目录从第三行开始。

```sh
npm ci
npm pack
dsh plugin --profile web add ./dsh-threejs-0.10.0.tgz
dsh --profile web --dump-config
dsh --profile web
```

配置输出应包含 `# == dsh-threejs` 和 `id: three-js-scenes`。桌面版也可在插件管理中选择已安装依赖的源码根目录。浏览器运行在 DSH 主机上。

从 0.8 升级时，先用 `dsh plugin --profile web remove dsh-three-js` 移除旧包名，再按上面的命令安装。0.9 已使用新包名，可直接安装新包并重启。已有场景可直接检查；运行时文件的合并方式见下文。

开发时也可从仓库根目录通过 `dsh --profile web --patch ./dev.patch.yml` 加载源码。在插件已安装的配置中直接重启即可。要移除安装的 bundle，可运行 `dsh plugin --profile web remove dsh-threejs`。

在 DSH 里选择一个可写工作区，用自然语言描述想要的 3D 场景即可。主题、物件、氛围、机位和交付形式按需写，模型会为省略的细节选用合理默认值。

> 请生成一处黄昏时的 3D 火星科考站。登陆点有一条人在地面上能走通的路线，经过坑口通往探测车。分别从这三个位置看过去，能看出科考站、陨石坑和车轮与地面的关系。最后给我三张成图、可编辑的项目和启动方式。

插件在 DSH 的系统提示中提供建项目、选材、空间检查和预览的流程，由模型调用下表的工具。

| 工具 | 输入 | 结果 |
|---|---|---|
| `scene_init` | `directory`、`mode`，可选 `sceneType` | 建立独立 Vite 项目。重复调用会采用已保存的场景类型，补齐缺失文件并保留已有编辑 |
| `scene_catalog` | `mode`，可选 `sceneType`、`query`、`includeExample` | 按类型浏览组件，或按关键词跨类型查询。返回所选类型的示例计划，可附上对应 JS |
| `scene_asset_search` | 英文 `query`，可选 `kind`（`material` 或 `model`）、`limit`、`includeImages` | 检索 Poly Haven，返回候选图、标签、实物尺寸（如有），以及可导入的规格和字节数 |
| `scene_asset_import` | `directory`、搜索得到的 `id`，可选 `resolution`（默认 `1k`，也支持 `2k`） | 将整套材质或家具保存到素材模式项目，返回本地路径、来源、许可、校验值和复用状态 |
| `scene_preview` | `directory`，可选 `previewPass`、`includeImages` | `beauty` 为原场景，`clay` 为中性光照灰模，`both` 为同机位配对图。每张带机位、类型及可取得的绘制次数、三角形数 |
| `scene_check` | 同一个 `directory` | 物件支撑、实体穿入、装配连接、检查覆盖、光源清单、行走障碍和地表检查 |

文本模型使用默认的文字结果。对支持图像输入的模型，可以显式设置 `includeImages: true` 以接收截图。插件自身不调用模型 API。

## 在房间里使用联网素材

> 请做一间 3D 阅读室。阴天的自然光从高窗落在灰泥墙和深色木地板上，窗边的扶手椅旁放一杯咖啡。地板和椅子用合适的现成素材。从门口留一条通往扶手椅的过道，最后给我一张从门口拍的成图。

在 DSH 中可用简短的英文词组搜索，例如 `wood floor` 或 `arm chair`。模型可查看 `includeImages` 返回的候选图，按色调、纹理和用途选材。选择列有可用规格的结果。每套原始下载最多 20 MiB，整个项目预览上限为 128 MiB。搜索和首次导入需要 DSH 主机能连接 Poly Haven。工具会校验完整下载并将资源一次写入项目，同一 ID 和分辨率的后续导入会校验并复用本地副本。材质和 glTF 的依赖随项目一起保存。素材来自 Poly Haven，许可为 CC0。[Powered by Poly Haven](https://polyhaven.com/our-api) · [素材许可](https://polyhaven.com/license)

下面是把素材应用到已有房间的写法。将示例路径换成导入工具返回的 `path`。在 `scene.js` 顶部导入加载函数，在 `async buildScene` 中设置地板的材质并加入椅子。

```js
import {loadMaterial, loadModel} from './external-assets.js'

// 在 async buildScene 中，floor 是已加入场景的具名地板网格。
floor.material = await loadMaterial('/assets/polyhaven/wood_floor/1k.json', {
  surfaceMeters: [plan.room[0], plan.room[2]]
})
const chair = await loadModel('/assets/polyhaven/ArmChair_01/1k.json', {
  name: 'reading_chair', floorContacts: true
})
scene.add(chair)
```

`surfaceMeters` 是 UV 从 0 到 1 在当前表面覆盖的宽和高（米）。加载器按素材的物理尺寸重复贴图，并分别处理颜色、粗糙度和 OpenGL 法线。素材缺少尺寸时显式传入 `tileMeters: [宽, 高]`。默认保留模型原始米制比例，可用 `heightMeters` 指定实际摆放高度。

把 `{"id":"reading_chair","solid":true,"mount":{"on":"floor","at":[-1,-2],"turn":25}}` 加入计划的 `objects`。`floorContacts` 适用于直立且底部四周应接触支撑面的刚性家具，取本地底座四个区域中各自最低的实际网格顶点。检查报告会给出各采样点对支撑面的间隙。这种采样不能区分同一区域内的多只脚。特殊支座可手动标注接触件。已有 0.5 项目使用此选项前需把新版起点的 `mounts.js` 合并到项目中。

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
├── external-assets.js  # 素材模式下加载本地材质与模型
├── package.json        # three、vite 和 dev/build/preview 命令
├── package-lock.json   # npm ci 使用的锁文件
└── public/
    ├── LICENSE.dsh-threejs # 模板代码的 MIT 声明，构建时复制到 dist/
    ├── models/         # cup.json 和授权说明
    └── assets/polyhaven/   # 导入后出现，内含资源和来源记录
```

素材的网页路径省略 `public` 前缀。例如文件 `public/models/cup.json` 对应 `/models/cup.json`。需要纹理时可以添加 `public/textures/`。

`scene-plan.json` 定义 `mode`、场景范围（宽、高、深）、相机、物体 ID、支撑关系、二维行走路线。坐标原点在地板中心，Y 轴向上。`scene.js` 导出 `buildScene({ THREE, scene, kit, plan })`。把生成的对象加入场景，在 `Object3D.name` 上写入计划使用的唯一 ID。可直接参考 [卧室计划](examples/bedroom/scene-plan.json) 和 [卧室源码](examples/bedroom/scene.js)。

- **纯代码模式**使用 `procedural`。可自由编写几何和程序纹理，也可调用 `kit.wood`、`kit.panel`、`kit.nightstand`。
- **素材模式**使用 `assets`，支持导入外部材质与模型，也提供 `kit.asset('cup')`，加载版本 1 的独立陶瓷杯网格。单件素材的来源、授权、尺寸、原点和朝向记录在 [目录](assets/catalog.json) 中。示例用同一份 JS 切换杯子，便于比较。
- 场景使用标准 `three` 和 `three/addons/...` 导入。DSH 直接读取根目录中的 JS、CSS、`src/` 和 `public/`，在隔离浏览器中打开项目的 `index.html`。模板用原生 ES 模块，两种预览共用源码。在独立项目里增加的 Vite 专用转换或第三方 npm 包，需要用 Vite 验证。
- 旧版目录只有 `scene.js` 和 `scene-plan.json` 时，仍可预览和导出单文件 HTML。旧计划中的交互声明会被忽略，检查报告只包含空间结果。要补齐 Vite 文件，在原目录调用相同模式的 `scene_init`。旧代码若使用 `three/orbit` 或 `three/rounded`，请把导入改为 `three/addons/controls/OrbitControls.js` 或 `three/addons/geometries/RoundedBoxGeometry.js`。

## 检查与复现

`scene_check` 和 CLI 报告中的 `summary` 汇总地表采样、确定问题和待复核对象。CLI 将摘要发到标准错误，完整 JSON 保存在输出目录。报告的 `environment` 记录插件和 Chrome 版本，新生成工程的 `package.json` 记录 `dshScene.templateVersion`。

`landscape` 起点的地表与路线能够单独验证，实例化岩群会留下待复核关系，总状态预期为 `unverified`。可先看摘要中的对象名，再在 `checked.physical.coverage` 中定位几何对。

```sh
npm test
node src/cli.js preview examples/bedroom procedural
node src/cli.js check examples/bedroom procedural
node src/cli.js preview examples/bedroom assets
node src/cli.js check examples/bedroom assets
```

从插件根目录运行 `npm run demo` 会导出示例项目，并打印可复制的场景目录。CLI 将 Vite 源文件、截图和 JSON 报告写入 `out/<场景>/<模式>/<内容哈希前12位>/`。哈希覆盖计划、代码、资源和查看器。检查失败会返回非零退出码。CLI 可用 `CHROME_PATH` 指定浏览器路径。DSH 可在插件行的 `config` 中设置 `executablePath`、`channel` 和 `timeoutMs`。

### 用关系摆放物件

运行 `npm run check` 可以在 Chrome 中检查完整的室内起点，报告列出四只桌脚和灯座。运行 `node src/cli.js preview --starter interior procedural both` 可导出独立 Vite 工程及同机位材质图、灰模图。

在 JS 中创建组件并给物件、承托网格命名。下例中的地板是水平盒体，顶面朝向本地 +Y。

```js
const {body, top} = kit.table({height: 0.78})
body.name = 'table'
top.name = 'table_top'
const lamp = kit.tableLamp()
lamp.name = 'lamp'
scene.add(body, lamp)
```

在计划的 `objects` 中写出安装关系。查看器读取支撑网格，先安装桌子，再安装台灯。移动或旋转支撑物后，下一次绘制会更新依附它的物件。桌面高度和每只桌脚的长度都由桌子组件管理。

```json
[
  {"id":"floor","placementRole":"foundation"},
  {"id":"table","solid":true,"mount":{"on":"floor","at":[1.5,-2.4],"turn":30}},
  {"id":"table_top"},
  {"id":"lamp","mount":{"on":"table_top","at":[0.27,-0.08]}}
]
```

- `on` 指向计划中具名的支撑网格。`face`（默认 `top`）是支撑面的方向，`from`（默认 `bottom`）是组件的安装侧。壁挂物可选 `front/back`，吊装可选 `bottom/top`。各面按网格本地坐标命名，前为 +Z，右为 +X。
- `at` 是从支撑网格包围盒中心起算的两个本地切向偏移，顶面使用 X、Z，正面使用 X、−Y。旋转和缩放由查看器换算。`turn` 是绕安装法线的角度，单位为度，默认 0。安装时对真实三角面投射射线；位于孔洞或伸出边缘的接触点会得到相应诊断。
- 制作可复用组件时，用 `kit.contact(footMesh,'front_left')` 标记每只真实支脚或安装底座。标签作用域为该组件，可以在别的桌子上重复使用。独立的单网格物件使用中心截线上的表面接触点。多件组合体应标出需要接触的各个部件。中心截线适合普通脚垫、灯座；空心底座可拆成带标签的实际接触件。
- `checked.placements.measurements` 返回物件、接触标签、目标表面和实测间隙（米，正数为悬空，负数为穿入）。默认安装容差为 1.5 厘米。检测基于普通刚性网格；实例化、蒙皮组件及自定义着色器形变的接触需要单独建模。这项检查验证指定的接触点，稳定性和承重需要另外评估。
- `placementRole: "foundation"` 用于固定场景基准，`"free"` 用于有意悬空的物件，两者列在 `exempt`。登记为可行走表面只说明路线可以经过它。报告按独立组件和计划中的命名物件检查关系覆盖，列出未验证物件并统计未登记的匿名组件。
- `scene_check` 的 `status` 为 `passed`（CLI 退出码 0）、`failed`（1）或 `unverified`（2）。只有通过时 `ok` 才为真。旧工程可直接预览和检查；旧的组合体包围盒检查及遗漏的关系会标为未验证。已有 Vite 工程要采用主动安装，请对照新版模板合并 `viewer.js`、`kit.js` 并补入 `mounts.js`。重复初始化会保留已有文件。

### 柜上物件、固定零件和室内灯光

从 0.7 开始，`scene_check` 读取实际绘制的场景，检查同一家具组下面的物件。独立移动的功放、唱片叠等各自取名，分别在计划中声明与柜顶的支撑关系。固定零件可以通过 `joinedTo` 声明装配对象。例如下面的桌架已经通过 `mount` 安装在地面上，三个 ID 分别对应实际存在的网格或组。

```json
[
  {"id":"desk_frame","mount":{"on":"floor"}},
  {"id":"drawer_box","joinedTo":"desk_frame"},
  {"id":"drawer_front","joinedTo":"drawer_box"}
]
```

`joinedTo` 检查声明的两件是否接触，允许这对零件有装配穿入。该声明不会移动零件。抽屉若要打开，还需要制作盒体、侧板和承托结构。可整件移动的物品应单独登记，即使它们在 Three.js 中同属一个父节点。

- `interpenetration` 表示两个独立物件有实际重叠证据。`disconnected_joint` 指向未连接的指定零件。`detached_component` 指向一组与支撑和周围几何均隔开的零件，并给出保守的最小间隙。
- `checked.physical.review` 列出需复核的关系。旧项目里同组零件的重叠会给出 `internal_overlap`，可按用途判断是合法接合还是两个物件穿模。检查 Vite 项目时会尽量返回添加物件的 `scene.js` 行号，重复位置合并并标出次数。
- 几何判断使用 2 毫米容差。盒体使用分离轴测试，其他闭合网格沿采样线检查真实三角面之间的内部区间。`overlapMeters` 分别表示分离轴上的位移量或一段内部重合长度。采样未能确认的候选、未验证的连接和预算中止会反映在覆盖报告和状态中。开放曲面、实例、蒙皮及形变网格的体积受限。单个制造件可用 `userData.rigidPart=true` 标注内部接合，排除的内部范围会列入覆盖报告。把柜面上的独立物品放在这个标记之外。
- `passed` 描述报告中实际执行的检查。检查器可以测出面板悬空，无法从一块板推断作者原本想做几层抽屉。需要传达内容的道具可用 `kit.writtenNote(['工单 017','检查唱针'])` 绘制文字。
- 查看器保留网格的 `castShadow` 和 `receiveShadow`。自建物件按需要显式启用两项，窗玻璃和背景板可关闭投影。用 `userData.lightRole` 标记 `daylight`、`fixture`、`fill`。运行 `scene_preview(previewPass="lighting")` 可获得同机位、同曝光的原图与关闭灯具后的图，并看到关闭了几个光源。窗光、环境和补光保留。老项目里，挂在已摆放物体上的无标签点光或聚光也会按灯具处理。光源和可能遮光的天空板、透明平面列在 `checked.physical.lighting`。
- 新检查器可以直接读取旧项目。要在旧项目的独立预览中采用新的阴影行为或便签组件，请合并新版模板的 `viewer.js` 和 `kit.js`，并显式开启需要的网格阴影。重复初始化保留已有文件。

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
- `grounded` 会逐个测量标记的支脚与真实地面之间的间隙。未标注接触件的旧组合体保留包围盒粗查。默认坡度上限是 35°，接地容差是 5 厘米。`supportedBy` 可用于已有摆放结果的支撑检查，容差为 1.5 厘米。障碍检查仍沿路线每隔最多 8 厘米检查声明为 `solid` 的物件。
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

### 0.8 室内工作台

`scene_init(sceneType="interior")` 提供可编辑的清晨工作台。窗洞上的矩形光照亮室内，方向光提供投影，短距离 GTAO 补充接触处的遮蔽。预览与导出的工程使用同一套材质和渲染流程。室内工程的 `window-light.js` 导出 `windowLight(scene,{center,width,height})`（窗朝 +Z，尺寸为米）和可通过场景返回值启用的 `createComposer: contactShadows`。木材可用 `oakFinish(width,depth,{planks:false})` 控制纹理的物理尺寸。

每个机位可在 `scene-plan.json` 指定 `fov`（垂直视场角，单位度，范围 0 到 180 的开区间）。省略时使用 63°。更新已有工程的机位功能时，合并新版 `viewer.js`。用 `previewPass="lighting"` 对比开灯和关灯，用 `both` 检查同机位成片与灰模。

## 卧室生成与检查（0.9）

描述卧室时会选用带可通行入口、平放睡枕和实体顶灯的卧室起点。用户可以直接描述房间风格、家具与光线。生成方案中的 `bedroom` 指定门所在的墙、门宽、门扇和把手、天花板与灯具。插件沿人体宽度和高度检查门洞，验证路线穿过门槛，并检查把手和灯座的安装。已有室内项目若带床或卧室标题，也会收到缺少入口与顶灯资料的提示。

`pillows` 指定睡枕与支撑面，`drapes` 指定各块毯面、支撑面与向外方向，`foliage` 指定盆栽与相邻板件。结果列在 `checked.bedroom`。布层间距来自表面抽样；贴图叶片会按可见部分与长方体板件比较。缺少有效样本或遇到不支持的几何时，报告保留待复核状态。参见 [卧室起点](templates/bedroom/scene-plan.json)。

## 许可

插件源码与随工程复制的模板代码采用 [MIT 许可证](LICENSE)。生成的 Vite 工程附带 `public/LICENSE.dsh-threejs`，构建时自动复制到 `dist/`；分发包含这些代码的软件时请保留许可与版权声明。旧版单文件 HTML 在文件内嵌入运行时许可。杯子网格和 Poly Haven 素材各自保留 CC0 来源记录，Three.js 等依赖适用各自的许可证。

开发、测试和验证发行包的步骤见 [贡献指南](CONTRIBUTING.md)。
