# ADR 021: Running Code

## Status
Accepted. It adds to the shared code editor (ADR 011), where code could only be written.

## Context
The DSA screen has 12 problems, but people had to go through the examples by hand to check an answer. They need to run a file with some input, and to test it against the problem.

Code in a room is shared, so someone else in the room can write the code that you run. Wherever it runs, it must not reach your account or our secrets.

## Decision
**Python and TypeScript run in the browser of the person who presses the button.** Python uses Pyodide 0.29.5. TypeScript is turned into JavaScript with sucrase. The code runs in a worker inside a frame with an opaque origin and a strict content security policy, so it cannot use the login, storage or page of the person who runs it.

**Java and C++ go to an outside compiler service, Wandbox, through our server.** They need a real compiler. `POST /code/run` on `http-backend` (`run-code.ts`) passes the program on.
- It asks for a login and allows 15 runs a minute for each person. All users share our server's address at Wandbox, so at most 4 programs run there at once and 12 more wait.
- `packages/common/src/run.ts` limits the size of the code, the input and the output.
- The compilers are pinned: Java 21, and GCC 13.2 with C++20.
- We send the code, its input and the compiler settings. We never send who the person is or which room they are in, and we do not write the code to our logs.
- `CODE_RUNNER_URL` changes the address of the service. The other service must accept the same requests as Wandbox. `off` turns Java and C++ off.

**Nothing runs on our own server**, because it holds the database address and the keys of other services.

**All test cases run in one program.** One run is one request, and the program is compiled once. It prints a line for each case that starts with a random mark, which separates the results from what the person's own code prints. After 8 seconds it stops by itself and reports the case that took too long.

**The tests are in `config/dsa-tests.ts` on the site.** Candidates can read them there, so the file must not hold solutions or hints.

## Alternatives
- **Judge0 or Piston.** They need a server of our own, or are closed to the public now.
- **Docker on Render.** Not possible on the free plan.

## Consequences
- Wandbox makes no promise to be up. It can be slow: we saw 4 to 17 seconds for a run, and about 33 seconds before it stopped an endless loop. When it does not answer, Java and C++ do not run, while Python and TypeScript still do.
- Pyodide comes from jsDelivr, so Python needs that service to be reachable.
- Results are shown only to the person who pressed the button. They are not saved and are not in the report.
- The tests check answers, not speed. A slow solution can pass.
- Only the open file runs, so a program cannot be split over several files.
