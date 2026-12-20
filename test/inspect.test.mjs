import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inspect } from '../dist/index.js'

const endpoint = 'https://fixture.invalid/private-token'
function mock(t, handler) {
  t.mock.method(globalThis, 'fetch', async (_, { body }) => {
    const msg = JSON.parse(body)
    const respond = (m) => ({
      jsonrpc: '2.0',
      id: m.id,
      ...({ eth_chainId: { result: '0x1' }, eth_blockNumber: { result: '0x12' } }[m.method] ??
        handler(m)),
    })
    return Response.json(Array.isArray(msg) ? msg.map(respond).reverse() : respond(msg))
  })
}

test('matches batch replies by id and detects ignored overrides', async (t) => {
  mock(t, (m) =>
    m.method === 'eth_call'
      ? { result: m.params[0].to ? '0x' : '0x' + '12'.padStart(64, '0') }
      : { error: { code: -32601, message: endpoint } },
  )
  const r = await inspect(endpoint)
  assert.equal(r.features.batch.status, 'pass')
  assert.equal(r.features.stateOverride.status, 'ignored')
  assert.equal(r.features.blockOverride.status, 'ignored')
  assert.equal(r.features.eth_simulateV1.status, 'unsupported')
  assert.equal(r.features.debug_traceCall.status, 'unsupported')
  assert.ok(!JSON.stringify(r).includes('private-token'))
})

test('empty results are not proof of simulation or tracing support', async (t) => {
  mock(t, () => ({ result: null }))
  const r = await inspect(endpoint)
  for (const name of ['stateOverride', 'blockOverride', 'debug_traceCall', 'eth_simulateV1'])
    assert.equal(r.features[name].status, 'unknown')
})

test('rate limiting is inconclusive', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 429 }))
  await assert.rejects(inspect(endpoint), /HTTP 429/)
})

test('network exceptions do not expose endpoint secrets', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error(endpoint)
  })
  await assert.rejects(inspect(endpoint), { message: 'Network or JSON error' })
})

test('invalid endpoints and timeouts are rejected before connecting', async () => {
  await assert.rejects(inspect('file:///tmp/test'), /HTTP/)
  await assert.rejects(inspect(endpoint, { timeoutMs: 0 }), /timeout/)
})

test('wrong JSON-RPC id fails baseline', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ jsonrpc: '2.0', id: 99, result: '0x1' }),
  )
  await assert.rejects(inspect(endpoint), /response ID/)
})

test('one bad response does not stop later probes', async (t) => {
  mock(t, ({ method, params }) => {
    if (method === 'eth_call') return { error: { code: -32602, message: endpoint } }
    if (method === 'debug_traceCall')
      return { result: { to: params[0].to, output: params[0].data } }
    return { result: [{ calls: [{ status: '0x1', returnData: '0x1234' }] }] }
  })
  const { features } = await inspect(endpoint)
  assert.equal(features.stateOverride.status, 'unknown')
  assert.equal(features.eth_simulateV1.status, 'pass')
  assert.equal(features.debug_traceCall.status, 'pass')
  assert.ok(!JSON.stringify(features).includes('private-token'))
})

test('malformed simulation and trace results remain inconclusive', async (t) => {
  mock(t, ({ method }) => ({
    result:
      method === 'eth_simulateV1'
        ? [{ calls: { 0: { status: '0x1', returnData: '0x1234' } } }]
        : { to: 42, output: '0x1234' },
  }))
  const { features } = await inspect(endpoint)
  assert.equal(features.eth_simulateV1.status, 'unknown')
  assert.equal(features.debug_traceCall.status, 'unknown')
})
