# DSH Three.js

[English](README.md) · **简体中文** · [官网](https://williamwuuu.github.io/dsh-threejs/) · [作品馆](https://williamwuuu.github.io/dsh-threejs/#gallery) · [快速开始](#快速开始) · [使用文档](#使用文档)

[![All you touch and all you see. 橙色三叶结，点击打开交互首页](docs/media/cover.svg)](https://williamwuuu.github.io/dsh-threejs/)

**用一句话搭一个 3D 场景，点选画面里的物体，接着改。** DSH Three.js 是 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 插件。你可以在对话旁旋转场景、比较不同版本，最后带走能独立运行的 Three.js 工程和指定机位的 PNG。

[![npm 版本](https://img.shields.io/npm/v/dsh-threejs?color=ff5929)](https://www.npmjs.com/package/dsh-threejs)
[![插件测试](https://github.com/WilliamWuuu/dsh-threejs/actions/workflows/verify.yml/badge.svg)](https://github.com/WilliamWuuu/dsh-threejs/actions/workflows/verify.yml)
[![MIT 许可证](https://img.shields.io/badge/license-MIT-171613)](LICENSE)
[![DSH Plugin 已收录](https://dsh-plugin.org/badges/listed.svg)](https://dsh-plugin.org/plugins/williamwuuu/dsh-threejs)

## 先玩一个场景

点击封面直接进入，无需安装插件。每个作品都能查看提示词摘要、下载完整工程。浏览器需要支持 WebGL 2。

| [霓虹街区](https://williamwuuu.github.io/dsh-threejs/neon-district-2099/) | [天空遗迹](https://williamwuuu.github.io/dsh-threejs/echoes-above-the-clouds/) | [遗忘地牢](https://williamwuuu.github.io/dsh-threejs/the-forgotten-dungeon/) |
| :---: | :---: | :---: |
| [![雨夜的霓虹街区](gallery/public/images/neon-district-2099.webp)](https://williamwuuu.github.io/dsh-threejs/neon-district-2099/) | [![云海上方的浮岛神殿](gallery/public/images/echoes-above-the-clouds.webp)](https://williamwuuu.github.io/dsh-threejs/echoes-above-the-clouds/) | [![俯瞰微缩地牢的六间密室](gallery/public/images/the-forgotten-dungeon.webp)](https://williamwuuu.github.io/dsh-threejs/the-forgotten-dungeon/) |
| 改变雨势，按 **T** 召唤列车。 | 切换到夜晚，按 **C** 唤醒晶体。 | 切到图书馆，点击红书找线索。 |

## 快速开始

### 1. 安装插件

按你平时打开 DSH 的方式选一组命令。生成预览图和运行检查需要在 DSH 主机上安装 Google Chrome。

**Desktop**　启动一次桌面应用，再完全退出。使用桌面版内置的命令安装，完成后重开应用。macOS 默认安装位置可直接运行下面的命令。其他平台见[桌面安装指南](docs/installation.zh-CN.md)。

```sh
"/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh" plugin --profile desktop add dsh-threejs
```

**Web**　安装好 [DSH CLI](https://github.com/deepseek-ai/deepseek-harness) 和 pnpm 后，在终端运行以下命令。

```sh
dsh plugin --profile web add dsh-threejs
dsh --profile web
```

[找到桌面版命令、核对兼容版本或排查启用失败 →](docs/installation.zh-CN.md)

### 2. 创建第一个场景

在 DSH 左侧打开 **Three.js Studio**，选择可写的工作区，发送下面这段话。

> 在 workshop 文件夹里做一个窗边工作台。四脚木桌上放一盏台灯和一本绿色笔记本，台灯在笔记本右边。先给我看布局，再加上清晨的阳光。保留全景和桌面特写两个机位。

### 3. 只改一处

第一版出现后，依次点选台灯和笔记本。确认台灯标为 1、笔记本标为 2，再发送这条修改指令。

> 把 1 移到 2 左边。笔记本、光线和机位都不动。检查灯座是否贴合桌面，再用原来的两个机位出图。

## 在 Three.js Studio 里继续创作

[![Studio 选物示例，左侧是对话，右侧的台灯与笔记本分别标为 1 和 2](docs/media/studio-selection.png)](docs/media/studio-tour.gif)

[看 15 秒操作图解](docs/media/studio-tour.gif) · [Studio 使用手册](docs/studio.zh-CN.md)

图解由 1.0.2 的实际界面截图串联，控件会随版本变化。

- **看构图**　拖动旋转，滚轮缩放，切换机位检查遮挡。创建前也可以用构图网格给出相机参考。
- **改位置**　单选带挂载信息的物体，可以用移动或旋转工具调整。保存成功后，位置会写入工程。
- **比版本**　在 V1、V2 之间切换，比较同一机位的变化。切换只改变预览，重启 DSH 后旧快照会清空。

### 同一个镜头，换一种材质

下面的早餐角保留了相机位置。第二版换上胡桃木桌面和拼花地板，也细化了牛角包。固定机位后，更容易看清木纹、反光和物体接触处的阴影。

| 调整前 | 调整后 |
| :---: | :---: |
| ![浅色石面圆桌上的早餐](docs/media/breakfast-before.webp) | ![同一视角下的胡桃木圆桌与拼花地板](docs/media/breakfast-after.webp) |

## 桌脚真的着地了吗？

| 工作台成图 | 同机位灰模 |
| :---: | :---: |
| ![窗边工作台的光线与材质](docs/images/workbench.jpg) | ![去掉表面颜色后观察桌脚与灯座](docs/images/workbench-clay.jpg) |

在一次工作台测试中，我们把左后桌脚抬高了 6 厘米。检查器指出了具体的接触点 `back_left`，并测得 `gapMeters = 0.06`。你还可以要求检查指定路线是否被家具挡住、主体是否入镜。

检查结果取决于工程中的物体标记和验收条件。审美、复杂通行路线和无法确认的遮挡仍需看图复核。[查看故障报告与复现步骤 →](docs/validation.zh-CN.md)

## 带走你的工程

在刚才选定的工作区运行以下命令。下载作品馆 ZIP 的用户，请先解压并进入包含 `package.json` 的目录，跳过第一行。

```sh
cd workshop
npm ci
npm run dev
```

打开终端打印的地址。修改 `scene.js` 调整造型、灯光和材质，修改 `scene-plan.json` 调整布局和机位。运行 `npm run build` 即可在 `dist/` 得到静态站点。

## 使用文档

| 我想做什么 | 从这里开始 |
| --- | --- |
| 安装、升级或解决版本问题 | [安装与排错](docs/installation.zh-CN.md) |
| 用对话和画布修改场景 | [Studio](docs/studio.zh-CN.md) · [提示词示例](docs/prompting.zh-CN.md) |
| 设计风格、光线和材质 | [视觉方向](docs/art-direction.zh-CN.md) · [素材与建模](docs/assets.zh-CN.md) |
| 检查场景或开发工具 | [验收与画面诊断](docs/validation.zh-CN.md) · [Agent 工具](docs/tools.zh-CN.md) |

[版本发布](https://github.com/WilliamWuuu/dsh-threejs/releases) · [反馈问题](https://github.com/WilliamWuuu/dsh-threejs/issues) · [贡献指南](CONTRIBUTING.md) · [MIT 许可证](LICENSE)

本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。
