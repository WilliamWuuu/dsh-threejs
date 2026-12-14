# DSH Three.js

[English](README.md) · **简体中文**

在 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 里描述一个房间、一处地形或一件展品，就能得到可编辑的 Three.js 工程、指定机位的 PNG 成图，以及一份物件摆放和通行检查报告。

| 窗边工作台 | 同一机位的灰模 |
| :---: | :---: |
| ![窗边的木桌上放着台灯和一本绿色笔记本](docs/images/workbench.jpg) | ![同一张木桌、台灯和笔记本的灰模，便于观察几何轮廓](docs/images/workbench-clay.jpg) |

内置工作台有三个机位。插件会在 Chrome 中打开场景，检查四只桌脚是否着地、灯座是否贴合桌面，以及走到桌边的路线是否畅通。如果把一只桌脚抬高 6 厘米，报告会指出是哪只脚，并给出实测间隙。

## 在 DSH 里生成场景

**从 npm 安装插件。** 运行 DSH 的机器需要 Node.js 24.9+、pnpm、Google Chrome，以及 `0.2.2-rc.1` 或 `0.2.2-rc.5` 版本的 DSH。

```sh
dsh plugin --profile web add dsh-threejs
dsh --profile web
```

可运行 `dsh --profile web --dump-config`，确认输出包含 `id: three-js-scenes`。

也可以在本地仓库根目录打包安装。

```sh
npm ci
npm pack
dsh plugin --profile web add ./dsh-threejs-1.0.2.tgz
dsh --profile web
```

### 在 Three.js Studio 中边看边改

本地打包时会一并构建 Web 客户端。安装后启动或重启 DSH Web，点击左侧导航栏的 **Three.js Studio**。左边是当前对话，右边是可旋转的场景，默认宽度约为 3:7。可以拖动分隔线调整宽度。工作区过窄时自动上下排列。新会话默认展示单色 3D 小熊。拖动旋转，滚轮缩放，右上角可以切换漂浮动画或恢复封面视角。小熊的操作只在本地生效。若要给 AI 提供构图参考，点击右上角的「打开构图网格」，在网格上调整相机，右键拖动可平移。首次预览成功后，项目场景会替换欢迎画面并显示编辑工具。Studio 跟随 DSH 的中英文设置。

输入框下方的「最近项目」最多显示五个其他 3D 工程，同一工程打开最近的会话。点击项目或从工作区重新打开有成功场景工具记录的会话，会自动进入分屏。重启后，Studio 从该会话工作区上次使用的工程目录读取当前文件。

在左侧输入「在 workshop 里做一间工作室。先搭好房间，再摆木桌，最后添加台灯」。在画布下方可以直接输入「把台灯挪到桌子左边」，也可以依次点击物体，按画面上的编号输入「把 1 移到 2 左侧」。再次点击或移除输入框旁的标签即可取消选择。生成期间点「插话」，模型可在下一步读取意见。开始输入时会锁定画面版本。提交后，模型可以从 `scene_state` 读取本会话最近一次反馈引用的画面信息。「已发送」表示会话已接收消息，修改结果以新发布的画面为准。

Studio 会提示模型在加入主要物体、调整摆放、材质或灯光后分别调用 `scene_publish`，版本以 V1、V2 等短编号显示，悬停可看改动说明。版本菜单可回看当前会话最近的 24 个快照，切换预览只影响画面。快照暂存在 DSH 进程内，所有会话共享 256 MiB，达到上限时优先淘汰早期版本。重启 DSH 后不会保留旧版本历史。Studio 通过工程的 `main.js` 加载场景，支持模板中的 Three.js、相对模块和本地公开资源。运行 `npm run build:studio` 可单独重建客户端。

**描述你想要的场景。** 在 DSH 里选一个可写的工作区，试试这段提示词。

> 在 `workshop` 文件夹里做一间有阳光的工作室。窗边摆一张木桌，桌上放一盏台灯和一本绿色笔记本。检查桌脚有没有着地，以及从门口能不能走到桌边。给我一张从门口看的全景、一张桌面特写，还有工程目录。

继续在同一段对话里说“把台灯移到桌子另一端，用刚才的两个机位再拍一次”，就能对照修改前后的画面。如果想用实拍纹理或现成的家具模型，可以让 DSH 从 [Poly Haven](https://polyhaven.com/) 选材。

插件会把场景文件写入选定的工作区，并在 DSH 主机上运行 Chrome。搜索素材或首次导入素材时，DSH 主机需要能连接 Poly Haven。

**打开生成的工程。** 在刚才选定的工作区中运行以下命令。

```sh
cd workshop
npm ci
npm run dev
```

打开 Vite 打印的本地地址即可浏览。在 `scene.js` 中可以改几何、灯光和材质，在 `scene-plan.json` 中可以调机位。在同一目录运行 `npm run build` 可构建静态站点。

## 复现上图的工作台

想直接看内置示例，可以在插件仓库里执行 `npm ci` 后运行以下命令，无需启动模型对话。

```sh
npm run check
node src/cli.js preview --starter interior procedural both
```

预期检查结果为 `Scene check: passed`。终端会打印输出目录，里面有可编辑工程、`check.json` 和三组成对的 PNG。打开 `opening.png` 和 `opening.clay.png` 即可看到上图的机位。

[MIT 许可证](LICENSE) · [贡献指南](CONTRIBUTING.md)

本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。
