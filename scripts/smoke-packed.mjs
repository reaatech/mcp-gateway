import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scratch = process.env.RUNNER_TEMP ?? path.resolve(root, '..', '.work');
await mkdir(scratch, { recursive: true });
const temporary = await mkdtemp(path.join(scratch, 'mcp-gateway-packed-'));
const packages = [
  '@reaatech/mcp-gateway-core',
  '@reaatech/mcp-gateway-auth',
  '@reaatech/mcp-gateway-rate-limit',
  '@reaatech/mcp-gateway-cache',
  '@reaatech/mcp-gateway-allowlist',
  '@reaatech/mcp-gateway-validation',
  '@reaatech/mcp-gateway-fanout',
  '@reaatech/mcp-gateway-audit',
  '@reaatech/mcp-gateway-observability',
  '@reaatech/mcp-gateway-gateway',
];
const run = (command, args, options = {}) =>
  execFileSync(command, args, { encoding: 'utf8', ...options });

try {
  for (const name of packages) {
    run('pnpm', ['--filter', name, 'pack', '--pack-destination', temporary], {
      cwd: root,
      stdio: 'inherit',
    });
  }
  const archives = (await readdir(temporary))
    .filter((file) => file.endsWith('.tgz'))
    .map((file) => path.join(temporary, file));
  assert.equal(archives.length, packages.length);

  const consumer = path.join(temporary, 'consumer');
  await mkdir(consumer);
  await writeFile(
    path.join(consumer, 'package.json'),
    JSON.stringify({ private: true, type: 'module' }),
  );
  run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', ...archives], {
    cwd: consumer,
    stdio: 'inherit',
  });

  await writeFile(
    path.join(consumer, 'esm.mjs'),
    `import assert from 'node:assert/strict';
process.env.MCP_GATEWAY_DISABLE_AUTOSTART = '1';
process.env.NODE_ENV = 'test';
const packages = ${JSON.stringify(packages)};
const modules = await Promise.all(packages.map((name) => import(name)));
assert.equal(modules.length, 10);
const core = modules[0];
const auth = modules[1];
const fanout = modules[6];
assert.equal(core.validateUpstreamUrl('http://127.0.0.1').valid, false);
assert.equal(auth.hashApiKey('key'), auth.hashApiKey('key'));
assert.equal(fanout.createJsonRpcRequest('ping').method, 'ping');
console.log('esm ok');
`,
  );
  run('node', ['esm.mjs'], { cwd: consumer, stdio: 'inherit' });

  await writeFile(
    path.join(consumer, 'cjs.cjs'),
    `const assert = require('node:assert/strict');
process.env.MCP_GATEWAY_DISABLE_AUTOSTART = '1';
process.env.NODE_ENV = 'test';
const packages = ${JSON.stringify(packages)};
const modules = packages.map((name) => require(name));
assert.equal(modules.length, 10);
assert.equal(modules[0].validateUpstreamUrl('http://127.0.0.1').valid, false);
assert.equal(typeof modules[1].hashApiKey, 'function');
assert.equal(typeof modules[9].createApp, 'function');
console.log('cjs ok');
`,
  );
  run('node', ['cjs.cjs'], { cwd: consumer, stdio: 'inherit' });

  const cliHelp = run(path.join(consumer, 'node_modules/.bin/mcp-gateway'), ['--help'], {
    env: { ...process.env, NODE_ENV: 'test', MCP_GATEWAY_DISABLE_AUTOSTART: '1' },
  });
  assert.match(cliHelp, /Usage:/i);
  console.log('CLI ok');

  const typesFile = path.join(consumer, 'types.ts');
  await writeFile(
    typesFile,
    `import { validateUpstreamUrl, type SafeUpstreamUrl } from '@reaatech/mcp-gateway-core';
import { hashApiKey } from '@reaatech/mcp-gateway-auth';
import { createJsonRpcRequest } from '@reaatech/mcp-gateway-fanout';
import { createApp, type GatewayApp } from '@reaatech/mcp-gateway-gateway';
const safe: SafeUpstreamUrl = { resolvedIp: '8.8.8.8', family: 4 };
void safe;
void validateUpstreamUrl;
void hashApiKey;
void createJsonRpcRequest;
void createApp;
const app = {} as GatewayApp;
void app;
`,
  );
  run(
    'pnpm',
    [
      'exec',
      'tsc',
      '--ignoreConfig',
      '--noEmit',
      '--strict',
      '--skipLibCheck',
      '--module',
      'nodenext',
      '--moduleResolution',
      'nodenext',
      '--target',
      'es2022',
      typesFile,
    ],
    { cwd: root, stdio: 'inherit' },
  );
  console.log('types ok');
  console.log('Packed packages verified.');
} finally {
  await rm(temporary, { recursive: true, force: true });
}
