# DSH Three.js 首页与作品馆

[在线浏览](https://williamwuuu.github.io/dsh-threejs/) · [霓虹街区](https://williamwuuu.github.io/dsh-threejs/neon-district-2099/) · [天空遗迹](https://williamwuuu.github.io/dsh-threejs/echoes-above-the-clouds/) · [遗忘地牢](https://williamwuuu.github.io/dsh-threejs/the-forgotten-dungeon/)

首页依次介绍插件、快速开始（#start）与作品馆（#gallery）。三叶结由 Canvas 2D 绘制，支持拖动和方向键。开启系统「减少动态效果」后，页面保留手动旋转，关闭滚动动效和粒子。安装命令面向 DSH Web。首页和作品馆支持中英文切换，场景保留创作者的原始界面。

作品封面来自三个工程的原始渲染。进入作品后单独加载一个 WebGL 2 场景。提示词摘要取自各工程的 scene-brief.json，未包含会话记录。每个 ZIP 都可以解压后在项目目录执行 `npm ci && npm run dev`。

## 本地构建与测试

使用 Node.js 24、npm、zip 和 Python 3，在 gallery 目录运行以下命令。

```sh
node build.mjs
python3 -m http.server 4197 --bind 127.0.0.1 --directory dist
```

浏览 http://127.0.0.1:4197/ 。依赖已安装时可以使用 `node build.mjs --installed`。另开终端执行 `node smoke.mjs`，使用 Chrome 测试首页排版、语言、锚点、减少动态效果、镜头界面、省电模式和每个作品的一项交互。可以用 CHROME_PATH 指定浏览器，用 SITE 指定带末尾斜杠的站点根地址。

## 发布

main 上 gallery 目录或部署工作流的改动会触发 Publish gallery。只发布 dist 下的静态文件。GitHub Pages 的 Source 应设置为 GitHub Actions。

新作品放入 scenes 下的独立文件夹，在 public/worlds.mjs 登记元数据，添加同名 WebP 封面。保留相对路径，提供 window.studio.setGalleryEco 并更新 smoke.mjs 的交互检查和 build.mjs 的下载清单。新增外部素材时同时检查再分发授权。

Barlow Condensed 由 The Barlow Project Authors 创作，许可见 public/fonts/OFL.txt。Manrope 和 Source Serif 4 的许可分别见 public/fonts/Manrope-OFL.txt 和 public/fonts/SourceSerif4-OFL.txt。各工程保留 dsh-threejs 的 MIT 许可。
