[← README](../README.md) · [简体中文](assets.zh-CN.md)

# Assets and modeling

Save and check a runnable draft. Keep the camera fixed and refine one dominant surface and one focal object. Check texture scale, reflected light, joints and contact shadows before adding more props.

For realistic rooms in assets mode, `scene_catalog` returns a [curated index](../assets/finishes/README.md) in `art.finish.curated`. It contains Poly Haven IDs, suggested resolutions and usage notes. Pass a listed ID, resolution and directory directly to `scene_asset_import` to skip search. The plugin ships no Poly Haven model or texture files.

## Choose a surface and a focal object

| Use | New project recipe |
| --- | --- |
| Walnut tabletop | Load `american_walnut_veneer` with `loadMaterial(path,{surfaceMeters:[1,1]})`. Pass it to `roundTop('table_top',{radius:.52,thickness:.035,material})` for separate face and edge UVs. |
| Satin floor | For a 0..1 UV span, load `herringbone_parquet` with `surfaceMeters:[width,depth]` and `roughnessRange:[.36,.94]` to retain local variation while reducing glare. |
| Upholstery and food | Use `loadModel` with `mid_century_lounge_chair` and `floorContacts:true` for four quadrants, or `croissant` and `baseContact:true` for the lowest vertex. Verify stability and footprint separately. |
| Daylight window | Search with `kind=hdri` or import `meadow` at `2k`. Import `loadWindowView` from `./window-view.js` and call `await loadWindowView(scene,path,{rotation:0,intensity:1})` after lighting in async `buildScene`. Rotation is in radians and intensity is a relative multiplier. |

Both modes include `./details.js`. Use `finishMaterial` with `ceramic`, `brass`, `linen` or `leather`. Use `stonewareCup` for a turned vessel or `tailoredCushion` for a crowned seat with piping. Dimensions are in metres with a bottom centre origin. Set `contact:false` inside an assembly with its own base. Use `taperedLeg('front_left',{foot:[.22,.25],top:[.19,.45,.19],material})` for a splayed leg with a level foot. Register independent objects and supports in the plan.

A panorama changes the distant background only and has no near-field parallax. Keep the room lighting and shadows. Remove opaque scenery cards hiding the sky. Older projects receive the missing `window-view.js` on panorama import without replacing existing loaders.

## Check lighting and asset use

For interior and bedroom scenes, `checked.daylight.review` samples rays towards directional lights tagged `daylight`. It flags disabled shadows and potential leaks through simple opaque panels near the room perimeter. Sampling cannot establish per-pixel lighting correctness. Keep solid walls, frames and opaque curtains casting shadows. Brighten shaded areas with window fill or bounce.

When imports exist, `scene_check` and `scene_preview` in review mode return `checked.assets`. The `attached` list identifies tagged geometry or textures on visible scene nodes and panoramas assigned to the background or environment. The `fetchedOnly` list leaves attachment unverified, including for legacy loaders. Files in `notRequested` were never requested during the run. Spare files do not affect pass status. Check actual camera coverage in the render.

## Host cache

Imports use the existing project file first, then the DSH host cache, then a verified download. Each project keeps its own copy and works after cache removal. The cache lives in `~/Library/Caches/dsh-threejs/polyhaven/v1` on macOS. Linux uses the same subdirectory under `$XDG_CACHE_HOME` or `~/.cache`, and Windows under `%LOCALAPPDATA%`. Entries are keyed by asset ID and resolution. Above 256 MiB, the oldest downloads are evicted first. Imports still work if the host cannot write the cache.

See [Agent tools](tools.md) for search and import parameters.
