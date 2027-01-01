# Local Qwen4 (`dsh-local-qwen4`)

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](https://github.com/the-shop/mitnc/blob/main/LICENSE)

A DeepSeek Harness plugin that starts and stops a **local Qwen4 `llama-server.exe`**
from DSH and exposes it as the `local-qwen4` model provider.

- Start / stop / restart the llama.cpp server from **Settings → Local Qwen4**
  (中文界面为「设置 → 本地 Qwen4」), with a live status panel.
- Turn it on/off from the composer model menu with a **Local Qwen4 service** row
  (placed after Model / Reasoning effort / Agent Teams).
- Registers the `local-qwen4` provider, so the model can be selected in the composer
  model menu and used for chats and tool calls.
- **Windows only.** No model weights are bundled: you supply the llama.cpp build and the
  GGUF model files.

## 中文快速上手

1. 安装插件：在 DSH 的 **插件 → 添加插件** 里粘贴本仓库地址
   `https://github.com/LiNa514/dsh-local-qwen4`（桌面版请使用这个入口；见下方说明）。
2. 在 profile 的 `cordis.patch.yml` 里给 `local-qwen4` 行补上本机路径（文件位置见
   「Configuration」；桌面版默认是 `%USERPROFILE%\.dsh\profiles\desktop\cordis.patch.yml`）。
3. 打开 **设置 → 本地 Qwen4**，点击「启动」，等待状态变为「运行中」。
4. 打开输入框右下角的模型菜单，选择带「本地」标记的模型
   （默认显示名 `Qwen4-35B-A3B`，可通过 `modelName` 修改）。
5. 用完后在设置页点「停止」，或在模型菜单里把 **「本地 Qwen4 服务」** 开关关掉。

`autoStart` 默认开启：服务未运行时向该模型发送消息会自动启动并重试一次。

## Requirements

- DeepSeek Harness **0.4.0-rc.2 or newer within 0.4.x**
  (`engines.dsh: ^0.4.0-rc.2`; tested on 0.4.0-rc.2 only). The model-menu row uses the
  `conversation.input.model.options` slot, which exists in 0.4.0-rc.2. Plugin 1.0.0
  declared 0.3.0-rc.2; 1.0.1 moves to 0.4.0-rc.2.
- Windows, with a **llama.cpp build that ships `llama-server.exe`**.
- **Git** on the installing machine: DSH checks and clones GitHub repositories with git.
- `pnpm` on `PATH` only for command-line installs (the Desktop app supplies its own
  package manager).
- A Qwen4 GGUF model — see [Model notes](#model-notes).
- No bundled dependencies and no build step.

## Install

### DSH Desktop / Web UI (recommended)

**Plugins → Add plugin**（中文界面为「插件 → 添加插件」）, then paste this address into
**Package name or address**（「包名或地址」）:

```
https://github.com/LiNa514/dsh-local-qwen4
```

DSH checks the repository with git, clones it and installs it into the current profile.
The repository root is the package root.

### Command line (non-desktop profiles only)

`dsh plugin` forwards its arguments to pnpm inside the profile directory and requires
`--profile`. For the shipped Web profile, for example:

```bash
dsh plugin --profile web add https://github.com/LiNa514/dsh-local-qwen4
```

The Desktop profile is managed exclusively by the Electron app, so
`dsh plugin --profile desktop ...` is refused (`error: profile "desktop" is managed
exclusively by the Electron application`). For the Desktop app, install through the
Plugins page as above. A command-line install also needs `pnpm` on `PATH`.

### From a local checkout (development)

```bash
dsh plugin --profile web add C:\path\to\dsh-local-qwen4
```

## Configuration

The bundle ships with **no machine-specific defaults**: `rootDir`, `modelDir` and
`modelFile` are empty. Until you set them, pressing **Start** fails with a message naming
the missing field. This plugin exposes no settings form, so configuration is done as an
override row in your **profile's own** `cordis.patch.yml`:

- Desktop: `%USERPROFILE%\.dsh\profiles\desktop\cordis.patch.yml`
- If `DSH_HOME` is set: `%DSH_HOME%\profiles\YOUR_PROFILE\cordis.patch.yml`

Add the `local-qwen4` block below to that file — do not replace the whole file; it also
holds other plugins' rows. DSH replaces the row's whole `config` object, so spell out
every field you need:

```yaml
- id: local-qwen4
  name: dsh-local-qwen4
  config:
    rootDir: 'C:\local-ai'
    llamaDir: 'llama.cpp\build\bin\Release'
    modelDir: 'models'
    modelFile: 'your-model.gguf'
    contextSize: 65536
    nCpuMoe: 31          # optional, MoE models only
    threads: 12          # optional; omitted when 0
    parallel: 1          # optional; omitted when 0
    loadMode: 'mmap'     # optional; newer llama.cpp builds only
    lazyMode: 'on'       # optional; newer llama.cpp builds only
    flashAttn: 'on'      # optional; newer llama.cpp builds only
    autoStart: true
```

If a field is left out, the default from the table below applies. `llamaDir` and
`modelDir` may be absolute paths or relative to `rootDir`; an empty `modelDir` uses
`rootDir` itself. If port `8085` is already in use, add a free `port` (for example `port: 8086`) to the same
config block.

| Field | Default | Meaning |
|---|---|---|
| `rootDir` | *(empty)* | Base directory; `llamaDir` and `modelDir` resolve against it |
| `llamaDir` | *(empty)* | Directory containing `llama-server.exe` (relative to `rootDir` or absolute) |
| `modelDir` | *(empty)* | Directory containing the GGUF model (relative to `rootDir` or absolute) |
| `modelFile` | *(empty)* | First GGUF file (for a split model, the `-00001-of-0000N.gguf` shard; llama.cpp loads the remaining shards itself) |
| `mmprojFile` | *(empty)* | Optional multimodal projector filename in `modelDir` |
| `loraFile` | *(empty)* | Optional LoRA adapter filename in `modelDir` |
| `host` / `port` | `127.0.0.1` / `8085` | llama-server bind address; keep `127.0.0.1` unless you intend to expose it |
| `contextSize` | `65536` | `-c` context window; also advertised to the model picker |
| `threads` | `0` | `-t` CPU threads; omitted when `0` (llama.cpp default) |
| `nCpuMoe` | `0` | `--n-cpu-moe`; omitted when `0`. MoE models only |
| `batchSize` / `ubatchSize` | `512` / `128` | `-b` / `-ub` |
| `gpuLayers` | `99` | `-ngl`; lower it if VRAM is limited |
| `parallel` | `0` | `-np`; omitted when `0` (llama.cpp default) |
| `loadMode` | *(empty)* | `--load-mode`; omitted when empty. Newer llama.cpp builds only |
| `lazyMode` | *(empty)* | `--lazy-mode`; omitted when empty. Newer llama.cpp builds only |
| `flashAttn` | *(empty)* | `--flash-attn`; omitted when empty. Newer llama.cpp builds only |
| `jinja` | `true` | Send `--jinja` (needed for tool calling and reasoning templates) |
| `alias` | `qwen4-35b-a3b` | `--alias` sent to llama-server |
| `modelId` | `qwen4-35b-a3b` | Model id exposed by the provider |
| `modelName` | `Qwen4-35B-A3B` | Display name in the model menu |
| `defaultMaxTokens` | `8192` | Output cap materialised when a request omits one |
| `autoStart` | `true` | Start the server on the first request if it is stopped |
| `extraArgs` | `[]` | Extra llama-server arguments appended verbatim |

### Model name, id, and alias

`modelName`, `modelId` and `alias` are defaults for a `Qwen4-35B-A3B` deployment. They
only label or address the route — they do not load a model. If you load a different Qwen4
GGUF, change `modelFile` and, if you want, `modelName` / `modelId` / `alias` to match it.

### llama.cpp version

Minimum supported llama.cpp version: **not confirmed**. This configuration was verified
on **llama.cpp build b13509**. Newer or older builds may accept a different flag set: the
plugin sticks to long-lived flags and omits `--load-mode`, `--lazy-mode`, `--flash-attn`
and `--n-cpu-moe` unless you set them.

### Model notes

- The plugin does not download or ship models. Use a Qwen4 GGUF that your llama.cpp build
  can load; for split (`-00001-of-0000N.gguf`) models point `modelFile` at the first shard.
- Respect the model's own license and any local rules before using or redistributing it.

## Troubleshooting（故障排查）

- **`rootDir is not configured` / `modelFile is not configured`**: fill those fields in the
  YAML block above, then reload the profile (or restart DSH).
- **`llama-server.exe not found` / `model file not found`**: check `rootDir` + `llamaDir`
  and `modelDir` + `modelFile`. The error shows the resolved path it tried.
- **`port ... is already answered (HTTP ...)` or the menu shows「端口占用」**: another
  program (or an already-loading llama-server) is using the port. Wait for it, or set a
  different free `port`. The plugin never starts a second process on an occupied port.
- **Start seems to hang**: loading can take tens of seconds to a few minutes depending on
  the model and hardware. The plugin waits up to about 3 minutes for `/health`; watch the
  status text.
- **No "Local Qwen4" in Settings, or no switch in the model menu**: confirm the bundle is
  enabled on the **Plugins** page, and that DSH is 0.4.0-rc.2 or newer within 0.4.x;
  refresh the page after enabling. If the Plugins page marks the plugin incompatible,
  update the plugin to 1.0.1 or newer.
- **Install fails from GitHub**: install Git and make sure the machine can reach GitHub.
  Command-line installs also need `pnpm` on `PATH`. For the Desktop profile, use the
  Plugins page.

## Behavior and limitations

- **Windows only**; Start fails with a clear message on other platforms.
- **Stop** (settings page or model menu) kills only a server this plugin started. A
  `llama-server` started outside the plugin (for example by a `.bat` launcher) is detected
  as **external** and can be used, but the plugin will not stop or restart it. A port that
  answers but is not `/health`-ready is shown as **external-starting** (port busy) and is
  never stacked with a second process.
- The model is selectable even while the server is stopped; with `autoStart` on, the first
  message starts it.
- Text-only route: the provider advertises `inputModalities: ['text']`, so DSH replaces
  image blocks with deterministic text placeholders; images are not forwarded to
  llama-server. `mmprojFile` is passed to llama.cpp when configured, but this provider does
  not currently send images.
- Reasoning levels `off`, `low`, `high` and `xhigh` are passed as `reasoning_effort` in
  `chat_template_kwargs` (`off` also sends `enable_thinking: false`); the chat template
  decides how they are interpreted.
- Token metering works on this text-only route (including `/compact`).
- The plugin only talks to the llama-server at the configured `host`/`port`
  (default `127.0.0.1`). Changing `host` to a non-loopback address exposes the server on
  your network — only do that if intended.
- The plugin has no telemetry and does not send prompts anywhere else.

## 已知限制与安全提示（中文）

- 仅支持 Windows；插件只访问配置的 `host/port`（默认 `127.0.0.1`）。不要把 `host` 改成
  `0.0.0.0` 暴露到局域网，除非你清楚风险。
- 「停止」只结束插件自己启动的进程；外部启动的 llama-server 会被标记为「外部运行」且不会
  被结束。
- 模型文件与 `llama.cpp` 需自行准备；请遵守模型与 `llama.cpp` 各自的许可证。

## Repository layout

All files below are required; a clone missing `src/` or `locale/` cannot load the plugin.

```
index.js            Host entry: provider, HTTP API, server manager wiring
src/adapter.js      llama.cpp adapter: streaming, tool calls, reasoning, image pricing
src/server.js       llama-server child-process lifecycle
client.js           Browser module: Settings page and model-menu switch
cordis.patch.yml    Bundle patch (no machine-specific defaults)
locale/en.json      Bundle title and description (English)
locale/zh.json      Bundle title and description (Chinese)
package.json        Manifest: exports, dsh.bundle / dsh.client, engines.dsh
icon.svg            Plugin icon
LICENSE             MIT + NO CLAUDE License (MITNC-1.0)
README.md           This document
```

## License

Licensed under the **MIT + NO CLAUDE License (MITNC-1.0)**, see [LICENSE](LICENSE).
It is a source-available license derived from MIT with an exclusion for Anthropic and
Claude; the text above (in `LICENSE`) is authoritative. Upstream: <https://github.com/the-shop/mitnc>.

## Development

No dependencies, no build step. Edit `index.js`, `client.js` and `src/*.js`, then run:

```bash
npm run check
```
