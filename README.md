# RPC Inspector

Check whether an EVM endpoint actually applies state and block overrides.
Includes a CLI and a typed ESM library. No runtime dependencies, wallet, or private key.

![RPC Inspector CLI and SDK running five checks on Anvil](https://raw.githubusercontent.com/tuanha-98/rpc-inspector/main/docs/demo.gif)

[Watch the MP4 demo](https://github.com/tuanha-98/rpc-inspector/blob/main/docs/demo.mp4)

### Quick start

Start Anvil in one terminal, then run this in another with Node.js 20+:

```sh
npx @tuanha-98/rpc-inspector http://127.0.0.1:8545 --require stateOverride,eth_simulateV1
```

To install in a project:

```sh
npm install @tuanha-98/rpc-inspector
# or
bun add @tuanha-98/rpc-inspector
```

For private URLs, set
`RPC_URL` through your environment and omit the positional URL. Avoid putting
keys in command history. The CLI does not print URLs or raw RPC errors.

```sh
./node_modules/.bin/rpc-inspector --json --timeout 5000
```

### Import

```js
import { inspect } from '@tuanha-98/rpc-inspector'

const report = await inspect(process.env.RPC_URL, { timeoutMs: 5000 })
console.log(report.features.stateOverride.status)
```

The SDK also accepts `headers`. Chain ID and block number are decimal strings.
Latency measures the initial chain ID request, including connection setup.

### What the checks prove

| Check | Expected observation |
| --- | --- |
| batch | Two results correlated by ID, including the same chain ID |
| stateOverride | An empty control call returns 42 after temporary code injection |
| blockOverride | Initcode reading NUMBER returns the selected height plus one |
| eth_simulateV1 | One simulated identity precompile call echoes 0x1234 |
| debug_traceCall | callTracer reports the expected destination and output |

Each check covers this specific request shape. A provider can implement other variants.
`ignored` means the override returned the unchanged control. `unsupported`
means JSON-RPC method not found. Rate limits, timeouts, restricted methods and
unexpected data are `unknown`. A failed baseline throws an error.
Up to nine HTTP requests per run. No transactions are broadcast. Provider billing may apply.

CLI exits with 0 for a completed report, 1 for usage or baseline errors and 2
when any comma-separated check in `--require` did not pass. Timeout is per request.
Inspect only endpoints you trust. Do not connect the SDK directly to untrusted URL input in a server.

### Development

```sh
npm install
npm run build
npm test
node dist/cli.js --help
```

Run the SDK example with `RPC_URL` set: `node examples/inspect.mjs`.
