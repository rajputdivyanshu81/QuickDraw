---
title: Score and report
description: Fill in a scorecard, share feedback with the candidate, and save a report as PDF.
---

## Fill in the scorecard

The scorecard is in **Interviewer tools**. Give 1 to 4 for each of the seven items, write a summary, and press **Save scorecard**.

| Item | What it looks at |
| --- | --- |
| Requirements | Asked about scope and stated their assumptions |
| Class design | Each class has one clear job |
| Relationships | Links between classes are correct and needed |
| SOLID and patterns | Patterns are used where they help |
| Code quality | Readable, correct and matches the diagram |
| Extensibility | Took a new requirement without a rewrite |
| Communication | Explained choices and listened |

| Score | Meaning |
| --- | --- |
| 1 Weak | Missing or mostly wrong, even with help |
| 2 Developing | Partly there, or needed several hints |
| 3 Good | Works, with small gaps |
| 4 Strong | Clear and complete with little help |

> [!NOTE]
> The items were written for low-level design. In an HLD interview, score the closest match.

## More than one interviewer

Each interviewer fills in their own scorecard. You see the scorecards and notes of the others after you have saved yours, so that each opinion stays independent. The owner of the interview sees all of them at any time. In a round of a [team](/docs/interviews/teams), an interviewer who took over the round from someone who left still scores first.

## Get AI feedback

In an LLD interview you can press **Get AI feedback**. The AI reads the diagram, the code and the shared notes, and scores what it finds with quotes from the work. It needs [your own AI key](/docs/ai). It can be wrong, so check it.

The candidate sees AI feedback only if you share it.

## Share feedback with the candidate

Nothing is shared by itself. On the page of the interview, press **Share with candidate** below a scorecard. The candidate can then read the scores and the summary. Interviewers can share their own scorecard and AI feedback. The owner can share all of them.

If you change a scorecard later, it is no longer shared. Share it again when it is ready.

Private notes can never be shared with the candidate.

## Save a report

Open the page of the interview and press **Print or save as PDF**. The report has the scorecards, the private notes, the diagram, the code and the shared notes.

> [!WARNING]
> The report includes your private notes and scores. Do not send it to the candidate.
