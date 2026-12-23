[← 首页](../README.zh-CN.md) · [English](validation.md)

# 场景验收与画面诊断

## 复现内置工作台

在已安装 Google Chrome 的机器上，从插件仓库根目录执行以下命令，无需开启模型会话。

```sh
npm ci
npm run check
node src/cli.js preview --starter interior procedural both
```

检查通过时会打印 `Scene check: passed`。在输出目录里可以找到工程、`check.json` 和三组成对的 PNG。对比 `opening.png` 和 `opening.clay.png` 查看同一机位的成图与灰模。

## 读懂一次失败的检查

另一次测试把桌子的左后脚抬高了 6 厘米。下面是该测试的实际报错。原始模板没有这个故障。

```json
{
  "kind": "mount_contact",
  "object": "table",
  "contact": "back_left",
  "on": "floor",
  "gapMeters": 0.06
}
```

根据 `table` 和 `back_left` 找到具体桌脚，保持桌面不动，修正腿长后重跑检查。即使检查失败，仍可能生成可供排查的图片。

| 状态 | 下一步 |
| --- | --- |
| `passed` | 受检项目通过。另行核对画面效果和未建模的要求。 |
| `unverified` | 查看缺失的证据或需要人工确认的推断。 |
| `failed` | 对照报错修复问题，再次检查。 |

`physicalStatus` 反映物理检查结果。`stagingReview` 和 `aestheticScore` 提供构图、光照等方面的复核线索，分值不会单独改变通过状态。

## 记录验收条件

新建场景时，插件会引导模型先确定用途、尺度、活动空间和主视角，再设计细节。模型可向 `scene_init` 传入 `brief`，保存为独立于布局和建模代码的 `scene-brief.json`。在新建室内或卧室工程时，若未指定 brief，则使用对应样例的要求。更换题材时应同步更新样例要求。重新初始化不会覆盖现有文件。

```json
{
  "request": "窗边摆张工作台，台灯在笔记本左边，从入口能走到桌旁。",
  "intent": "一张四脚工作台，台灯在笔记本左边，从入口能走到桌旁。",
  "assumptions": [
    "普通坐姿使用"
  ],
  "objects": [
    {
      "id": "table",
      "height": [
        0.65,
        0.85
      ],
      "solid": true,
      "contacts": 4,
      "on": "floor",
      "access": {
        "side": "+z",
        "width": 0.55,
        "depth": 0.55
      }
    },
    {
      "id": "lamp",
      "on": "table_top"
    },
    {
      "id": "journal",
      "on": "table_top"
    }
  ],
  "routeTo": {
    "object": "table",
    "maxDistance": 0.65
  },
  "views": [
    {
      "id": "opening",
      "subjects": [
        "lamp",
        "journal"
      ],
      "leftOf": [
        "lamp",
        "journal"
      ]
    }
  ]
}
```

`scene_check` 核对具名物体、支撑声明、实测接触数、世界包围盒高度范围（米）、碰撞标记、路线终点到目标包围盒的水平距离和指定机位。可用 `viewCount` 限定机位数量。结构化约束与下方的推断分开报告。材质审美和外部事实仍需单独核实。把缺少证据的事实列入 `unverifiedFacts`。旧工程没有 brief 时仍可运行原有检查。

## 怎样发现清单之外的遗漏

对提供原始需求的室内和卧室场景，目录默认先向模型展示需求示例。新建工程后，`scene_init.buildContract` 提供搭建说明，工程内的 `scene-plan.json` 提供可编辑的布局。若要提前查看完整计划和示例代码，可传入 `includeExample:true`。如果出现异常宽大的构件挡住画面，先查看物理复核中的负尺寸提示，确认端点顺序。

向 `scene_catalog` 传入原始场景描述 `request`，查看 `analysis.expected` 和 `analysis.guidance`。再把同一段场景描述写入 `brief.request`，避免包含无关隐私。检查时插件从这段文本独立提取物体、简单数量和排除项，缺省时使用 `intent`。例如“书房，两把椅子，不要台灯”会推断书桌、检查两把椅子、检查台灯是否被误加。空房、站姿办公等表述会抑制部分默认推断。

当模型通过 `scene_init` 的 `brief` 参数创建需求文件时，插件会在内存里保留这份清单，直到本轮任务结束、模型空闲。期间若验收条件发生变化，`scene_check` 和复核预览会在 `checked.briefChanges` 中列出差异。检查状态以当前文件为准。只调整 `assumptions` 中的估计不会触发提示。

在 `checked.quality.semantic` 查看三组证据。

- `requirements` 区分明确提及与常识推断。按装配体名称、标签或 `userData.sceneRole` 匹配可见几何。给每件物体唯一名称，例如 `chair_1` 和 `chair_2`。自定义名称可在组上标注 `group.userData.sceneRole = 'chair'`。一个实例化组按一组计。词表覆盖部分中英文表达，复杂修饰、分组数量、否定范围和未命名物体仍需人工核对。
- `relations` 报告已识别物体的尺寸比例、间距与高度差。简单长方体代替枕头、沙发等情况也会提示复核。
- `access` 按局部方向检查家具使用空间，尺寸单位为米。默认正面为局部 +Z，床检查两侧，满足一侧即可。可通过上例的 `access` 明确指定方向和宽深。`available` 是在所需深度内可用的距离。存在路线时，路线目标或明确指定的使用区还会在单层地面上检查连通性。该检查使用 10 厘米网格、20 厘米通行半径和已识别障碍物的包围盒。过大地面、多层、复杂墙体和狭窄通道需要单独核实。没有 `reachable` 字段表示未测量。

这些推断只能触发 `unverified`，不会单独导致 `failed`。明确的结构化硬约束仍按原规则检查。可先修正遗漏和使用空间，再复查机位与灯光。

## 画面诊断

`scene_preview` 选择 `previewPass=review` 可一次获得检查报告、成图、灰模和室内关灯图。查看 `checked.quality.views` 中的 144 × 96 采样结果。主体缺失、过小、曝光异常和左右顺序疑点进入待核实列表，特殊透明材质、着色器和微小几何可能影响采样。刻意的低调或高调画面可在该视角声明 `exposure` 为 `low-key` 或 `high-key`。检查状态为 `failed` 或 `unverified` 时也会返回可用的图片。模型根据诊断结果修正工程，插件不会擅自改写旧工程。

每个受检机位最多单独渲染 4 个主体轮廓，优先处理采样像素最少的物体。`occlusion` 表示画面内轮廓被遮挡的估计比例，无法测量时为 null 或缺省。构图异常时最多试拍 4 个候选机位，改善主体覆盖且满足左右顺序时返回 `suggestedView`。建议只评估轮廓和位置，使用前应复核墙体、透视及光照。固定机位在 brief 的对应视角上设置 `locked: true`，保留诊断并跳过试拍。室内 review 的 `fixtures` 比较开关灯后画面的平均亮度变化和明显变亮的像素比例，不能当作物理照度。

默认输出 960 × 640。需要高清图时使用 `quality=final`，保持取景和纵横比，输出 1920 × 1280。

```sh
node src/cli.js preview --starter interior procedural review
node src/cli.js preview --starter bedroom procedural beauty final
```

日照和外部素材检查见[素材与建模](assets.zh-CN.md)。
