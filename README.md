# TypeScript starter for Catalyst by Zoho

A REST API written in strict TypeScript for [Catalyst by Zoho](https://catalyst.zoho.com/): one Advanced I/O function, typed Data Store rows, and a build that runs by itself before every deploy.

I work on Catalyst at Zoho. This is my own example, not an official Zoho product.

**About Catalyst by Zoho:** it is an [agent-ready, full-stack cloud](https://catalyst.zoho.com/). One project brings front-end hosting, functions, app hosting, databases, file storage, sign-in, jobs, events and AI services. Coding agents can work with it through [agent skills](https://catalyst.zoho.com/catalyst-agent-skills.html), an [MCP server](https://docs.catalyst.zoho.com/en/ai-toolkit/catalyst-mcp-server/overview/) and a [CLI mode without prompts](https://docs.catalyst.zoho.com/en/ai-toolkit/ni-cli/motivation/).

Catalyst functions run JavaScript. So the build checks the types, puts your code and the SDK into one plain JavaScript file, and writes it into the function folder. The rest of this repo is what you need to trust that: types that match what Data Store really sends, tests on the TypeScript source, and log lines that name your `.ts` files.

```text
src/                          your code, TypeScript only
  index.ts                    routes, access key, answers, log
  input.ts                    checks everything that comes in
  rows.ts                     turns Data Store rows into real types
  store.ts                    the only file that calls Catalyst
  errors.ts                   every error code with its HTTP status
scripts/build.js              tsc checks, esbuild writes
functions/products_ts/        the folder that is uploaded
  index.js                    4 lines by hand: source maps on, load the bundle
  build/handler.js(.map)      made by the build, not in git
catalyst.json                 has the "predeploy" script
```

If you do not need TypeScript, [catalyst-crud-quickstart](https://github.com/srinathpasupathi/catalyst-crud-quickstart) is the same idea in plain JavaScript, with the same table.

## Status

**Run live on Catalyst on 25 December 2026** in the Development environment, with CLI 1.27.2, and tested locally with 15 automated tests on Node.js 24. The numbers are in [RESULTS.md](RESULTS.md).

- The bundled SDK worked in the deployed function, which had no `node_modules`. Creating, reading, listing and changing products gave the right types, also with hostile text.
- `catalyst init` kept the `predeploy` script. A real `catalyst deploy` ran the build first, and a type error stopped the deploy.
- A failed call was logged with the file and line of the TypeScript source.
- The first answer after a deploy took 577 to 611 ms, later ones about 75 to 85 ms.
- The API tests call the TypeScript source over HTTP, with the real `@zcatalyst` packages and a small fake of the Data Store API.
- The build tests copy the function folder to an empty place, run it there, and check that a failed call is logged with the right line of `store.ts`.
- The packing code of the Catalyst CLI 1.30.0 was run offline on this repo to see what goes into the upload. It also ran the `predeploy` script, and stopped when a type was wrong.
- **Not tested:** a live deploy with CLI 1.30.0, and the table made by hand in the console.

## Try the tests

You need Node.js 22.18 or later. No Catalyst account is needed for this part.

```bash
git clone https://github.com/srinathpasupathi/catalyst-typescript-starter.git
cd catalyst-typescript-starter
npm ci
npm test
```

Node.js runs the tests straight from the `.ts` files. `npm test` builds first, because one test file checks the result of the build.

## Deploy it

The quickest way is to open the folder in a coding agent and paste the prompt from [PROMPT.md](PROMPT.md). To do it yourself, you need a Catalyst project and the CLI (`npm install -g zcatalyst-cli`, then `catalyst login`).

1. **Create the table.** In the console, open **CloudScale > Data Store** and create `Products` with these columns:

   | Column | Type | Mandatory | Unique |
   |---|---|---|---|
   | `sku` | Var Char, 40 | yes | **yes** |
   | `title` | Var Char, 255 | yes | no |
   | `price_cents` | BigInt | yes | no |
   | `in_stock` | Boolean | yes | no |

   Set **Is Unique** now. It [cannot be changed later](https://docs.catalyst.zoho.com/en/cloud-scale/help/data-store/columns/).

2. **Close the table for app users.** Open its [Scopes & Permissions](https://docs.catalyst.zoho.com/en/cloud-scale/help/data-store/scopes-and-permissions/) and clear every permission of **App User**. Only the function should reach it.

3. **Set the key.** Put a long random value into `PRODUCTS_API_KEY`, for example from `openssl rand -hex 32`. Git ignores this copy.

   ```bash
   cp functions/products_ts/catalyst-config.example.json functions/products_ts/catalyst-config.json
   ```

4. **Install, link and deploy.** The deploy builds first and then prints the function URL. The project ID is in the [General settings](https://docs.catalyst.zoho.com/en/getting-started/set-up-a-catalyst-project/general-settings/) of your project, and the org ID is part of the [console URL](https://docs.catalyst.zoho.com/en/getting-started/catalyst-organizations/).

   ```bash
   npm ci
   catalyst init --org YOUR_ORG_ID -p YOUR_PROJECT_ID -ni
   catalyst deploy --only functions:products_ts
   ```

   After `catalyst init`, check that `catalyst.json` still has the `predeploy` line. CLI 1.27.2 kept it and changed only the line breaks of the file.

## What `catalyst deploy` uploads

The CLI zips **the whole function folder**, `functions/products_ts`, and nothing outside it. It does not compile TypeScript, it does not read `.gitignore`, and it leaves out only what `ignore` in `catalyst.json` names. For this repo that is six files, about 40 KB zipped:

| File | Why it is there |
|---|---|
| `index.js` | The start file named in `catalyst-config.json` |
| `build/handler.js` | Your code and the SDK in one file, about 115 KB |
| `build/handler.js.map` | Lets Node.js show `.ts` names and lines. It holds no source text |
| `catalyst-config.json` | Name, stack and **your environment values** |
| `package.json`, `package-lock.json` | Say that the folder is CommonJS. They list no packages |

`src/`, `test/` and the development tools stay on your computer. If the function folder has no `node_modules`, the CLI runs `npm install` in it. Here that installs nothing, because the bundle already has everything.

## How an old build cannot be deployed

1. `catalyst.json` has a `predeploy` script. [The CLI runs it before every deploy](https://docs.catalyst.zoho.com/en/cli/v1/scripts/lifecycle-and-custom-scripts/).

   ```json
   "scripts": { "predeploy": "cd .. && npm run build" }
   ```

   The `cd ..` is needed: the CLI (1.27.2 and 1.30.0) starts the script in the `functions` folder, not in the project folder.

2. The build deletes the old `build` folder first. Then it checks the types, and only then writes the new file.
3. If the types are wrong, the script ends with an error and the CLI does not upload the function.

`catalyst deploy --ignore-scripts` skips all of this. The tests are not part of it either, so run `npm test` before you deploy.

## Do the `@zcatalyst` packages have types?

Yes. `@zcatalyst/auth` 1.0.1 and `@zcatalyst/datastore` 1.0.0 ship their own `.d.ts` files, so there is no `@types` package to install. They help with method names and arguments. These gaps are left, found with TypeScript 7.1.2:

| What the types say | What really happens | What this repo does |
|---|---|---|
| `zcAuth.init()` wants a config object with `projectId` and `environment` | It also takes the request of the function | One cast in `store.ts` |
| `zcAuth.init()` gives `Promise<unknown>` | It gives the app | Passes it on. `new Datastore()` accepts `unknown` |
| `new Datastore()` without an app compiles | You should always pass the app, so calls run with the scope you chose | A test checks it |
| A query gives cells of type `any`, a row call gives `unknown` | Numbers arrive as text, booleans as `true` or `"true"` | `readRow` in `rows.ts` |
| `getRow()` and `updateRow()` always give a row | For a missing row they give `null` and `undefined` | `found` in `store.ts` |
| `insertRow()` takes any column with any value | Data Store refuses a wrong column | `create` takes only a checked `NewProduct` |
| The packages name `Window`, `BodyInit` and `HeadersInit` | A server project without `dom` in `lib` gets errors from inside `node_modules` | `skipLibCheck` in `tsconfig.json` |

## Typed rows

```ts
const COLUMNS = { ROWID: rowId, sku: text, title: text, price_cents: integer, in_stock: boolean };

const row = readRow('Products', COLUMNS, answer);
row.price_cents; // number, although Data Store sent "1250"
row.in_stock;    // boolean, although it was the text "false"
```

If a cell does not fit, `readRow` fails and names the column. That is better than a price of `NaN` three functions later. A BigInt that JavaScript cannot hold exactly is refused and not rounded. A `ROWID` stays text and has its own type, `RowId`, so the compiler stops you from passing a `sku` as an ID.

## The API

```bash
URL=YOUR_FUNCTION_URL    # no slash at the end
KEY=YOUR_ACCESS_KEY

curl -X POST "$URL/products" -H "x-api-key: $KEY" -H 'content-type: application/json' \
  -d '{"sku":"mug-1","title":"Blue mug","price_cents":1250,"in_stock":true}'
# {"id":"...","sku":"MUG-1","title":"Blue mug","price_cents":1250,"in_stock":true}

curl "$URL/products?page=1&limit=20" -H "x-api-key: $KEY"
curl "$URL/products/ID" -H "x-api-key: $KEY"
curl -X PATCH "$URL/products/ID" -H "x-api-key: $KEY" -H 'content-type: application/json' -d '{"price_cents":990}'
```

| Status | When |
|---|---|
| 200, 201 | Done, created |
| 400 | Wrong input. The message names the field |
| 401 | Missing or wrong key |
| 404 | No such product or address |
| 405 | Wrong method for this address |
| 409 | Another product has this `sku` |
| 413 | The body is larger than 16 KB (a limit of this example) |
| 429 | Too many requests at once. Wait and try again |
| 500 | Something failed. The function log says what, with file and line |

Errors look like `{"error":{"code":"duplicate_sku","message":"Another product has this sku"}}`. The codes are in `errors.ts`, and a code that is not in the list does not compile.

## Make it yours

1. Change `NewProduct` in `input.ts`. The compiler then asks for a rule for each new field.
2. Change `TABLE` and `COLUMNS` in `store.ts`. If the two do not match, the build fails.
3. For another function, add a folder under `functions`, its name to `targets` in `catalyst.json`, and a second `build` call in `scripts/build.js`.

## Things that can catch you out

- **esbuild does not check types.** It only removes them. That is why the build runs `tsc` first.
- **npm workspaces hide packages from the deploy.** They move packages to the `node_modules` of the project root, and the CLI uploads only the function folder. The bundle avoids the question.
- **A package with native files cannot go into the bundle.** Mark it as `external` in `scripts/build.js` and list it in the `package.json` of the function folder. Then run `npm ci` there before the deploy.
- **Source maps must be on before the bundle is loaded.** So `index.js` calls `process.setSourceMapsEnabled(true)` before `require`.
- **SDK errors are often plain objects without a stack trace.** `DataStoreError` in `errors.ts` adds one, and copies only `code`, `message` and `statusCode`. Never log the whole object.
- **Enums, namespaces and parameter properties do not work here.** Node.js runs the `.ts` files in the tests by removing the types, and those need more than that. `erasableSyntaxOnly` reports them.
- **Old SDK versions on Node 20.** `@zcatalyst/*` 1.x needs Node.js 22 or later. On Node 20, a plain `npm install @zcatalyst/auth` quietly installs 0.0.4. Keep the versions pinned.
- **Do not call a variable `API_KEY`.** Catalyst reserves the name. So this one is called `PRODUCTS_API_KEY`.
- **`Authorization: Bearer` does not reach the function.** Catalyst answered it with 401 itself (measured on 25 December 2026 in the Development environment). So the key goes into `x-api-key`.
- **`LIMIT` starts at 1.** The first page of 20 is `LIMIT 1,20` and the second `LIMIT 21,20`.
- **A 409 can be about your own row.** The SDK sends a request again after a broken connection. If the first try did arrive, the second one meets it.
- **A deploy replaces the environment variables** with the ones in `catalyst-config.json`.

## When not to use this

- **Your users sign in.** One shared key cannot tell them apart. Use [Catalyst Authentication](https://docs.catalyst.zoho.com/en/cloud-scale/help/authentication/introduction/) and `scope: 'user'`.
- **You have an Express, Next.js or NestJS app.** Put it on [AppSail](https://docs.catalyst.zoho.com/en/serverless/help/appsail/introduction/) or Slate.
- **You want one small function without a build.** Plain JavaScript with JSDoc types needs none of this.

## Limits

Limits of Catalyst itself that this repo mentions are defaults or what one test project showed, not fixed ceilings. Catalyst support can raise soft limits on request: write to support@zohocatalyst.com with your project, the limit and the number you need. See [Catalyst limits and how to raise them](https://github.com/srinathpasupathi/catalyst-examples/blob/main/limits.md).

## Related examples

- [catalyst-crud-quickstart](https://github.com/srinathpasupathi/catalyst-crud-quickstart): start here: the smallest REST API with a database
- [catalyst-react-starter](https://github.com/srinathpasupathi/catalyst-react-starter): deploy a React app built with Vite, with a function as its API
- [catalyst-express-starter](https://github.com/srinathpasupathi/catalyst-express-starter): deploy an Express app, or move your own
- [catalyst-nextjs-starter](https://github.com/srinathpasupathi/catalyst-nextjs-starter): deploy a Next.js app with a database behind it

All examples, sorted by what you want to build: [catalyst-examples](https://github.com/srinathpasupathi/catalyst-examples).

## License

MIT
