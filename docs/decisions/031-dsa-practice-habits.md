# ADR 031: Submissions, Streak and Timer for DSA Practice

## Status
Accepted. It replaces the alternative "Save every Submit" that ADR 027 turned down.

## Context
People who practise asked for three things: to see their earlier answers, to see which topics are weak and whether they practise regularly, and to work against a clock as in an interview.

## Decision
**Submit keeps the answer** in `DsaSubmission`: the code, the language and how many tests passed. It travels with the result in `PUT /dsa/progress/:problemId`, and the mark, the answer and the day are saved together or not at all. The browser makes the id, so an answer that is sent again after a lost connection is kept once. The site tries once more by itself.

**Only the newest 20 answers of a problem are kept, and always the last accepted one.** A person has at most 1,000 in all, and an answer has at most 20,000 characters. The database is small. A longer answer still gets its mark. The list does not carry the code; it is loaded when someone opens an answer.

**The same rule for rooms as for progress.** An answer handed in on an ordinary board is kept too, for the person who pressed Submit. Nothing is kept in an interview. Every request looks only at the answers of the person who asks.

**"Use this code" replaces only the code in the language of that answer**, because the practice page has one file for each language. It asks first, and undo in the editor brings the old code back. An answer that would make the code too long to save is refused.

**The list is beside the problem and the timer is in the top bar** of the practice page (ADR 030). On a small screen the list is one of the parts, and the timer and the way back are only icons.

**A day counts when someone pressed Submit at least once, right or wrong.** Practising is what counts, not succeeding. The browser sends its own date, so a day ends at the person's midnight and a later journey does not change old days. The server accepts only dates that are today somewhere on earth. Days have a table of their own (`DsaDay`), because answers are deleted and a streak must not shrink with them. Until midnight the page still counts the streak up to yesterday. There are no messages, colours or emails about a streak that ended.

**A graph shows the last 12 months**, with one square for each day, in weeks from Sunday to Saturday. A square is filled or empty, without shades, because `DsaDay` says only that someone practised and not how much. It uses the dates that `GET /dsa/progress` already sends. On a phone it scrolls by itself, with the newest days in view.

**Topic progress is a list of buttons** on `/problems`. Each one filters the problems below. On a phone the list starts closed.

**The timer is a moment, not a countdown.** The browser keeps the time at which it ends, so a reload, a hidden tab or a sleeping computer cannot make it wrong. It is off until someone starts it. All windows of a browser share it. At the end there is a sound and a message, and the code is left alone. Screen readers hear it at 5 minutes, at 1 minute and at the end. The room keeps its own timer, which has other lengths and is not kept.

## Alternatives
- **Work out the days from the answers.** Deleted answers would shorten a streak, and the server would have to know the time zone.
- **Hand in the work when the time is up.** An interviewer lets people finish a sentence. Practice should not take code away.
- **Keep the timer on the server.** It is useful on one computer only, and would cost a request for each change.

## Consequences
- Someone can fake a day or an answer by calling the server. Both are only for themselves and must not be shown to interviewers as proof.
- People who solved problems before this change have no answers and no days for them. Both start with their next Submit.
- The migration only adds two tables. It must run before the backend is released, and the backend before the site.
