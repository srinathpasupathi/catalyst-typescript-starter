// Calls the TypeScript source over HTTP, with the real Catalyst SDK and a fake Data Store.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import { after, before, beforeEach, mock, test } from 'node:test';
import { catalystHeaders, close, listen, Refusal, startFake, type Fake } from './fake-datastore.ts';

const KEY = 'test-key-0123456789-0123456789-01';
const MUG = { sku: 'mug-1', title: "O'Brien mug", price_cents: 1250, in_stock: false };
let fake: Fake;
let server: http.Server;
let url: string;
let log: string[];

before(async () => {
  fake = await startFake(); // First, because the SDK reads the address when it loads.
  const { handler } = await import('../src/index.ts');
  server = http.createServer((req, res) => void handler(Object.assign(req, { headers: { ...req.headers, ...catalystHeaders } }), res));
  url = await listen(server);
});
after(() => { fake.stop(); close(server); });
beforeEach(() => {
  process.env['PRODUCTS_API_KEY'] = KEY;
  Object.assign(fake, { rows: [], calls: [], refuse: null });
  mock.restoreAll();
  log = [];
  mock.method(console, 'error', (...parts: unknown[]) => { log.push(parts.join(' ')); });
});

interface Answer { status: number; body: any }
async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = { 'x-api-key': KEY }): Promise<Answer> {
  const init: RequestInit = { method, headers };
  if (body !== undefined) init.body = typeof body === 'string' ? body : JSON.stringify(body);
  const res = await fetch(url + path, init);
  return { status: res.status, body: await res.json() };
}

test('creates, reads and updates a product, with real types', async () => {
  const created = await call('POST', '/products', MUG);
  assert.equal(created.status, 201);
  const { id, ...product } = created.body;
  assert.deepEqual(product, { ...MUG, sku: 'MUG-1' }); // 1250 and false, although Data Store sends "1250" and "false".
  assert.equal(typeof id, 'string');
  assert.deepEqual((await call('GET', `/products/${id}`)).body, created.body);
  assert.deepEqual((await call('GET', '/products')).body.products, [created.body]);
  const changed = await call('PATCH', `/products/${id}`, { price_cents: 0, in_stock: true });
  assert.deepEqual(changed, { status: 200, body: { ...created.body, price_cents: 0, in_stock: true } });
});

test('a missing product is a 404', async () => {
  for (const id of ['123', 'abc', "1'", '9999999999999999999']) {
    const path = `/products/${encodeURIComponent(id)}`;
    assert.equal((await call('GET', path)).status, 404, id);
    assert.equal((await call('PATCH', path, { price_cents: 1 })).status, 404, id);
  }
});

test('the same sku is a 409, in any case and also when requests arrive together', async () => {
  const answers = await Promise.all(Array.from({ length: 20 }, (_, i) => call('POST', '/products', { ...MUG, sku: i % 2 ? 'mug' : 'MUG' })));
  assert.deepEqual(answers.map((a) => a.status).sort(), [201, ...Array<number>(19).fill(409)]);
});

test('paging shows every row once', async () => {
  for (let i = 0; i < 7; i++) await call('POST', '/products', { ...MUG, sku: `P${i}` });
  const seen: string[] = [];
  for (let page = 1, more = true; more; page++) {
    const { body } = await call('GET', `/products?limit=3&page=${page}`);
    seen.push(...body.products.map((p: { sku: string }) => p.sku));
    more = body.has_more;
  }
  assert.deepEqual(seen, ['P0', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6']);
  assert.equal((await call('GET', '/products?limit=7')).body.has_more, false);
});

test('wrong input is refused before Data Store is called', async () => {
  const wrong: unknown[] = [
    { ...MUG, sku: undefined }, { ...MUG, sku: 'a b' }, { ...MUG, sku: 'x'.repeat(41) }, { ...MUG, title: ' ' },
    { ...MUG, title: 'x'.repeat(201) }, { ...MUG, price_cents: '1250' }, { ...MUG, price_cents: 1.5 }, { ...MUG, price_cents: -1 },
    { ...MUG, in_stock: 'false' }, { ...MUG, ROWID: '1' }, { ...MUG, constructor: 1 }, {}, [], null, 'not json', '"text"',
  ];
  for (const body of wrong) assert.equal((await call('POST', '/products', body)).status, 400, JSON.stringify(body));
  for (const body of [{}, { title: '' }, { ROWID: '2' }]) assert.equal((await call('PATCH', '/products/1', body)).status, 400);
  for (const query of ['page=0', 'page=x', 'page=10001', 'limit=101', 'limit=']) {
    assert.equal((await call('GET', `/products?${query}`)).status, 400, query);
  }
  assert.equal((await call('POST', '/products', { ...MUG, title: 'x'.repeat(20_000) })).status, 413);
  assert.equal((await call('GET', '/')).status, 404);
  assert.equal((await call('DELETE', '/products/1')).status, 405);
  assert.deepEqual(fake.calls, []);
});

test('without the right key nothing works', async () => {
  for (const headers of [{}, { 'x-api-key': 'wrong' }, { 'x-api-key': `${KEY}x` }]) {
    assert.equal((await call('GET', '/products', undefined, headers)).status, 401);
  }
  for (const key of [undefined, 'replace-me']) {
    if (key) process.env['PRODUCTS_API_KEY'] = key; else delete process.env['PRODUCTS_API_KEY'];
    assert.equal((await call('GET', '/products', undefined, { 'x-api-key': String(key) })).status, 500);
  }
  assert.deepEqual(fake.calls, []);
});

test('Data Store errors: 429 stays a 429, anything else is a 500 without details', async () => {
  fake.refuse = new Refusal(429, 'TOO_MANY_REQUESTS');
  assert.deepEqual([(await call('GET', '/products')).status, log.length], [429, 0]);
  fake.refuse = new Refusal(500, 'INTERNAL_SERVER_ERROR', 'internal detail');
  const answer = await call('GET', '/products');
  assert.deepEqual(answer, { status: 500, body: { error: { code: 'internal', message: 'Something went wrong' } } });
  assert.match(log[0] ?? '', /"DataStoreError","message":"list products: internal detail","code":"INTERNAL_SERVER_ERROR","status":500/);
});

test('a row that does not fit the types is a 500, not a wrong answer', async () => {
  fake.rows.push({ ROWID: '1', sku: 'MUG', title: 'Mug', price_cents: '9007199254740993', in_stock: 'true' });
  assert.equal((await call('GET', '/products/1')).status, 500);
  assert.match(log[0] ?? '', /Products\.price_cents is missing or has another type/);
});

test('every Catalyst service class gets the app', () => {
  const source = readFileSync(new URL('../src/store.ts', import.meta.url), 'utf8');
  assert.deepEqual(source.match(/new Datastore\(.*?\)/g), ['new Datastore(app)']);
});
