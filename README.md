# Local Qwen4 (`dsh-local-qwen4`)

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](https://github.com/the-shop/mitnc/blob/main/LICENSE)

DeepSeek Harness plugin for running a **local Qwen4 llama.cpp server** and using it as a
model inside DSH.

- Starts and stops `llama-server.exe` from **Settings → Local Qwen4**, with a live status
  panel (start / stop / restart / refresh).
- Adds a **Local Qwen4 service** switch to the composer model menu
  (after Model / Reasoning effort / Agent Teams).
- Registers the `local-qwen4` model provider, so a model appears in the model picker and
  can be used for chats and tool calls.
- **Windows only.** Linux and macOS are not supported by this version.
- No model weights are bundled. You supply the llama.cpp build and GGUF model files.

## 快速上手（中文）

1. 安装插件（见下文「安装」），把 `llama-server.exe` 与 GGUF 模型文件准备好。
2. 在 profile 的 `cordis.patch.yml` 里给 `local-qwen4` 行补上本机路径（见「Configuration」）。
3. 打开「设置 → 本地 Qwen4」，点击「启动」，状态变为「运行中」即就绪。
4. 在输入框右下角的模型菜单里选择 **Qwen4-35B-A3B**（默认显示名，可通过 `modelName` 修改）带「本地」标记的模型。
5. 用完后在设置页点「停止」，或在模型菜单里把 **「本地 Qwen4 服务」** 开关关掉。

`autoStart` 默认开启：服务未运行时向该模型发送消息会自动启动并重试一次。

## Install (from GitHub)

Requirements:

- DeepSeek Harness **0.3.0-rc.2 or newer within 0.3.x** (`engines.dsh: ^0.3.0-rc.2`;
  tested on 0.3.0-rc.2 only).
- A **llama.cpp build that ships `llama-server.exe`** for Windows.
- **Git** on the machine that installs from GitHub (`git ls-remote` is used to check the
  repository before installation). Desktop's DSH launcher supplies its own package
  manager; a CLI install needs `pnpm` on `PATH` unless your launcher provides it.
- A GGUF model — see [Model notes](#model-notes).
- `dsh-local-qwen4` has no bundled dependencies and no build step.

### From the DSH UI (recommended)

**Plugins → Add plugin**（中文界面为「插件 → 添加插件」）, then paste your repository address
into **Package name or address**（「包名或地址」）:

```
https://github.com/LiNa514/dsh-local-qwen4
```

The DSH plugin manager clones it with Git and installs it into the current profile. The
repository root is the package root (this directory).
The repository must be **public** for other people to install it from GitHub.

### From the command line

```bash
dsh plugin --profile <your-profile> add https://github.com/LiNa514/dsh-local-qwen4
```

`--profile` is required by the `dsh plugin` command; use your profile name (`desktop`
for the bundled Desktop profile).

### From a local checkout (development)

```bash
dsh plugin --profile <your-profile> add C:\path\to\dsh-local-qwen4
```

## Configuration

The bundle ships with **no machine-specific defaults**: `rootDir`, `modelDir` and
`modelFile` are empty. Until you set them, pressing **Start** fails with a message naming
the missing field. Add an override for row id `local-qwen4` to your profile's
`cordis.patch.yml` (DSH merges config by replacing the whole `config` object of the row;
spell out every field you need):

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
    loadMode: 'mmap'     # optional; newer builds only
    lazyMode: 'on'       # optional; newer builds only
    flashAttn: 'on'      # optional; newer builds only
    autoStart: true
```

If a field is left out, the default from the table below applies. `llamaDir` and
`modelDir` may be absolute paths or relative to `rootDir`; an empty `modelDir` uses
`rootDir` itself. If port `8085` is already in use on your machine, set another free
`port` in the same config block.

| Field | Default | Meaning |
|---|---|---|
| `rootDir` | *(empty)* | Base directory; `llamaDir` and `modelDir` resolve against it |
| `llamaDir` | *(empty)* | Directory containing `llama-server.exe` (relative to `rootDir` or absolute) |
| `modelDir` | *(empty)* | Directory containing the GGUF model (relative to `rootDir` or absolute) |
| `modelFile` | *(empty)* | First GGUF file (a split model's `-00001-of-0000N.gguf` shard); llama.cpp loads the remaining shards itself |
| `mmprojFile` | *(empty)* | Optional multimodal projector filename in `modelDir` |
| `loraFile` | *(empty)* | Optional LoRA adapter filename in `modelDir` |
| `host` / `port` | `127.0.0.1` / `8085` | llama-server bind address; keep `127.0.0.1` unless you intend to expose it |
| `contextSize` | `65536` | `-c` context window; also advertised to the model picker |
| `threads` | `0` | `-t` CPU threads; omitted when `0` (llama.cpp default) |
| `nCpuMoe` | `0` | `--n-cpu-moe`; omitted when `0`. MoE models only |
| `batchSize` / `ubatchSize` | `512` / `128` | `-b` / `-ub` |
| `gpuLayers` | `99` | `-ngl`; set a smaller value if VRAM is limited |
| `parallel` | `0` | `-np`; omitted when `0` (llama.cpp default) |
| `loadMode` | *(empty)* | `--load-mode`; omitted when empty. Newer llama.cpp builds only |
| `lazyMode` | *(empty)* | `--lazy-mode`; omitted when empty. Newer llama.cpp builds only |
| `flashAttn` | *(empty)* | `--flash-attn`; omitted when empty. Newer llama.cpp builds only |
| `jinja` | `true` | Send `--jinja` (needed for tool calling and reasoning templates) |
| `alias` | `qwen4-35b-a3b` | `--alias` sent to llama-server |
| `modelId` | `qwen4-35b-a3b` | Model id exposed by the provider; change it if your model differs |
| `modelName` | `Qwen4-35B-A3B` | Display name in the model menu; change it to your model's name |
| `defaultMaxTokens` | `8192` | Output cap materialised when a request omits one |
| `autoStart` | `true` | Start the server on the first request if it is stopped |
| `extraArgs` | `[]` | Extra llama-server arguments appended verbatim |

### llama.cpp version

Minimum supported llama.cpp version: **not confirmed**. The current working configuration
was verified on **llama.cpp build b13509**. Newer/older builds may accept a
different flag set: the plugin tries to keep to long-lived flags and omits `--load-mode`,
`--lazy-mode`, `--flash-attn` and `--n-cpu-moe` unless you set them.

### Model notes

- The plugin does not download or ship models. Use a Qwen4 GGUF that your llama.cpp build
  can load; for split (`-00001-of-0000N.gguf`) models point `modelFile` at the first shard.
- The default display name `Qwen4-35B-A3B`, provider alias `qwen4-35b-a3b` and model id
  `qwen4-35b-a3b` are only defaults: set `modelName` (and `alias`/`modelId` if needed) to
  match the Qwen4 model you actually load.
- Respect the model's own license and any local rules before using or redistributing it.
- Model names and settings are only examples; replace them with your files.

## Behavior and limitations

- **Windows only**, and it starts `llama-server.exe`. On other platforms Start fails with a
  clear message.
- **Stop** (settings page or model menu) kills only a server this plugin started. A
  `llama-server` started outside the plugin (for example by a `.bat` launcher) is detected
  as **external** and can be used, but the plugin will not stop or restart it. A port that
  answers but is not `/health`-ready is shown as **external-starting** (port busy) and is
  never stacked with a second process.
- The model is selectable even while the server is stopped; with `autoStart` on, the first
  message starts it.
- Text-only route: the provider advertises `inputModalities: ['text']`, so DSH replaces
  image blocks with deterministic text placeholders; images are not forwarded to
  llama-server. `mmprojFile` is passed to llama.cpp when configured but this provider does
  not currently send images.
- Reasoning levels `off`, `low`, `high` and `xhigh` are passed as `reasoning_effort` in
  `chat_template_kwargs` (`off` also sends `enable_thinking: false`); the chat template
  decides how they are interpreted.
- `/compact` and other token-meter operations on this route use a text-only image pricing
  stub so they work without image support.
- The plugin only talks to the llama-server at the configured `host`/`port`
  (default `127.0.0.1`). If you change `host` to a non-loopback address, you expose the
  server on your network yourself — do not do that unless you intend to.
- The plugin has no telemetry and does not send prompts anywhere else.

## 已知限制与安全提示（中文）

- 仅支持 Windows；插件只访问配置的 `host/port`（默认 `127.0.0.1`）。不要把 `host` 改成
  `0.0.0.0` 暴露到局域网，除非你清楚风险。
- 「停止」只结束插件自己启动的进程；外部启动的 llama-server 会被标记为「外部运行」且不会
  被结束。
- 模型文件与 `llama.cpp` 需自行准备；请遵守模型与 llama.cpp 各自的许可证。

## License

This project is licensed under the **MIT + NO CLAUDE License (MITNC-1.0)**, see
[LICENSE](LICENSE). It is a source-available license derived from MIT with an exclusion for
Anthropic and Claude; see the license text for the exact terms. The upstream license is at
<https://github.com/the-shop/mitnc>.

## Development

No dependencies, no build step. Edit `index.js`, `client.js` and `src/*.js`, then run:

```bash
npm run check
```
