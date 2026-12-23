[← README](../README.md) · [简体中文](art-direction.zh-CN.md)

# Art direction

For an open-ended new brief, the plugin prompts the model to ask one short visual question in chat when the answer would change the design. Give a style or say “you decide” to proceed directly. The host model handles the conversation.

By default, `scene_catalog` lists references in `art.options`. Pass `visualStyle` to get specific guidance. The `miniature`, `stylized-realism` and `low-poly` directions draw on [Tiny Isometric Room by 3DECraft](https://sketchfab.com/3d-models/tiny-isometric-room-6db0b351424141099e30834c6115f40a), [Autumn Nest by kennethtzh](https://sketchfab.com/3d-models/autumn-nest-9ff48b4830e2418f92e1b75afb160a52), and [Autumn House by Zhenya](https://sketchfab.com/3d-models/autumn-house-52772448c62348e0a4951b51758d5587). The plugin supplies links and text guidance for these three works. Use `custom` for other looks.

Use the optional `rendering` field in `scene_catalog` and `scene_init.artDirection` to request `realistic` or `stylized` treatment independently of the reference. A miniature with realistic treatment retains its cutaway composition and adds review cues for surface scale and light. This guides authoring and review. The scene code implements the actual look.

When design is delegated for a furnished interior with no conflicting cues, the workflow suggests realistic treatment as an assumption. Explicit style, time of day and camera choices take priority.

## Review a realistic interior

For `interior` and `bedroom` with `rendering: "realistic"`, `scene_catalog` returns written cues in `art.finish`. Vision models can request `includeImages: true` to compare [wide](../assets/references/interior-wide.png) and [detail](../assets/references/interior-detail.png) renders of one listening room. Use them to judge focal hierarchy, contact shadows, joinery and surface response. Keep the requested subject and layout. Check details in the same frame for a single locked camera. Text-only models should disclose unverified visual checks.

## Record the decisions

The optional `scene_init` argument `artDirection` saves `style`, `source` (request, answer or assumption), `concept`, `focalPoint`, `composition`, `lighting` and optional `preserve` notes in `art-direction.json`. Keep user requirements in the brief. Checks and previews return the saved direction for review without scoring taste. Initialization preserves existing files.

```json
{
  "style": "miniature",
  "source": "answer",
  "concept": "Morning reading nook",
  "focalPoint": "Open book",
  "composition": "Keep the reading area visible from the front",
  "lighting": "Soft side light",
  "preserve": [
    "Front camera"
  ]
}
```

## Daylight and grain

New room projects include optional daylight and grain helpers. For sunlit rooms, replace the starter window light and composer return with `return daylitInterior(scene,{center,width,height,inward,focus})` from `window-light.js`. Use world-space Vector3s for the opening centre, inward normal and floor focus, with dimensions in metres. An optional `bounce` takes `position`, `target`, `width` and `height` for a reflected fill. For a repeating wood texture on a unique panel geometry in metres, use `boardGrain(mesh.geometry,{along:"v",offset:[0.2,0.4]})` from `materials.js`. Choose u or v to match the grain axis. Check exports before using either helper in an existing project, as initialization preserves older files.

Next, [choose assets and model details](assets.md).
