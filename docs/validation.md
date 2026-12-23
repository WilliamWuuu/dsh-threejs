[← README](../README.md) · [简体中文](validation.zh-CN.md)

# Scene checks and image review

## Render the built-in workbench

Run these commands from the plugin repository with Google Chrome installed. No model session is needed.

```sh
npm ci
npm run check
node src/cli.js preview --starter interior procedural both
```

Look for `Scene check: passed`. Open the printed directory to find the project, `check.json` and three pairs of PNGs. Compare `opening.png` with `opening.clay.png`.

## Read a failed check

In a separate test we raised the back-left foot by 6 cm. This is the issue from that test, not the expected output for the unmodified starter.

```json
{
  "kind": "mount_contact",
  "object": "table",
  "contact": "back_left",
  "on": "floor",
  "gapMeters": 0.06
}
```

Locate `table` and its `back_left` contact. Correct the leg length, keep the tabletop fixed and repeat the check. A render can still exist when a check fails.

| Status | How to use it |
| --- | --- |
| `passed` | The evaluated checks passed. Review the look and any unmodeled requirements separately. |
| `unverified` | Inspect the missing evidence or inferred relationship before accepting it. |
| `failed` | Read the issues, fix the affected geometry or requirement and check again. |

Read `physicalStatus` for physical checks. `stagingReview` and `aestheticScore` provide composition and lighting cues. The score alone does not determine pass status.

## Define the brief

For interior and bedroom requests, the default model-facing catalog shows the brief example first. New projects receive construction guidance in `scene_init.buildContract` alongside the editable plan on disk. Use `includeExample:true` to see the full plan and example code before initialization. If a view is blocked by oversized trim, check for reversed dimensions in the physical review before adjusting the camera.

On new projects the agent can pass a structured `brief` to `scene_init`. It is stored in `scene-brief.json` separately from the implementation. The [interior brief](../templates/interior/scene-brief.json) and [bedroom brief](../templates/bedroom/scene-brief.json) are defaults for those new starters. Replace sample requirements when changing subjects. Reinitializing preserves existing files. Projects without a brief retain the original checks.

```json
{
  "request": "Put a desk by the window, with the lamp left of the notebook. Leave a path from the entrance.",
  "intent": "A four-legged desk with the lamp left of the notebook and a clear approach.",
  "assumptions": [
    "Seated use"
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

`scene_check` verifies structured requirements for visible geometry, declared supports, measured contact counts, height ranges in world meters, collision flags, horizontal distance from the route endpoint to the target bounds, required views and optional `viewCount`. Review the original intent separately. Use `assumptions` for design choices and `unverifiedFacts` to flag missing evidence.

## Look beyond the object list

When an agent creates a brief from explicit tool arguments, the plugin remembers it in memory until the agent goes idle. During that activity, `scene_check` and review previews flag changes to requirements in `checked.briefChanges`. The status applies to the current files. Changes to estimates in `assumptions` alone do not trigger a warning.

Pass the original scene description as `request` to `scene_catalog` for local planning hints. Store that same description in `brief.request`, excluding unrelated private context. The checker derives expectations from this field or falls back to `intent`. See `checked.quality.semantic` for explicit and inferred roles, simple counts and exclusions, relative dimensions, gaps and access. Use unique assembly names like `chair_1` or set `group.userData.sceneRole = 'chair'`. A named instanced group counts as one assembly. The English and Chinese vocabulary is limited. Check complex language, unnamed parts and external facts separately.

Usable fronts default to local +Z. Override with `"access":{"side":"+z","width":0.55,"depth":0.55}` on a brief object, in meters. `available` is capped at the requested depth. For a route target or explicit approach with a route, a bounded 10 cm grid checks connectivity on a single floor with a 20 cm walking radius. Missing `reachable` means unmeasured. Bounds can miss internal walls or overestimate obstacles. Language and spatial heuristics only request review.

## Inspect the camera views

Use `scene_preview` with `previewPass=review` for inspection, beauty, clay and indoor fixtures-off in one browser. Inspect `checked.quality.views` for subject coverage, extreme exposure and optional `leftOf` screen order. The 144 × 96 ID pass approximates transparency, custom shading and tiny geometry. Use per-view `exposure` of `low-key` or `high-key` for intentional treatments. A failed or unverified check can still return diagnostic images.

Up to four isolated silhouettes per view estimate in-frame occlusion, prioritizing small or missing subjects. A null or absent ratio means unmeasured. For poor framing, the inspector tries up to four mask-only alternatives and returns `suggestedView` when coverage or ordering improves. Recheck the suggested pose for physical feasibility, lighting and perspective. Per-view `locked:true` skips suggestions.

Indoor review also reports `fixtures` with normalized mean luma gain and the fraction of samples brightened by at least five display levels. Use `quality=final` for 1920 × 1280 output at the same framing as the standard 960 × 640 preview.

```sh
node src/cli.js preview --starter interior procedural review
node src/cli.js preview --starter bedroom procedural beauty final
```

The [asset guide](assets.md) covers daylight and imported file checks.
