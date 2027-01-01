import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { inflateSync } from 'node:zlib';
import { initializeLogger, llm, voice } from '@livekit/agents';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type AiSettings, createLlm, readAiSettings, troubleFrom } from './ai-key.js';
import { pictureOfNumber, seesPictures } from './sees-pictures.js';
import { WorkspaceInterviewer } from './workspace.js';

const good: AiSettings = { provider: 'anthropic', apiKey: 'sk-ant-users-own-key', model: 'claude-opus-5-6' };
const MODELS: [AiSettings['provider'], string][] = [
  ['anthropic', 'claude-opus-5-6'], ['anthropic', 'claude-sonnet-4-6'], ['openai', 'gpt-6.2-sol'], ['xai', 'grok-4.7'], ['groq', 'openai/gpt-oss-20b'],
];

// In place of the providers. It answers as they do: Claude thinks first, then speaks.
const claudeEvents = (text: string) => [
  { type: 'message_start', message: { id: 'm', usage: { input_tokens: 1, output_tokens: 1 } } },
  { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'private' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'abc' } },
  { type: 'content_block_stop', index: 0 },
  { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
  { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: text.slice(0, 2) } },
  { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: text.slice(2) } },
  { type: 'content_block_stop', index: 1 },
  { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 9 } },
  { type: 'message_stop' },
].map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
const otherEvents = (content: string) => [{ delta: { role: 'assistant', content }, finish_reason: null }, { delta: {}, finish_reason: 'stop' }]
  .map((choice) => `data: ${JSON.stringify({ id: 'm', object: 'chat.completion.chunk', created: 1, model: 'm', choices: [{ index: 0, ...choice }] })}\n\n`).join('') + 'data: [DONE]\n\n';

let server: Server, baseURL = '';
let status: number, answer: (body: any) => string | Promise<string>;
/** More messages in one request are over the limit of the key. Then it answers with this number. */
let mostMessages: number, overLimit: number;
const requests: { url?: string; key?: unknown; body: any }[] = [];
beforeAll(async () => {
  initializeLogger({ pretty: false, level: 'silent' });
  server = createServer(async (req, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    const body = JSON.parse(text);
    requests.push({ url: req.url, key: req.headers['x-api-key'], body });
    const code = body.messages.length > mostMessages ? overLimit : status;
    if (code !== 200) {
      res.writeHead(code, { 'content-type': 'application/json', 'x-should-retry': 'false' });
      return res.end(JSON.stringify({ error: { type: 'error', message: `Something is wrong with ${good.apiKey}` } }));
    }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.end((req.url === '/v1/messages' ? claudeEvents : otherEvents)(await answer(body)));
  }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });
beforeEach(() => {
  status = 200;
  mostMessages = Infinity;
  overLimit = 413;
  answer = () => 'Why is Car a class?';
  requests.length = 0;
});

/** LiveKit throws the error of a provider once more, where nobody can catch it. In a call its process ignores that. */
async function withFailures(run: () => Promise<void>) {
  const [vitest] = process.rawListeners('unhandledRejection') as [() => void], ignore = () => {};
  process.off('unhandledRejection', vitest).on('unhandledRejection', ignore);
  try {
    await run();
    await new Promise((resolve) => setTimeout(resolve, 20));
  } finally {
    process.off('unhandledRejection', ignore).on('unhandledRejection', vitest);
  }
}

it('Claude: speaks only its answer, and accepts a conversation the interviewer opened', async () => {
  const chatCtx = llm.ChatContext.empty();
  chatCtx.addMessage({ role: 'system', content: 'You interview.' });
  chatCtx.addMessage({ role: 'assistant', content: 'Welcome.' });
  chatCtx.addMessage({ role: 'user', content: 'Hi' });
  let said = '';
  for await (const chunk of createLlm(good, baseURL).chat({ chatCtx })) said += chunk.delta?.content ?? '';
  expect(said).toBe('Why is Car a class?');

  const { url, key, body } = requests[0]!;
  expect(url).toBe('/v1/messages');
  expect(key).toBe(good.apiKey);
  expect(body).toMatchObject({ model: good.model, output_config: { effort: 'low' }, stream: true });
  expect(body.system[0].text).toBe('You interview.');
  expect(body.messages[0].role).toBe('user');
  expect(body.messages.at(-1).role).toBe('user');
  for (const refused of ['temperature', 'thinking', 'tool_choice']) expect(body).not.toHaveProperty(refused);
});

it('Claude: marks the part of the talk that the next request repeats word for word, so that it finds it in its cache', async () => {
  let looks = 0;
  const agent = new WorkspaceInterviewer({ instructions: 'rules', llm: createLlm(good, baseURL) }, () => `the work ${++looks}`, () => 'data:image/jpeg;base64,/9j/');
  const session = new voice.AgentSession();
  await session.start({ agent });
  try {
    await session.say('Welcome').waitForPlayout();
    for (const userInput of ['One', 'Two', 'Three']) await session.run({ userInput }).wait();
  } finally {
    await session.close();
  }
  const talks = requests.map(({ body }) => {
    const marks: string[] = [];
    const messages = body.messages.map(({ role, content }: { role: string; content: string | any[] }) => ({
      role,
      content: (typeof content === 'string' ? [{ type: 'text', text: content }] : content).map(({ cache_control, ...block }) => {
        if (cache_control) marks.push(`${cache_control.type}: ${role} ${block.text}`);
        return block;
      }),
    }));
    return { marks, system: body.system, repeated: messages.slice(0, -1), last: messages.at(-1) };
  });
  expect(talks.map(({ marks }) => marks)).toEqual([['ephemeral: assistant Welcome'], ...Array(2).fill(['ephemeral: assistant Why is Car a class?'])]);
  for (const [i, { system, repeated, last }] of talks.entries()) {
    expect(last.content.map((block: { type: string }) => block.type)).toEqual(['image', 'text', 'text']);
    expect(last.content[1].text).toBe(`the work ${i + 1}`);
    const next = talks[i + 1];
    if (next) expect([next.system, next.repeated.slice(0, repeated.length)]).toEqual([system, repeated]);
  }
}, 20_000);

describe.each(MODELS)('%s %s', (provider, model) => {
  const isClaude = provider === 'anthropic';
  const PICTURE = 'data:image/jpeg;base64,/9j/dGhlIGJvYXJk/9k=';
  const image = isClaude
    ? { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: PICTURE.split(',')[1] } }
    : { type: 'image_url', image_url: { url: PICTURE, detail: 'auto' } };
  const text = (words: string) => ({ type: 'text', text: words });

  /** The AI greets, asks by itself, and answers. Returns the messages of both requests. */
  async function talk(picture?: string) {
    const agent = new WorkspaceInterviewer({ instructions: 'rules', llm: createLlm({ ...good, provider, model }, baseURL) }, () => 'the work', () => picture);
    const session = new voice.AgentSession();
    await session.start({ agent });
    try {
      await session.say('Welcome').waitForPlayout();
      await session.generateReply({ instructions: 'ask' }).waitForPlayout();
      await session.run({ userInput: 'Look' }).wait();
    } finally {
      await session.close();
    }
    expect(requests).toHaveLength(2);
    return requests.map(({ body }) => body.messages.filter((m: { role: string }) => m.role !== 'system'));
  }

  it('the picture really leaves, once, right before the words about the work', async () => {
    const [asked, answered] = await talk(PICTURE);
    expect(asked.at(-1)).toEqual({ role: 'user', content: [image, text('the work')] });
    // Claude wants one message from each side in turn
    if (isClaude) expect(answered.at(-1)).toEqual({ role: 'user', content: [image, text('the work'), text('Look')] });
    else expect(answered.slice(-2)).toEqual([{ role: 'user', content: [image, text('the work')] }, { role: 'user', content: 'Look' }]);
    expect(JSON.stringify(answered).split(PICTURE.split(',')[1]!)).toHaveLength(2);
  }, 20_000);

  it('without a picture it gets only words', async () => {
    expect(JSON.stringify(await talk())).not.toContain('image');
  }, 20_000);

  it('thinks only a little before it speaks, where it can be asked to', async () => {
    const chatCtx = llm.ChatContext.empty();
    chatCtx.addMessage({ role: 'user', content: 'Hi' });
    for await (const _ of createLlm({ ...good, provider, model }, baseURL).chat({ chatCtx }));
    const { output_config, reasoning_effort } = requests[0]!.body;
    expect({ output_config, reasoning_effort }).toEqual({
      output_config: model === 'claude-opus-5-6' ? { effort: 'low' } : undefined,
      reasoning_effort: /gpt/.test(model) ? 'low' : undefined,
    });
  });

  it('knows whether it can see: only when it reads the number in the picture', async () => {
    const sees = () => seesPictures(createLlm({ ...good, provider, model }, baseURL));
    let shown = '';
    answer = ({ messages: [{ content: [picture, words] }] }) => {
      expect(words.text).toContain('Which number');
      return `It is ${shown = readNumber(isClaude ? picture.source.data : picture.image_url.url.split(',')[1])}.`;
    };
    expect(await sees()).toBe(true);
    expect(shown).toMatch(/^[1-9]{4}$/);
    for (const wrong of ['no', '1234', '']) {
      answer = () => (wrong === '1234' ? String(Number(shown) + 1) : wrong);
      expect(await sees()).toBe(false);
    }
    await withFailures(async () => {
      for (status of [400, 404]) expect(await sees()).toBe(false);
    });
  });
});

/** One character for each dot of a PNG. */
function dotsIn(data: string): string[] {
  const png = Buffer.from(data, 'base64');
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
  const lines = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)));
  return Array.from({ length: height / 20 }, (_, y) =>
    Array.from({ length: width / 20 }, (_, x) => (lines[(y * 20 + 10) * (width + 1) + 1 + x * 20 + 10] === 0 ? '#' : '.')).join(''));
}
/** What a model does that can see. */
function readNumber(data: string): string {
  const digitAt = (dots: string[], i: number) => dots.map((row) => row.slice(2 + i * 7, 7 + i * 7)).join();
  const known = [...'0123456789'].map((digit) => digitAt(dotsIn(pictureOfNumber(digit).split(',')[1]!), 0));
  const dots = dotsIn(data);
  return Array.from({ length: (dots[0]!.length - 2) / 7 }, (_, i) => known.indexOf(digitAt(dots, i))).join('');
}

it('the picture of a number is large and clear', () => {
  const url = pictureOfNumber('4725');
  expect(url).toMatch(/^data:image\/png;base64,/);
  const png = Buffer.from(url.split(',')[1]!, 'base64');
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([600, 220]);
  expect(dotsIn(url.split(',')[1]!)).toEqual([
    '..............................',
    '..............................',
    '.....#...#####...###...#####..',
    '....##.......#..#...#..#......',
    '...#.#......#.......#..####...',
    '..#..#.....#.......#.......#..',
    '..#####...#.......#........#..',
    '.....#....#......#.....#...#..',
    '.....#....#.....#####...###...',
    '..............................',
    '..............................',
  ]);
});

it.each([
  [401, 'key'], [403, 'key'], [404, 'model'], [402, 'limit'], [413, 'limit'], [429, 'limit'], [400, 'failed'], [500, 'failed'],
])('a provider that answers with %i: the trouble is "%s"', async (code, trouble) => {
  status = code;
  const chatCtx = llm.ChatContext.empty();
  chatCtx.addMessage({ role: 'user', content: 'Hi' });
  await withFailures(async () => {
    for (const provider of ['anthropic', 'openai'] as const) {
      const model = createLlm({ ...good, provider }, baseURL), troubles: unknown[] = [];
      model.on('error', ({ error, recoverable }) => troubles.push([troubleFrom(error), recoverable]));
      for await (const _ of model.chat({ chatCtx, connOptions: { maxRetry: 0, retryIntervalMs: 0, timeoutMs: 5_000 } }));
      expect(troubles).toEqual([[trouble, false]]);
    }
  });
});

it.each(MODELS.flatMap((model) => [413, 429].map((code) => [...model, code] as const)))('%s %s: a talk that is too long for the key (%i) goes on with its newest part', async (provider, model, code) => {
  overLimit = code;
  const chatCtx = llm.ChatContext.empty();
  for (let i = 1; i <= 30; i++) {
    chatCtx.addMessage({ role: 'assistant', content: `Question ${i}.`, createdAt: 2 * i });
    chatCtx.addMessage({ role: 'user', content: `Reply ${i}.`, createdAt: 2 * i + 1 });
  }
  const agent = new WorkspaceInterviewer(
    { instructions: 'the rules', chatCtx, llm: createLlm({ ...good, provider, model }, baseURL) },
    (isBrief) => (isBrief ? 'work and less talk' : 'work and all of the talk'),
  );
  // LiveKit itself asks three times more after 429, which takes 4 seconds
  const session = new voice.AgentSession({ connOptions: { llmConnOptions: { maxRetry: 0 }, maxUnrecoverableErrors: 100 } }), changed: boolean[] = [];
  session.on(voice.AgentSessionEventTypes.Error, () => changed.push(agent.useLess()));
  await session.start({ agent });
  /** The requests for one question. */
  const ask = async (userInput: string) => {
    requests.length = 0;
    await session.generateReply({ userInput }).waitForPlayout();
    const sent = requests.map(({ body }) => JSON.stringify(body));
    for (const body of sent) for (const part of ['the rules', userInput]) expect(body).toContain(part);
    return sent;
  };
  /** The first reply that is still there. */
  const startOf = (body: string) => Number(/Reply (\d+)\./.exec(body)![1]);
  try {
    await withFailures(async () => {
      // Never answered: it does not ask forever, and then it was not the length, so nothing is forgotten
      mostMessages = 0;
      const refused = await ask('Hello?');
      expect(refused.map(startOf)).toEqual([1, 16, 23, 27]);
      expect(changed.splice(0)).toEqual([true, true, true, false]);
      mostMessages = Infinity;
      expect((await ask('Are you there?')).map(startOf)).toEqual([1]);

      mostMessages = 24;
      const first = await ask('Look here.');
      expect(first.map(startOf)).toEqual([1, 17, 25]);
      expect(first[0]).toContain('work and all of the talk');
      for (const body of first.slice(1)) expect(body).toContain('work and less talk');
      expect(session.history.items.at(-1)).toMatchObject({ role: 'assistant', content: ['Why is Car a class?'] });
      expect(changed).toEqual([true, true]);

      // From then on it is short at once. It starts with the same words, or the cache of the provider would not help.
      const [next, ...others] = await ask('And here.');
      expect([startOf(next!), others]).toEqual([25, []]);
      for (const part of ['Look here.', 'Why is Car a class?']) expect(next).toContain(part);
    });
  } finally {
    await session.close();
  }
}, 20_000);

it('listens again after an answer that was refused, empty or taken back, or it would never speak first again', async () => {
  const session = new voice.AgentSession(), errors = vi.fn();
  session.on(voice.AgentSessionEventTypes.Error, errors);
  await session.start({ agent: new WorkspaceInterviewer({ instructions: 'rules', llm: createLlm(good, baseURL) }, () => 'the work') });
  const ask = () => session.generateReply({ instructions: 'ask' });
  const listensAgain = () => vi.waitFor(() => expect(session.agentState).toBe('listening'));
  try {
    await withFailures(async () => {
      status = 400;
      await ask().waitForPlayout();
      await listensAgain();
      expect(errors).toHaveBeenCalledOnce();
    });
    status = 200;
    answer = () => '';
    await ask().waitForPlayout();
    await listensAgain();
    let release = (_: string) => {};
    answer = () => new Promise((resolve) => { release = resolve; });
    const offer = ask();
    await vi.waitFor(() => expect(session.agentState).toBe('thinking'));
    expect(offer.done()).toBe(false);
    await offer.interrupt().waitForPlayout();
    await listensAgain();
    release('Why?');
    expect(JSON.stringify(session.history.toJSON())).not.toContain('Why?');
  } finally {
    await session.close();
  }
}, 20_000);

it.each(MODELS)('%s %s: builds a model without any key from the server', (provider, model) => {
  const settings = readAiSettings(JSON.stringify({ ...good, provider, model }));
  expect(createLlm(settings!).model).toBe(model);
});

it('a message cannot choose where its key is sent', () => {
  expect(readAiSettings(JSON.stringify({ ...good, baseURL: 'https://evil.example' }))).toEqual(good);
});

it.each([
  ['text that is not JSON', 'hello'],
  ['an unknown provider', JSON.stringify({ ...good, provider: 'https://evil.example' })],
  ['a built-in property name', JSON.stringify({ ...good, provider: 'constructor' })],
  ['a key with a line break', JSON.stringify({ ...good, apiKey: 'abcdefgh\r\nX: 1' })],
  ['no model', JSON.stringify({ ...good, model: undefined })],
])('refuses %s', (_, text) => {
  expect(readAiSettings(text)).toBe(null);
});
