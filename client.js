/**
 * Local Qwen4 — browser half.
 *
 * Registers a Settings section ("Local Qwen4") with start/stop/restart buttons
 * and a live status line. All state comes from the Host's `/api/local-qwen4`
 * routes. Uses only React from the browser module table and host theme tokens.
 */

window.__ModuleLoader__.load({
  id: 'dsh-local-qwen4',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback, useRef, useId } = React

    // Resolve against the page base so a reverse-proxied sub-path deployment
    // (e.g. https://host/<prefix>/) keeps the prefix; a root deployment gets
    // the same absolute path as before.
    const API = (() => {
      try { return new URL('api/local-qwen4', document.baseURI).pathname } catch { return '/api/local-qwen4' }
    })()
    const NS = 'settings.localQwen4'

    const DICT = {
      en: {
        nav: 'Local Qwen4',
        title: 'Local Qwen4',
        intro: 'Start or stop a local Qwen4 llama.cpp server and use it as a model in DeepSeek Harness.',
        'state.stopped': 'Stopped',
        'state.starting': 'Starting…',
        'state.running': 'Running',
        'state.external': 'Running (started outside DSH)',
        'state.external-starting': 'Another server is loading on this port',
        'hint.stopped': 'Press Start to load the model (this can take tens of seconds).',
        'hint.starting': 'Loading the model into GPU memory…',
        'hint.running': 'Ready. Open the model menu in the bottom-right corner of the composer and pick {model} (marked “Local”).',
        'hint.external': 'A llama-server is already listening on the configured port and can be used as-is. This page did not start it, so it cannot stop or restart it.',
        'hint.external-starting': 'Something already answers on the configured port but is not ready yet. Wait for it to finish loading; this page will not start a second process on the same port. If it is another program, change the plugin\'s port in cordis.patch.yml.',
        start: 'Start',
        stop: 'Stop',
        restart: 'Restart',
        restarting: 'Restarting…',
        refresh: 'Refresh',
        starting: 'Starting…',
        loading: 'Loading…',
        stopping: 'Stopping…',
        refreshing: 'Refreshing…',
        on: 'On',
        off: 'Off',
        interruptHint: 'Stop and Restart interrupt any reply this server is currently generating.',
        lastError: 'Last error',
        loadFailed: 'Cannot reach the plugin backend',
        timeout: 'The request timed out. Please try again.',
        sessionExpired: 'Your session has expired. Refresh the page and sign in again.',
        retry: 'Retry',
        model: 'Model',
        endpoint: 'Endpoint',
        context: 'Context',
        autoStart: 'Start automatically on first request',
        autoStartHint: 'When on, sending a message to the model while the server is stopped starts it and retries once.',
        openSettingsHint: 'To change paths, port, or context size, edit the plugin row config in the profile file cordis.patch.yml.',
        'menu.label': 'Local Qwen4 service',
        'menu.loading': 'Checking…',
        'menu.unreachable': 'Unreachable',
        'menu.off': 'Off',
        'menu.starting': 'Starting…',
        'menu.stopping': 'Stopping…',
        'menu.on': 'Running',
        'menu.external': 'External',
        'menu.externalStarting': 'Port busy',
        'menu.externalHint': 'Started outside DSH; it can be used but not stopped here.',
        'menu.externalStartingHint': 'Something on the configured port is answering but not ready yet: it may be a llama-server still loading, or another program. No second process will be started here; wait for it, or change the plugin\'s port in cordis.patch.yml.',
        'menu.busyHint': 'The server is starting or stopping; wait a moment.',
        'menu.startingHint': 'The server is starting; click the switch to stop starting it.',
        'menu.stopHint': 'Stopping interrupts any reply this server is currently generating.',
        'menu.failed': 'Local Qwen4: {message}. Please try again.',
      },
      zh: {
        nav: '本地 Qwen4',
        title: '本地 Qwen4',
        intro: '启动或停止本地 Qwen4 llama.cpp 服务，并在 DeepSeek Harness 中将其作为模型使用。',
        'state.stopped': '未运行',
        'state.starting': '启动中…',
        'state.running': '运行中',
        'state.external': '运行中（由 DSH 之外启动）',
        'state.external-starting': '端口已被其他进程占用',
        'hint.stopped': '点击「启动」加载模型（可能需要几十秒）。',
        'hint.starting': '正在将模型加载到显存…',
        'hint.running': '已就绪。打开输入框右下角的模型菜单，选择带「本地」标记的 {model}。模型路径等可在配置文件 cordis.patch.yml 的 local-qwen4 行中修改。',
        'hint.external': '配置的端口上已有 llama-server 在监听，可直接使用；该进程不是本页启动的，因此本页不会停止或重启它。',
        'hint.external-starting': '配置的端口上已有程序在响应，但服务尚未就绪。请等待其加载完成；本页不会在同一端口再启动一个进程。如果是其他程序占用了端口，请在 cordis.patch.yml 中修改插件的端口。',
        start: '启动',
        stop: '停止',
        restart: '重启',
        restarting: '重启中…',
        refresh: '刷新',
        starting: '启动中…',
        loading: '加载中…',
        stopping: '停止中…',
        refreshing: '刷新中…',
        on: '开启',
        off: '关闭',
        interruptHint: '停止和重启会中断该服务当前正在生成的回复。',
        lastError: '上次错误',
        loadFailed: '无法连接插件后端',
        timeout: '请求超时，请重试。',
        sessionExpired: '登录状态已失效，请刷新页面后重新登录。',
        retry: '重试',
        model: '模型',
        endpoint: '地址',
        context: '上下文',
        autoStart: '首次请求时自动启动',
        autoStartHint: '开启后，服务未运行时向该模型发送消息会自动启动并重试一次。',
        openSettingsHint: '路径、端口和上下文长度可在配置文件 cordis.patch.yml 的插件行 config 中修改。',
        'menu.label': '本地 Qwen4 服务',
        'menu.loading': '读取中…',
        'menu.unreachable': '无法连接',
        'menu.off': '未运行',
        'menu.starting': '启动中…',
        'menu.stopping': '停止中…',
        'menu.on': '运行中',
        'menu.external': '外部运行',
        'menu.externalStarting': '端口占用',
        'menu.externalHint': '该服务由 DSH 之外启动，可以使用，但不能在这里停止。',
        'menu.externalStartingHint': '配置的端口上已有程序在响应，但尚未就绪：可能是仍在加载的 llama-server，也可能是其他程序。此处不会启动第二个进程；请等待其就绪，或修改 cordis.patch.yml 中的插件端口。',
        'menu.busyHint': '服务正在启动或停止，请稍候。',
        'menu.startingHint': '服务正在启动；点击开关可停止启动。',
        'menu.stopHint': '停止会中断该服务当前正在生成的回复。',
        'menu.failed': '本地 Qwen4：{message}，请重试。',
      },
    }

    const CSS = `
.lq4-root{display:flex;flex-direction:column;gap:16px;max-width:720px;font-size:14px;line-height:22px;color:var(--dsw-alias-label-primary)}
.lq4-root *{box-sizing:border-box}
.lq4-title{margin:0;font-size:16px;line-height:24px;font-weight:500}
.lq4-intro{margin:0;font-size:14px;line-height:22px;color:var(--dsw-alias-label-tertiary)}
.lq4-card{border:0.5px solid var(--dsw-alias-settings-card-stroke);background:var(--dsw-alias-settings-card-fill);border-radius:var(--dsw-radius-xl);padding:14px 16px;display:flex;flex-direction:column;gap:12px}
.lq4-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.lq4-dot{width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-state-idle-primary);flex:none}
.lq4-dot.running,.lq4-dot.external{background:var(--dsw-alias-state-success-primary)}
.lq4-dot.starting,.lq4-dot.external-starting{background:var(--dsw-alias-state-warn-primary)}
.lq4-state{font-weight:500}
.lq4-hint{margin:0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary)}
.lq4-meta{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.lq4-meta dt{color:var(--dsw-alias-label-tertiary)}
.lq4-meta dd{margin:0;overflow-wrap:anywhere}
.lq4-actions{display:flex;gap:8px;flex-wrap:wrap}
.lq4-btn{height:32px;padding:0 14px;border:0.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-md);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;cursor:pointer}
.lq4-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.lq4-btn:disabled{opacity:.4;cursor:default}
.lq4-btn.primary{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground);border-color:transparent}
.lq4-btn.primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}
.lq4-btn:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}
.lq4-error{padding:10px 12px;border-radius:var(--dsw-radius-md);border:0.5px solid var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary);font-size:13px;overflow-wrap:anywhere}
.lq4-note{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.lq4-mrow{display:flex;align-items:center;gap:6px;box-sizing:border-box;width:100%;height:34px;padding:0 8px;border:0;border-radius:var(--dsw-radius-md);background:transparent;color:var(--dsw-alias-label-primary);font-family:inherit;font-size:13px;font-weight:400;line-height:20px;text-align:start;cursor:pointer}
.lq4-mrow[aria-disabled='true']{opacity:.5;cursor:default}
.lq4-mrow:focus-visible{outline:none;background:var(--dsw-alias-interactive-bg-hover)}
@media (hover: hover){.lq4-mrow[aria-disabled='false']:hover{background:var(--dsw-alias-interactive-bg-hover)}}
.lq4-mlabel{flex:1 1 auto;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.lq4-mstate{flex:none;color:var(--dsw-alias-label-tertiary);font-size:13px;line-height:20px;white-space:nowrap}
.lq4-switch{position:relative;flex:none;box-sizing:border-box;width:36px;height:20px;padding:2px;border:0;border-radius:999px;corner-shape:round;background:var(--dsw-alias-border-l3);pointer-events:none}
.lq4-mrow[aria-checked='true'] .lq4-switch{background:var(--dsw-alias-brand-primary)}
.lq4-thumb{display:block;width:16px;height:16px;border-radius:50%;corner-shape:round;background:var(--dsw-alias-label-primary-foreground);transition:transform 120ms ease}
.lq4-mrow[aria-checked='false'] .lq4-thumb{background:var(--dsw-alias-switch-thumb)}
.lq4-mrow[aria-checked='true'] .lq4-thumb{transform:translateX(16px)}
`

    async function api(path, options) {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), options?.timeout ?? 10_000)
      try {
        const response = await fetch(`${API}${path}`, {
          ...options,
          headers: { ...(options?.headers ?? {}) },
          signal: ctrl.signal,
        })
        const text = await response.text()
        let payload
        try { payload = text === '' ? {} : JSON.parse(text) } catch { payload = { error: text.slice(0, 300) } }
        if (!response.ok) {
          if (response.status === 401) throw new Error('SESSION_EXPIRED')
          throw new Error(payload?.error ?? `HTTP ${response.status}`)
        }
        return payload
      } catch (error) {
        if (error?.name === 'AbortError') throw new Error('REQUEST_TIMEOUT')
        throw error
      } finally {
        clearTimeout(timer)
      }
    }

    function describeFailure(t, raw) {
      if (raw === 'SESSION_EXPIRED') return t('sessionExpired')
      if (raw === 'REQUEST_TIMEOUT') return t('timeout')
      return raw
    }

    /**
     * Model-menu row (`conversation.input.model.options`): a one-click
     * on/off switch for the local llama-server, shown under the model,
     * reasoning, and Agent Teams rows. Polls while the menu is open and
     * reports failures through the menu owner's toast.
     */
    function ServiceToggle(props) {
      const ctx = props.ctx
      const t = ctx.locale.bind(NS)
      const [status, setStatus] = useState(null)
      const [pendingAction, setPendingAction] = useState(null)
      const [pollError, setPollError] = useState(false)
      const alive = useRef(true)
      const seq = useRef(0)
      const stateId = useId()

      const refresh = useCallback(async () => {
        const ticket = seq.current
        try {
          const next = await api('/status', { timeout: 5000 })
          // Discard a poll that started before a newer poll or a completed
          // start/stop, so a stale answer cannot overwrite the fresh state.
          if (alive.current && ticket === seq.current) { setStatus(next); setPollError(false) }
        } catch {
          if (alive.current && ticket === seq.current) setPollError(true)
        }
      }, [])

      useEffect(() => {
        alive.current = true
        let timer = null
        const tick = async () => {
          try { await refresh() } finally {
            if (alive.current) timer = setTimeout(() => { void tick() }, 2000)
          }
        }
        void tick()
        return () => { alive.current = false; if (timer !== null) clearTimeout(timer) }
      }, [refresh])

      const state = status === null ? (pollError ? 'unreachable' : 'loading') : (status.state ?? 'stopped')
      const known = ['loading', 'unreachable', 'stopped', 'starting', 'running', 'external', 'external-starting'].includes(state)
        ? state
        : 'stopped'
      const pending = pendingAction !== null
      // Only a server this plugin runs counts as "on": an external port holder
      // is reported by the state text instead of an optimistic checked switch.
      const active = pending
        ? pendingAction === 'start'
        : (known === 'running' || known === 'starting')
      const canToggle = status !== null && !pending && props.locked !== true
        && (known === 'stopped' || known === 'running' || known === 'starting')
      const stateKey = pending
        ? (pendingAction === 'start' ? 'menu.starting' : 'menu.stopping')
        : `menu.${known === 'stopped' ? 'off' : known === 'starting' ? 'starting' : known === 'running' ? 'on' : known === 'external' ? 'external' : known === 'external-starting' ? 'externalStarting' : known === 'unreachable' ? 'unreachable' : 'loading'}`
      const title = known === 'external'
        ? t('menu.externalHint')
        : known === 'external-starting'
          ? t('menu.externalStartingHint')
          : pending || props.locked === true
            ? t('menu.busyHint')
            : known === 'starting'
              ? t('menu.startingHint')
              : known === 'running'
                ? t('menu.stopHint')
                : undefined

      const toggle = async () => {
        if (!canToggle) return
        const stopping = known === 'running' || known === 'starting'
        setPendingAction(stopping ? 'stop' : 'start')
        try {
          const next = await api(stopping ? '/stop' : '/start', {
            method: 'POST',
            timeout: stopping ? 35_000 : 200_000,
          })
          seq.current += 1
          if (alive.current) { setStatus(next); setPollError(false) }
        } catch (err) {
          seq.current += 1
          const message = describeFailure(t, String(err?.message ?? err))
          props.reportFailure?.(t('menu.failed', { message }))
          await refresh()
        } finally {
          if (alive.current) setPendingAction(null)
        }
      }

      return h('button', {
        type: 'button',
        role: 'switch',
        'aria-checked': active,
        'aria-label': t('menu.label'),
        'aria-describedby': stateId,
        'aria-busy': pending,
        title,
        className: 'lq4-mrow',
        // aria-disabled (not `disabled`): a keyboard-activated row that turns
        // disabled loses focus inside the menu, and the menu owner closes on
        // that blur. The handler guard above still refuses the click.
        'aria-disabled': canToggle ? 'false' : 'true',
        onClick: () => { void toggle() },
      },
        h('span', { className: 'lq4-mlabel' }, t('menu.label')),
        h('span', { className: 'lq4-mstate', id: stateId }, t(stateKey)),
        h('span', { className: 'lq4-switch', 'aria-hidden': true },
          h('span', { className: 'lq4-thumb' })))
    }

    function Section(props) {
      const ctx = props.ctx
      const t = ctx.locale.bind(NS)
      const describeError = useCallback((raw) => {
        return describeFailure(t, raw)
      }, [t])
      const [status, setStatus] = useState(null)
      const [busy, setBusy] = useState(null)
      const [pollError, setPollError] = useState('')
      const [actionError, setActionError] = useState('')
      const alive = useRef(true)

      const refresh = useCallback(async () => {
        try {
          const next = await api('/status', { timeout: 5000 })
          if (alive.current) { setStatus(next); setPollError('') }
        } catch (err) {
          if (alive.current) setPollError(String(err?.message ?? err))
        }
      }, [])

      useEffect(() => {
        alive.current = true
        void refresh()
        const timer = setInterval(() => { void refresh() }, 2000)
        return () => { alive.current = false; clearInterval(timer) }
      }, [refresh])

      const act = async (action) => {
        setBusy(action)
        setActionError('')
        // Reflect the in-flight transition immediately; the next poll (or the
        // POST answer) replaces this optimistic state.
        setStatus(current => current === null ? current : {
          ...current,
          state: action === 'stop' ? current.state : 'starting',
        })
        try {
          const next = await api(`/${action}`, { method: 'POST', timeout: action === 'stop' ? 35_000 : 200_000 })
          if (alive.current) setStatus(next)
        } catch (err) {
          const message = describeError(String(err?.message ?? err))
          await refresh()
          if (alive.current) setActionError(message)
        } finally {
          if (alive.current) setBusy(null)
        }
      }

      if (status === null) {
        return h('div', { className: 'lq4-root' },
          h('h2', { className: 'lq4-title' }, t('title')),
          h('p', { className: 'lq4-intro' }, t('intro')),
          pollError !== ''
            ? h('div', { className: 'lq4-error', role: 'alert' },
                h('div', null, t('loadFailed')),
                h('div', null, describeError(pollError)),
                h('button', { type: 'button', className: 'lq4-btn', onClick: () => { setPollError(''); void refresh() } }, t('retry')))
            : h('p', { className: 'lq4-note', role: 'status' }, t('loading')))
      }

      const state = status.state ?? 'stopped'
      const known = ['stopped', 'starting', 'running', 'external', 'external-starting'].includes(state) ? state : 'stopped'
      const canStart = state === 'stopped'
      const canStop = state === 'running' || state === 'starting'

      return h('div', { className: 'lq4-root' },
        h('h2', { className: 'lq4-title' }, t('title')),
        h('p', { className: 'lq4-intro' }, t('intro')),
        h('div', { className: 'lq4-card' },
          h('div', { className: 'lq4-row' },
            h('span', { className: `lq4-dot ${known}`, 'aria-hidden': true }),
            h('span', { className: 'lq4-state', role: 'status', 'aria-live': 'polite' }, t(`state.${known}`)),
            status.pid ? h('span', { className: 'lq4-note' }, `PID ${status.pid}`) : null),
          h('p', { className: 'lq4-hint' }, t(`hint.${known}`, known === 'running'
            ? { model: status.modelName ?? status.modelId ?? 'Qwen4' }
            : undefined)),
          h('div', { className: 'lq4-actions' },
            h('button', {
              type: 'button',
              className: 'lq4-btn primary',
              disabled: busy !== null || !canStart,
              onClick: () => { void act('start') },
            }, busy === 'start' ? t('starting') : t('start')),
            h('button', {
              type: 'button',
              className: 'lq4-btn',
              disabled: busy !== null || !canStop,
              onClick: () => { void act('stop') },
            }, busy === 'stop' ? t('stopping') : t('stop')),
            h('button', {
              type: 'button',
              className: 'lq4-btn',
              disabled: busy !== null || state === 'stopped' || state === 'external' || state === 'external-starting',
              onClick: () => { void act('restart') },
            }, busy === 'restart' ? t('restarting') : t('restart')),
            h('button', {
              type: 'button',
              className: 'lq4-btn',
              disabled: busy !== null,
              onClick: async () => {
                setBusy('refresh')
                await refresh()
                if (alive.current) setBusy(null)
              },
            }, busy === 'refresh' ? t('refreshing') : t('refresh'))),
          h('p', { className: 'lq4-note' }, t('interruptHint')),
          actionError !== '' ? h('div', { className: 'lq4-error', role: 'alert' }, actionError) : null,
          status.lastError && status.lastError !== actionError
            ? h('div', { className: 'lq4-error', role: 'status' }, `${t('lastError')}: ${status.lastError}`)
            : null),
        h('dl', { className: 'lq4-meta' },
          h('dt', null, t('model')), h('dd', null, status.modelName ?? status.modelId ?? ''),
          h('dt', null, t('endpoint')), h('dd', null, status.baseUrl ?? ''),
          h('dt', null, t('context')), h('dd', null, String(status.config?.contextSize ?? '')),
          h('dt', null, t('autoStart')), h('dd', null, status.config?.autoStart === false ? t('off') : t('on'))),
        status.config?.autoStart !== false ? h('p', { className: 'lq4-note' }, t('autoStartHint')) : null,
        h('p', { className: 'lq4-note' }, t('openSettingsHint')))
    }

    function apply(ctx) {
      const t = ctx.locale.bind(NS)
      ctx.effect(() => ctx.locale.register(NS, { zh: DICT.zh, en: DICT.en }), 'local-qwen4: dictionaries')
      ctx.effect(() => {
        const style = document.createElement('style')
        style.setAttribute('data-plugin', 'dsh-local-qwen4')
        style.textContent = CSS
        document.head.appendChild(style)
        return () => style.remove()
      }, 'local-qwen4: styles')
      ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section',
        id: 'local-qwen4',
        order: 45,
        label: () => t('nav'),
        locale: NS,
      }, props => h(Section, { ...props, ctx })))
      ctx.slots.inject('conversation.input.model.options', () => ctx.slots.register({
        name: 'conversation.input.model.options',
        id: 'local-qwen4',
        order: 50,
        locale: NS,
      }, props => h(ServiceToggle, { ...props, ctx })))
    }

    return {
      inject: ['slots', 'locale'],
      apply,
    }
  },
})
