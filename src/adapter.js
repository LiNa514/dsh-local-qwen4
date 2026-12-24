/**
 * Structural LLM adapter for the local llama-server (OpenAI-compatible Chat
 * Completions). Implements the `@deepseek-ai/dsh-llm` adapter contract without
 * importing it, so the bundle has no dependency on the harness package.
 */

import crypto from 'node:crypto'

export const ROUTE = 'local-qwen4'
const PROVIDER_NAME = 'Local Qwen4'

const REASONING_FIELDS = ['reasoning_content', 'reasoning', 'reasoning_text', 'thinking']

function mintToolCallId() {
  return `call_${crypto.randomBytes(12).toString('hex')}`
}

/**
 * Mirror of `@deepseek-ai/dsh-llm`'s `textOnlyImageText`: the deterministic
 * placeholder the runtime substitutes for every image when a route accepts
 * text only. Kept byte-identical so the token meter prices the same text the
 * model actually sees on the wire.
 */
function textOnlyImageText(attachment) {
  const digest = String(attachment?.attachmentId ?? '').slice(7, 15)
  return `[image omitted because this model accepts text only; attachment sha256:${digest}]`
}

function number(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function mapUsage(usage) {
  if (!usage || typeof usage !== 'object') return undefined
  const prompt = number(usage.prompt_tokens ?? usage.input_tokens)
  const completion = number(usage.completion_tokens ?? usage.output_tokens)
  const cached = number(usage.prompt_tokens_details?.cached_tokens ?? usage.input_tokens_details?.cached_tokens) ?? 0
  const reasoning = number(usage.completion_tokens_details?.reasoning_tokens ?? usage.output_tokens_details?.reasoning_tokens)
  if (prompt === undefined && completion === undefined) return undefined
  const out = {
    inputTokens: Math.max(0, (prompt ?? 0) - cached),
    outputTokens: completion ?? 0,
  }
  if (cached > 0) out.cacheReadTokens = cached
  if (reasoning > 0) out.reasoningTokens = reasoning
  out.totalTokens = (prompt ?? 0) + (completion ?? 0)
  return out
}

function reasoningOf(delta) {
  for (const field of REASONING_FIELDS) {
    const value = delta[field]
    if (typeof value === 'string' && value !== '') return value
  }
  return undefined
}

function textOf(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  const parts = []
  for (const part of content) {
    if (part?.type === 'text' && typeof part.text === 'string') parts.push(part.text)
  }
  return parts.join('\n')
}

/**
 * Convert harness messages to OpenAI Chat Completions messages.
 * - All system and developer messages (and options.system) are combined into
 *   ONE leading system message: the Qwen4 chat template accepts only a leading
 *   system turn, and DSH's tool-update projection already strips developer
 *   messages on routes without a declared update mode.
 * - Assistant tool-call blocks become `tool_calls`; tool results become role=tool.
 * - An assistant turn with neither text nor tool calls is a reasoning-only
 *   remnant; it is dropped rather than sent as an empty assistant message,
 *   which some templates reject.
 */
function toChatMessages(options) {
  const out = []
  let systemText = typeof options.system === 'string' ? options.system : ''
  for (const message of options.messages ?? []) {
    if (message.role === 'system') {
      const text = textOf(message.content)
      systemText = systemText ? `${systemText}\n\n${text}` : text
      continue
    }
    if (message.role === 'developer') {
      const text = textOf(message.content)
      if (text !== '') systemText = systemText ? `${systemText}\n\n${text}` : text
      continue
    }
    if (message.role === 'user') {
      out.push({ role: 'user', content: textOf(message.content) })
      continue
    }
    if (message.role === 'assistant') {
      const text = []
      const toolCalls = []
      for (const block of message.content ?? []) {
        if (block.type === 'text' && typeof block.text === 'string') text.push(block.text)
        else if (block.type === 'tool-call') {
          toolCalls.push({
            id: block.id,
            type: 'function',
            function: { name: block.name, arguments: block.arguments ?? '{}' },
          })
        }
      }
      const msg = { role: 'assistant', content: text.join('') }
      if (toolCalls.length > 0) msg.tool_calls = toolCalls
      if (msg.content === '' && toolCalls.length === 0) continue
      out.push(msg)
      continue
    }
    if (message.role === 'tool') {
      out.push({
        role: 'tool',
        tool_call_id: message.toolCallId ?? message.source?.callId ?? '',
        content: textOf(message.content),
      })
      continue
    }
  }
  if (systemText !== '') out.unshift({ role: 'system', content: systemText })
  return out
}

function toToolDefs(tools) {
  if (!Array.isArray(tools)) return undefined
  const defs = tools.filter(tool => tool && !tool.deferLoading).map(tool => ({
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description ?? '',
      parameters: tool.parameters ?? { type: 'object', properties: {} },
    },
  }))
  return defs.length > 0 ? defs : undefined
}

function finishReason(token) {
  if (token === 'tool_calls' || token === 'function_call') return { kind: 'tool-calls' }
  if (token === 'length') return { kind: 'max-tokens' }
  return { kind: 'stop' }
}

/** Map an HTTP error body/status into a harness failure code. */
function classifyHttpError(status, bodyText) {
  const flat = String(bodyText ?? '').toLowerCase()
  if (status === 401 || status === 403) return 'AUTH'
  if (status === 429) return 'RATE_LIMIT'
  if (status >= 500) return 'SERVER'
  if (flat.includes('exceed') && flat.includes('context')) return 'CONTEXT_WINDOW_EXCEEDED'
  return `HTTP_${status}`
}

export class LocalQwen4Adapter {
  /**
   * @param {{config: Record<string, any>, manager: import('./server.js').ServerManager}} options
   */
  constructor({ config, manager }) {
    this.config = config
    this.manager = manager
  }

  providerInfo(provider) {
    return { id: provider, name: PROVIDER_NAME }
  }

  providerRetryPolicy() {
    return Object.freeze({
      mode: 'normal',
      maxRetries: 1,
      retryableCodes: Object.freeze(['EMPTY_RESPONSE', 'SERVER', 'TIMEOUT', 'TRANSPORT']),
      initialDelayMs: 1000,
      maxDelayMs: 5000,
      jitterRatio: 0.1,
    })
  }

  /**
   * Request-image pricing, resolved synchronously by the token meter on every
   * measurement. This route is text-only: the runtime projects every image to
   * the same deterministic placeholder before dispatch, so the visual cost is
   * zero and the placeholder text is what the caller prices. Without this
   * method `LlmRuntime.imageRequestPricing()` throws
   * `adapter.imageRequestPricing is not a function`, which breaks `/compact`
   * (and every other token-meter measurement) on this route.
   */
  imageRequestPricing(_provider, _model) {
    return {
      priceImages: images => images.map(({ attachment }) => ({
        visualTokens: 0,
        text: textOnlyImageText(attachment),
      })),
    }
  }

  /**
   * Request-image target: no resizing or re-encoding. Mirrors the base
   * `LlmAdapter` default so structural callers of `imageRequestTarget` work.
   */
  imageRequestTarget(_provider, _model, image) {
    return {
      width: image.width,
      height: image.height,
      maxImageBytes: image.bytes,
      imageTargetBytes: image.bytes,
    }
  }

  async listModels(provider) {
    return [{
      provider,
      id: this.config.modelId,
      name: this.config.modelName,
      description: 'Local llama.cpp Qwen4 server',
      inputModalities: ['text'],
      badge: { text: { en: 'Local', zh: '本地' }, tone: 'info' },
    }]
  }

  async resolveModel(provider, model) {
    return {
      provider,
      id: model,
      name: this.config.modelName,
      inputModalities: ['text'],
      context: { contextWindow: this.config.contextSize },
      defaultMaxTokens: this.config.defaultMaxTokens,
      reasoning: {
        efforts: [
          { id: 'off', name: 'Off' },
          { id: 'low', name: 'Low' },
          { id: 'high', name: 'High' },
          { id: 'xhigh', name: 'Max' },
        ],
        defaultEffort: 'off',
      },
    }
  }

  async prepareCall(provider, model) {
    return {
      model: await this.resolveModel(provider, model),
      stream: options => this.stream(options),
    }
  }

  stream(options) {
    const controller = new AbortController()
    const onAbort = () => controller.abort(options.signal?.reason)
    if (options.signal?.aborted === true) onAbort()
    else options.signal?.addEventListener('abort', onAbort, { once: true })
    const iterator = this.runStream({ ...options, signal: controller.signal })
    const cleanup = () => options.signal?.removeEventListener('abort', onAbort)
    const step = async (method, value) => {
      try {
        const row = await iterator[method](value)
        if (row.done) cleanup()
        return row
      } catch (error) {
        cleanup()
        throw error
      }
    }
    return {
      [Symbol.asyncIterator]() { return this },
      next: value => step('next', value),
      return: value => { controller.abort(); cleanup(); return step('return', value) },
      throw: error => { controller.abort(error); cleanup(); return step('throw', error) },
    }
  }

  async * runStream(options) {
    const { signal } = options
    const baseUrl = this.manager.baseUrl
    let response
    try {
      response = await this.request(baseUrl, options)
    } catch (error) {
      if (signal?.aborted) {
        yield { type: 'finish', reason: { kind: 'aborted', failure: { message: 'request aborted', code: 'ABORTED' } } }
        return
      }
      // Connection refused / server not running: start it once when enabled.
      if (this.config.autoStart) {
        try {
          await this.manager.start()
          response = await this.request(baseUrl, options)
        } catch (startError) {
          yield {
            type: 'finish',
            reason: {
              kind: 'error',
              failure: {
                message: `Local Qwen4 server is not reachable and failed to start: ${startError?.message ?? startError} (start it from Settings → Local Qwen4 / 设置 → 本地 Qwen4)`,
                code: 'TRANSPORT',
              },
            },
          }
          return
        }
      } else {
        yield {
          type: 'finish',
          reason: { kind: 'error', failure: { message: `Local Qwen4 server is not reachable at ${baseUrl}. Start it from Settings → Local Qwen4 / 设置 → 本地 Qwen4. (${error?.message ?? error})`, code: 'TRANSPORT' } },
        }
        return
      }
    }
    if (!response.ok) {
      const text = await response.text().catch(() => '')
      yield {
        type: 'finish',
        reason: {
          kind: 'error',
          failure: { message: `Local Qwen4 HTTP ${response.status}: ${text.slice(0, 400)}`, code: classifyHttpError(response.status, text), status: response.status },
        },
      }
      return
    }
    if (!response.body) {
      yield { type: 'finish', reason: { kind: 'error', failure: { message: 'Local Qwen4 returned no body', code: 'EMPTY_RESPONSE' } } }
      return
    }

    const queue = []
    const sink = new BlockSink(chunk => queue.push(chunk))
    // Stream SSE frames.
    let buffer = ''
    let finishToken = null
    let usage = undefined
    try {
      const decoder = new TextDecoder()
      const reader = response.body.getReader()
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let index
        while ((index = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, index).replace(/\r$/, '')
          buffer = buffer.slice(index + 1)
          if (line === '' || line.startsWith(':')) continue
          if (!line.startsWith('data:')) continue
          const data = line.slice(5).trim()
          if (data === '[DONE]') continue
          let payload
          try { payload = JSON.parse(data) } catch { continue }
          if (payload?.usage) usage = mapUsage(payload.usage) ?? usage
          for (const choice of payload?.choices ?? []) {
            const delta = choice.delta ?? {}
            const reasoning = reasoningOf(delta)
            if (reasoning !== undefined) sink.reasoning(reasoning)
            if (typeof delta.content === 'string' && delta.content !== '') sink.text(delta.content)
            for (const call of delta.tool_calls ?? []) {
              sink.toolCall(call)
            }
            if (choice.finish_reason) finishToken = choice.finish_reason
          }
          while (queue.length > 0) yield queue.shift()
        }
      }
    } catch (error) {
      if (signal?.aborted) {
        yield { type: 'finish', reason: { kind: 'aborted', failure: { message: 'request aborted', code: 'ABORTED' } } }
        return
      }
      yield { type: 'finish', reason: { kind: 'error', failure: { message: `Local Qwen4 stream failed: ${error?.message ?? error}`, code: 'TRANSPORT' } } }
      return
    }
    sink.closeAll()
    while (queue.length > 0) yield queue.shift()
    if (usage !== undefined) yield { type: 'usage', usage }
    if (sink.blockCount === 0) {
      yield { type: 'finish', reason: { kind: 'error', failure: { message: 'Local Qwen4 returned an empty response', code: 'EMPTY_RESPONSE' } } }
      return
    }
    yield { type: 'finish', reason: finishReason(finishToken) }
  }

  async request(baseUrl, options) {
    const chatMessages = toChatMessages(options)
    const body = {
      model: this.config.alias || this.config.modelId,
      messages: chatMessages,
      stream: true,
      stream_options: { include_usage: true },
      chat_template_kwargs: this.templateKwargs(options.reasoningEffort),
    }
    const tools = toToolDefs(options.tools)
    if (tools !== undefined) {
      body.tools = tools
      body.tool_choice = 'auto'
    }
    if (options.maxTokens !== undefined) body.max_tokens = options.maxTokens
    if (options.temperature !== undefined) body.temperature = options.temperature
    if (options.stop !== undefined) body.stop = options.stop
    return fetch(`${baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'accept': 'text/event-stream',
        // Harness attribution in the RFC 9110 product form (the pinned
        // `attributionHeaders()` shape) without importing the harness package.
        'user-agent': 'deepseek-harness (+https://github.com/deepseek-ai/deepseek-harness)',
      },
      body: JSON.stringify(body),
      signal: options.signal,
    })
  }

  templateKwargs(effort) {
    const level = typeof effort === 'string' && effort !== '' ? effort : 'off'
    if (level === 'off') return { enable_thinking: false, reasoning_effort: 'off' }
    return { enable_thinking: true, reasoning_effort: level }
  }
}

/**
 * Accumulates Chat Completions deltas into harness block chunks.
 * Mirrors the stream protocol in `@deepseek-ai/dsh-llm` StreamChunk.
 */
class BlockSink {
  constructor(emit) {
    this.emit = emit
    this.next = 0
    this.open = new Map()
    this.lastToolKey = undefined
    this.blockCount = 0
  }

  slot(key, kind) {
    const existing = this.open.get(key)
    if (existing !== undefined) return existing
    const block = { index: this.next++, kind, text: '', args: '', id: '', name: '' }
    this.open.set(key, block)
    this.blockCount++
    this.emit({ type: 'block-start', index: block.index, blockType: kind })
    return block
  }

  text(delta) {
    const block = this.slot('text', 'text')
    block.text += delta
    this.emit({ type: 'text-delta', index: block.index, text: delta })
  }

  reasoning(delta) {
    const block = this.slot('reasoning', 'reasoning')
    block.text += delta
    this.emit({ type: 'reasoning-delta', index: block.index, text: delta })
  }

  toolCall(call) {
    let key
    if (call.index !== undefined && call.index !== null) key = `c${call.index}`
    else if (typeof call.id === 'string' && call.id !== '') key = `cid:${call.id}`
    else key = this.lastToolKey ?? 'c0'
    this.lastToolKey = key
    const block = this.slot(key, 'tool-call')
    if (call.id) block.id = call.id
    if (!block.id) block.id = mintToolCallId()
    const name = call.function?.name
    if (typeof name === 'string' && name !== '') {
      block.name = name
    }
    const argsDelta = typeof call.function?.arguments === 'string' ? call.function.arguments : ''
    if (argsDelta !== '') block.args += argsDelta
    const delta = { type: 'tool-call-delta', index: block.index, id: block.id, argumentsDelta: argsDelta }
    if (name) delta.name = name
    this.emit(delta)
  }

  closeAll() {
    for (const block of this.open.values()) {
      if (block.kind === 'text') {
        this.emit({ type: 'block-end', index: block.index, block: { type: 'text', text: block.text } })
      } else if (block.kind === 'reasoning') {
        this.emit({ type: 'block-end', index: block.index, block: { type: 'reasoning', text: block.text } })
      } else if (block.kind === 'tool-call') {
        this.emit({
          type: 'block-end',
          index: block.index,
          block: { type: 'tool-call', id: block.id, name: block.name, arguments: block.args === '' ? '{}' : block.args },
        })
      }
    }
    this.open.clear()
  }
}
