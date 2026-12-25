/** SERVER ONLY. The one place that talks to Stream, which carries our video calls. */
import { nsToMs, StreamClient, type CallSettingsRequest } from '@stream-io/node-sdk';
import { HttpError } from './http.js';

export const CALL_TYPE = 'quickdraw';
/** Stream ends a call after this, so nobody pays for one that was forgotten. */
export const MAX_CALL_MS = 4 * 60 * 60_000;
const MAX_PEOPLE = 10;
const TIMEOUT_MS = 15_000;
const TOKEN_SECONDS = 60 * 60;
const ATTEMPTS = 3;
const SETTLE_MS = 1000;

/** Only members of a call may do anything in it, and the server decides who is one. */
const MEMBER = ['read-call', 'join-call', 'send-audio', 'send-video', 'screenshare', 'create-call-reaction'];
// Recording and ending are left out: browsers ask our server, which checks and counts them.
const GRANTS = { host: [...MEMBER, 'mute-users'], call_member: MEMBER, user: [], guest: [], anonymous: [], admin: [], moderator: [] };
const SETTINGS: CallSettingsRequest = {
    audio: { default_device: 'speaker', mic_default_on: true },
    recording: { mode: 'available', quality: '720p' },
    screensharing: { enabled: true, access_request_enabled: false },
    limits: { max_duration_seconds: MAX_CALL_MS / 1000, max_participants: MAX_PEOPLE }
};

const keys = () => ({ key: process.env.STREAM_API_KEY, secret: process.env.STREAM_API_SECRET });

export function isVideoReady(): boolean {
    const { key, secret } = keys();
    return !!key && !!secret;
}

let client: StreamClient | undefined;
function stream(): StreamClient {
    const { key, secret } = keys();
    if (!key || !secret) throw new HttpError(501, 'Video calls are not set up on this server yet');
    return client ??= new StreamClient(key, secret, { timeout: TIMEOUT_MS });
}
const callAt = (id: string) => stream().video.call(CALL_TYPE, id);

let callType: Promise<unknown> | undefined;
/** Once per process, so a change to the rules above arrives with the next deploy. */
function ensureCallType(): Promise<unknown> {
    callType ??= (async () => {
        const { video } = stream();
        const { call_types: types } = await video.listCallTypes();
        const rules = { grants: GRANTS, settings: SETTINGS };
        if (types[CALL_TYPE]) await video.updateCallType({ name: CALL_TYPE, ...rules });
        else await video.createCallType({ name: CALL_TYPE, ...rules });
    })().catch(e => {
        callType = undefined; // so the next person tries again
        throw e;
    });
    return callType;
}

/** The HTTP status Stream answered with. Empty after a timeout or a lost connection. */
const statusOf = (e: unknown) => (e as { metadata?: { responseCode?: number } } | null)?.metadata?.responseCode;
/** A call exists at Stream only once somebody joined it. */
const isMissing = (e: unknown) => statusOf(e) === 404 || /can't find call/i.test(String(e));
const NOT_IN_PROGRESS = 103;
/** Stream understood and said no, so asking again would not help. After anything else it may have done the work. */
function isRefusal(e: unknown): boolean {
    const status = statusOf(e) ?? 0;
    return status >= 400 && status < 500 && status !== 429;
}
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** Whoever knows the id of a call can open its recording page. */
const CALL_IDS = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi;

/** Hides Stream's own error from the caller, and logs only what cannot hold a link or a key. */
async function ask<T>(what: string, work: () => Promise<T>): Promise<T> {
    try {
        return await work();
    } catch (e) {
        if (e instanceof HttpError) throw e;
        console.error(`Video service could not ${what}:`, statusOf(e) ?? 'no answer', e instanceof Error ? e.message.replace(CALL_IDS, '<id>') : '');
        throw new HttpError(502, 'The video service did not answer. Try again in a moment.');
    }
}

/** For things that must happen, such as closing a call. A clear refusal is not asked again. */
async function persist(work: () => Promise<unknown>, isDone: (e: unknown) => Promise<boolean> | boolean) {
    for (let attempt = 1; ; attempt++) {
        try {
            await work();
            return;
        } catch (e) {
            if (await isDone(e)) return;
            if (isRefusal(e) || attempt === ATTEMPTS) throw e;
            await pause(attempt * 300);
        }
    }
}

/**
 * Makes someone a member of the call, creating it if they are the first.
 * 'ended' when Stream has already closed it, because nobody can join it any more.
 */
export function enterCall(id: string, person: { userId: string; name: string; host: boolean }): Promise<'in' | 'ended'> {
    return ask('open the call', async () => {
        await Promise.all([
            ensureCallType(),
            stream().upsertUsers([{ id: person.userId, name: person.name, role: 'user' }])
        ]);
        const member = { user_id: person.userId, role: person.host ? 'host' : 'call_member' };
        const { call } = await callAt(id).getOrCreate({ data: { created_by_id: person.userId, members: [member] } });
        if (call.ended_at) return 'ended';
        // The members above only count when the call is new
        await callAt(id).updateCallMembers({ update_members: [member] });
        return 'in';
    });
}

export function callToken(userId: string) {
    return {
        apiKey: keys().key!,
        token: stream().generateUserToken({ user_id: userId, validity_in_seconds: TOKEN_SECONDS })
    };
}

export function endCall(id: string): Promise<void> {
    return ask('end the call', () => persist(
        () => callAt(id).end(),
        async e => isMissing(e) || await callAt(id).get().then(({ call }) => !!call.ended_at, () => false)
    ));
}

/** Takes someone out of a running call. Not blocked, because they may be invited again. */
export function removePerson(id: string, userId: string): Promise<void> {
    return ask('remove a person', async () => {
        // In this order, so their browser cannot simply connect again
        await persist(() => callAt(id).updateCallMembers({ remove_members: [userId] }), isMissing);
        await persist(() => callAt(id).kickUser({ user_id: userId }), isMissing);
    });
}

/** undefined when Stream did not say. */
const isRecording = (id: string) => callAt(id).get().then(({ call }) => call.recording, () => undefined);

/** true when this request started it, false when it was already running. */
export function startRecording(id: string): Promise<boolean> {
    return ask('start the recording', async () => {
        try {
            await callAt(id).startRecording({ recording_type: 'composite' });
            return true;
        } catch (e) {
            const refused = isRefusal(e);
            let running = await isRecording(id);
            if (!running && refused && /already/i.test(String(e))) {
                // Another interviewer may have pressed it just before, and Stream can be a moment behind
                await pause(SETTLE_MS);
                running = await isRecording(id);
            }
            // Without a clear refusal it was ours, and its file has to be looked for later
            if (running) return !refused;
            if (isMissing(e) || (e as { code?: unknown }).code === NOT_IN_PROGRESS) {
                throw new HttpError(409, 'Nobody is in the call yet, so there is nothing to record');
            }
            throw e;
        }
    });
}

export function stopRecording(id: string): Promise<void> {
    return ask('stop the recording', async () => {
        try {
            await callAt(id).stopRecording({ recording_type: 'composite' });
        } catch (e) {
            if (!isMissing(e) && await isRecording(id) !== false) throw e;
        }
    });
}

/** Takes the name of someone who deleted their account from the video service, if it knows them. */
export function forgetPerson(userId: string, name: string): Promise<void> {
    if (!isVideoReady()) return Promise.resolve();
    return ask('forget a person', async () => {
        const { users } = await stream().queryUsers({ payload: { filter_conditions: { id: { $eq: userId } } } });
        if (users.length) await stream().upsertUsers([{ id: userId, name, role: 'user' }]);
    });
}

export interface RecordedFile { sessionId: string; filename: string; startedAt: Date; endedAt: Date }

async function filesOf(id: string) {
    try {
        return (await callAt(id).listRecordings()).recordings;
    } catch (e) {
        if (isMissing(e)) return [];
        throw e;
    }
}

export function listFiles(id: string): Promise<RecordedFile[]> {
    return ask('list the recordings', async () => (await filesOf(id)).map(file => ({
        sessionId: file.session_id,
        filename: file.filename,
        // Stream counts in nanoseconds
        startedAt: new Date(nsToMs(file.start_time)),
        endedAt: new Date(nsToMs(file.end_time))
    })));
}

/** A signed link to one file. Anyone who has it can watch, so never store or log it. */
export function fileLink(id: string, filename: string): Promise<string | undefined> {
    return ask('open a recording', async () => (await filesOf(id)).find(file => file.filename === filename)?.url);
}

export function deleteFile(id: string, sessionId: string, filename: string): Promise<void> {
    return ask('delete a recording', async () => {
        try {
            await callAt(id).deleteRecording({ session: sessionId, filename });
        } catch (e) {
            // Already gone is what we want. Look, rather than guess from the error.
            if (!isMissing(e) && (await filesOf(id)).some(file => file.filename === filename)) throw e;
        }
    });
}
