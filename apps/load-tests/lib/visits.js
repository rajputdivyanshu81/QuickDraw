// What both scripts do around a visit: when it ends, and that the real login check is still there.
import exec from 'k6/execution';
import http from 'k6/http';
import { Counter } from 'k6/metrics';
import { API_URLS, between, login, sleep } from './settings.js';
import { profile } from './profiles.js';

const visitsFailed = new Counter('visits_failed');
/** Goes up when a visit begins and down when it ends. What is left at the end was cut off by k6, and nobody looked at it. */
const visitsCutOff = new Counter('visits_cut_off');
/** k6 itself says "passed" when half of the visits break in the middle. */
export const everyVisitCounts = { visits_failed: ['count==0'], visits_cut_off: ['count==0'] };

/** Milliseconds since the load began. The time that `setup` took does not count. */
export const sinceStart = () => Date.now() - exec.scenario.startTime;

/**
 * Lets somebody visit for a while, stay away for a moment, and come back. Visits end before the test does: k6 would
 * cut them off, and nobody would look if everything arrived.
 */
export async function visits(visit) {
    // Not in a long climb: everybody would come in again and again, and that costs more than to stay
    const short = profile.total < 5 * 60_000;
    const left = profile.total - sinceStart();
    const howLong = Math.min(short ? between(20_000, 30_000) : between(120_000, 300_000), left);
    if (howLong < 10_000) return sleep(left + 1_000);
    visitsCutOff.add(1);
    try {
        // A short rest at the end would be a new visit of a few seconds. Then this one goes on until the end.
        await visit(left - howLong < 20_000 ? left : howLong);
        visitsFailed.add(0);
    } catch (e) {
        console.error(`A visit failed: ${e.message}`);
        visitsFailed.add(1);
        await sleep(5_000);
    }
    visitsCutOff.add(-1);
    await sleep(between(1_000, 5_000));
}

/** The test system has logins of its own, but it must still refuse a login that somebody changed. */
export function loginIsChecked() {
    const { token } = login(0), [head, claims, signature] = token.split('.');
    const ask = authorization => http.get(`${API_URLS[0]}/rooms`, { headers: { Authorization: authorization }, tags: { name: 'login check' }, responseCallback: null }).status;
    const middle = signature.length >> 1;
    const changed = signature.slice(0, middle) + (signature[middle] === 'A' ? 'B' : 'A') + signature.slice(middle + 1);
    const good = ask(`Bearer ${token}`), bad = ask(`Bearer ${head}.${claims}.${changed}`);
    if (good !== 200) exec.test.abort(`A good login got ${good}. Were the servers started with the key of these logins?`);
    if (bad !== 403) exec.test.abort(`A login with a wrong signature got ${bad}. This system lets everybody in`);
}
