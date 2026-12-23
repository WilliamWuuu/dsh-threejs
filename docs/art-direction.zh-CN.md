[← 首页](../README.zh-CN.md) · [English](art-direction.md)

# 视觉方向

如果一句话仍留有影响很大的视觉选择，插件会提示模型在聊天里先问一个简短问题。已有明确方向、说了“交给你设计”或正在修改旧场景时可以直接继续。是否发问由宿主模型决定。

`scene_catalog` 默认在 `art.options` 列出三件参考。选定 `visualStyle` 后，`miniature` 参考 3DECraft 的 [Tiny Isometric Room](https://sketchfab.com/3d-models/tiny-isometric-room-6db0b351424141099e30834c6115f40a)，`stylized-realism` 参考 kennethtzh 的 [Autumn Nest](https://sketchfab.com/3d-models/autumn-nest-9ff48b4830e2418f92e1b75afb160a52)，`low-poly` 参考 Zhenya 的 [Autumn House](https://sketchfab.com/3d-models/autumn-house-52772448c62348e0a4951b51758d5587)。对这三件作品，插件只提供原作链接和文字指导。其他风格可用 `custom`。

微缩场景也可以追求拟真效果。向 `scene_catalog` 和 `scene_init.artDirection` 传入可选的 `rendering`，例如用 `miniature` 搭配 `realistic`，保留微缩构图，突出材质尺度、真实比例和接触阴影。选择 `stylized` 可强调造型概括和色彩统一。不传时沿用原有指导。这个选项为模型提供创作与审图建议，材质和灯光仍由场景代码实现。

在用户委托设计且没有其他风格线索时，插件会建议模型将带家具的室内场景按拟真方向试做，并记录为假设。用户指定的风格、时段和机位优先。

## 查看拟真室内参考

对 `interior` 或 `bedroom`，传入 `rendering: "realistic"` 后，`scene_catalog` 会返回 `art.finish`。支持图像输入的模型可加 `includeImages: true`，取得本地唱片室[全景](../assets/references/interior-wide.png)和[近景](../assets/references/interior-detail.png)。用全景检查主次和光影，用近景检查接缝、木纹与表面反光。家具和布局仍按当前需求设计。只有一个固定机位时，在同一张图上检查细节。纯文本模式保留要点，未看到图像时说明未核验的视觉效果。

## 记录设计选择

模型可向 `scene_init` 传入如下 `artDirection`，独立保存到 `art-direction.json`。风格来源 `source` 可取原始描述 `request`、后续回答 `answer` 或设计假设 `assumption`。用户要求仍保留在 brief 中。重新初始化会保留已有文件。检查和预览将方向返回给模型用于对照，审美判断不计入几何检查的通过状态。

```json
{
  "style": "miniature",
  "source": "answer",
  "concept": "清晨的阅读角",
  "focalPoint": "翻开的书",
  "composition": "从正面看清阅读区",
  "lighting": "柔和的侧光",
  "preserve": [
    "正面机位"
  ]
}
```

## 采光与木纹

新建的室内工程提供可选的采光和木纹工具。日照场景可用 `window-light.js` 的 `return daylitInterior(scene,{center,width,height,inward,focus})` 替换原有窗光和后处理返回值。窗中心、朝内的法向和室内落光点使用世界坐标系下的 `Vector3`，尺寸以米计。可选 `bounce` 包含 `position`、`target`、`width` 和 `height`，用于模拟反射补光。使用重复纹理的木板可调用 `materials.js` 的 `boardGrain(mesh.geometry,{along:"v",offset:[0.2,0.4]})`，按纹理方向选择 u 或 v。每块板使用独立几何体，按米建模。已有工程会保留旧文件，调用前先检查导出。

下一步可以[选择素材、细化建模](assets.zh-CN.md)。
