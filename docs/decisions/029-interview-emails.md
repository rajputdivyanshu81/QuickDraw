# ADR 029: Emails About Interviews

## Status
Accepted. It replaces the last point of ADR 020, which said that we send no email.

## Context
An interviewer had to copy the invitation and send it from their own mail app. Nobody was reminded, and nobody was told when an interview was moved or cancelled. Our server on Render sleeps when nobody visits, so it cannot do anything at a certain time by itself.

## Decision
**Brevo sends the emails, through its HTTP API.** Its free plan allows 300 a day and needs no domain of our own, only a confirmed sender address. The server needs `BREVO_API_KEY` and `EMAIL_FROM`. Without them nothing about email is shown, and everything else works as before.

**The text and the address are never taken from a request.** An email goes to the address saved with the interview, in our own words. Only the title and the notes come from the interviewer. Links start with `SITE_URL`. The site and the server share the text (`packages/common/src/invitation.ts`), so what you copy is what we send.

**An account can send 20 emails a day, and invite again to the same interview after 10 minutes.** The count is in the database (`EmailUse`). In memory it would be lost each time Render sleeps, and many requests at once could get past it. Reminders are not counted.

**Reminders wait at Brevo, not with us.** Brevo keeps an email for up to 72 hours. When the start is that near, the server hands over both reminders, one day and one hour before, for the candidate and for the owner. All of them share a batch id (`Interview.reminderBatch`), so one request takes them back. This happens right after an invitation or a change. For interviews further ahead, a daily job on GitHub calls `POST /reminders/run`. A reminder less than 30 minutes away is left out.

**Only after an invitation that we emailed** (`Interview.invitedAt`) are there reminders and emails about changes. Otherwise booking alone would write to strangers without being counted.

**The database decides, and Brevo follows.** A run first claims the interview with one update, so two runs at once hand over one batch. When it has sent them it looks again, and takes the batch back if the plan changed in the meantime. A batch that Brevo still has to forget stays in `Interview.oldReminders` until Brevo has confirmed it.

**A change is saved first and told afterwards.** The candidate gets an email about a new time, a cancellation, or an interview that is on again. If that email fails, or the limit is reached, the page asks the interviewer to tell them.

**At the daily limit a move also ends the reminders.** Every change of time that we email is counted. Without this rule, someone at the limit could move an interview again and again and get new reminders each time. The invitation then has to be sent again.

**A new address stops the links that we emailed** (`RoomInvite.emailed`), because the old one may have been mistyped. So does removing the person who was booked. Links that were copied by hand keep working.

**We say "on its way", never "delivered".** Brevo's answer only means that it accepted the email.

**Reminders name no problem and hold no invite link.** The server keeps only a hash of a link, and a new one in each email would leave many open doors.

## Alternatives
- **Send the reminders ourselves when they are due.** Render's free server is asleep then. A job on GitHub every few minutes would keep it awake all day, and GitHub often starts jobs late.
- **SMTP.** Render's free plan blocks its ports.
- **Ask Brevo whether an email arrived.** This needs another public address on our server, and it collects data about candidates. The interviewer can ask them.
- **Let the interviewer change the text before we send it.** Then anyone could send any text to any address in our name. They can still copy the text, change it and send it themselves.

## Consequences
- The candidate's address, the title, the time and the notes go to Brevo.
- The dates in the emails are in the time zone of whoever sent the invitation (`Interview.timeZone`), with the zone written out. The server cannot know where the candidate is.
- The daily job needs `REMINDER_SECRET` on Render and on GitHub, and `BACKEND_URL` on GitHub. GitHub turns off such jobs in a public repository after 60 days without activity. Then interviews that were invited more than three days ahead get no reminders.
- If the server stops between claiming an interview and sending, that interview gets no reminders.
- An interview that started early is noticed when someone opens it, or by the daily job. A reminder can arrive before that.
- Taking the key away does not stop reminders that already wait at Brevo.
- The migration only adds. It must run before the backend is released, and the backend before the site.
