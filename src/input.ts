// Checks everything that comes from outside. Knows nothing about Catalyst.
import { ApiError } from './errors.ts';
import { isRowId, type RowId } from './rows.ts';

export interface NewProduct {
  sku: string;
  title: string;
  price_cents: number;
  in_stock: boolean;
}
export interface Page {
  page: number;
  limit: number;
}

type Rules<T> = { [K in keyof T]: { rule: string; clean: (value: unknown) => T[K] | undefined } };

// A new field in NewProduct without a rule here does not compile.
const FIELDS: Rules<NewProduct> = {
  // One case only: a unique column treats "mug" and "MUG" as different values.
  sku: {
    rule: '1 to 40 letters, digits or hyphens',
    clean: (v) => (typeof v === 'string' && /^[a-z0-9-]{1,40}$/i.test(v) ? v.toUpperCase() : undefined),
  },
  // Keep this limit below the 255 of the column.
  title: {
    rule: 'text with 1 to 200 characters',
    clean: (v) => (typeof v === 'string' && v.trim() !== '' && v.trim().length <= 200 ? v.trim() : undefined),
  },
  price_cents: {
    rule: 'a whole number from 0 to 1000000000',
    clean: (v) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 1_000_000_000 ? v : undefined),
  },
  in_stock: { rule: 'true or false', clean: (v) => (typeof v === 'boolean' ? v : undefined) },
};
const NAMES = Object.keys(FIELDS) as (keyof NewProduct)[];

const bad = (message: string) => new ApiError('invalid_input', message);

/** POST: every field. */
export function readProduct(body: unknown): NewProduct {
  const fields = readFields(body);
  const missing = NAMES.find((name) => fields[name] === undefined);
  if (missing) throw bad(`${missing} must be ${FIELDS[missing].rule}`);
  return fields as NewProduct;
}

/** PATCH: at least one field. */
export function readChanges(body: unknown): Partial<NewProduct> {
  const fields = readFields(body);
  if (Object.keys(fields).length === 0) throw bad('Send at least one field');
  return fields;
}

function readFields(body: unknown): Partial<NewProduct> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw bad('Send a JSON object');
  const result: Partial<NewProduct> = {};
  for (const [name, value] of Object.entries(body)) {
    if (!isField(name)) throw bad(`Unknown field. Use ${NAMES.join(', ')}`);
    readField(result, name, value);
  }
  return result;
}

function readField<K extends keyof NewProduct>(target: Partial<NewProduct>, name: K, value: unknown): void {
  const clean = FIELDS[name].clean(value);
  if (clean === undefined) throw bad(`${name} must be ${FIELDS[name].rule}`);
  target[name] = clean;
}

const isField = (name: string): name is keyof NewProduct => Object.hasOwn(FIELDS, name);

export function readId(value: string): RowId {
  if (!isRowId(value)) throw new ApiError('not_found', 'No such product');
  return value;
}

export function readPage(params: URLSearchParams): Page {
  const number = (name: string, fallback: number, max: number): number => {
    const value = params.get(name) ?? String(fallback);
    if (!/^[1-9]\d{0,4}$/.test(value) || Number(value) > max) throw bad(`${name} must be a number from 1 to ${max}`);
    return Number(value);
  };
  return { page: number('page', 1, 10_000), limit: number('limit', 20, 100) };
}
