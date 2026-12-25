// Routes. A Catalyst Advanced I/O function is a plain Node.js request handler.
import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ApiError, DataStoreError } from './errors.ts';
import { readChanges, readId, readPage, readProduct } from './input.ts';
import { openStore } from './store.ts';

const MAX_BODY_BYTES = 16 * 1024;

export async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const { status, body } = await route(req);
    send(res, status, body);
  } catch (err) {
    if (err instanceof ApiError) return send(res, err.status, { error: { code: err.code, message: err.message } });
    console.error('products_ts failed', JSON.stringify(describe(err)));
    send(res, 500, { error: { code: 'internal', message: 'Something went wrong' } });
  }
}

async function route(req: IncomingMessage): Promise<{ status: number; body: unknown }> {
  checkKey(req);
  const url = new URL(`http://local${req.url ?? '/'}`);
  const [collection, id, ...rest] = url.pathname.split('/').filter(Boolean);
  if (collection !== 'products' || rest.length > 0) throw new ApiError('not_found', 'Use /products or /products/ID');

  // Check the input first. Only a good request opens the store.
  if (id === undefined) {
    if (req.method === 'GET') {
      const page = readPage(url.searchParams);
      return { status: 200, body: await (await openStore(req)).list(page) };
    }
    if (req.method === 'POST') {
      const product = readProduct(await readJson(req));
      return { status: 201, body: await (await openStore(req)).create(product) };
    }
    throw new ApiError('method_not_allowed', 'Use GET or POST here');
  }
  const rowId = readId(id);
  if (req.method === 'GET') return { status: 200, body: await (await openStore(req)).get(rowId) };
  if (req.method === 'PATCH') {
    const changes = readChanges(await readJson(req));
    return { status: 200, body: await (await openStore(req)).update(rowId, changes) };
  }
  throw new ApiError('method_not_allowed', 'Use GET or PATCH here');
}

function checkKey(req: IncomingMessage): void {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  const expected = process.env['PRODUCTS_API_KEY'];
  // Without a real key the API stays closed. (The plain name API_KEY is reserved in Catalyst.)
  if (!expected || expected.length < 32) throw new Error('Set PRODUCTS_API_KEY to at least 32 characters');
  if (!timingSafeEqual(digest(String(req.headers['x-api-key'])), digest(expected))) {
    throw new ApiError('unauthorized', 'Send a valid x-api-key header');
  }
}

// Gives unknown, not any: the compiler then insists on a check before anybody uses the body.
async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size <= MAX_BODY_BYTES) chunks.push(chunk);
  }
  if (size > MAX_BODY_BYTES) throw new ApiError('too_large', 'The body can have 16 KB at most');
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new ApiError('bad_json', 'The body is not valid JSON');
  }
}

/** Chosen fields only, never the whole error. "at" holds .ts files and lines, because index.js turns source maps on. */
function describe(err: unknown) {
  if (!(err instanceof Error)) return { message: 'Something that is not an Error was thrown' };
  const at = (err.stack ?? '').split('\n').filter((line) => /^\s+at /.test(line)).slice(0, 5).map((line) => line.trim());
  const extra = err instanceof DataStoreError ? { code: err.code, status: err.status } : {};
  return { name: err.name, message: err.message, ...extra, at };
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}
