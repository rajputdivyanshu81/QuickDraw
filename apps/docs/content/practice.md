---
title: Practise alone
description: Solve DSA problems with your own code and tests, or work through a design round in stages.
---

There are two ways to practise. Both are under **Practice** in the menu.

- **DSA problems** are coding problems. Each one has its own page.
- **HLD and LLD** are design rounds. They guide you through the stages of an interview.

## DSA problems

Open [Practice](https://quick-draw-ai.vercel.app/problems). The page lists the 150 problems and shows how many you solved. You can search by name, and filter by topic, difficulty and progress.

1. Press **Start** beside a problem. The problem is at the left and the code at the right. On a small screen, choose **Problem**, **Code**, **Submissions** or **Scratchpad** at the top.
2. Choose a language: Java, Python, C++ or TypeScript. Each one keeps its own code.
3. Write your solution. The function or class to fill in is there already.
4. Press **Run** to try the test cases below the code. You can change them.
5. Press **Submit** to check all tests of the problem.

Your code saves by itself, and only you can open it. **Continue** in the list brings you back to it. More about running code is on the page [Write and run code](/docs/code).

- **Scratchpad** opens a small drawing board, for example for a tree or a graph.
- The arrows at the top go to the previous and the next problem.
- **Start again** deletes your code for the problem, in every language, and gives you fresh code. It asks first. Your drawing and your mark stay.

If you used a board for a problem before these pages existed, its code is copied to the page. The board stays in **My boards**.

### Solved and tried

A problem is **Solved** when **Submit** passes all tests, on its page or in an ordinary room. Later mistakes do not take the mark away. Any other result marks it as **Tried**. Only you see your marks. Nothing is marked in an interview room.

### Submissions

**Submissions**, beside the problem, keeps the answers that you handed in with **Submit**: the code, the language, the time and how many tests passed.

- The newest 20 answers of a problem are kept, and always your last accepted one.
- Press an answer to read its code. **Use this code** puts it back into the editor. It asks first, and replaces only your code in that language. Undo in the editor brings the old code back.
- An answer of more than 20,000 characters gets its mark, but is not kept.

### Streak and topics

- The page counts the **days in a row** on which you pressed **Submit**, right or wrong. A day ends at midnight where you are.
- **Your progress by topic** shows how many problems of each topic you solved. Click a topic to see only its problems.

### AI hints

Turn on **AI hints** at the top of a problem if you want help when you are stuck. This needs [your own AI key](/docs/ai).

- **Give me a hint** gives you one at once. You can also write back.
- A hint comes by itself when you do nothing for 3 minutes, and after every third **Run** or **Submit** in a row that fails. Then you hear "I added a hint. Check it." You can turn the sound off.
- Hints come in small steps: first a question, then the place in your code or the test that fails, then the idea. If you ask for the solution, it is explained in words. You do not get finished code.
- When you do not react to two hints, no more come by themselves until you go on.
- With each hint, the problem, your code and your last result go to your AI provider. QuickDraw does not save the hints.

There is no AI interviewer with voice for DSA problems.

### Timer

Press **Timer** at the top of a problem and choose 20, 30 or 45 minutes. You can pause or stop it. It goes on when you reload the page or open another problem. At the end you hear a sound and see a message. Your code stays as it is, and you can go on.

## Design rounds

1. Open **Practice**, then [HLD and LLD](https://quick-draw-ai.vercel.app/interviews/practice).
2. Choose **HLD** or **LLD**, and a question. You can also use one of [your own LLD questions](/docs/interviews/questions).
3. Choose the length: 45, 60 or 90 minutes, or no timer.
4. Press **Start practising**. The room opens.
5. Press **Start timer** in the room when you are ready. Without a timer the button is called **Start**.
6. If you want somebody to talk to, press **AI voice**. The [AI interviewer](/docs/ai#ai-interviewer-with-voice) sees your board, notes and code, and asks about them.

### Go through the stages

A round has five stages. Each has its own countdown. You can pause, add five minutes, or go to the next stage early.

| LLD | HLD | What to do | Minutes in a round of 45 / 60 / 90 |
| --- | --- | --- | --- |
| Clarify | Clarify | Ask about the scope and say what you assume | 5 / 5 / 5 |
| Classes | Outline | List the main parts and what each one does | 7 / 10 / 10 |
| Diagram | Architecture | Draw them and connect them | 11 / 15 / 20 |
| Code | Deep dive | Write the core code, or go into the hardest parts | 15 / 20 / 40 |
| Extend | Extend | Handle a new requirement | 7 / 10 / 15 |

The button **Practice tools** opens a panel with help for the current stage:

- **What a good candidate does now** is a short list for each stage.
- **I'm stuck** gives one small hint at a time. Built-in LLD questions have hints. HLD questions do not.
- **Reveal the next follow-up** gives you a new requirement, for LLD questions that have them. Use it in the last stage.
- **Get AI feedback** reads your diagram, code and notes. It is for LLD rounds and needs [your own AI key](/docs/ai).

### After the round

Press **Finish** in the last stage. You can still change your work after it.

1. **Score yourself** on seven points, from 1 (weak) to 4 (strong), and write a short summary. Do this first.
2. Then open the **Model answer**. Built-in LLD questions have one, with classes, relationships, useful patterns and common mistakes. HLD questions do not have a model answer.

Your rounds stay in the list **Your practice so far**. Open one to see your score or your work again. **Try again** makes a new empty room with the same question.

> [!NOTE]
> Only you can open the room of a design round, until you press **Share** in it and choose **Can edit** or **Can only look**. See [Share the room](/docs/getting-started#share-the-room). The others never see your hints, the model answer or your reviews. Rounds made before QuickDraw had secret links (December 2026) still open by their number, until you make a secret link. The page of a DSA problem is always private.
