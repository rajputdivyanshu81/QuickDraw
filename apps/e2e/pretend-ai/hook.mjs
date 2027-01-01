// Loaded with `node --import` before the AI interviewer or an API server starts. What they would send to an AI company
// or to Deepgram goes to the pretended ones in services.ts. Everything else outside this computer is refused.
import crypto from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';
import net from 'node:net';
import os from 'node:os';
import tls from 'node:tls';
import { checkPretended, isLocal } from '../stack/local-only.mjs';

const pretended = new URL(checkPretended(process.env.E2E_PRETENDED));
const COMPANIES = ['api.anthropic.com', 'api.openai.com', 'api.x.ai', 'api.groq.com', 'api.deepgram.com'];

/** @param {string | undefined} host */
function check(host) {
    if (!host || !COMPANIES.includes(host)) throw new Error(`The browser tests reach nothing outside this computer, also not ${host}`);
}

const realFetch = globalThis.fetch;
/** @type {typeof fetch} */
globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (isLocal(url.hostname)) return realFetch(input, init);
    check(url.hostname);
    const there = new URL(`/${url.hostname}${url.pathname}${url.search}`, pretended);
    return realFetch(input instanceof Request ? new Request(there, input) : there, init);
};

// The AI interviewer looks here how busy the computer is, and then refuses calls. These tests make it busy.
os.cpus = () => [];
// It shows the AI a picture of a number to find out whether it can see. The pretended one always says 7777.
crypto.randomInt = () => 7;

// The WebSockets of Deepgram begin here
Object.assign(tls, {
    /** @param {{ host?: string }} options */
    connect: ({ host }) => {
        check(host);
        return net.connect(Number(pretended.port), pretended.hostname);
    }
});

// Also for those who import the functions by their names
syncBuiltinESMExports();
