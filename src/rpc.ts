export type Options = { timeoutMs?: number; headers?: Record<string, string> }

export class RpcError extends Error {
  constructor(
    message: string,
    readonly status: 'unknown' | 'unsupported' = 'unknown',
  ) {
    super(message)
    this.name = 'RpcError'
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readResult(reply: unknown, id: number): unknown {
  if (!isRecord(reply) || reply.jsonrpc !== '2.0' || reply.id !== id) {
    throw new RpcError('Invalid response ID or version')
  }
  if ('error' in reply) {
    const code = isRecord(reply.error) ? reply.error.code : undefined
    if (code === -32601) throw new RpcError('Method not found', 'unsupported')
    throw new RpcError(Number.isInteger(code) ? 'RPC error ' + code : 'RPC error')
  }
  if (!('result' in reply)) throw new RpcError('Missing result')
  return reply.result
}

export function createClient(endpoint: string, options: Options) {
  const timeout = options.timeoutMs ?? 5000
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 120_000) {
    throw new RpcError('Invalid timeout')
  }
  const url = URL.canParse(endpoint) ? new URL(endpoint) : null
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new RpcError('Expected an HTTP(S) endpoint without embedded user credentials')
  }

  let nextId = 1
  function request(method: string, params: unknown[] = []) {
    return { jsonrpc: '2.0', id: nextId++, method, params }
  }

  async function send(body: unknown): Promise<unknown> {
    const signal = AbortSignal.timeout(timeout)
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        redirect: 'error',
        signal,
        body: JSON.stringify(body),
        headers: { ...options.headers, 'content-type': 'application/json' },
      })
      if (!response.ok) throw new RpcError('HTTP ' + response.status)
      return await response.json()
    } catch (error) {
      // Provider and network errors can contain credentials or the full URL.
      if (error instanceof RpcError) throw error
      throw new RpcError(signal.aborted ? 'Timed out' : 'Network or JSON error')
    }
  }

  async function call(method: string, params?: unknown[]) {
    const msg = request(method, params)
    return readResult(await send(msg), msg.id)
  }

  async function batch(methods: string[]) {
    const requests = methods.map((method) => request(method))
    const replies = await send(requests)
    if (!Array.isArray(replies) || replies.length !== requests.length) {
      throw new RpcError('Unexpected batch size')
    }
    // JSON-RPC permits out-of-order replies.
    return requests.map(({ id }) =>
      readResult(
        replies.find((r) => isRecord(r) && r.id === id),
        id,
      ),
    )
  }

  return { call, batch }
}

export type RpcClient = ReturnType<typeof createClient>
