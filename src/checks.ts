import { isRecord, type RpcClient } from './rpc.js'

export type Status = 'pass' | 'ignored' | 'unsupported' | 'unknown'
export type Result = { status: Status; detail: string }
export type Context = { rpc: RpcClient; chainId: bigint; block: string }

const pass = (detail: string): Result => ({ status: 'pass', detail })
const unknown = (detail: string): Result => ({ status: 'unknown', detail })
const ignored = (): Result => ({ status: 'ignored', detail: 'Same as control' })

export function isQuantity(value: unknown): value is string {
  return typeof value === 'string' && /^0x[0-9a-f]+$/i.test(value)
}

function word(value: bigint) {
  return '0x' + value.toString(16).padStart(64, '0')
}

async function batch({ rpc, chainId }: Context) {
  const [chain, height] = await rpc.batch(['eth_chainId', 'eth_blockNumber'])
  if (!isQuantity(chain) || !isQuantity(height) || BigInt(chain) !== chainId) {
    return unknown('Batch result mismatch')
  }
  return pass('2 replies matched by ID')
}

// Temporary EVM code returns a single 32-byte word. Neither probe deploys a contract.
const RETURN_42 = '0x602a60005260206000f3'
const RETURN_BLOCK_NUMBER = '0x4360005260206000f3'
const PROBE_ADDRESS = '0x00000000000000000000000000000000deadbeef'

async function stateOverride({ rpc, block }: Context) {
  const tx = { to: PROBE_ADDRESS, data: '0x' }
  const control = await rpc.call('eth_call', [tx, block])
  if (control !== '0x') return unknown('Control address returned data')

  const override = { [PROBE_ADDRESS]: { code: RETURN_42 } }
  const result = await rpc.call('eth_call', [tx, block, override])
  if (result === control) return ignored()
  return result === word(42n)
    ? pass('Temporary code returned 42')
    : unknown('Unexpected return data')
}

async function blockOverride({ rpc, block }: Context) {
  const tx = { data: RETURN_BLOCK_NUMBER }
  const height = BigInt(block)
  const control = await rpc.call('eth_call', [tx, block])
  if (control !== word(height)) return unknown('Block control failed')

  const target = height + 1n
  const result = await rpc.call('eth_call', [tx, block, {}, { number: '0x' + target.toString(16) }])
  if (result === control) return ignored()
  return result === word(target)
    ? pass('NUMBER changed by one')
    : unknown('Unexpected block number')
}

// The identity precompile echoes its input, so we can check execution without a deployed contract.
const identityCall = {
  to: '0x0000000000000000000000000000000000000004',
  data: '0x1234',
  gas: '0x186a0',
}

async function simulate({ rpc, block }: Context) {
  const params = { blockStateCalls: [{ calls: [identityCall] }], validation: false }
  const result = await rpc.call('eth_simulateV1', [params, block])
  const first: unknown = Array.isArray(result) ? result[0] : undefined
  const call: unknown = isRecord(first) && Array.isArray(first.calls) ? first.calls[0] : undefined
  if (!isRecord(call) || call.status !== '0x1' || call.returnData !== identityCall.data) {
    return unknown('Simulation output mismatch')
  }
  return pass('Identity call returned 0x1234')
}

async function trace({ rpc, block }: Context) {
  const result = await rpc.call('debug_traceCall', [identityCall, block, { tracer: 'callTracer' }])
  if (
    !isRecord(result) ||
    result.error ||
    result.output !== identityCall.data ||
    result.to !== identityCall.to
  ) {
    return unknown('Trace output mismatch')
  }
  return pass('callTracer output verified')
}

export const checks = [
  'batch',
  'stateOverride',
  'blockOverride',
  'eth_simulateV1',
  'debug_traceCall',
] as const
export type Check = (typeof checks)[number]
export const probes: Record<Check, (context: Context) => Promise<Result>> = {
  batch,
  stateOverride,
  blockOverride,
  eth_simulateV1: simulate,
  debug_traceCall: trace,
}
