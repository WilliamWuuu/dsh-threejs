[← README](../README.md) · [简体中文](prompting.zh-CN.md)

# Directing a scene

In [Studio](studio.md), start with a camera, a subject and a few requirements you can check. Try the following three turns in one conversation.

## Block out the room

> Build a morning workshop in a folder named workshop. From the entrance I should see a four-legged desk by the window, with a lamp on the right and a green notebook on the left. Leave a path to the desk. Publish the layout first. Save an entrance view and a tabletop close-up.

Check the spacing and path first. Give the agent a time of day, camera angle and [visual direction](art-direction.md), or say “you decide” for open choices.

## Limit the edit

> Move only the lamp closer to the window. Keep the notebook and both cameras fixed. Render the same close-up again.

You can also click objects and refer to their numbers. Say “on the left of the image” or “at the window end” to avoid ambiguity when switching cameras.

## Check the result

> Check all four feet, the lamp base and the route from the entrance. Give me the original views in color and clay, list anything that needs a human check and tell me where the project is saved.

Keep the folder and camera names for the next comparison. The [validation guide](validation.md) explains failed checks and missing evidence.

## Try another subject

| Direction | Prompt |
| --- | --- |
| Breakfast nook | Keep the camera fixed. Give the round table a walnut top and lay a parquet floor. Keep the cups and vase. Check the contact shadows under the croissants. |
| Landscape | Wind a trail through pine trees. Reveal a white lookout tower at the first bend. Give me a walking view and an overhead view of the route. |
| Interactive exhibit | Build a rotating mechanical display. Clicking the base should separate three layers of gears in sequence. Click again to reset. Keep a front camera. |

The breakfast prompt is inspired by the README comparison. Results vary with the model and scene code. Searches and uncached Poly Haven imports require network access from the host. See [assets and modeling](assets.md).
