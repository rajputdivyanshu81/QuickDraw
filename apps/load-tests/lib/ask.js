// Requests to the API, as the site makes them.
import http from 'k6/http';
import { Counter, Rate } from 'k6/metrics';
import { API_URLS } from './settings.js';

/** Not http_req_failed of k6, which also counts a copy that is gone, although another one gave the answer. */
const failed = new Rate('requests_failed');
/** 429: a limit for each person, or the one of the gateway for each address. That is no slow server. */
const turnedAway = new Counter('turned_away');

/** k6 could not even connect. https://grafana.com/docs/k6/latest/javascript-api/error-codes/ */
const NOT_CONNECTED = [1210, 1211, 1212];

/**
 * Asks any copy: that is what a balancer does, and what one copy saved has to be there for all of them. One that
 * takes no connections is left out, as a balancer does it too. `body` of the answer is null without a 2xx.
 */
export async function ask(method, path, { login, name, body, tags }) {
    const start = Math.floor(Math.random() * API_URLS.length);
    let answer;
    for (let i = 0; i < API_URLS.length; i++) {
        answer = await http.asyncRequest(method, API_URLS[(start + i) % API_URLS.length] + path, body && JSON.stringify(body), {
            headers: { Authorization: `Bearer ${login.token}`, 'Content-Type': 'application/json' },
            // An answer that sends us to another address would go around the guard
            tags: { ...tags, name: `${method} ${name}` }, redirects: 0, timeout: '30s'
        });
        if (!NOT_CONNECTED.includes(answer.error_code)) break;
    }
    const ok = answer.status >= 200 && answer.status < 300;
    failed.add(!ok, tags);
    turnedAway.add(answer.status === 429 ? 1 : 0);
    return { ok, status: answer.status, body: ok ? answer.json() : null };
}
