// A small in-memory stand-in for the Data Store REST API, so the tests run the real
// @zcatalyst packages. It copies the behaviour that store.ts relies on. It is not proof
// of how the real service behaves.
import http from 'node:http';
import type { AddressInfo } from 'node:net';

type Row = Record<string, unknown>;
const COLUMNS = ['sku', 'title', 'price_cents', 'in_stock'];

export class Refusal extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message = code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface Fake {
  rows: Row[];
  calls: string[];
  refuse: Refusal | null;
  stop: () => void;
}

export async function startFake(): Promise<Fake> {
  const fake: Fake = { rows: [], calls: [], refuse: null, stop: () => {} };
  let nextId = 9007199254740993n; // Longer than a JavaScript number can hold exactly.

  function save(target: Row, values: Row): Row {
    for (const [column, value] of Object.entries(values)) {
      if (!COLUMNS.includes(column)) throw new Refusal(400, 'INVALID_INPUT');
      // Unique columns see "mug" and "MUG" as different values.
      if (column === 'sku' && fake.rows.some((r) => r !== target && r['sku'] === value)) throw new Refusal(409, 'DUPLICATE_VALUE');
    }
    for (const [column, value] of Object.entries(values)) target[column] = String(value); // Everything becomes text.
    return target;
  }
  // A query and an update give real booleans, an insert gives text.
  const withBoolean = (row: Row): Row => ({ ...row, in_stock: row['in_stock'] === 'true' });

  function query(zcql: string): Row[] {
    const match = /^SELECT (.+?) FROM Products ORDER BY sku ASC LIMIT (\d+),(\d+)$/.exec(zcql);
    const [, columns = '', start, count] = match ?? [];
    if (!match || Number(count) > 300) throw new Refusal(400, 'ZCQL QUERY ERROR');
    const skip = Math.max(Number(start) - 1, 0); // 0 and 1 both mean the first row.
    return [...fake.rows].sort((a, b) => (String(a['sku']) < String(b['sku']) ? -1 : 1))
      .slice(skip, skip + Number(count))
      .map((row) => ({ Products: Object.fromEntries(columns.split(', ').map((c) => [c, withBoolean(row)[c]])) }));
  }

  function answer(method: string, path: string, body: unknown): unknown {
    if (path === '/query') return query((body as { query: string }).query);
    const match = /^\/table\/Products\/row(?:\/(\d+))?$/.exec(path);
    if (!match) throw new Refusal(404, 'INVALID_ID');
    if (method === 'POST') {
      return (body as Row[]).map((values) => {
        const row = save({}, values);
        row['ROWID'] = String(nextId++);
        fake.rows.push(row);
        return { ...row };
      });
    }
    // Missing rows: PATCH leaves them out, GET gives null.
    if (method === 'PATCH') {
      return (body as Row[]).flatMap(({ ROWID, ...values }) => {
        const row = fake.rows.find((r) => r['ROWID'] === ROWID);
        return row ? [withBoolean(save(row, values))] : [];
      });
    }
    const row = fake.rows.find((r) => r['ROWID'] === match[1]);
    return row ? withBoolean(row) : null;
  }

  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req as AsyncIterable<Buffer>) chunks.push(chunk);
    const body: unknown = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : undefined;
    const path = new URL(req.url ?? '/', 'http://local').pathname.replace(/^\/baas\/v1\/project\/\w+/, '');
    let status = 200;
    let data: unknown;
    try {
      fake.calls.push(`${req.method} ${path}`);
      if (req.headers.authorization !== 'Zoho-oauthtoken admin') throw new Refusal(401, 'NO_ACCESS');
      if (fake.refuse) throw fake.refuse;
      data = answer(req.method ?? '', path, body);
    } catch (err) {
      if (!(err instanceof Refusal)) throw err;
      status = err.status;
      data = { error_code: err.code, message: err.message };
    }
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: status === 200 ? 'success' : 'failure', data }));
  });
  process.env['X_ZOHO_CATALYST_CONSOLE_URL'] = await listen(server);
  fake.stop = () => close(server);
  return fake;
}

export async function listen(server: http.Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
export function close(server: http.Server): void {
  server.closeAllConnections();
  server.close();
}

/** What Catalyst adds to a request before the function sees it. The caller is not signed in. */
export const catalystHeaders = {
  'x-zc-projectid': '1',
  'x-zc-project-key': '1',
  'x-zc-environment': 'Development',
  'x-zc-project-domain': 'example.test',
  'x-zc-admin-cred-type': 'token',
  'x-zc-admin-cred-token': 'admin',
};
