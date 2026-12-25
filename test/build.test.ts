// Checks what "catalyst deploy" uploads: the function folder, after the build.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { catalystHeaders, close, listen, Refusal, startFake } from './fake-datastore.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const temp = (t: TestContext) => {
  const dir = mkdtempSync(join(tmpdir(), 'ts-starter-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test('the function folder works alone, and its log names .ts files and lines', async (t) => {
  // A folder with nothing around it: no node_modules, no src.
  const dir = join(temp(t), 'products_ts');
  cpSync(join(root, 'functions/products_ts'), dir, { recursive: true });
  assert.deepEqual(readdirSync(join(dir, 'build')).sort(), ['handler.js', 'handler.js.map']);

  const fake = await startFake();
  t.after(() => fake.stop());
  const handler = createRequire(import.meta.url)(dir) as http.RequestListener;
  const server = http.createServer((req, res) => handler(Object.assign(req, { headers: { ...req.headers, ...catalystHeaders } }), res));
  t.after(() => close(server));
  const url = await listen(server);
  const KEY = 'test-key-0123456789-0123456789-01';
  process.env['PRODUCTS_API_KEY'] = KEY;
  const headers = { 'x-api-key': KEY };

  const product = { sku: 'MUG', title: 'Mug', price_cents: 1250, in_stock: true };
  const created = await fetch(`${url}/products`, { method: 'POST', headers, body: JSON.stringify(product) });
  assert.equal(created.status, 201);

  const log: string[] = [];
  t.mock.method(console, 'error', (...parts: unknown[]) => { log.push(parts.join(' ')); });
  fake.refuse = new Refusal(500, 'INTERNAL_SERVER_ERROR');
  assert.equal((await fetch(`${url}/products`, { headers })).status, 500);
  const [, line] = /src\/store\.ts:(\d+):\d+/.exec(log[0] ?? '') ?? [];
  assert.ok(line, `no .ts line in the log: ${log[0]}`);
  const source = readFileSync(join(root, 'src/store.ts'), 'utf8').split('\n');
  assert.match(source[Number(line) - 1] ?? '', /new DataStoreError\(operation, thrown\)/);
});

test('a type error stops the build and leaves no old build behind', (t) => {
  const dir = temp(t);
  for (const name of ['src', 'scripts', 'functions', 'package.json', 'tsconfig.json']) cpSync(join(root, name), join(dir, name), { recursive: true });
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'junction');
  const built = join(dir, 'functions/products_ts/build/handler.js');
  assert.ok(existsSync(built));

  writeFileSync(join(dir, 'src/broken.ts'), "export const price: number = 'text';\n");
  const failed = spawnSync(process.execPath, ['scripts/build.js'], { cwd: dir, encoding: 'utf8' });
  assert.equal(failed.status, 1);
  assert.match(failed.stdout, /src\/broken\.ts/);
  assert.ok(!existsSync(built));

  rmSync(join(dir, 'src/broken.ts'));
  assert.equal(spawnSync(process.execPath, ['scripts/build.js'], { cwd: dir }).status, 0);
  assert.ok(existsSync(built));
});

test('catalyst deploy is told to build first', () => {
  const { functions } = JSON.parse(readFileSync(join(root, 'catalyst.json'), 'utf8'));
  assert.equal(functions.scripts.predeploy, 'cd .. && npm run build');
});
