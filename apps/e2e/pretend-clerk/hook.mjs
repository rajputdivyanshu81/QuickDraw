// Loaded with `node --import` before a server starts. The server itself is the one that goes to production.
import { registerHooks } from 'node:module';
import { checkLocalDatabase } from '../stack/local-only.mjs';

// With these logins anyone can be anyone, so never beside data that somebody needs
checkLocalDatabase(process.env.DATABASE_URL);

const url = new URL('./backend.mjs', import.meta.url).href;
registerHooks({
    resolve: (name, context, next) => name === '@clerk/backend' ? { url, format: 'module', shortCircuit: true } : next(name, context)
});
