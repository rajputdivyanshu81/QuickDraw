import type { llm } from '@livekit/agents';
import * as anthropic from '@livekit/agents-plugin-anthropic';
import * as openai from '@livekit/agents-plugin-openai';

/**
 * Must match lib/ai-settings.ts in the frontend. The key is sent straight to the agent and not
 * put in the voice token or metadata, because everyone in the call can read those.
 */
export const AI_KEY_TOPIC = 'quickdraw.ai-key';
const MAX_MESSAGE_CHARS = 1_000;

// Fixed here, so a message can never choose where a key is sent.
const BASE_URLS = {
  anthropic: 'https://api.anthropic.com',
  openai: 'https://api.openai.com/v1',
  xai: 'https://api.x.ai/v1',
  groq: 'https://api.groq.com/openai/v1',
} as const;

export interface AiSettings {
  provider: keyof typeof BASE_URLS;
  apiKey: string;
  model: string;
}

/** The same rules as readAiSettings in packages/common/src/ai.ts. */
export function readAiSettings(text: string): AiSettings | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object') return null;
  const { provider, apiKey, model } = value as Record<string, unknown>;
  if (typeof provider !== 'string' || !Object.hasOwn(BASE_URLS, provider)) return null;
  if (typeof apiKey !== 'string' || !/^[\x21-\x7e]{8,400}$/.test(apiKey)) return null;
  if (typeof model !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$/.test(model)) return null;
  return { provider: provider as AiSettings['provider'], apiKey, model };
}

/** Why the AI of a key does not answer. '' means that it does. The browsers show it. */
export type Trouble = '' | 'key' | 'model' | 'limit' | 'failed';

// Only the status counts below, because the message of a provider can repeat the key
const statusOf = (error: Error): unknown => ('statusCode' in error ? error.statusCode : undefined);

/** Whether the provider may have refused the picture, and would answer without it. */
export const mayBeThePicture = (error: Error): boolean => [400, 413, 415, 422].some((status) => status === statusOf(error));

/** Whether the provider may answer when the talk is shorter. Not without credit (402). */
export const mayBeTheLength = (error: Error): boolean => [413, 429].some((status) => status === statusOf(error));

export function troubleFrom(error: Error): Trouble {
  const status = statusOf(error);
  if (status === 401 || status === 403) return 'key';
  if (status === 404) return 'model';
  // Groq answers 413 when one question alone is over the limit of a minute
  if (status === 402 || status === 413 || status === 429) return 'limit';
  return 'failed';
}

type TextChunks = { [Symbol.asyncIterator](): { next(): Promise<IteratorResult<string>> } };

/** Holds the first usable key sent by someone who may provide one. */
export class KeyInbox {
  private readonly arrived: Promise<AiSettings | null>;
  private settle!: (settings: AiSettings | null) => void;

  constructor(private readonly mayProvide: (identity: string) => Promise<boolean>) {
    this.arrived = new Promise((resolve) => { this.settle = resolve; });
  }

  async receive(chunks: TextChunks, identity: string): Promise<void> {
    let text = '';
    for await (const chunk of chunks) {
      text += chunk;
      if (text.length > MAX_MESSAGE_CHARS) return;
    }
    const settings = (await this.mayProvide(identity)) ? readAiSettings(text) : null;
    if (settings) this.settle(settings);
  }

  close(): void {
    this.settle(null);
  }

  /** Resolves to null if the inbox closes, or no key arrives within `timeoutMs`. */
  wait(timeoutMs?: number): Promise<AiSettings | null> {
    if (timeoutMs !== undefined) {
      const timer = setTimeout(() => this.close(), timeoutMs);
      void this.arrived.then(() => clearTimeout(timer));
    }
    return this.arrived;
  }
}

type ClaudeMessage = ReturnType<anthropic.LLM['_buildAnthropicContext']>['messages'][number];
const blocksOf = ({ content }: ClaudeMessage) => (typeof content === 'string' ? [{ type: 'text' as const, text: content }] : content);

/**
 * LiveKit's own class leaves every picture out without a word. This one puts it right before the text of its message.
 * It also marks the talk up to the last answer: what the next request repeats costs only a small part of the price then.
 */
class Claude extends anthropic.LLM {
  protected override _buildAnthropicContext(chatCtx: llm.ChatContext) {
    const context = super._buildAnthropicContext(chatCtx);
    for (const item of chatCtx.items) {
      const picture = item.type === 'message' && item.content.find((part) => typeof part === 'object' && part.type === 'image_content');
      // "data:image/jpeg;base64,…"
      if (!picture || typeof picture.image !== 'string') continue;
      const [mediaType, data] = picture.image.slice('data:'.length).split(';base64,') as ['image/jpeg' | 'image/png', string];
      for (const message of context.messages) {
        const blocks = blocksOf(message);
        const at = blocks.findIndex((block) => block.type === 'text' && block.text === item.rawTextContent);
        if (at < 0) continue;
        message.content = [...blocks.slice(0, at), { type: 'image', source: { type: 'base64', media_type: mediaType, data } }, ...blocks.slice(at)];
        break;
      }
    }
    // The last message holds the work, and that is another one every time
    const repeated = context.messages.at(-2);
    if (repeated) {
      const blocks = blocksOf(repeated), last = blocks.at(-1);
      // Claude refuses a mark on an empty text
      if (last?.type === 'text' && last.text) repeated.content = [...blocks.slice(0, -1), { ...last, cache_control: { type: 'ephemeral' } }];
    }
    return context;
  }
}

/** Claude 5 and later think before they answer, and here every pause is heard. */
class QuickClaude extends Claude {
  override chat(options: Parameters<Claude['chat']>[0]) {
    return super.chat({ ...options, extraKwargs: { ...options.extraKwargs, output_config: { effort: 'low' } } });
  }
}

/** Only tests give another `baseURL`. */
export function createLlm({ provider, apiKey, model }: AiSettings, baseURL: string = BASE_URLS[provider]): llm.LLM {
  if (provider === 'anthropic') {
    const Model = /^claude-(opus|sonnet|haiku|fable)-5/.test(model) ? QuickClaude : Claude;
    return new Model({ apiKey, model, baseURL });
  }
  // Others may refuse this option.
  const thinksFirst = model.startsWith('openai/gpt-oss') || model.startsWith('gpt-6');
  return new openai.LLM({ apiKey, model, baseURL, ...(thinksFirst && { reasoningEffort: 'low' as const }) });
}
