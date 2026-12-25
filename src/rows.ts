// Data Store sends numbers as text, and booleans as true or as "true". The SDK types say "unknown" or "any" here.
// So every row goes through readRow, once, and the rest of the code has real types.

type Column<T> = (value: unknown) => T | undefined;

export const text: Column<string> = (v) => (typeof v === 'string' ? v : undefined);

/** Whole numbers that JavaScript can hold exactly. A longer BigInt is refused, not rounded. */
export const integer: Column<number> = (v) => {
  if (typeof v !== 'number' && !(typeof v === 'string' && /^-?\d+$/.test(v))) return undefined;
  const n = Number(v);
  return Number.isSafeInteger(n) ? n : undefined;
};

export const boolean: Column<boolean> = (v) =>
  v === true || v === 'true' ? true : v === false || v === 'false' ? false : undefined;

/** A ROWID has too many digits for a JavaScript number. The brand stops you from passing any other text as an ID. */
export type RowId = string & { readonly __brand: 'RowId' };
export const isRowId = (v: unknown): v is RowId =>
  typeof v === 'string' && /^\d{1,19}$/.test(v) && BigInt(v) <= 9223372036854775807n;
export const rowId: Column<RowId> = (v) => (isRowId(v) ? v : undefined);

type Shape = Record<string, Column<unknown>>;
export type RowOf<S extends Shape> = { [K in keyof S]: Exclude<ReturnType<S[K]>, undefined> };

/** Gives a typed row, or fails with the name of the column that does not fit. The value stays out of the message. */
export function readRow<S extends Shape>(table: string, shape: S, row: unknown): RowOf<S> {
  if (typeof row !== 'object' || row === null) throw new TypeError(`${table}: expected a row`);
  const cells = row as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const [name, column] of Object.entries(shape)) {
    result[name] = column(cells[name]);
    if (result[name] === undefined) throw new TypeError(`${table}.${name} is missing or has another type`);
  }
  return result as RowOf<S>;
}
