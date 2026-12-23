[← README](../README.md) · [简体中文](installation.zh-CN.md)

# Installation and troubleshooting

Choose the profile that runs your conversations. Desktop and Web maintain separate plugin lists. Chrome must be available **on the DSH host** for renders and checks. Viewing the online gallery only needs a WebGL 2 browser.

## Desktop

1. Launch Desktop once so it initializes its profile. Then quit the app completely.
2. Open a terminal in `runtime/cli/bin` under the installed app’s resources. The default macOS location is `/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin`. Use the launcher in that directory. The npm CLI may reject the Desktop profile.
3. Run the commands for your system. Check the list for `dsh-threejs`, reopen Desktop and look for **Three.js Studio** in the sidebar. If you previously disabled the plugin, check its state in the plugin manager.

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

See the [Desktop runtime guide](https://github.com/deepseek-ai/deepseek-harness/blob/master/apps/desktop/README.md) for the bundled CLI. Older releases may lack this launcher. Use the plugin manager available in your build or follow the Web instructions for a separate Web session.

## Web

Install the [DSH CLI](https://github.com/deepseek-ai/deepseek-harness) and pnpm. Use a Node.js version supported by the host. The DSH `0.2.2-rc.1` CLI requires Node.js 24.9 or later.

```sh
dsh plugin --profile web add dsh-threejs
dsh --profile web --dump-config
dsh --profile web
```

Look for `id: three-js-scenes` in the configuration. This confirms registration. To test the UI, open [Studio](studio.md) in a writable workspace, request a scene and wait for its first preview.

## Compatibility and upgrades

Check the exact versions of the host and plugin, including any release candidate suffix. The range declared by a package and the versions tested by CI answer different questions.

| Evidence | Scope |
| --- | --- |
| `dsh-threejs@1.0.4` release manifest | DSH `0.2.2-rc.1`, `0.2.2-rc.5` or `>=0.3.0-rc.1 <0.4.0`. The same range applies to the DSH tools and LLM peers. |
| [Plugin CI](../.github/workflows/verify.yml) | Tests package installation and configuration on two Web profiles, `0.2.2-rc.1` and `0.2.2-rc.5`. This does not certify every Desktop release. |
| Local checkout | `npm pack` uses the version in the checked-out [manifest](../package.json). The [v1.0.4 source tag](https://github.com/WilliamWuuu/dsh-threejs/blob/v1.0.4/package.json) still reports `1.0.3`. Use the published package to reproduce `1.0.4`. |

Check registry metadata without installing anything.

```sh
npm view dsh-threejs@1.0.4 version engines peerDependencies
```

To pin that release, replace `dsh-threejs` in the appropriate install command with `dsh-threejs@1.0.4`. Restart that host after updating. A successful download alone does not confirm activation.

## If something goes wrong

| Symptom | What to check |
| --- | --- |
| Installed but missing from the sidebar | Check the profile with `dsh plugin --profile web list` or the Desktop command above. Restart the corresponding host. |
| Activation fails after a host update | Compare the exact versions against the package metadata. Record the first error, the profile and both versions in an [issue](https://github.com/WilliamWuuu/dsh-threejs/issues). Remove credentials and private paths from logs. |
| The bear stays on screen | Open a writable workspace and ask the agent to publish a runnable layout. Check for errors in the scene entry point. |
| The scene opens but PNG generation fails | Check that Chrome can launch on the host. For the repository CLI, set `CHROME_PATH` to the browser executable. |

## Build from source

From the repository root, run the following in a POSIX shell. The command reads the actual package name from `npm pack`.

```sh
npm ci
archive=$(npm pack --silent)
dsh plugin --profile web add "./$archive"
dsh --profile web
```

For test commands and release checks, see [Contributing](../CONTRIBUTING.md).
