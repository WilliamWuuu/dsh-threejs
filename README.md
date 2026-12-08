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
dsh plugin --profile web add ./dsh-threejs-1.0.0.tgz
dsh --profile web
```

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
