# DSH Three.js

**English** · [简体中文](README.zh-CN.md) · [Website](https://williamwuuu.github.io/dsh-threejs/) · [Gallery](https://williamwuuu.github.io/dsh-threejs/#gallery) · [Quick start](#quick-start) · [Docs](#documentation)

[![All you touch and all you see. Open the interactive trefoil on the website.](docs/media/cover.svg)](https://williamwuuu.github.io/dsh-threejs/)

**Build a 3D scene in chat. Click an object and ask for a change.** DSH Three.js puts an interactive viewport beside your chat in [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). Orbit the scene, compare revisions and take home a standalone Three.js project with PNGs from your chosen cameras.

[![npm version](https://img.shields.io/npm/v/dsh-threejs?color=ff5929)](https://www.npmjs.com/package/dsh-threejs)
[![Plugin tests](https://github.com/WilliamWuuu/dsh-threejs/actions/workflows/verify.yml/badge.svg)](https://github.com/WilliamWuuu/dsh-threejs/actions/workflows/verify.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-171613)](LICENSE)
[![Listed on DSH Plugin](https://dsh-plugin.org/badges/listed.svg)](https://dsh-plugin.org/plugins/williamwuuu/dsh-threejs)

## Explore a scene

Open a scene in a WebGL 2 browser, read its original prompt summary or download the project. No plugin required.

| [Neon District 2099](https://williamwuuu.github.io/dsh-threejs/neon-district-2099/) | [Echoes Above the Clouds](https://williamwuuu.github.io/dsh-threejs/echoes-above-the-clouds/) | [The Forgotten Dungeon](https://williamwuuu.github.io/dsh-threejs/the-forgotten-dungeon/) |
| :---: | :---: | :---: |
| [![A neon street in the rain](gallery/public/images/neon-district-2099.webp)](https://williamwuuu.github.io/dsh-threejs/neon-district-2099/) | [![A temple on a floating island](gallery/public/images/echoes-above-the-clouds.webp)](https://williamwuuu.github.io/dsh-threejs/echoes-above-the-clouds/) | [![Six chambers of a miniature dungeon](gallery/public/images/the-forgotten-dungeon.webp)](https://williamwuuu.github.io/dsh-threejs/the-forgotten-dungeon/) |
| Change the rain. Press **T** to call a train. | Switch to night. Press **C** to wake the crystal. | Choose the library camera. Click the red book. |

## Quick start

### 1. Install the plugin

Pick the profile you use. Install Google Chrome on the DSH host for PNG renders and scene checks.

**Desktop** Open the app once and quit it completely. Use the bundled CLI, then reopen the app. For the default macOS installation, run the command below. For other platforms see the [Desktop guide](docs/installation.md).

```sh
"/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh" plugin --profile desktop add dsh-threejs
```

**Web** With the [DSH CLI](https://github.com/deepseek-ai/deepseek-harness) and pnpm installed, run these commands in a terminal.

```sh
dsh plugin --profile web add dsh-threejs
dsh --profile web
```

[Find the Desktop command, check compatibility or troubleshoot activation →](docs/installation.md)

### 2. Build your first scene

Open **Three.js Studio** in the DSH sidebar, choose a writable workspace and send this prompt.

> Build a window-side workbench in a folder called workshop. Put a lamp to the right of a green notebook on a four-legged wooden desk. Show me the layout first, then add morning light. Save a wide view and a close-up of the tabletop.

### 3. Change one thing

When the first preview appears, select the lamp, then the notebook. Check their numbers and type below the viewport.

> Move #1 to the left of #2. Keep the notebook, lighting and cameras fixed. Check that the lamp base rests on the desk and render both views again.

## Work in Three.js Studio

[![Studio with chat on the left and two numbered selections on the right, a lamp and a notebook](docs/media/studio-selection.png)](docs/media/studio-tour.gif)

[15-second visual guide](docs/media/studio-tour.gif) · [Studio guide](docs/studio.md)

The walkthrough uses three screenshots from v1.0.2. Controls vary by version.

- **Frame a shot.** Drag to orbit, scroll to zoom and switch cameras to spot obstructions. Use the framing grid to suggest an initial camera.
- **Place an object.** Select one mounted object to move or rotate it. Saving writes its placement to the project.
- **Compare versions.** Switch between V1 and V2 to inspect changes. This only changes the preview. Restarting DSH clears the snapshots.

### Same camera, different materials

In this breakfast nook, the second pass adds walnut grain, parquet and more detailed croissants. A fixed camera makes it easier to compare reflections and contact shadows.

| Before | After |
| :---: | :---: |
| ![Breakfast on a pale stone table](docs/media/breakfast-before.webp) | ![The same view with a walnut tabletop and parquet floor](docs/media/breakfast-after.webp) |

## Do all four legs touch the floor?

| Workbench render | Clay render from the same camera |
| :---: | :---: |
| ![Light and materials on the workbench](docs/images/workbench.jpg) | ![Table legs and lamp base in neutral gray](docs/images/workbench-clay.jpg) |

In a workbench test, we raised one foot by 6 cm. The checker identified `back_left` and reported `gapMeters = 0.06`. You can also check a planned walking route for obstacles and see whether the camera captures the requested subjects.

Results depend on the objects and constraints recorded in the project. Review complex routes, uncertain occlusion and visual quality yourself. [Read the failure report and reproduce the workbench →](docs/validation.md)

## Your world, your code

Run these commands from your workspace. For a gallery ZIP, unzip it and open the folder containing `package.json` first, then skip the first line.

```sh
cd workshop
npm ci
npm run dev
```

Open the URL printed by Vite. Edit geometry, lighting and materials in `scene.js`, or adjust layout and cameras in `scene-plan.json`. Run `npm run build` to create a static site in `dist/`.

## Documentation

| Goal | Guide |
| --- | --- |
| Install, upgrade or troubleshoot | [Installation and compatibility](docs/installation.md) |
| Direct and edit a scene | [Studio](docs/studio.md) · [Prompt examples](docs/prompting.md) |
| Choose a look and build materials | [Art direction](docs/art-direction.md) · [Assets and modeling](docs/assets.md) |
| Inspect a project or build integrations | [Validation](docs/validation.md) · [Agent tools](docs/tools.md) |

[Releases](https://github.com/WilliamWuuu/dsh-threejs/releases) · [Issues](https://github.com/WilliamWuuu/dsh-threejs/issues) · [Contributing (中文)](CONTRIBUTING.md) · [MIT license](LICENSE)

This project authorizes [DSH Plugin](https://dsh-plugin.org/) to list the repository and display plugin information.
