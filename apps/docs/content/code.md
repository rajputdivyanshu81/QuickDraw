---
title: Write and run code
description: Use the shared code editor, run your program, and check a solution against all tests.
---

The LLD and DSA screens of a room have a code editor. Everyone in the room types in the same files, and you see the cursors of the others.

## The editor

- Languages: **Java**, **Python**, **C++**, **TypeScript** and **Pseudocode**.
- A room can have up to 20 files with 100,000 characters in total.
- Double-click the name of a file to rename it.
- You can copy all code, download the open file, or delete a file.
- The words in the corner say how saving goes. **Connected** means that your changes reach the server. With **Offline** or **Not saving**, copy your code before you close the tab.

## Solve a DSA problem

You can run code on the **DSA** screen of a room, and on the [practice page](/docs/practice#dsa-problems) of a problem. In an interview, the candidate gets this screen when the interviewer shows a DSA problem. Code cannot be run on the LLD screen. These are the steps in a room, for example with a friend:

1. Open a room, press **DSA** and choose one of the 150 problems.
2. Open **Code** and press **Starter code**. This adds a file with the function or class to write.
3. Write your solution. Do not add a main program. That part is ours.
4. Press **Run**, or <kbd>Ctrl</kbd> + <kbd>Enter</kbd>. This tries the test cases in **Test cases and result**. They start with the examples of the problem. You can change them and add your own, one in each line, up to 10.
5. Press **Submit** to check all tests of the problem. The answer is **Accepted** or **Not accepted**, with the tests that failed.

Only the open file runs, and only you see the result. **Stop** ends a run.

A problem that passes all tests is marked as solved in your list of [DSA problems](/docs/practice#dsa-problems), and your answer is kept there. If you read "This result could not be saved to your problems", press **Submit** again. Nothing is saved in an interview room.

> [!NOTE]
> The tests check whether your answers are right. They do not measure how fast your solution is.

## Run your own program

Choose **Our own problem** on the DSA screen. **Run** then runs the open file as a normal program. Under **Input and result** you can type the text that the program reads, up to 10,000 characters.

## Where your code runs

| Language | Where it runs | Longest run |
| --- | --- | --- |
| Python | In your browser | 10 seconds |
| TypeScript | In your browser | 10 seconds |
| Java 21 | At an outside service | About 20 seconds |
| C++20 | At an outside service | About 20 seconds |

- **Python** loads the first time you use it. This download is about 5 MB and can take some seconds.
- **TypeScript** files cannot import other files or packages.
- **Java and C++** are sent to [Compiler Explorer](https://godbolt.org). If it does not answer, they are sent to [Wandbox](https://wandbox.org). The code and its input leave QuickDraw for this, so do not put secrets in them.
- **Pseudocode** cannot run.

### Limits

- Java and C++: 15 runs in a minute and 2 at the same time for each person. If many people run code at once, you may have to wait up to 20 seconds, or try again.
- Output: the first 50,000 characters are shown.

## If something goes wrong

| Message | What it means |
| --- | --- |
| Did not compile | The compiler found a mistake. Its message is below. |
| Stopped with an error | The program started, then failed. |
| Stopped: it took too long or used too much memory | Look for a loop that never ends. |
| Stopped: it printed too much | Print less, for example not in every step of a loop. |
| This file has no ... | The tests call a function or class that is not in your file. **Starter code** gives you a file that has it. On the practice page, **Start again** does this, but it deletes your code first. |
