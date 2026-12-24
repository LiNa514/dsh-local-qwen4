/**
 * Local Qwen4 — Host half.
 *
 * Registers the `local-qwen4` LLM provider route, manages the local
 * llama-server child process (start/stop/status), and serves the small HTTP API
 * the settings page uses. No external dependencies: the adapter implements the
 * `ctx.llm.registerAdapter` contract structurally.
 *
 * @module index.js
 */

import { LocalQwen4Adapter } from './src/adapter.js'
import { ServerManager } from './src/server.js'

export const name = 'local-qwen4'
export const inject = ['llm']

export const PROVIDER = 'local-qwen4'
export const API_PREFIX = '/api/local-qwen4'

/**
 * Generic defaults for the public bundle. No path defaults point at a
 * particular machine: set rootDir, modelDir and modelFile in the profile's
 * `cordis.patch.yml` (row id `local-qwen4`) before starting the server.
 *
 * Advanced flags (`loadMode`, `lazyMode`, `flashAttn`, `nCpuMoe`, `parallel`)
 * are optional and default to omitted so that older llama.cpp builds can run.
 */
const DEFAULTS = Object.freeze({
  rootDir: '',
  llamaDir: '',
  modelDir: '',
  modelFile: '',
  mmprojFile: '',
  loraFile: '',
  host: '127.0.0.1',
  port: 8085,
  contextSize: 65536,
  threads: 0,
  nCpuMoe: 0,
  batchSize: 512,
  ubatchSize: 128,
  gpuLayers: 99,
  parallel: 0,
  loadMode: '',
  lazyMode: '',
  flashAttn: '',
  jinja: true,
  alias: 'qwen4-35b-a3b',
  modelId: 'qwen4-35b-a3b',
  modelName: 'Qwen4-35B-A3B',
  defaultMaxTokens: 8192,
  autoStart: true,
  extraArgs: [],
})

/** Merge defaults with the row's config; drop empty values. */
function resolveConfig(raw) {
  const out = { ...DEFAULTS }
  if (raw !== null && typeof raw === 'object') {
    for (const key of Object.keys(DEFAULTS)) {
      if (raw[key] !== undefined && raw[key] !== null && raw[key] !== '') out[key] = raw[key]
    }
  }
  for (const key of ['rootDir', 'llamaDir', 'modelDir', 'modelFile', 'mmprojFile', 'loraFile', 'alias', 'modelId', 'modelName', 'host']) {
    if (typeof out[key] === 'string') out[key] = out[key].trim()
  }
  out.port = Number(out.port)
  out.contextSize = Number(out.contextSize)
  out.threads = Number(out.threads)
  out.nCpuMoe = Number(out.nCpuMoe)
  out.batchSize = Number(out.batchSize)
  out.ubatchSize = Number(out.ubatchSize)
  const gpuLayers = Number(out.gpuLayers)
  out.gpuLayers = Number.isFinite(gpuLayers) ? gpuLayers : String(out.gpuLayers)
  out.parallel = Number(out.parallel)
  out.defaultMaxTokens = Number(out.defaultMaxTokens)
  out.extraArgs = Array.isArray(out.extraArgs) ? out.extraArgs.map(String) : []
  out.autoStart = out.autoStart !== false
  out.jinja = out.jinja !== false && out.jinja !== 'false'
  out.host = String(out.host)
  out.rootDir = String(out.rootDir)
  out.modelDir = String(out.modelDir)
  out.modelFile = String(out.modelFile)
  out.mmprojFile = String(out.mmprojFile)
  out.loraFile = String(out.loraFile)
  out.loadMode = String(out.loadMode)
  out.lazyMode = String(out.lazyMode)
  out.flashAttn = String(out.flashAttn)
  return out
}

/** Write a JSON response on a Node response object. */
function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {Record<string, unknown>} [rawConfig]
 */
export function apply(ctx, rawConfig) {
  const config = resolveConfig(rawConfig)
  const logger = ctx.logger ?? console
  const manager = new ServerManager({ config, logger })
  const adapter = new LocalQwen4Adapter({ config, manager })

  // Register the provider route. The adapter is structurally compatible with
  // LlmAdapter (no import of the harness package needed).
  ctx.llm.registerAdapter([PROVIDER], adapter)

  // Dispose the child process when the plugin unloads or the profile recomposes.
  ctx.effect(() => () => { void manager.dispose() }, 'local-qwen4: server manager')

  // Optional Web API for the settings page. Register inside an inject so a
  // headless composition without a webserver still loads the provider.
  // `auth: 'required'` keeps the endpoints behind the same browser login as
  // the rest of the app; the page calls them with the session cookie.
  ctx.inject(['webServer'], (scope) => {
    const server = scope.webServer
    if (!server || typeof server.register !== 'function') return

    const handler = async (req, res) => {
      const url = new URL(req.url ?? '/', 'http://localhost')
      const route = url.pathname.replace(/^\/api\/local-qwen4/, '').replace(/\/+$/, '') || '/'
      const method = String(req.method ?? 'GET').toUpperCase()
      try {
        if (method === 'GET' && route === '/status') {
          return sendJson(res, 200, await manager.status())
        }
        if (method === 'POST' && route === '/start') {
          return sendJson(res, 200, await manager.start())
        }
        if (method === 'POST' && route === '/stop') {
          return sendJson(res, 200, await manager.stop())
        }
        if (method === 'POST' && route === '/restart') {
          const before = await manager.status()
          if (before.state === 'external' || before.state === 'external-starting') {
            return sendJson(res, 409, { error: 'the llama-server on this port was started outside the plugin and cannot be restarted from here' })
          }
          await manager.stop()
          return sendJson(res, 200, await manager.start())
        }
        if (method === 'GET' && route === '/config') {
          return sendJson(res, 200, { config: manager.publicConfig(), provider: PROVIDER, modelId: config.modelId })
        }
        return sendJson(res, 404, { error: `unknown route ${method} ${route}` })
      } catch (error) {
        logger.warn?.(`local-qwen4: api error: ${error?.message ?? error}`)
        return sendJson(res, 500, { error: String(error?.message ?? error) })
      }
    }

    scope.effect(() => server.register({ kind: 'prefix', path: API_PREFIX, handler }), 'local-qwen4: api routes')
  })
}

/** Re-export for tests. */
export { resolveConfig, DEFAULTS }
