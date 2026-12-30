---
title: AI with your own key
description: Add a key from an AI provider, see what the AI features do, and know where your key is stored.
---

All AI features are optional. They work only with a key that you bring from an AI provider. QuickDraw has no key of its own, and nothing else in the app needs AI.

## Add your key

1. Get a key from [Anthropic](https://platform.claude.com/settings/keys) (Claude), [OpenAI](https://platform.openai.com/api-keys), [xAI](https://console.x.ai) (Grok) or [Groq](https://console.groq.com/keys).
2. Open [Settings](https://quick-draw-ai.vercel.app/settings) in QuickDraw. **AI settings** are at the top.
3. Choose the provider, paste the key and choose a model. **Another model** lets you type a name that is not in the list.
4. Press **Check and save**. This sends one very short message to see if the key works.

The provider bills you for what you use.

## Where your key is stored

- The key is stored **only in this browser**, for your account. It is not saved on the QuickDraw server.
- When you use an AI feature, the key goes through the QuickDraw server to the provider that you chose. The server does not save it or write it in its logs.
- With AI voice, the key goes through the voice service LiveKit to the QuickDraw program that talks with you, and from there to the provider.
- Everyone who uses the same browser profile could use your key. On a shared computer, press **Remove this key** when you finish.
- On another computer you have to add the key again.

## Assistant

Press the button for the assistant above the board. You can ask about a design, a tradeoff or how to use the board.

It can read the class diagrams, the sequence diagrams and the [arrows that join two shapes](/docs/board#arrows). They are sent to your AI provider as text with each question, up to 12,000 characters. It cannot see loose arrows, pictures or freehand drawings, so describe those in words.

A candidate in an interview has no assistant, also when the AI interviewer is on.

## Feedback on a design

In an LLD practice round or interview, **Get AI feedback** reads your diagrams, joined arrows, code and notes and scores them with quotes from your work. The AI also gets the model answer of the question to compare with. Long work is cut, and then the AI reads only the first part. In an interview, only interviewers can ask for this.

## AI interviewer with voice

Press **AI voice** in the bar of a room to talk with an AI interviewer. It speaks and listens, and it sees your work: the board, your notes, your code, the problem and the stage. So it can ask why you put a cache there, or what happens when a part fails.

- If you say one thing and your board shows another, it asks which one you mean.
- It also speaks first. When you drew something and were quiet for 8 seconds, it asks one question about it. After 2 quiet minutes it offers help. It does not do this while you draw, type or talk.
- It helps in small steps and does not give you the answer.
- It reads shapes, words and arrows as text. Handwriting, freehand drawings and pictures it can see only if your model reads pictures. The panel says so.
- It is for design, so it is not on the DSA screen. On the practice page of a DSA problem there are [hints in writing](/docs/practice#ai-hints).

### In an interview

In an interview with a person, the AI is **off** until an interviewer turns it on. The page [Run an interview](/docs/interviews/run#let-an-ai-ask-the-questions) shows how.

- Only interviewers can turn it on, pause it or turn it off. The candidate joins with one click, and can mute the microphone or leave.
- It hears only the candidate, and sees only the work of the candidate.
- It asks about the problem that the interviewer chose or shows. This can also be a DSA problem.
- It uses the key of the interviewer. A candidate's key is never used.
- It is separate from the video call. A recording of the call does not have its voice.

### How long you can talk

As long as you want. There is no limit for a person, a day, a round or an interview.

- In an interview the AI stays until an interviewer turns it off or presses **Finish**, also when the interview takes longer than planned.
- If you do and say nothing for 5 minutes in practice, the app asks if you are still there. Move the mouse, and it stays. Without an answer, the call ends a minute later.
- Every call ends after 4 hours, because somebody may have forgotten it. The AI says so 2 minutes before. You can start it again at once, but then it does not remember what you said.
- Each answer needs the whole talk, so the longer you talk, the more an answer costs at your AI provider. If it is too much for the limit of your key, the AI gets only the newest part and forgets the beginning. Free keys often have a small limit. For a long interview, use a key with credit.

The voice service gives QuickDraw a number of minutes for each month, and [all people share them](/docs/limits#ai). When they are used up, nobody can start a new call, and the app says when new ones come. QuickDraw does not end a call that runs, and you can come back into it after a reload. The last quarter of the minutes is only for interviews.

> [!NOTE]
> AI answers can be wrong. Check them before you use them.

## If a key does not work

| Message or sign | What to do |
| --- | --- |
| ... did not accept your API key | Copy it again from the page of the provider. Check that it was not deleted there. |
| ... could not use this model | Choose another model. |
| Your key is not allowed to use this model | Choose another model, or change the rights of the key at the provider. |
| Your account has no credit left, or has reached its limit | Add credit at your provider, or wait and try again. |
| ... did not answer | The provider has a problem, or the answer took too long. Try again. |
| AI voice ends after half a minute | It did not get a key. Add one in AI settings and start again. |
| The AI interviewer has a problem with the key, in an interview | Correct the key in AI settings. Then turn the AI interviewer off and on again. |
| The AI interviewer did not come | The program behind it was asleep or had a problem. Start it again in half a minute. |
| The voice service did not let you in | Your network may block it, or the service has a problem. Try again in a minute, or in another network. If nobody gets in, the minutes of this month may be used up. |
