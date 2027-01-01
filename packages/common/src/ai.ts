import { z } from 'zod';

/** The AI companies a person can bring their own key for. Shared by the settings page and the server. */
export const AI_PROVIDERS = {
    anthropic: {
        label: 'Claude (Anthropic)',
        keyHint: 'sk-ant-...',
        keysUrl: 'https://platform.claude.com/settings/keys',
        // The first model is used when the person does not pick one. Any other model name works too.
        models: ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5']
    },
    openai: {
        label: 'OpenAI',
        keyHint: 'sk-...',
        keysUrl: 'https://platform.openai.com/api-keys',
        models: ['gpt-6.2-sol', 'gpt-6.3-astra', 'gpt-6-luna']
    },
    xai: {
        label: 'Grok (xAI)',
        keyHint: 'xai-...',
        keysUrl: 'https://console.x.ai',
        models: ['grok-4.7']
    },
    groq: {
        label: 'Groq',
        keyHint: 'gsk_...',
        keysUrl: 'https://console.groq.com/keys',
        models: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b']
    }
} as const;

/** How much of the board goes along with a question to the assistant. */
export const MAX_BOARD_CHARS = 12_000;

/** What goes along with a request for a hint, in characters. The site cuts longer texts. `messages` is their number. */
export const HINT_LIMITS = { problem: 4_000, code: 12_000, result: 1_500, message: 1_500, messages: 10 } as const;

/** Body of POST /ai/dsa-hint, a written hint in DSA practice. The AI settings are in `ai`, as in every AI request. */
export const DsaHintSchema = z.object({
    /** They asked for it, they did nothing for some minutes, or their tests failed several times in a row. */
    reason: z.enum(['asked', 'quiet', 'failed']),
    /** Only the site has the texts of the problems. */
    problem: z.string().trim().min(1).max(HINT_LIMITS.problem),
    /** The CODE_LANGUAGES of code.ts. */
    language: z.enum(['java', 'python', 'cpp', 'typescript', 'text']),
    code: z.string().max(HINT_LIMITS.code),
    /** What the last run said, or null when nothing has run yet. */
    result: z.string().trim().max(HINT_LIMITS.result).nullable(),
    /** Did the code change since the last hint? */
    changed: z.boolean(),
    /** The hints so far and what the person wrote back. When the last one is theirs, they want an answer to it. */
    messages: z.array(z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().trim().min(1).max(HINT_LIMITS.message)
    })).max(HINT_LIMITS.messages)
});
export type DsaHintRequest = z.infer<typeof DsaHintSchema>;

export type AiProviderId = keyof typeof AI_PROVIDERS;
export const AI_PROVIDER_IDS = Object.keys(AI_PROVIDERS) as AiProviderId[];

export interface AiSettings {
    provider: AiProviderId;
    apiKey: string;
    model: string;
}

/** Printable characters only, because the key is sent as a header. */
export const AI_KEY_PATTERN = /^[\x21-\x7e]{8,400}$/;
export const AI_MODEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$/;

/** Checks settings from storage or the network. Returns null if they cannot be used. */
export function readAiSettings(value: unknown): AiSettings | null {
    if (!value || typeof value !== 'object') return null;
    const { provider, apiKey, model } = value as Record<string, unknown>;
    if (typeof provider !== 'string' || !Object.hasOwn(AI_PROVIDERS, provider)) return null;
    if (typeof apiKey !== 'string' || !AI_KEY_PATTERN.test(apiKey)) return null;
    if (typeof model !== 'string' || !AI_MODEL_PATTERN.test(model)) return null;
    return { provider: provider as AiProviderId, apiKey, model };
}
