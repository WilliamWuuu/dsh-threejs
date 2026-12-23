[← README](../README.md) · [简体中文](tools.zh-CN.md)

# Agent tools

These are DSH tool calls. In [Studio](studio.md) you can simply [describe the scene](prompting.md). The complete input schemas live in [src/plugin.js](../src/plugin.js).

## Create a project

| Tool | Inputs and purpose |
| --- | --- |
| `scene_catalog` | Pass `mode` and the original `request`. Use `sceneType` to choose a starter. Optional `visualStyle`, `rendering`, `includeImages` and `includeExample` control the references and examples. |
| `scene_init` | Pass `directory` relative to the session workspace, `mode` and the same `sceneType`. Add a `brief` for checks and `artDirection` for visual choices. Repeating initialization adds missing files and preserves edits. |

A catalog request for the workbench might look like this.

```json
{
  "mode": "procedural",
  "sceneType": "interior",
  "request": "A four-legged desk by the window, a lamp and a notebook."
}
```

Choose `general`, `interior`, `bedroom` or `landscape`. Use `procedural` to build in code, or `assets` to include external loaders. After initialization, save the actual geometry in `scene.js` and matching objects and cameras in `scene-plan.json`. Keep the [brief](validation.md) and [art direction](art-direction.md) separate from implementation.

## Add assets

| Tool | Inputs and result |
| --- | --- |
| `scene_asset_search` | Supply `query`. Filter by `kind` (`material`, `model` or `hdri`). Request `includeImages` with `collage` for a thumbnail sheet. |
| `scene_asset_import` | Supply `directory` and an asset `id`. Choose `1k` or `2k` for `resolution`. Use the returned local path in the appropriate [loader](assets.md). |

## Publish and inspect

| Tool | When to use it |
| --- | --- |
| `scene_state` | Call without arguments to read an initial grid camera or the latest snapshot and feedback reference. Files on disk may be newer. |
| `scene_publish` | Pass `directory` and a short `label` for a runnable change. This updates the Studio preview in the current session. |
| `scene_check` | Pass `directory`. Read `status`, `issues` and `checked` for geometry, access and camera evidence. |
| `scene_preview` | Pass `directory`. Use `previewPass` to choose images and `includeImages` to attach them for a vision model. Paths refer to the DSH host. |

```json
{
  "directory": "workshop",
  "previewPass": "review",
  "quality": "standard",
  "includeImages": true
}
```

Preview passes include `beauty` (default), `clay`, `both`, `fixtures-off`, `lighting` and `review`. Use `quality: "final"` for a higher-resolution render. [Read a review report](validation.md).
