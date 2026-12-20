#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { checks, inspect, type Report } from './index.js'
import { RpcError } from './rpc.js'

const usage = [
  'rpc-inspector [URL] [--require batch,stateOverride] [--timeout 5000] [--json]',
  'URL defaults to RPC_URL. Checks: ' + checks.join(', '),
].join('\n')

function formatReport(report: Report, required: string[], failed: string[]) {
  const { chainId, block, latencyMs, features } = report
  const lines = [
    '',
    '  RPC INSPECTOR   /   EVM',
    `  Chain ${chainId}   Block ${block}   First response ${latencyMs} ms`,
    '',
  ]
  for (const name of checks) {
    const { status, detail } = features[name]
    lines.push('  ' + status.toUpperCase().padEnd(14) + name.padEnd(21) + detail)
  }
  const count = checks.filter((name) => features[name].status === 'pass').length
  let summary = `  ${count}/${checks.length} passed`
  if (failed.length) summary += '   Required checks failed: ' + failed.join(', ')
  else if (required.length) summary += '   All required checks passed'
  return [...lines, '', summary].join('\n')
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      json: { type: 'boolean' },
      require: { type: 'string' },
      timeout: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  if (values.help) return console.log(usage)
  const url = positionals[0] || process.env.RPC_URL
  const required = values.require?.split(',').map((s) => s.trim()) ?? []
  const supported = new Set<string>(checks)
  if (!url || positionals.length > 1 || required.some((name) => !supported.has(name))) {
    console.error(usage)
    process.exitCode = 1
    return
  }

  const report = await inspect(url, { timeoutMs: Number(values.timeout ?? 5000) })
  const failed = checks.filter(
    (name) => required.includes(name) && report.features[name].status !== 'pass',
  )
  if (failed.length) process.exitCode = 2
  console.log(
    values.json ? JSON.stringify(report, null, 2) : formatReport(report, required, failed),
  )
}

main().catch((error) => {
  console.error(
    error instanceof RpcError ? error.message : 'Check arguments and endpoint. Use --help.',
  )
  process.exitCode = 1
})
