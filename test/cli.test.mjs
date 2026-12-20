import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url))
const fixture = `
globalThis.fetch = async (_, {body}) => {
  const msg = JSON.parse(body)
  function reply({id,method}) {
    const result = {eth_chainId:'0x1', eth_blockNumber:'0x10'}[method]
    return {jsonrpc:'2.0',id,...(result ? {result} : {error:{code:-32601}})}
  }
  return Response.json(Array.isArray(msg) ? msg.map(reply) : reply(msg))
}`

function run(...args) {
  return spawnSync(
    process.execPath,
    ['--import', 'data:text/javascript,' + encodeURIComponent(fixture), cli, ...args],
    {
      encoding: 'utf8',
      env: { ...process.env, RPC_URL: 'https://example.invalid/private-token' },
    },
  )
}

test('CLI exits 0 when required checks pass', () => {
  const result = run('--require', 'batch')
  assert.equal(result.status, 0)
  assert.match(result.stdout, /All required checks passed/)
})
test('CLI rejects invalid check names', () => {
  assert.equal(run('--require', 'typo').status, 1)
})
test('CLI exits 2 and still prints JSON when required checks fail', () => {
  const result = run('--json', '--require', 'stateOverride')
  assert.equal(result.status, 2)
  assert.equal(JSON.parse(result.stdout).features.stateOverride.status, 'unsupported')
  assert.doesNotMatch(result.stdout + result.stderr, /private-token/)
})
