/** Sends pictures to the store and loads them. Without a store on the server they stay inside the drawing. */
import { PICTURE_TYPES } from "@repo/common/limits";
import { HTTP_BACKEND } from "@/config";

type GetToken = () => Promise<string | null>;

const ANSWER_MS = 60_000; // the server may have to wake up
/** Whoever adds a picture does not wait that long, because it can go into the drawing instead. */
const UPLOAD_ANSWER_MS = 15_000;
const SEND_MS = 10 * 60_000;
const LOAD_MS = 2 * 60_000;

let hasStore = true;
/** The server says it with every board. */
export const setPictureStore = (has: boolean) => { hasStore = has; };

class PictureError extends Error {
    constructor(readonly status: number, message: string) {
        super(message);
    }
}

async function ask<T>(path: string, getToken: GetToken, body?: object): Promise<T> {
    const res = await fetch(`${HTTP_BACKEND}/pictures/${path}`, {
        method: body ? "POST" : "GET",
        headers: { Authorization: `Bearer ${await getToken()}`, ...(body && { "Content-Type": "application/json" }) },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(body ? UPLOAD_ANSWER_MS : ANSWER_MS),
    });
    const answer = await res.json().catch(() => null);
    if (!res.ok || !answer) throw new PictureError(res.status, answer?.message ?? "The server did not answer.");
    return answer;
}

/** Gives back what the drawing holds in place of the picture, or null when the picture itself has to be in the drawing. */
export async function uploadPicture(roomId: string, file: File, getToken: GetToken): Promise<string | null> {
    if (!hasStore || !(PICTURE_TYPES as readonly string[]).includes(file.type)) return null;
    let upload: { picture: string; url: string } | null;
    try {
        ({ upload } = await ask<{ upload: typeof upload }>(encodeURIComponent(roomId), getToken, { type: file.type, size: file.size }));
    } catch (e) {
        // They may not, or not now. Otherwise the server is older than the store, or does not answer: then it goes
        // the way it always did.
        if (e instanceof PictureError && e.status !== 404 && e.status < 500) throw e;
        return null;
    }
    if (!upload) return null;
    // Not to our server, so without the login
    const sent = await fetch(upload.url, { method: "PUT", body: file, headers: { "Content-Type": file.type }, signal: AbortSignal.timeout(SEND_MS) }).catch(() => null);
    if (!sent?.ok) throw new Error("The picture could not be sent. Check your connection.");
    return upload.picture;
}

const load = async (url: string): Promise<Blob> => {
    const res = await fetch(url, { signal: AbortSignal.timeout(LOAD_MS) });
    if (!res.ok) throw new PictureError(0, `The store answered with ${res.status}`);
    return res.blob();
};

/** Tries a few times. A board with very many pictures can reach the limit of the server, and then it waits. */
async function patiently(work: () => Promise<Blob>): Promise<Blob> {
    for (let attempt = 1; ; attempt++) {
        try {
            return await work();
        } catch (e) {
            const status = e instanceof PictureError ? e.status : 0;
            if (status === 403 || status === 404 || attempt === (status === 429 ? 8 : 3)) throw e;
            await new Promise((resolve) => setTimeout(resolve, status === 429 ? 10_000 : 1_000 * attempt ** 2));
        }
    }
}

/** The bytes, because a picture from another address would stop us from saving the board as a picture. */
export const loadPicture = (roomId: string, picture: string, getToken: GetToken) =>
    patiently(async () => load((await ask<{ url: string }>(`${encodeURIComponent(roomId)}/${picture}`, getToken)).url));

/** For the copy of someone's data, where the server already gave an address. */
export const loadPictureFrom = (url: string) => patiently(() => load(url));
