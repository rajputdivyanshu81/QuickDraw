// People on the other pages: lists of boards, interviews and practice, shared notes, and saving.
// Not here, because other companies answer it: AI, email, video, running code, and what asks Clerk who somebody is
// (GET /interviews/upcoming, invitations).
import exec from 'k6/execution';
import { Counter } from 'k6/metrics';
import { ask as send } from './lib/ask.js';
import { between, common, login, loginCount, sleep } from './lib/settings.js';
import { eachStep, profile, scenario, slowerThan, stepTag } from './lib/profiles.js';
import { everyVisitCounts, loginIsChecked, sinceStart, visits } from './lib/visits.js';

/** components/DocumentEditor.tsx, POLL_MS: whoever has the shared notes open asks for them this often. */
const POLL_MS = 2_500;
/** Guess: how long somebody types before the page saves. It saves 1 second after the last letter. */
const WRITE_MS = [4_000, 12_000];
/** Guess: how long somebody looks at a page before the next click. */
const LOOK_MS = [2_000, 6_000];
const PROBLEMS = ['two-sum', 'binary-search', 'climbing-stairs', 'three-sum', 'word-break', 'rotate-image'];

if (loginCount < profile.people) throw new Error(`${profile.people} people need a login, and the file has ${loginCount}`);

const savesChecked = new Counter('saves_checked');
const savesLost = new Counter('saves_lost');

export const options = {
    ...common,
    scenarios: { api: scenario(people => people) },
    thresholds: {
        ...everyVisitCounts,
        // Without this, a step that nobody reached would look fine
        ...eachStep('http_reqs', ['count>0']),
        saves_checked: ['count>0'],
        // What the server said is saved has to be there, also when another copy is asked
        saves_lost: ['count==0'],
        // One 429 means that this test measures a limit, and not the servers
        turned_away: ['count==0'],
        // httpBackend.canary.maxP95Seconds in the chart: a new version that is slower than this is taken back
        ...slowerThan('http_req_duration', 1_500),
        // Half of httpBackend.canary.maxErrorRate, where a new version is taken back
        requests_failed: ['rate<0.01'],
        ...eachStep('requests_failed', ['rate<0.01'])
    }
};

export const setup = loginIsChecked;

const pick = list => list[Math.floor(Math.random() * list.length)];
const look = () => sleep(between(...LOOK_MS));

let me, mine;

function check(isThere) {
    savesChecked.add(1);
    savesLost.add(isThere ? 0 : 1);
}

async function ask(method, path, body) {
    const name = path.replace(/\d+/g, ':id').replace(new RegExp(PROBLEMS.join('|')), ':problem');
    const answer = await send(method, path, { login: me, name, body, tags: stepTag(sinceStart()) });
    return answer.body;
}

/** On the first visit: a board and an interview of their own. */
async function begin() {
    const board = await ask('POST', '/room', { name: `load-${Math.random().toString(36).slice(2, 12)}` });
    const made = await ask('POST', '/interviews', { mode: 'company', track: 'LLD', problemId: 'parking-lot' });
    if (!board?.roomId || !made?.interview?.roomId) throw new Error('Could not make a board and an interview');
    mine = { board: board.roomId, interview: made.interview.roomId };
}

async function boards() {
    await ask('GET', '/rooms');
    await look();
    await Promise.all([ask('GET', `/chats/${mine.board}`), ask('GET', `/rooms/${mine.board}/sharing`)]);
}

/** Two people with the shared notes open would ask twice as often. Here it is one. */
async function notes(howLong) {
    const path = `/document/${mine.board}`;
    let saved = null;
    // By the clock, as in the browser: a slow server gets no fewer questions
    const polls = setInterval(() => void ask('GET', path), POLL_MS);
    try {
        for (const end = Date.now() + howLong; Date.now() < end;) {
            await sleep(between(...WRITE_MS));
            const text = `<div>Notes ${Date.now()} ${'The queue takes the orders. '.repeat(20)}</div>`;
            if (await ask('PUT', path, { document: text })) saved = text;
        }
    } finally {
        clearInterval(polls);
    }
    if (!saved) return;
    const now = await ask('GET', path);
    if (!now) return;
    check(now.document === saved);
}

async function interviews() {
    await ask('GET', '/interviews');
    await look();
    const path = `/interviews/${mine.interview}`;
    await ask('GET', path);
    await look();
    // lib/notes-autosave.ts looks for other people's changes before it saves
    const text = `Asked about ${Date.now()}`;
    await ask('GET', `${path}/notes`);
    if (!await ask('PUT', `${path}/notes`, { body: text })) return;
    const now = await ask('GET', `${path}/notes`);
    if (!now) return;
    check(now.notes.some(note => note.body === text));
}

async function practice() {
    await ask('GET', '/dsa/progress');
    await look();
    const problem = pick(PROBLEMS);
    const room = await ask('POST', `/dsa/practice/${problem}`);
    await ask('GET', `/dsa/submissions/${problem}`);
    await look();
    if (!room) return;
    const solved = Math.random() < 0.5, id = crypto.randomUUID();
    const result = { solved, language: 'python', day: new Date().toISOString().slice(0, 10), submission: { id, code: 'def solve():\n    return 42\n'.repeat(10), passed: solved ? 10 : 4, total: 10 } };
    if (!await ask('PUT', `/dsa/progress/${problem}`, { room: String(room.roomId), result })) return;
    const now = await ask('GET', `/dsa/submissions/${problem}`);
    if (!now) return;
    check(now.submissions.some(submission => submission.id === id));
}

export default async function () {
    // From the end of the file: the people of drawing.js come from its start, and both can run at once
    me ??= login(loginCount - exec.vu.idInTest);
    await visits(async howLong => {
        if (!mine) await begin();
        for (const end = Date.now() + howLong; Date.now() < end;) {
            // Guess: how often people are on which page
            const page = Math.random();
            if (page < 0.3) await boards();
            else if (page < 0.55) await interviews();
            else if (page < 0.8) await practice();
            else await notes(Math.min(between(10_000, 40_000), Math.max(0, end - Date.now())));
            await look();
        }
    });
}
