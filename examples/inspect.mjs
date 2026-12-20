import { inspect } from '@tuanha-98/rpc-inspector'

const report = await inspect(process.env.RPC_URL)
console.log('Chain ID:', report.chainId)
console.log('State override:', report.features.stateOverride.status)
console.log('Simulation:', report.features.eth_simulateV1.status)
