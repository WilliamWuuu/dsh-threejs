# DSH Three.js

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
dsh plugin --profile web add ./dsh-threejs-1.0.2.tgz
dsh --profile web
```

### Work in Three.js Studio

The local package includes the Web client. Start or restart DSH Web after installation and open **Three.js Studio** in the left sidebar. The conversation takes about 30% of the workspace and the interactive preview takes the remaining 70%. Drag the divider to resize them. Narrow workspaces stack the panes. New sessions open with a monochrome 3D bear. Drag to orbit, scroll to zoom, or use the controls to animate or reset the bear. These interactions stay local. To give the agent a framing reference, choose **Show framing grid** and adjust the camera there. Right-drag to pan the grid. The first successful preview replaces the welcome screen and reveals the editing controls. Studio follows the DSH language setting for English and Chinese.

Below the composer, Recent projects lists up to five other 3D projects. Each link opens the latest session for that project. Opening a session with successful scene operations from Workspaces also enters Studio. After a restart, Studio reopens the current files from the last scene directory recorded for that session.

Try “Create a workshop in `workshop`. Build the room, add a table, then add a lamp.” Type “Move the lamp to the left side of the table” below the scene. Click multiple objects and use their numbers, for example “Move #1 to the left of #2”. Click again or remove a selection chip to deselect. During generation, feedback goes to the current session as steering input for the next available step. A draft stays attached to its starting version. The model can read the most recent feedback context with `scene_state`.

Studio asks the agent to call `scene_publish` with a short description after each main object, placement edit, material pass or lighting change. The version menu shows up to 24 recent previews per session as V1, V2 and so on. Hover for the change description. Switching previews only changes the display. The DSH process keeps snapshots in memory with a shared 256 MiB limit and evicts the oldest first. Version history resets on restart. Studio loads the project's `main.js` with local modules, Three.js and public assets. Run `npm run build:studio` to rebuild the browser plugin separately.

**Describe your scene.** Select a writable workspace in DSH and try this prompt.

> Build a sunlit workshop in a folder called `workshop`. Put a lamp and a green notebook on a wooden table by the window. Check that the table legs touch the floor and that I can walk from the doorway to the desk. Give me a view from the doorway, a close-up of the tabletop, and the project folder.

You can refine it in the same chat. Try “move the lamp to the other end of the table and render the same two views again.” For a scene with photographic textures or furniture models, ask DSH to use assets from [Poly Haven](https://polyhaven.com/).

The plugin writes scene files to the selected workspace and runs Chrome on the DSH host. Searching for assets or importing them for the first time requires network access to Poly Haven from that host.

**Open the result.** Run these commands from the workspace where DSH created the project.

```sh
cd workshop
npm ci
npm run dev
```

Open the local URL printed by Vite. Edit geometry, lights, and materials in `scene.js`, or move a camera in `scene-plan.json`. To build the scene as a static site, run `npm run build` in the same folder.

## Reproduce the workbench above

To render the bundled example without a model session, run these commands in the plugin repository after `npm ci`.

```sh
npm run check
node src/cli.js preview --starter interior procedural both
```

Expect `Scene check: passed`. The CLI prints the output directory, which contains the editable project, `check.json`, and three pairs of PNGs. Open `opening.png` and `opening.clay.png` for the camera angle shown above.

[MIT license](LICENSE) · [Contributing (中文)](CONTRIBUTING.md)

本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。
