/**
 * llama-server child-process lifecycle.
 *
 * `start()` spawns the configured llama-server.exe (Windows only) and resolves
 * once /health answers 200.
 * `stop()` kills only a process this manager started; a server started outside
 * the plugin is reported as "external" and left alone.
 */

import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'

const HEALTH_TIMEOUT_MS = 180_000
const STOP_TIMEOUT_MS = 15_000
const POLL_MS = 500

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

export class ServerManager {
  /**
   * @param {{config: Record<string, any>, logger?: Console}} options
   */
  constructor({ config, logger = console }) {
    this.config = config
    this.logger = logger
    this.child = null
    this.startedAt = null
    this.lastError = null
    this.disposed = false
    this._starting = null
    this._stopping = null
    /** Last few stderr lines, used to explain an early exit. */
    this.stderrTail = []
  }

  get baseUrl() {
    return `http://${this.config.host}:${this.config.port}`
  }

  executablePath() {
    return path.join(String(this.config.rootDir ?? ''), String(this.config.llamaDir ?? ''), 'llama-server.exe')
  }

  /** Public (non-secret) configuration for the UI. */
  publicConfig() {
    return {
      rootDir: this.config.rootDir,
      llamaDir: this.config.llamaDir,
      modelDir: this.config.modelDir,
      modelFile: this.config.modelFile,
      mmprojFile: this.config.mmprojFile,
      loraFile: this.config.loraFile,
      host: this.config.host,
      port: this.config.port,
      contextSize: this.config.contextSize,
      threads: this.config.threads,
      nCpuMoe: this.config.nCpuMoe,
      batchSize: this.config.batchSize,
      ubatchSize: this.config.ubatchSize,
      gpuLayers: this.config.gpuLayers,
      parallel: this.config.parallel,
      loadMode: this.config.loadMode,
      lazyMode: this.config.lazyMode,
      flashAttn: this.config.flashAttn,
      jinja: this.config.jinja,
      alias: this.config.alias,
      modelId: this.config.modelId,
      modelName: this.config.modelName,
      defaultMaxTokens: this.config.defaultMaxTokens,
      autoStart: this.config.autoStart,
    }
  }

  /** llama-server command-line arguments. Optional flags are omitted when unset/0. */
  buildArgs() {
    const c = this.config
    const modelDir = c.modelDir === '' ? c.rootDir
      : path.isAbsolute(c.modelDir) ? c.modelDir : path.join(c.rootDir, c.modelDir)
    const modelPath = path.join(modelDir, c.modelFile)
    const mmprojPath = c.mmprojFile ? path.join(modelDir, c.mmprojFile) : null
    const loraPath = c.loraFile ? path.join(modelDir, c.loraFile) : null
    const args = ['-m', modelPath]
    if (mmprojPath !== null) args.push('--mmproj', mmprojPath)
    if (loraPath !== null) args.push('--lora', loraPath)
    args.push('-ngl', String(c.gpuLayers))
    if (Number(c.nCpuMoe) > 0) args.push('--n-cpu-moe', String(c.nCpuMoe))
    if (typeof c.loadMode === 'string' && c.loadMode !== '') args.push('--load-mode', c.loadMode)
    if (typeof c.lazyMode === 'string' && c.lazyMode !== '') args.push('--lazy-mode', c.lazyMode)
    if (typeof c.flashAttn === 'string' && c.flashAttn !== '') args.push('--flash-attn', c.flashAttn)
    if (c.jinja !== false) args.push('--jinja')
    args.push(
      '-c', String(c.contextSize),
      '-b', String(c.batchSize),
      '-ub', String(c.ubatchSize),
    )
    if (Number(c.parallel) > 0) args.push('-np', String(c.parallel))
    if (Number(c.threads) > 0) args.push('-t', String(c.threads))
    args.push(
      '--host', c.host,
      '--port', String(c.port),
      '--alias', c.alias,
    )
    if (Array.isArray(c.extraArgs)) args.push(...c.extraArgs)
    return args
  }

  /** Probe /health on the configured llama-server. */
  async probeHealth(timeoutMs = 1500) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetch(`${this.baseUrl}/health`, { signal: controller.signal })
      if (!response.ok) return { ok: false, status: response.status, responded: true }
      const body = await response.json().catch(() => ({}))
      return { ok: true, body }
    } catch (error) {
      return { ok: false, error: error?.name === 'AbortError' ? 'timeout' : String(error?.message ?? error) }
    } finally {
      clearTimeout(timer)
    }
  }

  /** Current lifecycle state for the UI. */
  async status() {
    const health = await this.probeHealth()
    const managed = this.child !== null && this.child.exitCode === null && !this.child.killed
    let state
    if (health.ok) state = managed ? 'running' : 'external'
    else if (health.responded) state = managed ? 'starting' : 'external-starting'
    else if (managed) state = 'starting'
    else state = 'stopped'
    return {
      state,
      ready: health.ok,
      managed,
      pid: managed ? this.child.pid : null,
      startedAt: this.startedAt,
      lastError: this.lastError,
      baseUrl: this.baseUrl,
      executable: this.executablePath(),
      executableExists: fs.existsSync(this.executablePath()),
      modelPath: this.modelPath(),
      config: this.publicConfig(),
      provider: 'local-qwen4',
      modelId: this.config.modelId,
      modelName: this.config.modelName,
    }
  }

  modelPath() {
    const c = this.config
    const modelDir = c.modelDir === '' ? c.rootDir
      : path.isAbsolute(c.modelDir) ? c.modelDir : path.join(c.rootDir, c.modelDir)
    return path.join(modelDir, c.modelFile)
  }

  /**
   * Start llama-server if it is not already reachable. Resolves once /health
   * answers 200 (or the server is already running).
   */
  async start() {
    if (this.disposed) throw new Error('local-qwen4: plugin is disposed')
    if (this._starting !== null) return this._starting
    this._starting = this._start()
    try {
      return await this._starting
    } finally {
      this._starting = null
    }
  }

  async _start() {
    const health = await this.probeHealth()
    if (health.ok) return this.status()
    if (health.responded) {
      // Something already answers on the port (llama-server loading, or another
      // program). Do not spawn a second process on top of it.
      throw new Error(`port ${this.config.port} on ${this.config.host} is already answered (HTTP ${health.status}); another llama-server may still be loading, or another program holds the port. Change the plugin's port config, or wait for the server to finish loading.`)
    }

    if (process.platform !== 'win32') {
      this.lastError = 'local-qwen4 currently supports Windows only (it starts llama-server.exe).'
      throw new Error(this.lastError)
    }
    if (!String(this.config.rootDir ?? '').trim()) {
      this.lastError = 'rootDir is not configured — set it in the local-qwen4 row config in the profile cordis.patch.yml (see README, Configuration).'
      throw new Error(this.lastError)
    }
    if (!String(this.config.modelFile ?? '').trim()) {
      this.lastError = 'modelFile is not configured — set it in the local-qwen4 row config in the profile cordis.patch.yml (see README, Configuration).'
      throw new Error(this.lastError)
    }
    const exe = this.executablePath()
    if (!fs.existsSync(exe)) {
      this.lastError = `llama-server.exe not found at ${exe} — check rootDir/llamaDir in the local-qwen4 row config (profile cordis.patch.yml).`
      throw new Error(this.lastError)
    }
    const modelPath = this.modelPath()
    if (!fs.existsSync(modelPath)) {
      this.lastError = `model file not found at ${modelPath} — check modelDir/modelFile in the local-qwen4 row config (profile cordis.patch.yml).`
      throw new Error(this.lastError)
    }
    if (this.child !== null && this.child.exitCode === null && !this.child.killed) {
      // Already spawning; wait for health below.
    } else {
      this.lastError = null
      this.stderrTail.length = 0
      const args = this.buildArgs()
      this.logger.info?.(`local-qwen4: starting llama-server: ${exe} ${args.join(' ')}`)
      const child = spawn(exe, args, {
        cwd: this.config.rootDir,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      this.child = child
      this.startedAt = Date.now()
      child.stdout?.on('data', () => { /* llama-server logs on stderr */ })
      child.stderr?.on('data', (chunk) => {
        for (const line of String(chunk).split(/\r?\n/)) {
          const text = line.trim()
          if (text === '') continue
          this.stderrTail.push(text.slice(0, 300))
          if (this.stderrTail.length > 30) this.stderrTail.shift()
        }
      })
      child.on('error', (error) => {
        this.lastError = `spawn failed: ${error?.message ?? error}`
        this.logger.warn?.(`local-qwen4: ${this.lastError}`)
      })
      child.on('exit', (code, signal) => {
        this.logger.info?.(`local-qwen4: llama-server exited code=${code} signal=${signal}`)
        if (this.child === child) {
          this.child = null
          this.startedAt = null
        }
        if (code !== 0 && code !== null && !this._stopping) {
          const detail = this.stderrTail.slice(-3).join(' | ')
          this.lastError = `llama-server exited with code ${code}${detail === '' ? '' : `: ${detail}`}`
        }
      })
    }
    const spawned = this.child

    const deadline = Date.now() + HEALTH_TIMEOUT_MS
    while (Date.now() < deadline) {
      if (this.disposed) throw new Error('local-qwen4: plugin is disposed')
      if (spawned !== null && spawned.exitCode !== null) {
        const detail = this.lastError ?? `llama-server exited early with code ${spawned.exitCode}`
        const tail = this.stderrTail.slice(-3).join(' | ')
        throw new Error(tail === '' ? detail : `${detail}: ${tail}`)
      }
      if (spawned === null || (spawned.pid === undefined && this.lastError !== null)) {
        // `spawn` failed synchronously (ENOENT/EACCES): `error` fired before the
        // child ever had a pid, so no `exit` event will ever come.
        throw new Error(this.lastError ?? 'llama-server failed to spawn')
      }
      const probe = await this.probeHealth()
      if (probe.ok) {
        this.lastError = null
        return this.status()
      }
      await delay(POLL_MS)
    }
    this.lastError = 'timed out waiting for llama-server /health'
    throw new Error(this.lastError)
  }

  /**
   * Stop the server if this plugin started it. Resolves with the resulting
   * status; an externally started server is left running.
   */
  async stop() {
    if (this._stopping !== null) return this._stopping
    this._stopping = this._stop()
    try {
      return await this._stopping
    } finally {
      this._stopping = null
    }
  }

  async _stop() {
    const child = this.child
    if (child === null || child.exitCode !== null || child.killed) {
      return this.status()
    }
    const exited = new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), STOP_TIMEOUT_MS)
      child.once('exit', () => { clearTimeout(timer); resolve(true) })
    })
    try {
      child.kill()
    } catch (error) {
      this.logger.warn?.(`local-qwen4: kill failed: ${error?.message ?? error}`)
    }
    const ok = await exited
    if (!ok) {
      const killed = new Promise((resolve) => {
        const timer = setTimeout(() => resolve(false), STOP_TIMEOUT_MS)
        child.once('exit', () => { clearTimeout(timer); resolve(true) })
      })
      try { child.kill('SIGKILL') } catch { /* ignore */ }
      await killed
    }
    // A user-requested stop is not a failure: clear any stale diagnostic it
    // might have carried from an earlier failed run.
    this.lastError = null
    return this.status()
  }

  /** Called when the plugin unloads; kills a managed child. */
  async dispose() {
    this.disposed = true
    const child = this.child
    if (child !== null && child.exitCode === null && !child.killed) {
      try { child.kill() } catch { /* ignore */ }
    }
  }
}
