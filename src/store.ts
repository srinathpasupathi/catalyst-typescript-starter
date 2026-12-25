// The only file that talks to Catalyst.
import type { IncomingMessage } from 'node:http';
import { zcAuth } from '@zcatalyst/auth';
import { Datastore } from '@zcatalyst/datastore';
import { ApiError, DataStoreError } from './errors.ts';
import type { NewProduct, Page } from './input.ts';
import { boolean, integer, readRow, rowId, text, type RowId, type RowOf } from './rows.ts';

const TABLE = 'Products';
const COLUMNS = { ROWID: rowId, sku: text, title: text, price_cents: integer, in_stock: boolean };

export interface Product extends NewProduct {
  id: RowId;
}
export interface ProductPage {
  products: Product[];
  page: number;
  has_more: boolean;
}

/** Call this in every request: the SDK reads headers that Catalyst adds to the request. */
export async function openStore(req: IncomingMessage) {
  // init accepts a request, but its type only knows a config object. This is the one cast that needs it.
  const request = req as unknown as Parameters<typeof zcAuth.init>[0];
  // Admin scope, because callers use our access key and have no Catalyst sign-in.
  const app = await call('open the app', zcAuth.init(request, { scope: 'admin' }));
  // Always pass the app, so calls run with the scope you chose. The compiler does not ask for it.
  const datastore = new Datastore(app);
  const table = datastore.table(TABLE);

  return {
    async list({ page, limit }: Page): Promise<ProductPage> {
      const first = (page - 1) * limit + 1; // LIMIT first,count: the first row is number 1.
      const rows = await call('list products', datastore.executeZCQLQuery(
        // One row more than asked for tells whether there is a next page.
        `SELECT ${Object.keys(COLUMNS).join(', ')} FROM ${TABLE} ORDER BY sku ASC LIMIT ${first},${limit + 1}`,
      ));
      const products = rows.map((row) => toProduct(row[TABLE])); // Each row is wrapped in the table name.
      return { products: products.slice(0, limit), page, has_more: products.length > limit };
    },
    async create(product: NewProduct): Promise<Product> {
      return toProduct(await call('create product', table.insertRow({ ...product })));
    },
    // The SDK types promise a row. For a missing one, getRow gives null and updateRow gives undefined.
    async get(id: RowId): Promise<Product> {
      return found(await call('get product', table.getRow(id)));
    },
    async update(id: RowId, changes: Partial<NewProduct>): Promise<Product> {
      return found(await call('update product', table.updateRow({ ...changes, ROWID: id })));
    },
  };
}

function toProduct(row: unknown): Product {
  const { ROWID, ...rest }: RowOf<typeof COLUMNS> = readRow(TABLE, COLUMNS, row);
  return { id: ROWID, ...rest };
}

function found(row: unknown): Product {
  if (row === null || row === undefined) throw new ApiError('not_found', 'No such product');
  return toProduct(row);
}

/** Turns whatever the SDK throws into one of our own errors. */
async function call<T>(operation: string, promise: Promise<T>): Promise<T> {
  try {
    return await promise;
  } catch (thrown) {
    const err = new DataStoreError(operation, thrown);
    // The unique column decides, also between two requests that arrive together.
    if (err.code === 'DUPLICATE_VALUE') throw new ApiError('duplicate_sku', 'Another product has this sku');
    // Data Store can refuse a call when too many run at once.
    if (err.status === 429) throw new ApiError('busy', 'Too many requests. Try again shortly');
    throw err;
  }
}
