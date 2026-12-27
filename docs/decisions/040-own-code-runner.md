# ADR 040: Our Own Runner for Java and C++

## Status
Accepted. It is used only when `CODE_RUNNER_URL` and `CODE_RUNNER_SECRET` are set. Without them ADR 021 stays as it is. Not tried on AWS yet, see the end.

## Context
Java and C++ go to two free public services (ADR 021). They see the code of candidates, nobody promises that they are up, and all our users share four places there.

Our own service runs code of strangers. We have to assume that somebody tries to read our keys, reach our network, see the code of others, or use up the machine.

## Decision
**Every program gets its own small virtual machine, which is thrown away afterwards: AWS Lambda MicroVMs.** They came out in June 2026 and are in Mumbai (`ap-south-1`) since August. A machine starts from a picture of its memory in which the compilers are already loaded. Nothing is left for the next program, because the next one has another machine.

**There are two parts in `apps/code-runner`.**
- The **runner** is a container that compiles and runs one program at a time. In a MicroVM it refuses everybody after its first program.
- The **dispatcher** is a small Lambda function with an address of its own. It checks the secret, starts a machine, sends the program there, and ends the machine. It never runs any of the code.

Both speak the language of Wandbox. So `run-code.ts` only learned to send a secret, and does not know which of the two it talks to. The same container is meant to run in Docker as well (see the end for what was tried).

**The machine has nothing to steal.** It gets no role, so there are no AWS keys in it. It never sees the secret. It writes no logs. By default a MicroVM can reach the internet, so the dispatcher does not start one without a connector to a closed network. After a minute AWS ends it in any case.

**Inside the machine there is a second wall.** Bubblewrap starts the compiler and then the program, each as a user who owns nothing.
- They have their own list of processes and a network with nobody on it. When the first process ends, the kernel ends all others.
- They can read the compilers and their own folder, and write to a `/tmp` of 64 MB in memory. There is no `/etc`, and the runner itself cannot be seen.
- They have no rights of root and cannot get any. A list of kernel calls is refused: those that make namespaces, mount, trace other processes, or make memory that belongs to nobody.
- The compiler is behind the same wall, because `#include` and `.incbin` can read files, and a short template can use up the memory.

**The limits:**

| | Compiling | Running |
|---|---|---|
| Time | 15 s | 20 s, as at Compiler Explorer |
| Memory, all processes together | 1.5 GB | 1 GB, and 512 MB for the heap of Java |
| Processes and threads | 128 | 256 |
| One file | 64 MB | 16 MB |
| Output, and again errors | 128 KB | 128 KB |

The tests of a problem end themselves after 8 seconds, so they never meet these.

**The versions are the promised ones:** GCC 13.2 with C++20 and `-O2`, and Java 21. A request for another one is refused, and options in the request are ignored.

**An interview does not wait behind practice.** With our own service 20 programs run at once on each copy of the API, instead of 4. When these are taken, the API looks in the database if the person is in a company interview that is going on. Then 10 more places are open, and they go to the front of the line. The browser is not asked, because it could say anything.

**When our service does not answer, the code does not go to the public ones.** People see that Java and C++ do not answer now. Python and TypeScript still run in the browser.

## Alternatives
- **A Lambda function with a container.** Each environment is a virtual machine too, but AWS uses it again for the next request. `/tmp` stays, also after a crash, and processes left behind go on with the next request. Everything runs as one user without rights, so the program is as strong as our own code there: it can read the keys of the role in the environment, and ask the Runtime API for the next request, which is the code of somebody else.
- **The same with tenant isolation, and a new tenant for each program.** The second best. No environment is used twice. But every run is a cold start, because provisioned concurrency and SnapStart are not possible with it. There is still no second user and always a role. Used environments also stay for a while and count: 2,500 for each 1,000 programs at once that the account may run, and a new account may run few.
- **A Fargate task for each program.** Well separated, but it takes far too long until a task runs.
- **A pod with gVisor or nsjail.** Works on EKS without new services, but we would keep nodes for it all day and look after the wall ourselves. nsjail alone shares the kernel with all others. This is the way out if MicroVMs do not work for us: the container would stay the same, with gVisor and a new pod for each program. First it has to be tried if bubblewrap works inside of gVisor.
- **Judge0 or Piston.** They need rights on the machine as well, and are far bigger than the few hundred lines here.

## Running it
On your own computer, for your own code. A container shares the kernel with the machine, so this is not enough for strangers:

```
docker build -t quickdraw-code-runner apps/code-runner
docker run --rm -p 8080:8080 -e CODE_RUNNER_SECRET=choose-one -m 2g --memory-swap 2g --pids-limit 1024 --read-only --tmpfs /tmp:exec,size=512m \
  --cap-drop ALL --cap-add SYS_ADMIN --cap-add SETUID --cap-add SETGID --cap-add SETPCAP --cap-add CHOWN --cap-add DAC_OVERRIDE \
  --security-opt seccomp=unconfined --security-opt apparmor=unconfined quickdraw-code-runner
```

It builds its walls itself, and Docker forbids that by default. It does not start when they do not stand. The image brings its own first process, so `--init` is not needed. Then set `CODE_RUNNER_URL=http://localhost:8080/run` and the same secret for the API, or try the attacks:

```
ATTACK_URL=http://localhost:8080/run CODE_RUNNER_SECRET=choose-one pnpm --filter code-runner test attacks
```

For AWS, `pnpm --filter code-runner pack:dispatcher` makes the folder of the Lambda function, and `infra/terraform/code-runner` everything else. The function needs `RUNNER_IMAGE_ARN`, `CLOSED_CONNECTOR_ARN` and `CODE_RUNNER_SECRET`. A small wrapper, `with-secret.mjs`, fetches the secret from Secrets Manager when the function starts, so it is not in its settings. The function may also pass on any network connector of the account (`lambda:PassNetworkConnector`): AWS asks for this right to start a machine, and it cannot be narrowed to one. The MicroVM image needs `HOOK_PORT=9000`, the hooks `ready` and `validate` on that port, and `additionalOsCapabilities: ["ALL"]`, which are rights inside of the machine only.

## Consequences
- **What was tried.** All attacks in `test/attacks.test.ts` were run against the real runner with its real walls, on Linux on a laptop, with the GCC of the image and the Java 21 of Ubuntu instead of Temurin. A strange program found no keys, no network and nobody else there, and after each attack the next program was fine.
- **What was not.** The container image was built once, but its first version did not start, and it was not built again after the repairs. So the finished image and the `docker run` above are not tried. Neither is anything on AWS: how long a machine takes to start, if bubblewrap works inside of one, the closed network, and the hooks. Also not gVisor, and not ARM. Run the attacks against the image, and then on AWS, before the first stranger comes. When the walls do not stand, the runner answers the hook `ready` with an error, and then AWS should not finish the image.
- Bubblewrap leaves two dead processes behind for each program. The image starts with `tini`, which clears them away. Before, 60 programs left 120 of them, and now none. Without it a container would have reached its limit of processes after some hundred programs.
- On a busy laptop a small C++ program took 0.4 to 4 seconds, with `bits/stdc++.h` 1.4 to 4.5, and Java 0.6 to 5. The start of the machine comes on top. AWS calls it "near-instant" and gives no number. If it is too slow, a few machines could be started ahead, which is not built.
- By the price list a run costs about 0.2 cents. While nobody runs code, only the stored image costs something, less than a dollar a month.
- AWS starts 5 machines in a second and limits their memory for the whole account. New accounts get less. Look at the quotas before a day with many interviews. When too many start, the dispatcher tries again for 8 seconds.
- Only programs that print too much, take too long or need too much memory are cut. The memory is looked at 20 times in a second, so a program can go over the limit for a moment. In the worst case it ends its own machine, and the person sees that the service does not answer.
- The code passes through the dispatcher. It is not written down there, and errors are logged without it.
- An image can only be built on a version of the AWS base that is still supported. Build it again every month, also for the fixes of Ubuntu, Java and Node.
- Whoever starts an interview in an own private room gets its places too. Two programs at once for each person is the limit there as well.
- Warnings of the compilers are not shown. Java starts the first class in the file that has a `main`.
