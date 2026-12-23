import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { initializeLogger, llm } from '@livekit/agents';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createLlm, QuickClaude, readAiSettings } from './ai-key.js';

const good = { provider: 'anthropic', apiKey: 'sk-ant-users-own-key', model: 'claude-opus-5-6' };

let server: Server;
const requests: { url?: string; key?: unknown; body: any }[] = [];
beforeAll(async () => {
  initializeLogger({ pretty: false, level: 'silent' });
  // Answers as Claude does: it thinks first, then speaks.
  const events = [
    { type: 'message_start', message: { id: 'm', usage: { input_tokens: 1, output_tokens: 1 } } },
    { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'private' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'abc' } },
    { type: 'content_block_stop', index: 0 },
    { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'Why is ' } },
    { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'Car a class?' } },
    { type: 'content_block_stop', index: 1 },
    { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 9 } },
    { type: 'message_stop' },
  ];
  server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push({ url: req.url, key: req.headers['x-api-key'], body: JSON.parse(body) });
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.end(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''));
  }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
});
afterAll(() => { server.close(); });

it('Claude: speaks only its answer, and accepts a conversation the interviewer opened', async () => {
  const claude = new QuickClaude({
    apiKey: good.apiKey, model: good.model, baseURL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
  });
  const chatCtx = llm.ChatContext.empty();
  chatCtx.addMessage({ role: 'system', content: 'You interview.' });
  chatCtx.addMessage({ role: 'assistant', content: 'Welcome.' });
  chatCtx.addMessage({ role: 'user', content: 'Hi' });
  let said = '';
  for await (const chunk of claude.chat({ chatCtx })) said += chunk.delta?.content ?? '';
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

it.each([
  ['anthropic', 'claude-opus-5-6'], ['openai', 'gpt-6.2-sol'], ['xai', 'grok-4.7'], ['groq', 'openai/gpt-oss-20b'],
])('%s: builds a model without any key from the server', (provider, model) => {
  const settings = readAiSettings(JSON.stringify({ ...good, provider, model }));
  expect(createLlm(settings!).model).toBe(model);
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
