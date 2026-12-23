[← 首页](../README.zh-CN.md) · [English](tools.md)

# Agent 工具参考

这些工具由 DSH 中的模型调用。在 [Studio](studio.zh-CN.md) 中直接[描述需求](prompting.zh-CN.md)即可。完整参数定义见 [src/plugin.js](../src/plugin.js)。

## 创建工程

| 工具 | 参数和用途 |
| --- | --- |
| `scene_catalog` | 传入 `mode` 和原始描述 `request`，用 `sceneType` 选起点。可传 `visualStyle`、`rendering`、`includeImages` 和 `includeExample` 获取视觉参考和示例。 |
| `scene_init` | 传入相对会话工作区的 `directory`、`mode` 和相同的 `sceneType`。用 `brief` 记录验收条件，用 `artDirection` 记录视觉选择。重复初始化会补充缺失文件，保留已有修改。 |

以工作台为例，以下是 `scene_catalog` 的输入。

```json
{
  "mode": "procedural",
  "sceneType": "interior",
  "request": "窗边摆一张四脚木桌，桌上放台灯和笔记本。"
}
```

场景起点可选 `general`、`interior`、`bedroom` 或 `landscape`。纯程序化建模选 `procedural`，需要外部素材加载器时选 `assets`。初始化后用文件工具写入 `scene.js`，并在 `scene-plan.json` 中登记对应物体和机位。[验收条件](validation.zh-CN.md)和[视觉方向](art-direction.zh-CN.md)各自独立保存。

## 添加素材

| 工具 | 参数和结果 |
| --- | --- |
| `scene_asset_search` | 提供关键词 `query`。用 `kind` 筛选 `material`、`model` 或 `hdri`。可同时启用 `includeImages` 和 `collage` 查看缩略图拼图。 |
| `scene_asset_import` | 提供 `directory` 和素材 `id`。`resolution` 可选 `1k` 或 `2k`。把返回的工程内路径交给对应的[加载器](assets.zh-CN.md)。 |

## 发布预览与检查

| 工具 | 用法 |
| --- | --- |
| `scene_state` | 无需参数。读取初始构图网格相机，或最新快照和反馈引用。磁盘上的文件可能更新。 |
| `scene_publish` | 提供 `directory` 和简短的 `label`，将一次可运行的修改展示在当前会话的 Studio 画布上。 |
| `scene_check` | 提供 `directory`，在 `status`、`issues` 和 `checked` 中查看几何、通行及机位证据。 |
| `scene_preview` | 提供 `directory`。用 `previewPass` 选择成图类型，用 `includeImages` 为视觉模型附图。返回路径位于 DSH 主机上。 |

```json
{
  "directory": "workshop",
  "previewPass": "review",
  "quality": "standard",
  "includeImages": true
}
```

`previewPass` 支持 `beauty`（默认）、`clay`、`both`、`fixtures-off`、`lighting` 和 `review`。需要更高分辨率时使用 `quality: "final"`。[查看复核报告示例](validation.zh-CN.md)。
