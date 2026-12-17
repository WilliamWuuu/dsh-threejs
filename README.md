# DSH Three.js

[![Listed on dsh-plugin.org](https://dsh-plugin.org/badges/listed.svg)](https://dsh-plugin.org/plugins/williamwuuu/dsh-threejs)

**English** · [简体中文](README.zh-CN.md)

Describe a room, a landscape, or an exhibit in [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). Get an editable Three.js project, PNGs from the camera angles you choose, and a report on how the objects fit together.

| Window-side workbench | Same camera, clay render |
| :---: | :---: |
| ![A lamp and a green notebook on a wooden table by the window](docs/images/workbench.jpg) | ![The same table, lamp and notebook in neutral gray, with their shapes visible](docs/images/workbench-clay.jpg) |

The built-in workbench has three camera views. The plugin opens the scene in Chrome to check that all four table legs meet the floor, the lamp rests on the tabletop, and the walking route is clear. Raise one foot by 6 cm and the report names the foot and measures the gap.

## Create a scene in DSH

**Install from npm.** On the machine running DSH, you'll need Node.js 24.9+, pnpm, Google Chrome, and DSH `0.2.2-rc.1` or `0.2.2-rc.5`.

```sh
dsh plugin --profile web add dsh-threejs
dsh --profile web
```

To verify the installation, run `dsh --profile web --dump-config` and look for `id: three-js-scenes`.

To install from a local checkout, run these commands in the repository root.

```sh
npm ci
npm pack
dsh plugin --profile web add ./dsh-threejs-1.0.3.tgz
dsh --profile web
```

### Work in Three.js Studio

The local package includes the Web client. Start or restart DSH Web after installation and open **Three.js Studio** in the left sidebar. The conversation takes about 30% of the workspace and the interactive preview takes the remaining 70%. Drag the divider to resize them. Narrow workspaces stack the panes. New sessions open with a monochrome 3D bear. Drag to orbit, scroll to zoom, or use the controls to animate or reset the bear. These interactions stay local. To give the agent a framing reference, choose **Show framing grid** and adjust the camera there. Right-drag to pan the grid. The first successful preview replaces the welcome screen and reveals the editing controls. Studio follows the DSH language setting for English and Chinese.

Below the composer, Recent projects lists up to five other 3D projects. Each link opens the latest session for that project. Opening a session with successful scene operations from Workspaces also enters Studio. After a restart, Studio reopens the current files from the last scene directory recorded for that session.

Try “Create a workshop in `workshop`. Build the room, add a table, then add a lamp.” Type “Move the lamp to the left side of the table” below the scene. Click multiple objects and use their numbers, for example “Move #1 to the left of #2”. Click again or remove a selection chip to deselect. During generation, feedback goes to the current session as steering input for the next available step. A draft stays attached to its starting version. The model can read the most recent feedback context with `scene_state`.

Studio asks the agent to call `scene_publish` with a short description at meaningful stages such as layout, major objects, finishes and user edits. The version menu shows up to 24 recent previews per session as V1, V2 and so on. Hover for the change description. Switching previews only changes the display. The DSH process shares identical public assets between in-memory snapshots with a shared 256 MiB limit and evicts the oldest first. Version history resets on restart. Studio loads the project's `main.js` with local modules, Three.js and public assets. Run `npm run build:studio` to rebuild the browser plugin separately.

**Describe your scene.** Select a writable workspace in DSH and try this prompt.

> Build a sunlit workshop in a folder called `workshop`. Put a lamp and a green notebook on a wooden table by the window. Check that the table legs touch the floor and that I can walk from the doorway to the desk. Give me a view from the doorway, a close-up of the tabletop, and the project folder.

You can refine it in the same chat. Try “move the lamp to the other end of the table and render the same two views again.” For a scene with photographic textures or furniture models, ask DSH to use assets from [Poly Haven](https://polyhaven.com/).

The plugin writes scene files to the selected workspace and runs Chrome on the DSH host. Searches and uncached imports require network access to Poly Haven from that host.

**Open the result.** Run these commands from the workspace where DSH created the project.

```sh
cd workshop
npm ci
npm run dev
```

Open the local URL printed by Vite. Edit geometry, lights, and materials in `scene.js`, or move a camera in `scene-plan.json`. To build the scene as a static site, run `npm run build` in the same folder.

### Visual direction for new scenes

For an open-ended new brief, the plugin prompts the model to ask one short visual question in chat when the answer would change the design. Give a style or say “you decide” to proceed directly. The host model handles the conversation.

By default, `scene_catalog` lists references in `art.options`. Pass `visualStyle` to get specific guidance. The `miniature`, `stylized-realism` and `low-poly` directions draw on [Tiny Isometric Room by 3DECraft](https://sketchfab.com/3d-models/tiny-isometric-room-6db0b351424141099e30834c6115f40a), [Autumn Nest by kennethtzh](https://sketchfab.com/3d-models/autumn-nest-9ff48b4830e2418f92e1b75afb160a52), and [Autumn House by Zhenya](https://sketchfab.com/3d-models/autumn-house-52772448c62348e0a4951b51758d5587). The plugin supplies links and text guidance for these three works. Use `custom` for other looks.

Use the optional `rendering` field in `scene_catalog` and `scene_init.artDirection` to request `realistic` or `stylized` treatment independently of the reference. A miniature with realistic treatment retains its cutaway composition and adds review cues for surface scale and light. This guides authoring and review. The scene code implements the actual look.

When design is delegated for a furnished interior with no conflicting cues, the workflow suggests realistic treatment as an assumption. Explicit style, time of day and camera choices take priority.

For `interior` and `bedroom` with `rendering: "realistic"`, `scene_catalog` returns written cues in `art.finish`. Vision models can request `includeImages: true` to compare [wide](assets/references/interior-wide.png) and [detail](assets/references/interior-detail.png) renders of one listening room. Use them to judge focal hierarchy, contact shadows, joinery and surface response. Keep the requested subject and layout. Check details in the same frame for a single locked camera. Text-only models should disclose unverified visual checks.

New room projects include optional daylight and grain helpers. For sunlit rooms, replace the starter window light and composer return with `return daylitInterior(scene,{center,width,height,inward,focus})` from `window-light.js`. Use world-space Vector3s for the opening centre, inward normal and floor focus, with dimensions in metres. An optional `bounce` takes `position`, `target`, `width` and `height` for a reflected fill. For a repeating wood texture on a unique panel geometry in metres, use `boardGrain(mesh.geometry,{along:"v",offset:[0.2,0.4]})` from `materials.js`. Choose u or v to match the grain axis. Check exports before using either helper in an existing project, as initialization preserves older files.

### Combining assets and modeled details

Save and check a runnable draft. Keep the camera fixed and refine one dominant surface and one focal object. Check texture scale, reflected light, joints and contact shadows before adding more props.

For realistic rooms in assets mode, `scene_catalog` returns a [curated index](assets/finishes/README.md) in `art.finish.curated`. It contains Poly Haven IDs, suggested resolutions and usage notes. Pass a listed ID, resolution and directory directly to `scene_asset_import` to skip search. The plugin ships no Poly Haven model or texture files.

Imports use the existing project file first, then the DSH host cache, then a verified download. Each project keeps its own copy and works after cache removal. The cache lives in `~/Library/Caches/dsh-threejs/polyhaven/v1` on macOS. Linux uses the same subdirectory under `$XDG_CACHE_HOME` or `~/.cache`, and Windows under `%LOCALAPPDATA%`. Entries are keyed by asset ID and resolution. Above 256 MiB, the oldest downloads are evicted first. Imports still work if the host cannot write the cache.

| Use | New project recipe |
| --- | --- |
| Walnut tabletop | Load `american_walnut_veneer` with `loadMaterial(path,{surfaceMeters:[1,1]})`. Pass it to `roundTop('table_top',{radius:.52,thickness:.035,material})` for separate face and edge UVs. |
| Satin floor | For a 0..1 UV span, load `herringbone_parquet` with `surfaceMeters:[width,depth]` and `roughnessRange:[.36,.94]` to retain local variation while reducing glare. |
| Upholstery and food | Use `loadModel` with `mid_century_lounge_chair` and `floorContacts:true` for four quadrants, or `croissant` and `baseContact:true` for the lowest vertex. Verify stability and footprint separately. |
| Daylight window | Search with `kind=hdri` or import `meadow` at `2k`. Import `loadWindowView` from `./window-view.js` and call `await loadWindowView(scene,path,{rotation:0,intensity:1})` after lighting in async `buildScene`. Rotation is in radians and intensity is a relative multiplier. |

Both modes include `./details.js`. Use `finishMaterial` with `ceramic`, `brass`, `linen` or `leather`. Use `stonewareCup` for a turned vessel or `tailoredCushion` for a crowned seat with piping. Dimensions are in metres with a bottom centre origin. Set `contact:false` inside an assembly with its own base. Use `taperedLeg('front_left',{foot:[.22,.25],top:[.19,.45,.19],material})` for a splayed leg with a level foot. Register independent objects and supports in the plan.

A panorama changes the distant background only and has no near-field parallax. Keep the room lighting and shadows. Remove opaque scenery cards hiding the sky. Older projects receive the missing `window-view.js` on panorama import without replacing existing loaders.

For interior and bedroom scenes, `checked.daylight.review` samples rays towards directional lights tagged `daylight`. It flags disabled shadows and potential leaks through simple opaque panels near the room perimeter. Sampling cannot establish per-pixel lighting correctness. Keep solid walls, frames and opaque curtains casting shadows. Brighten shaded areas with window fill or bounce.

When imports exist, `scene_check` and `scene_preview` in review mode return `checked.assets`. The `attached` list identifies tagged geometry or textures on visible scene nodes and panoramas assigned to the background or environment. The `fetchedOnly` list leaves attachment unverified, including for legacy loaders. Files in `notRequested` were never requested during the run. Spare files do not affect pass status. Check actual camera coverage in the render.

The optional `scene_init` argument `artDirection` saves `style`, `source` (request, answer or assumption), `concept`, `focalPoint`, `composition`, `lighting` and optional `preserve` notes in `art-direction.json`. Keep user requirements in the brief. Checks and previews return the saved direction for review without scoring taste. Initialization preserves existing files.

## Planning and review

For interior and bedroom requests, the default model-facing catalog shows the brief example first. New projects receive construction guidance in `scene_init.buildContract` alongside the editable plan on disk. Use `includeExample:true` to see the full plan and example code before initialization. If a view is blocked by oversized trim, check for reversed dimensions in the physical review before adjusting the camera.

On new projects the agent can pass a structured `brief` to `scene_init`. It is stored in `scene-brief.json` separately from the implementation. The [interior brief](templates/interior/scene-brief.json) and [bedroom brief](templates/bedroom/scene-brief.json) are defaults for those new starters. Replace sample requirements when changing subjects. Reinitializing preserves existing files. Projects without a brief retain the original checks.

When an agent creates a brief from explicit tool arguments, the plugin remembers it in memory until the agent goes idle. During that activity, `scene_check` and review previews flag changes to requirements in `checked.briefChanges`. The status applies to the current files. Changes to estimates in `assumptions` alone do not trigger a warning.

Pass the original scene description as `request` to `scene_catalog` for local planning hints. Store that same description in `brief.request`, excluding unrelated private context. The checker derives expectations from this field or falls back to `intent`. See `checked.quality.semantic` for explicit and inferred roles, simple counts and exclusions, relative dimensions, gaps and access. Use unique assembly names like `chair_1` or set `group.userData.sceneRole = 'chair'`. A named instanced group counts as one assembly. The English and Chinese vocabulary is limited. Check complex language, unnamed parts and external facts separately.

Usable fronts default to local +Z. Override with `"access":{"side":"+z","width":0.55,"depth":0.55}` on a brief object, in meters. `available` is capped at the requested depth. For a route target or explicit approach with a route, a bounded 10 cm grid checks connectivity on a single floor with a 20 cm walking radius. Missing `reachable` means unmeasured. Bounds can miss internal walls or overestimate obstacles. Language and spatial heuristics only request review.

`scene_check` verifies structured requirements for visible geometry, declared supports, measured contact counts, height ranges in world meters, collision flags, horizontal distance from the route endpoint to the target bounds, required views and optional `viewCount`. Review the original intent separately. Use `assumptions` for design choices and `unverifiedFacts` to flag missing evidence.

Use `scene_preview` with `previewPass=review` for inspection, beauty, clay and indoor fixtures-off in one browser. Inspect `checked.quality.views` for subject coverage, extreme exposure and optional `leftOf` screen order. The 144 × 96 ID pass approximates transparency, custom shading and tiny geometry. Use per-view `exposure` of `low-key` or `high-key` for intentional treatments. A failed or unverified check can still return diagnostic images. Up to four isolated silhouettes per view estimate in-frame occlusion, prioritizing small or missing subjects. A null or absent ratio means unmeasured. For poor framing, the inspector tries up to four mask-only alternatives and returns `suggestedView` when coverage or ordering improves. Recheck the suggested pose for physical feasibility, lighting and perspective. Per-view `locked:true` skips suggestions. Indoor review also reports `fixtures` with normalized mean luma gain and the fraction of samples brightened by at least five display levels. Use `quality=final` for 1920 × 1280 output at the same framing as the standard 960 × 640 preview.

```sh
node src/cli.js preview --starter interior procedural review
node src/cli.js preview --starter bedroom procedural beauty final
```

## Reproduce the workbench above

To render the bundled example without a model session, run these commands in the plugin repository after `npm ci`.

```sh
npm run check
node src/cli.js preview --starter interior procedural both
```

Expect `Scene check: passed`. The CLI prints the output directory, which contains the editable project, `check.json`, and three pairs of PNGs. Open `opening.png` and `opening.clay.png` for the camera angle shown above.

[MIT license](LICENSE) · [Contributing (中文)](CONTRIBUTING.md)

本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。
