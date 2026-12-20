import { createClient, RpcError, type Options } from './rpc.js'
import { checks, isQuantity, probes, type Check, type Context, type Result } from './checks.js'

export { checks, type Check, type Result, type Status } from './checks.js'
export type { Options } from './rpc.js'

export type Report = {
  chainId: string
  block: string
  latencyMs: number
  features: Record<Check, Result>
}

async function runCheck(name: Check, context: Context): Promise<Result> {
  try {
    return await probes[name](context)
  } catch (error) {
    if (!(error instanceof RpcError)) throw error
    return { status: error.status, detail: error.message }
  }
}

/** Pin probes to one block. A failed baseline aborts; individual RPC failures stay in the report. */
export async function inspect(endpoint: string, options: Options = {}): Promise<Report> {
  const rpc = createClient(endpoint, options)
  const start = performance.now()
  const chain = await rpc.call('eth_chainId')
  const latencyMs = Math.round(performance.now() - start)
  const block = await rpc.call('eth_blockNumber')
  if (!isQuantity(chain) || !isQuantity(block))
    throw new RpcError('Invalid chain ID or block number')

  const context = { rpc, chainId: BigInt(chain), block }
  const features = {} as Report['features']
  for (const name of checks) features[name] = await runCheck(name, context)

  return {
    chainId: context.chainId.toString(),
    block: BigInt(block).toString(),
    latencyMs,
    features,
  }
}
