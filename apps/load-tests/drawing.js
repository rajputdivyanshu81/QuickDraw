// People on boards: they draw, move shapes and pointers, write code, leave and come back.
import exec from 'k6/execution';
import { common, login, loginCount, wsUrls } from './lib/settings.js';
import { peopleBefore, roomsFor, sizeOf } from './lib/habits.js';
import { eachStep, profile, scenario, slowerThan, stepTag } from './lib/profiles.js';
import { Room } from './lib/room.js';
import { everyVisitCounts, loginIsChecked, sinceStart, visits } from './lib/visits.js';

const WS_URLS = wsUrls();
const needed = peopleBefore(roomsFor(profile.people));
if (loginCount < needed) throw new Error(`${needed} people need a login, and the file has ${loginCount}`);

export const options = {
    ...common,
    scenarios: { drawing: scenario(roomsFor) },
    thresholds: {
        // ---- Is the result worth anything? ----
        // A test that looked at nothing must not pass, and "0 lost" says nothing without something that arrived
        ...everyVisitCounts,
        rooms_checked: ['count>0'],
        rooms_not_checked: ['count==0'],
        edits_arrived: ['count>0'],
        // Without this, a step that nobody reached would look fine
        ...eachStep('edits_arrived', ['count>0']),
        ...(WS_URLS.length > 1 && { 'edits_arrived{path:across}': ['count>0'] }),
        // k6 itself is late: its machine is too small, and the other times say nothing about the servers
        k6_late_ms: ['p(95)<50'],

        // ---- Nothing gets lost ----
        // The product promises this. One lost drawing is a mistake, and no matter of speed.
        edits_lost: ['count==0'],
        // The same again, so that the result says why
        ...Object.fromEntries(['not_arrived', 'not_saved', 'old_place', 'not_deleted'].map(why => [`edits_lost{why:${why}}`, ['count==0']])),
        ...eachStep('edits_lost', ['count==0']),
        edits_doubled: ['count==0'],
        code_lost: ['count==0'],
        code_doubled: ['count==0'],
        code_refused: ['count==0'],
        // The next one comes 50 ms later, so a few may get lost while somebody comes in or goes
        pointers_lost: ['rate<0.02'],

        // ---- Fast enough ----
        // wsBackend.canary.maxP95MessageSeconds in the chart: a new version that is slower than this is taken back.
        ...slowerThan('edit_ms', 500),
        // A pointer that is later than this no longer seems to be in the hand of the other person
        ...slowerThan('pointer_ms', 250),
        code_ms: ['p(95)<500'],
        // Somebody who opens a board waits for this and for the page
        join_ms: ['p(95)<2000'],
        joins_failed: ['rate<0.01'],
        ...eachStep('joins_failed', ['rate<0.01']),
        // Each board is made and read through the API. 429 means that this test measures a limit, and not the servers.
        requests_failed: ['rate<0.01'],
        turned_away: ['count==0']
    }
};

export const setup = loginIsChecked;

/** The room of this virtual user. It stays the same for all its visits. */
let room;

export default async function () {
    if (!room) {
        const number = exec.vu.idInTest - 1, first = peopleBefore(number);
        const logins = Array.from({ length: sizeOf(number) }, (_, i) => login(first + i));
        room = new Room({ number, logins, wsUrls: WS_URLS, tag: () => stepTag(sinceStart()) });
    }
    await visits(howLong => room.visit(howLong));
}
