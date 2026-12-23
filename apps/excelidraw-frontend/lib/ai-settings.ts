import { AI_PROVIDER_IDS, readAiSettings, type AiProviderId, type AiSettings } from "@repo/common/ai";

/** Must match src/ai-key.ts in apps/ai-interviewer-agent. */
export const AI_KEY_TOPIC = "quickdraw.ai-key";

/** Keys are kept for each provider, so switching does not mean pasting one again. */
export interface SavedAiSettings {
    active: AiProviderId | null;
    saved: Partial<Record<AiProviderId, AiSettings>>;
}

const EMPTY: SavedAiSettings = { active: null, saved: {} };
const CHANGED = "quickdraw:ai-settings";

/** Each account has its own keys, so signing in as someone else does not use yours. */
const storageKey = (userId: string) => `quickdraw:ai:${userId}`;

export const readStored = (userId: string | null | undefined): string | null => {
    if (!userId) return null;
    try {
        return localStorage.getItem(storageKey(userId));
    } catch {
        return null;
    }
};

export function parseStored(text: string | null): SavedAiSettings {
    let value: { active?: unknown; saved?: Record<string, unknown> } | null = null;
    try {
        value = JSON.parse(text ?? "null");
    } catch { /* damaged, so start again */ }
    if (!value || typeof value !== "object") return EMPTY;
    const saved: SavedAiSettings["saved"] = {};
    for (const id of AI_PROVIDER_IDS) {
        const settings = readAiSettings(value.saved?.[id]);
        if (settings?.provider === id) saved[id] = settings;
    }
    const active = AI_PROVIDER_IDS.find((id) => id === value.active && saved[id]) ?? null;
    return { active, saved };
}

/** Throws if the browser refuses to store it. */
function write(userId: string, next: SavedAiSettings) {
    if (Object.keys(next.saved).length) localStorage.setItem(storageKey(userId), JSON.stringify(next));
    else localStorage.removeItem(storageKey(userId));
    window.dispatchEvent(new Event(CHANGED));
}

export function saveAiSettings(userId: string, settings: AiSettings) {
    const { saved } = parseStored(readStored(userId));
    write(userId, { active: settings.provider, saved: { ...saved, [settings.provider]: settings } });
}

export function removeAiSettings(userId: string, provider: AiProviderId) {
    const { active, saved } = parseStored(readStored(userId));
    const rest = { ...saved };
    delete rest[provider];
    write(userId, { active: active === provider ? null : active, saved: rest });
}

/** Also hears changes from other tabs, so a key added in a new tab works in an open room. */
export function onAiSettingsChange(callback: () => void) {
    window.addEventListener(CHANGED, callback);
    window.addEventListener("storage", callback);
    return () => {
        window.removeEventListener(CHANGED, callback);
        window.removeEventListener("storage", callback);
    };
}
