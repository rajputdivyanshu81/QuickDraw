import Anthropic from '@anthropic-ai/sdk';
import { AI_PROVIDERS, readAiSettings, type AiProviderId, type AiSettings } from '@repo/common/ai';

export interface AiMessage {
    role: 'system' | 'user' | 'assistant';
    content: string;
}

export type AiErrorCode = 'AI_KEY_MISSING' | 'AI_KEY_REJECTED' | 'AI_MODEL_UNAVAILABLE' | 'AI_LIMIT' | 'AI_REFUSED' | 'AI_FAILED';

/**
 * `message` is written here and safe to show. Never put a provider's own words in it:
 * OpenAI repeats the key in its error text.
 * A refused key is a 400, because the browser reads 401 and 403 as an expired login.
 */
export class AiProviderError extends Error {
    constructor(readonly code: AiErrorCode, message: string, readonly status: 400 | 429 | 502 = 400) {
        super(message);
        this.name = 'AiProviderError';
    }
}

// Fixed here, so a request can never choose where a key is sent.
const CHAT_URLS: Record<Exclude<AiProviderId, 'anthropic'>, string> = {
    openai: 'https://api.openai.com/v1/chat/completions',
    xai: 'https://api.x.ai/v1/chat/completions',
    groq: 'https://api.groq.com/openai/v1/chat/completions'
};
// Thinking counts towards this, so it is far more than the answer needs.
const CLAUDE_MAX_TOKENS = 16_000;

/** There is no fallback to a key of our own: every AI request is paid for by the person who makes it. */
export function requireAiSettings(value: unknown): AiSettings {
    if (value === undefined || value === null) {
        throw new AiProviderError('AI_KEY_MISSING', 'Add your own AI key in AI settings to use this.');
    }
    const settings = readAiSettings(value);
    if (!settings) throw new AiProviderError('AI_KEY_MISSING', 'Your AI settings are not valid. Check the key and model in AI settings.');
    return settings;
}

function errorFor(provider: AiProviderId, status: number | undefined, detail: string): AiProviderError {
    const name = AI_PROVIDERS[provider].label;
    // xAI answers 400 for a wrong key
    if (status === 401 || (status === 400 && /api.?key/i.test(detail))) {
        return new AiProviderError('AI_KEY_REJECTED', `${name} did not accept your API key. Check it in AI settings.`);
    }
    if (status === 402 || (status === 400 && /credit|billing/i.test(detail))) {
        return new AiProviderError('AI_LIMIT', `Your ${name} account has no credit left. Add credit there, then try again.`);
    }
    if (status === 403) {
        return new AiProviderError('AI_KEY_REJECTED', `Your ${name} key is not allowed to use this model. Check the key and model in AI settings.`);
    }
    if (status === 404 || (status === 400 && /model/i.test(detail))) {
        return new AiProviderError('AI_MODEL_UNAVAILABLE', `${name} could not use this model. Pick another one in AI settings.`);
    }
    if (status === 429) {
        return new AiProviderError('AI_LIMIT', `Your ${name} account is out of credit or has reached its limit. Check it there, or wait and try again.`, 429);
    }
    return new AiProviderError('AI_FAILED', `${name} did not answer. Please try again.`, 502);
}

async function askClaude({ apiKey, model }: AiSettings, messages: AiMessage[], timeoutMs: number): Promise<string> {
    const client = new Anthropic({
        apiKey,
        // Set, so nothing in the server's environment can change who pays or where the key goes
        authToken: null,
        baseURL: 'https://api.anthropic.com',
        maxRetries: 0,
        timeout: timeoutMs,
        logLevel: 'off',
        fetchOptions: { redirect: 'error' }
    });
    let reply: Anthropic.Message;
    try {
        reply = await client.messages.create({
            model,
            max_tokens: CLAUDE_MAX_TOKENS,
            system: messages.filter(m => m.role === 'system').map(m => m.content).join('\n\n'),
            messages: messages.flatMap(m => m.role === 'system' ? [] : [{ role: m.role, content: m.content }])
        });
    } catch (e) {
        throw e instanceof Anthropic.APIError
            ? errorFor('anthropic', e.status, e.message)
            : errorFor('anthropic', undefined, '');
    }
    if (reply.stop_reason === 'refusal') {
        throw new AiProviderError('AI_REFUSED', 'Claude declined to answer this. Change the text and try again.');
    }
    return reply.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('');
}

async function askChatCompletions(
    provider: Exclude<AiProviderId, 'anthropic'>, { apiKey, model }: AiSettings, messages: AiMessage[], timeoutMs: number
): Promise<string> {
    let status: number | undefined;
    let text = '';
    try {
        const response = await fetch(CHAT_URLS[provider], {
            method: 'POST',
            headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
            // People can pick any model, and many refuse extra options such as temperature.
            body: JSON.stringify({
                model,
                messages,
                ...(provider === 'groq' && model.startsWith('openai/gpt-oss') && { reasoning_effort: 'low' })
            }),
            redirect: 'error',
            signal: AbortSignal.timeout(timeoutMs)
        });
        status = response.status;
        text = await response.text();
    } catch {
        throw errorFor(provider, undefined, '');
    }
    if (status < 200 || status > 299) throw errorFor(provider, status, text);
    try {
        const content = JSON.parse(text)?.choices?.[0]?.message?.content;
        return typeof content === 'string' ? content : '';
    } catch {
        throw errorFor(provider, undefined, '');
    }
}

/** Asks the person's own AI. Returns '' if it had nothing to say. Throws only AiProviderError. */
export function askAi(settings: AiSettings, messages: AiMessage[], timeoutMs: number): Promise<string> {
    return settings.provider === 'anthropic'
        ? askClaude(settings, messages, timeoutMs)
        : askChatCompletions(settings.provider, settings, messages, timeoutMs);
}
