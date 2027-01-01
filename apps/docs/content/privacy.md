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
| Names of your boards, and when you last opened them | You |
| DSA problems: what you tried and solved, your code, your last answers, and the days on which you pressed **Submit** | You |
| Chat messages | People who are in the room when a message is sent. The app does not show them again, but the server keeps them. |
| Interviews: title, time, email address of the candidate | The people in the interview. Only interviewers see the email address. |
| Calls with the AI interviewer: when and how long, but not what was said | You, in the copy of your data. They are deleted after the end of the month. |
| Emails from QuickDraw: when an invitation was sent, your time zone, and how many emails you sent that day | Interviewers see when it was sent. The daily counts are deleted later. |
| Private notes, scorecards and AI feedback | Interviewers. The candidate sees only scorecards and AI feedback that were shared. |
| Your own questions | You, and your team if you share one with it. Interviewers see a question when it is used in their interview. |
| Teams: its name, its people and their roles | The people in the team |
| Email addresses that were invited to a team | The admins of the team, until that person joins or the link runs out |
| Candidates of a team: name, email address, position, notes, status and who set it | The people in the team, but not the candidate. Scores only as described in [Teams](/docs/interviews/teams#who-can-do-what). |

Ordinary rooms can be opened by you and by people who joined with your secret link. Older boards without a secret link can be opened by everyone who is signed in and knows the number. The rooms of new design rounds can be opened only by you, until you share them. The owner of a board sees the names of the people on it. Interviews can be opened only by the people who were invited. Your code for a DSA problem on its practice page can be opened only by you.

Pictures on a board are saved with the drawing. A copy of QuickDraw can also keep them in a store at Cloudflare. That store is private: a picture is given only to people who can open its room, with an address that stops working after two minutes. When you download your data, those addresses work for one hour.

Where the others point on the board is sent to the people in the room and not saved.

## Delete your data

- **A board:** press **Delete** in [My boards](/docs/getting-started#find-a-room-again). This deletes its drawing, pictures, notes, code, chat and call recordings. If you only erase a picture from a board, its file can stay in the store until the board is deleted.
- **Code for a DSA problem:** **Start again** deletes your code in the editor. Your marks, answers and days stay. For each problem the newest 20 answers are kept, and always the last accepted one.

- **A candidate of your team:** an admin presses **Delete this candidate** on their page. This deletes the notes and the decision. The interviews stay.
- **Your account:** open [Settings](https://quick-draw-ai.vercel.app/settings) and press **Delete my account**. You see what will be deleted, and have to type a word. You cannot undo it.

There is no button to delete one single interview at the moment. To ask for this, use the [contacts on GitHub](https://github.com/rajputdivyanshu81/QuickDraw/blob/main/SUPPORT.md).

### What happens when you delete your account

| What | What happens |
| --- | --- |
| Your boards, practice, code, answers, own questions and chat messages | Deleted |
| Your teams | You leave them. Rounds, scores and questions that you shared stay with the team, and an admin takes them over. If the only other person is the candidate of a round, that round is deleted with your account. A team where you are alone is deleted. |
| Pages about you as a candidate of a team | The rounds, the notes and the decision stay. Your name, its parts and your email address are removed, in the notes too. |
| Interviews you made without a team | Deleted for everyone, with their recordings. Those still to come are cancelled first. Candidates who got an invitation by email from QuickDraw get an email. At the end you see the addresses of those who did not. |
| Interviews where you were the candidate | The interviewer keeps the scores and the work. Your name, your email address and the recordings are removed. |
| Interviews of others that you helped to run | Your scorecards stay without your name. Your private notes are deleted. |
| Drawings on boards of others | They stay, without your name |
| Old payments, from when QuickDraw had them | Amount, date and number stay, without your name |
| Your login at Clerk | Deleted last. If something fails before, you can sign in and try again. |

We do not search what other people wrote. If someone typed your name on a board or into a scorecard, it stays there. Emails that were sent already stay with the people who got them.

## Get a copy of your data

Open [Settings](https://quick-draw-ai.vercel.app/settings) and press **Download my data**. You get one page (HTML) that opens in any browser, also without the internet. It has your boards as pictures, and your notes, code, practice, questions, interviews and messages. To keep it as a PDF, print it and choose **Save as PDF**. It does not have call recordings, which you can download on their own page, or anything that an interviewer did not share with you.

## What stays in your browser

- Your AI keys
- The theme, your choices for calls and for the call view, and whether you hide pointers
- The timer for DSA problems, your last language there, and whether AI hints and their sound are on
- Drafts of private notes, scorecards and questions, until they are saved

## What goes to outside services

| Service | What it gets | When |
| --- | --- | --- |
| [Clerk](https://clerk.com) | Your login | Always, to sign you in |
| [Stream](https://getstream.io) | Video, sound, shared screens and your name. Recordings are stored there for 14 days. | In a video call |
| [Brevo](https://www.brevo.com) | The email address of the candidate, the title, the time, your notes for the candidate and the invite link. For reminders also your own email address. Reminders wait there for up to three days. | When you send an invitation from QuickDraw, and for the reminders and changes after it |
| Brevo, for a team | The email address of the person, the name of the team, your name and the invite link | When you invite someone to a team by email |
| [Compiler Explorer](https://godbolt.org) or [Wandbox](https://wandbox.org) | Your Java or C++ code and its input, without your name | When you press Run or Submit |
| [jsDelivr](https://www.jsdelivr.com) | A request for the Python files, but not your code | When you first run Python |
| The AI provider you chose | Your key, and the text of your question or work. The assistant also sends the diagrams and joined arrows on the board. | When you use an AI feature |
| The same, with **AI hints** | The problem, your code, your last result and the hints so far | With each hint, also when it comes by itself. Only after you turn the hints on. |
| The same, with **AI voice** | What you say, the board, your notes, your code and the problem. If the model reads pictures, also a picture of the board. In an interview this is the candidate's work, and the provider is the one that the interviewer chose. | While you talk with the AI interviewer |
| [LiveKit](https://livekit.io) and [Deepgram](https://deepgram.com) | Your voice, and what the AI says. Your key and your work, as text and as a picture, also pass through LiveKit. | When you use AI voice |
| [Cloudflare](https://www.cloudflare.com) | The pictures you add to a board (PNG, JPEG, WebP and GIF), without your name | When you add or open a picture, if this copy of QuickDraw has a store for pictures |
| [Vercel](https://vercel.com) | Page views, without the parts of the address that can hold secrets | When you open a page of the app |

A copy of QuickDraw can use Amazon SES in place of Brevo. SES gets the same, but keeps no reminders. Then QuickDraw remembers for a year which addresses do not exist or complained. It keeps a hash and not the address itself.

If this copy of QuickDraw has no email service, nothing goes to Brevo. Emails never name the problem.

Google Calendar and your email program get the details of an interview only when you press the button for it.

## Recordings

Everyone in a call sees when it is recorded. Only hosts can record. See [Recordings](/docs/recordings) for who can watch them and how to delete them.

## Good habits

- Do not write passwords or keys on a board, in notes, in code or in the chat.
- Use an [interview](/docs/interviews) instead of an ordinary room when other people must not get in.
- Make a new room for each group. Everyone with the old link can still open the old one.
