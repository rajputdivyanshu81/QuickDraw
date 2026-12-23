# ADR 016: People Bring Their Own AI Key

## Status
Accepted

## Context
The AI assistant, AI feedback and the voice interviewer all used one Groq key owned by the site. The site owner should not pay for everyone's AI, `/ai-chat` could be called without a login, and people want to choose their provider. Groq also retired the models the code named, which broke every AI feature at once.

## Decision
**Choosing a key**
- `/settings` lets a person add a key for Claude (Anthropic), OpenAI, Grok (xAI) or Groq, and pick a model. A key is saved only after one short real request proves that the key, model and credit work.
- Keys are kept in `localStorage`, separately for each account. They are not in our database, so a database leak cannot expose them.
- There is no fallback to a key of ours. Without a key the AI features ask for one, and everything else works as before.

**Using it**
- The browser sends the key in the request body to `http-backend`, which passes it on. It cannot go straight to the provider for feedback, because that request includes private answer notes.
- `ai-provider.ts` is the only place that calls a provider. Addresses are fixed there and redirects are refused, so a request cannot send a key elsewhere.
- Provider error text is never logged or returned, because OpenAI repeats the key in it. We write our own messages. A refused key is a 400: the browser reads 401 and 403 as an expired login.
- Only required options are sent, because people can pick any model and many refuse extras such as `temperature`.
- `/ai-chat` and `/ai/check` need a login and are limited for each person.

**Voice interviewer**
- The browser sends the key to the agent as a LiveKit text stream addressed only to it. It is not in the token or metadata, which everyone in the call can read.
- In a company interview the agent accepts a key only from the owner or an interviewer. A candidate is never asked for one, and theirs is ignored if sent.
- In solo rooms the agent leaves if no key arrives within 30 seconds.

## Consequences
- **Pros**: AI costs the site owner nothing for text. A retired model no longer needs a release, because people can type another model name.
- **Cons**: A key in `localStorage` can be read by any script that runs on the site, so preventing XSS matters more. Keys do not follow a person to another device.
- In a company interview, an interviewer with a key must join the voice call before the AI can speak.
- Speech recognition and the AI's voice (Deepgram) and the call itself (LiveKit) still use the site owner's accounts.
- In solo practice the answer notes are sent under the person's own key, so they could read them in their provider's logs.
