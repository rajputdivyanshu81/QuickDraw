---
title: Privacy
description: What QuickDraw saves, who can see it, and what is sent to outside services.
---

This page describes what the software does. It is not a legal document.

## What is saved on the QuickDraw server

| What | Who can see it in the app |
| --- | --- |
| Your name and email address, from your login | People in the same room see your name, but not your email address |
| Drawings, notes and code of a room | Everyone who can open the room |
| Chat messages | People who are in the room when a message is sent. The app does not show them again, but the server keeps them. |
| Interviews: title, time, email address of the candidate | The people in the interview. Only interviewers see the email address. |
| Private notes, scorecards and AI feedback | Interviewers. The candidate sees only scorecards and AI feedback that were shared. |
| Your own questions | You. Interviewers see a question when it is used in their interview. |

Ordinary rooms and practice rooms can be opened by everyone who is signed in and has the link or the number of the room. Interviews can be opened only by the people who were invited.

There is no button to delete a room or an account at the moment. To ask for this, use the [contacts on GitHub](https://github.com/rajputdivyanshu81/QuickDraw/blob/main/SUPPORT.md).

## What stays in your browser

- Your AI keys
- The theme, and your choices for calls and for the call view
- Drafts of private notes, scorecards and questions, until they are saved

## What goes to outside services

| Service | What it gets | When |
| --- | --- | --- |
| [Clerk](https://clerk.com) | Your login | Always, to sign you in |
| [Stream](https://getstream.io) | Video, sound, shared screens and your name. Recordings are stored there for 14 days. | In a video call |
| [Compiler Explorer](https://godbolt.org) or [Wandbox](https://wandbox.org) | Your Java or C++ code and its input, without your name | When you press Run or Submit |
| [jsDelivr](https://www.jsdelivr.com) | A request for the Python files, but not your code | When you first run Python |
| The AI provider you chose | Your key, and the text of your question or work | When you use an AI feature |
| [LiveKit](https://livekit.io) and [Deepgram](https://deepgram.com) | Your voice, and what the AI says. Your key also passes through LiveKit. | When you use AI voice |
| [Vercel](https://vercel.com) | Page views, without the parts of the address that can hold secrets | When you open a page of the app |

Google Calendar and your email program get the details of an interview only when you press the button for it.

## Recordings

Everyone in a call sees when it is recorded. Only hosts can record. See [Recordings](/docs/recordings) for who can watch them and how to delete them.

## Good habits

- Do not write passwords or keys on a board, in notes, in code or in the chat.
- Use an [interview](/docs/interviews) instead of an ordinary room when other people must not get in.
- Make a new room for each group. Everyone with the old link can still open the old one.
