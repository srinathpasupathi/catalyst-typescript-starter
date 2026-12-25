# Test results

Measured on 25 December 2026 in the Development environment of a Catalyst project in the India data center, with a `node24` function, CLI 1.27.2, `@zcatalyst/auth` 1.0.1 and `@zcatalyst/datastore` 1.0.0. The test project already had a table called `Products`, so the test copy used another table with the same columns. Other tests ran in the project at the same time.

## Build and deploy

| Step | Result |
|---|---|
| `catalyst init` on the cloned repo | `catalyst.json` had the same content afterwards, with the `predeploy` script. Only line breaks changed |
| `catalyst deploy` with a type error in `src/` | The build named the file and line, the deploy was skipped, exit code 1. No old build was left in the function folder |
| `catalyst deploy` without a build folder | Built first, then deployed |

The CLI zipped exactly these files, about 40 KB:

```text
index.js
package.json
package-lock.json
catalyst-config.json
build/handler.js
build/handler.js.map
```

`src/`, `test/`, `scripts/` and `catalyst-config.example.json` were not in it. `catalyst-config.json` was, with the environment values: that is how Catalyst gets them. The key was not in the bundle or in the source map, and the map had no source text and no path of the computer that built it.

## A failed call in the Catalyst log

With a wrong table name on purpose, all four routes answered 500 with `Something went wrong`, and the log named the TypeScript lines:

```text
products_ts failed {"name":"DataStoreError","message":"update product: No such resource with the given id exists","code":"INVALID_ID","status":404,
"at":["at call (/src/store.ts:69:17)", ..., "at async Object.update (/src/store.ts:49:20)","at async route (/src/index.ts:43:33)", ...]}
```

## The API

| Request | Result |
|---|---|
| Create, read, change, list | `price_cents` was always a number and `in_stock` always a boolean, also `0` and `false`. `id` was text |
| No key, wrong key, key without its last character | 401 |
| `Authorization: Bearer` | 401 from Catalyst, before the function |
| Same `sku` in upper case, or a change to a `sku` that is taken | 409 |
| Titles with SQL, HTML, quotes, emoji, accents, line breaks, a null character, or 200 letters | Stored and returned unchanged |
| Price as text, 1.5, -1 or too large. `in_stock` as `"true"` or 1. Empty or too long title. `sku` with quotes or 41 characters | 400, with the name of the field |
| Missing or unknown field, a list, `null`, broken JSON, no body | 400 |
| Body of 17 KB | 413 |
| Unknown ID, text as ID, ID that is too large | 404 |
| `DELETE` and `PUT` | 405. This example has no route that deletes |
| 45 products in pages of 1, 3, 5 and 45 | Each product once |

**20 creates of one `sku` at the same moment:** 1 got 201, 13 got 409, and 6 got 429 from Catalyst before the code ran.

## Answer times

From a computer in India, one request after another.

| Request | Requests | Fastest | Median | Slowest |
|---|---|---|---|---|
| List, first request after a deploy | 4 | 577 ms | 595 ms | 611 ms |
| Read one | 30 | 67 ms | 75 ms | 100 ms |
| List 20 | 30 | 69 ms | 77 ms | 84 ms |
| Change one | 30 | 79 ms | 85 ms | 107 ms |
