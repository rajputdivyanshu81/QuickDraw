// Makes dist/dispatcher, the folder that becomes the Lambda function: plain JavaScript and its one package.
//   pnpm --filter code-runner pack:dispatcher
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const out = at('./dist/dispatcher/');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(`${out}index.mjs`, stripTypeScriptTypes(readFileSync(at('./dispatcher/index.ts'), 'utf8')));
cpSync(at('./node_modules/aws4fetch'), `${out}node_modules/aws4fetch`, { recursive: true, dereference: true });
console.log(`Made ${out}`);
