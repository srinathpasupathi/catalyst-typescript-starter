# The prompt

Paste this into your coding agent, in an empty folder:

```text
Set up this TypeScript function in my Catalyst by Zoho project:
https://github.com/srinathpasupathi/catalyst-typescript-starter

1. Clone the repo. Read AGENTS.md and README.md before you change anything.
2. Check that Node.js is version 22.18 or later. Run "npm ci" and "npm test". Stop if a test fails.
3. Ask me whether I want the Products example as it is, or my own table and fields. For my own, change input.ts, store.ts and the tests together, keep one unique column, and run the tests again.
4. Check that the Catalyst CLI is installed and that I am logged in ("catalyst whoami"). If not, tell me what to run. Do not ask me for a password.
5. Show me my Catalyst projects ("catalyst project:list") and ask which one to use. Do not pick one yourself.
6. Walk me through the table in the console: every column with its type, Mandatory and Is Unique, and no permissions for App User. Create it for me only if you have a tool for it, and show me the columns first.
7. Copy catalyst-config.example.json to catalyst-config.json in the same folder. Tell me to run "openssl rand -hex 32" in my own terminal and to put the value into PRODUCTS_API_KEY myself.
8. Run "catalyst init" for the project I chose. Check that catalyst.json still has the products_ts target and the predeploy script.
9. Tell me what will be uploaded and wait for my yes. Then run "catalyst deploy --only functions:products_ts" without --ignore-scripts. The output must show "Built functions/products_ts/build/handler.js".
10. Give me curl commands that create a product, create the same sku again (must be a 409), list, read and change it, and send a price as text (must be a 400). Use $KEY for the key, so it is not in the chat. If something gives a 500, read the function log with me: it names the .ts file and line.
```
