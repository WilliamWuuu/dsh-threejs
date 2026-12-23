[← 首页](../README.zh-CN.md) · [English](installation.md)

# 安装、升级与排错

Desktop 和 Web 各自管理插件。按你平时打开对话的方式选择一条安装路径。生成 PNG 和运行场景检查时，**运行 DSH 的主机**需要安装 Google Chrome。只体验线上作品时，浏览器支持 WebGL 2 即可。

## 桌面版

1. 先启动一次桌面应用，等它初始化自己的配置，再完全退出应用。
2. 在安装资源的 `runtime/cli/bin` 目录打开终端。macOS 默认路径为 `/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin`。请使用这个目录下的启动脚本，npm 提供的 `dsh` 可能拒绝管理桌面配置。
3. 执行对应命令，确认列表中有 `dsh-threejs`。重开应用，在侧边栏寻找 **Three.js Studio**。如果之前停用过插件，请在插件管理器中确认启用状态。

**macOS / Linux**

```sh
./dsh plugin --profile desktop add dsh-threejs
./dsh plugin --profile desktop list
```

**Windows PowerShell**

```powershell
.\dsh.cmd plugin --profile desktop add dsh-threejs
.\dsh.cmd plugin --profile desktop list
```

详见 [Desktop 内置命令运行时说明](https://github.com/deepseek-ai/deepseek-harness/blob/master/apps/desktop/README.zh.md)。早期版本可能没有内置命令，这时请使用该版本提供的插件管理界面。若改用下方 Web 命令，插件会装到独立的 Web 环境中。

## Web 版

准备 [DSH CLI](https://github.com/deepseek-ai/deepseek-harness) 和 pnpm。Node.js 版本以宿主要求为准，例如 DSH `0.2.2-rc.1` 的 CLI 要求 Node.js 24.9 或更高版本。

```sh
dsh plugin --profile web add dsh-threejs
dsh --profile web --dump-config
dsh --profile web
```

在配置输出中找到 `id: three-js-scenes`，说明插件已注册。要验证界面可用，请在可写工作区中打开 [Studio](studio.zh-CN.md)，请求创建场景，等第一版画面出现。

## 兼容性与升级

核对宿主和插件的完整版本号，保留 RC 后缀。包声明的版本范围和持续集成实际覆盖的版本需要分开看。

| 依据 | 范围 |
| --- | --- |
| `dsh-threejs@1.0.4` 发行包 | DSH `0.2.2-rc.1`、`0.2.2-rc.5` 或 `>=0.3.0-rc.1 <0.4.0`。对 DSH 工具和 LLM 依赖也声明了相同范围。 |
| [插件 CI](../.github/workflows/verify.yml) | 在 `0.2.2-rc.1` 和 `0.2.2-rc.5` 两个 Web 环境中验证安装和配置加载。没有覆盖所有桌面版本。 |
| 本地源码 | `npm pack` 使用当前检出的 [package.json](../package.json) 中的版本。[v1.0.4 源码标签](https://github.com/WilliamWuuu/dsh-threejs/blob/v1.0.4/package.json) 仍标为 `1.0.3`。复现 `1.0.4` 时请使用已发布的包。 |

下面的命令只读取 npm 元数据。

```sh
npm view dsh-threejs@1.0.4 version engines peerDependencies
```

要固定到该版，把对应安装命令中的 `dsh-threejs` 换成 `dsh-threejs@1.0.4`。升级后重启对应宿主。下载成功后还要确认插件能启用、Studio 能收到场景。

## 常见问题

| 现象 | 先检查什么 |
| --- | --- |
| 装完后侧边栏没有入口 | 用 `dsh plugin --profile web list` 或上方的桌面命令确认安装位置，重启对应宿主。 |
| 宿主更新后无法启用 | 对照包元数据核对完整版本。若仍有问题，在 [Issues](https://github.com/WilliamWuuu/dsh-threejs/issues) 附上首条报错、使用的环境及双方版本。日志请去除凭据和私人路径。 |
| 画布一直显示小熊 | 确认可写工作区已选中，请模型先发布可运行的场景布局，查看工程入口是否报错。 |
| 能看预览，无法生成 PNG | 确认主机可以启动 Chrome。运行仓库 CLI 时，可将 `CHROME_PATH` 指向浏览器可执行文件。 |

## 从源码打包

在插件仓库根目录使用兼容 POSIX 的终端。下面的命令直接读取 `npm pack` 返回的文件名。

```sh
npm ci
archive=$(npm pack --silent)
dsh plugin --profile web add "./$archive"
dsh --profile web
```

本地测试和发包验证见[贡献指南](../CONTRIBUTING.md)。
