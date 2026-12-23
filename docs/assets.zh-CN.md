[← 首页](../README.zh-CN.md) · [English](assets.md)

# 素材与建模

先保存能渲染的初稿并检查布局。固定机位，找出占画面最大的单调表面和一件焦点物品。分别检查纹理尺度与反光，以及边缘、接缝和接触阴影。用同一机位对比修改前后，再决定是否增加陈设。

在拟真室内的 `assets` 模式下，`scene_catalog` 的 `art.finish.curated` 会返回[精选素材索引](../assets/finishes/README.md)，包含 Poly Haven 的 ID、建议分辨率和调校方法。可把 ID、建议分辨率和工程目录直接交给 `scene_asset_import`，省去搜索步骤。插件包不包含这些模型和贴图。纯程序化模式只提供建模工具。

## 选择主要表面与焦点物件

| 想实现的效果 | 新工程中的做法 |
| --- | --- |
| 胡桃木圆桌 | 用 `loadMaterial` 加载 `american_walnut_veneer`，传入 `surfaceMeters:[1,1]`。把返回值交给 `roundTop('table_top',{radius:.52,thickness:.035,material})`，桌面与侧边分别映射纹理。 |
| 柔和的地板反光 | 单次 UV 展开的地面使用 `herringbone_parquet`，传入 `surfaceMeters:[宽,深]` 和 `roughnessRange:[.36,.94]`。后者调整粗糙度范围，保留贴图里的局部变化。 |
| 软装和食物 | 用 `loadModel` 加载 `mid_century_lounge_chair` 或 `croissant`。家具用 `floorContacts:true` 检查四个区域。小物件用 `baseContact:true` 选择最低点，另行确认稳定性和承托面大小。 |
| 日间窗景 | 用 `kind=hdri` 搜索全景，或按需导入 `meadow` 的 `2k` 版本。在异步搭建函数中设置灯光后，从 `./window-view.js` 调用 `await loadWindowView(scene,path,{rotation:0,intensity:1})`。旋转角使用弧度，强度是相对亮度。 |

建模工具从 `./details.js` 导入。用 `finishMaterial` 选择 `ceramic`、`brass`、`linen` 或 `leather`。用 `stonewareCup` 制作有圈足和杯壁的陶杯，用 `tailoredCushion` 制作带滚边的坐垫。尺寸单位为米，原点在底面中心。嵌入已有承托点的组合件时传入 `contact:false`。斜腿用 `taperedLeg('front_left',{foot:[.22,.25],top:[.19,.45,.19],material})`，保持脚底水平。为独立物件登记名称和承托面。

窗景只改变远处背景，保留室内环境照明和阴影。移除挡住背景的贴图平面，保留窗框、窗帘和实体墙投影。全景没有近景视差。旧工程导入全景时会补充缺失的 `window-view.js`，保留已有加载器。

## 检查光线与素材使用情况

在室内和卧室，`checked.daylight.review` 沿标记为 `daylight` 的平行光反向采样，提示关闭阴影或疑似漏光的位置。它只抽查房间边界附近的简单不透明墙板，无法证明所有像素的光照都正确。优先修复实体遮挡，再用窗光和反射补光提亮暗部。

`scene_check` 和 `scene_preview` 的 `review` 模式在有导入文件时返回 `checked.assets`。`attached` 表示在启用显示的网格上找到了对应几何或贴图，或在场景背景、环境中找到了对应全景，`fetchedOnly` 表示读过文件但未确认挂接，`notRequested` 表示本次没有请求该文件。旧加载器可能缺少标记。备用素材不影响通过状态，最终仍要从画面判断物件是否入镜。

## 主机缓存

导入时先复用工程文件，再查 DSH 主机缓存，未命中时联网下载并校验。工程保存独立副本，清理缓存不影响已有场景。macOS 的缓存目录为 `~/Library/Caches/dsh-threejs/polyhaven/v1`。Linux 使用 `$XDG_CACHE_HOME` 或 `~/.cache`，Windows 使用 `%LOCALAPPDATA%`，子目录相同。缓存按素材 ID 和分辨率区分，超出 256 MiB 时优先清理最早写入的条目。缓存不可写时仍可直接导入工程。

搜索和导入参数见 [Agent 工具参考](tools.zh-CN.md)。
