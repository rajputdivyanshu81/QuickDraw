# ADR 021: Running Code

## Status
Accepted. It adds to the shared code editor (ADR 011), where code could only be written.

## Context
The DSA screen has the 150 problems of the NeetCode 150 list, but people had to go through the examples by hand to check an answer. They want to write only the function or class that is asked for, as on LeetCode, and to test it.

Code in a room is shared, so someone else in the room can write the code that you run. Wherever it runs, it must not reach your account or our secrets.

## Decision
**Python and TypeScript run in the browser of the person who presses the button.** Python uses Pyodide 0.29.5. TypeScript is turned into JavaScript with sucrase. The code runs in a worker inside a frame with an opaque origin and a strict content security policy, so it cannot use the login, storage or page of the person who runs it. One Python is kept for all runs of a person, because each new one takes memory that the browser gives back late. It is set back after each run. Stop and the time limit interrupt the program and keep this Python: the worker is too busy to receive messages, so it asks for a small file every 100 ms, and the frame takes that file away to stop it. Only a program that does not stop within 1.5 seconds gets a new Python.

**Java and C++ go to an outside compiler service through our server: Compiler Explorer, and Wandbox when the first does not answer.** They need a real compiler. `POST /code/run` on `http-backend` (`run-code.ts`) passes the program on.
- It asks for a login and allows 15 runs a minute for each person. All users share our server's address at the services, so at most 4 programs run there at once and 12 more wait.
- `packages/common/src/run.ts` limits the size of the code, the input and the output.
- The compilers are pinned: Java 21, and GCC 13.2 with C++20.
- We send the code, its input and the compiler settings. We never send who the person is or which room they are in, and we do not write the code to our logs.
- Compiler Explorer gets 28 seconds. After that, or when it refuses, the same program goes to Wandbox. We ask Compiler Explorer not to keep the code for its own error reports.
- `CODE_RUNNER_URL` changes the address of the service, and then only that one is used. The other service must accept the same requests as Wandbox. `off` turns Java and C++ off.

**Nothing runs on our own server**, because it holds the database address and the keys of other services.

**All test cases run in one program.** One run is one request, and the program is compiled once. It prints a line for each case that starts with a random mark, which separates the results from what the person's own code prints. After 8 seconds it stops by itself and reports the case that took too long.

**The person writes no main part.** From the signature of a problem, `lib/run/` makes the starter code in four languages and the code that calls it. A signature can be a function, a function that changes its input, a pair such as encode and decode, or a class with methods. Three problems with their own kind of node have hand-written code in `config/dsa-tests/nodes.ts`. **Run** uses the examples or the person's own test cases. **Submit** uses all tests.

**The tests are in `config/dsa-tests/` on the site**, in files of about 20 problems. They load when somebody runs code. Candidates can read them there, so the files must not hold solutions or hints. The texts in `config/dsa/` are our own, and only the choice of problems follows the list.

**Every expected value is checked with a solution in Python and one in TypeScript.** In Java and C++ the 15 problems with a solution are checked the same way, and for all others the starter code has to compile and run with the tests.

## Alternatives
- **Judge0 or Piston.** They need a server of our own, or are closed to the public now.
- **Docker on Render.** Not possible on the free plan.

## Consequences
- Neither service promises to be up. Wandbox alone was not enough: on a busy evening it needed 37 seconds for a tiny C++ program, and people only saw an error. Compiler Explorer needed 1 to 9 seconds for the same kind of program. When both do not answer, Java and C++ do not run, while Python and TypeScript still do.
- Compiler Explorer cuts what a program prints at 32 KB.
- Pyodide comes from jsDelivr, so Python needs that service to be reachable.
- A few problems have smaller limits than on LeetCode, so that every value fits in a 32-bit int and an answer stays short.
- The starter code is a shared file. When somebody chooses another problem and nobody wrote in the old starter, it is replaced for everyone.
- Results are shown only to the person who pressed the button. They are not saved and are not in the report.
- The tests check answers, not speed. A slow solution can pass.
- Only the open file runs, so a program cannot be split over several files.
