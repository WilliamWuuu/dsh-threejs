[← README](../README.md) · [简体中文](studio.zh-CN.md)

# Three.js Studio

Open **Three.js Studio** in the sidebar. Choose a writable workspace and start a conversation. [Try a prompt](prompting.md).

![Example, overview and numbered selection in Studio](media/studio-tour.gif)

Three real v1.0.2 screenshots, five seconds per frame. The timing illustrates the steps and does not measure generation speed. The current welcome screen uses a bear.

## Frame the scene

The chat and preview start at a 30/70 split. Drag the divider to resize them. On narrow screens they stack vertically. Studio follows the DSH language setting. In a new session, drag to orbit the bear and scroll to zoom. The animation and reset controls only affect this local preview.

Choose **Show framing grid** to set a camera reference. Right-drag to pan. The first successful preview replaces the welcome screen with the scene and its editing tools.

## Direct an edit

Try “Create a workshop in `workshop`. Build the room, add a table, then add a lamp.” Type “Move the lamp to the left side of the table” below the scene. Click multiple objects and use their numbers, for example “Move #1 to the left of #2”. Click again or remove a selection chip to deselect. During generation, feedback goes to the current session as steering input for the next available step. A draft stays attached to its starting version. The model can read the most recent feedback context with `scene_state`.

## Move or rotate one object

Select exactly one object with a `mount` entry in `scene-plan.json`. Choose **Move** or **Rotate**, then drag the control. Wait for **Saved** before switching views. This edits the current project. When the controls are absent, check the selection and the mount, or describe the change in chat.

## Reopen a project

Below the composer, Recent projects lists up to five other 3D projects. Each link opens the latest session for that project. Opening a session with successful scene operations from Workspaces also enters Studio. After a restart, Studio reopens the current files from the last scene directory recorded for that session.

## Compare versions

Switching to a snapshot does not roll back the files on disk. Save a separate copy of the project or use version control to preserve work across restarts.

Studio asks the agent to call `scene_publish` with a short description at meaningful stages such as layout, major objects, finishes and user edits. The version menu shows up to 24 recent previews per session as V1, V2 and so on. Hover for the change description. Switching previews only changes the display.

The DSH process shares identical public assets between in-memory snapshots with a shared 256 MiB limit and evicts the oldest first. Version history resets on restart. Studio loads the project's `main.js` with local modules, Three.js and public assets. Run `npm run build:studio` to rebuild the browser plugin separately.
