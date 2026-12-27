# Load tests

These scripts let many people use QuickDraw at once, and measure when it gets slow and whether anything gets lost. They use [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/), which is a program and not an npm package (made with 2.4.0).

They answer three questions:

1. How many people can one drawing server and one copy of the API carry?
2. When should a new copy start?
3. Does anybody lose anything, or wait, while copies come and go?

**Numbers from your own computer say nothing about AWS.** There, a run only shows that the scripts work and that nothing gets lost.

## What they do

| Script | People |
| --- | --- |
| `drawing.js` | Make a board, come in through its link, draw, move and delete shapes, move their pointer, write code, close the page, come back. Mostly 2 to 5 in a room, and one of 40 rooms has 30. |
| `api.js` | Look at boards, interviews and practice, keep the shared notes open, and save. |

The messages and how often they are sent come from the code of the site. How often people draw or click is a guess. All guesses are in `lib/habits.js` and at the top of `api.js`, and say so. Correct them when you know better: they decide what "1,000 people" costs.

Not tested, because other companies answer it: AI, email, video, running code, and asking Clerk who somebody is. Uploads of pictures and the steps of an interview are not tested either.

| `PROFILE` | What it is for | Usual size |
| --- | --- | --- |
| `smoke` | Does it work at all? | 20 people, 1 minute |
| `steady` | The first target of the plan | 1,000 people, 15 minutes |
| `climb` | More and more people in steps, until it breaks | up to 2,000 in 8 steps of 3 minutes |
| `rush` | Interviews begin at the full hour: from 10% to everybody within a minute | 1,000 people, 10 minutes |
| `long` | Memory that is never given back | 300 people, 8 hours |

`PEOPLE`, `TIME` (for `climb`: of one step) and `STEPS` change the size.

## Run them on your computer

You need PostgreSQL and Redis on your own computer. One command builds the servers into a folder for temporary files, starts two copies of each, runs k6 and stops everything:

```bash
export LOAD_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/load_try   # made if it is not there
export LOAD_REDIS_URL=redis://127.0.0.1:6379/7
export K6=/path/to/k6                                                    # if it is not in your PATH

node apps/load-tests/local/run.mjs drawing.js
node apps/load-tests/local/run.mjs api.js
node apps/load-tests/local/run.mjs drawing.js --profile climb --people 200 --steps 4 --time 45
```

| Option | |
| --- | --- |
| `--profile`, `--people`, `--time`, `--steps` | As above |
| `--copies 1` | How many copies of each server. Usually 2. |
| `--change stop` | After 25 seconds the last copy says goodbye, as Kubernetes asks it to. `kill`: it is gone at once. `add`: one more of each starts. |
| `--without-redis` | The copies do not know of each other. The test has to fail then. |
| `--built` | Do not build again |

`node --no-warnings --test apps/load-tests/checks.test.mjs` checks the guard, and compares the code that these people type with the real Yjs.

## Run them against a test system

```bash
node login/make-logins.mjs 1200 /somewhere/safe

k6 run --no-usage-report \
  -e PROFILE=climb -e PEOPLE=1000 \
  -e TEST_SYSTEM=ws-load.example.com,api-load.example.com \
  -e WS_URLS=wss://ws-load.example.com -e API_URLS=https://api-load.example.com \
  -e LOGINS=/somewhere/safe/logins.json \
  drawing.js
```

- **The guard:** the scripts only run against your own computer, or a host that `TEST_SYSTEM` names in full. They never run against `onrender.com` and `vercel.app`, whatever the settings say. They cannot know that a name of your own leads to the live app, so look twice at what you write there.
- **Where k6 runs:** on a machine of its own, near the servers but never on the same machines. When `k6_late_ms` fails, that machine is too small. Then use several, each with its own part: `--execution-segment 0:1/2` and `--execution-segment 1/2:1`, both with `--execution-segment-sequence 0,1/2,1`. The parts share one file of logins without using a login twice.
- **The limits of the gateway** (`rateLimits` in the chart) count for each address, and all these people come from one. Without higher limits in the test system, you measure the limit. For the API, `turned_away` shows it.
- **Cloudflare has a limit of its own**, but only for the API: 300 requests in 10 seconds from one address (`requests_per_10_seconds` in `infra/terraform/cloudflare`). Raise it for the test, and set it back afterwards: it holds for the whole domain, so also for a live app there.
- **Only a test system with an empty database of its own**, with a name that starts with `load` (`database.name` in the chart). Each run leaves its boards and people there. On AWS, make it before you change `database.name`, and change `secretsRevision` in the same commit, or the servers go on asking for the old one. To make it, log in to PostgreSQL as in [step 4 of the Terraform guide](../../infra/terraform/README.md#4-users-in-the-database). When the two users are there, run these lines, and then once more the four lines from `ALTER SCHEMA` on:

  ```sql
  CREATE DATABASE load_test;
  \connect load_test
  GRANT CREATE ON DATABASE load_test TO quickdraw_owner;
  ```

- To load both servers at once, start `drawing.js` and `api.js` at the same time with the same file of logins. It needs enough for both together.

### Test logins

The servers ask Clerk for the public key that logins are signed with, and then check each login themselves. The test system gets another public key. Nothing is switched off, no real user is needed, and Clerk is never asked:

1. `login/make-logins.mjs` makes a pair of keys and signs a login for each person who does not exist. They work for 12 hours. Then it forgets the private key.
2. The servers of the test system load `login/test-key.mjs` before they start, with `NODE_OPTIONS=--import=/load-test/test-key.mjs`, and read the public key from `LOAD_TEST_PUBLIC_KEY_FILE`. Both files come from a ConfigMap that only this environment has. The images stay the same as in production.
3. The library of Clerk checks the signature and the time as always. Before each run, the scripts send a login with a wrong signature, and stop when it is let in.

A real login does not work there, and these logins work nowhere else. `test-key.mjs` ends the server when the name of its database does not start with `load`, so it cannot run beside the real data by mistake. Treat `logins.json` like a password all the same: whoever has it can use the test system.

In the cluster of staging, the chart in `infra/helm` does all this. Production refuses it.

1. Make a database next to the usual one, as `quickdraw_admin` ([how to get in](../../infra/terraform/README.md#4-users-in-the-database)):
   `CREATE DATABASE load_test OWNER quickdraw_owner;`, then `\c load_test`, and the three lines from there that begin with `GRANT USAGE` and `ALTER DEFAULT PRIVILEGES`.
2. On a branch of its own ([how](../../infra/README.md#a-new-version)), in `infra/helm/quickdraw/values-staging.yaml`:

   ```yaml
   database: { name: load_test }
   loadTest:
     publicKey: '{"kty":"RSA", ...}'   # the whole text of public-key.json, which is no secret. logins.json is one.
   rateLimits:                         # all these people come from one address
     api: { requests: 1000000, unit: Minute }
     ws: { requests: 1000000, unit: Minute }
   ```

3. Wait until the update is over. New logins need a new key, and with it the servers start again.
4. Afterwards go back to `main`, and `DROP DATABASE load_test;`.

The logins have a name in them, so the servers do not look it up. With real people each copy asks Clerk for a name once in 10 minutes for each person. That is not measured.

## Read the result

k6 ends with 0 when every limit was kept, and with 99 when one was crossed. The reason for each limit is next to it in the script.

First look if the run is worth anything:

| | |
| --- | --- |
| `k6_late_ms` | How late k6 itself was. Above the limit, all other times are too long, and the servers may be fine. |
| `rooms_checked`, `saves_checked` | How often it was compared what should be saved with what is saved. |
| `edits_arrived{path:across}` | Changes that went from one copy to another. Only known with one address for each copy in `WS_URLS`. Behind a balancer nobody can tell. |

Then the rest:

| | |
| --- | --- |
| `edit_ms` | From sending a change of the board to its arrival at another person. The server saves it in between. |
| `pointer_ms`, `code_ms` | The same for pointers and code, which do not wait for the database. |
| `join_ms` | From opening the connection until the person is in the room, with the login. |
| `cut_off`, `back_ms` | Connections that ended although nobody left, and how long until these people were back. The site waits 1 to 2 seconds before it tries again, so it is always more than that. |
| `edits_lost` | `not_arrived`: both people were connected, and it was not there after 10 seconds. `not_saved`, `old_place` and `not_deleted`: the saved board is not what people made. |
| `edits_doubled`, `code_doubled` | Arrived twice |
| `edits_in_flight` | On their way when somebody lost the connection. No mistake: that person reads the board again. If it was not saved either, `edits_lost` counts it. |
| `code_lost` | Letters |
| `http_req_duration`, `requests_failed`, `saves_lost` | The API. Do not use `http_req_failed` of k6: it also counts a copy that is not there, although another one gave the answer. On your own computer, one request in some thousands may fail with "connection closed": Node closes a connection that was quiet for 5 seconds, and k6 may use it in just that moment. The gateway gives it up after 4 seconds (`connectionIdleTimeout` in the chart), so there it must not happen. |
| `visits_failed`, `visits_cut_off` | Visits that broke in the middle, or that k6 ended before anybody looked at the board. Both have to be 0. |

In `climb`, each step has its own lines, such as `edit_ms{step:500}`. The last step where **all** its lines are green is what the servers can carry. When more than half of a step is slower than the limit, k6 stops there. The steps after it then show a time of 0 and a green mark, but `edits_arrived{step:...}` (for the API `http_reqs{step:...}`) is red, because nobody was there.

The number of a step is the plan. A few people more or fewer are there, because rooms have different sizes. For exact numbers take the connections that the servers report.

## Turn it into numbers for the chart

Everything below goes into `infra/helm/quickdraw/values.yaml`. Use machines of the same kind as in production, and look at Prometheus while the test runs.

### One copy alone

Set `minReplicas` and `maxReplicas` to 1 in the test system, so that no other copy helps. Run `climb`. For each step write down:

| | Prometheus |
| --- | --- |
| Connections | `quickdraw_ws_connections` |
| CPU | `rate(container_cpu_usage_seconds_total{container="ws-backend"}[2m])`, or `http-backend` |
| Memory | `container_memory_working_set_bytes` |
| Waiting of Node | `nodejs_eventloop_lag_p99_seconds` |

Node does nearly everything on one core, so expect the end near 1 core. If the end comes much earlier, look at PostgreSQL and PgBouncer. When they are the limit, more copies do not help, and the numbers below are wrong.

**The drawing server.** Say that the drawing server reports **G** connections in the last green step.

| Setting | Take |
| --- | --- |
| `wsBackend.maxConnections` (alarm) | 80% of G |
| `wsBackend.targetConnections` (KEDA) | At most half of G. A new copy takes some minutes: KEDA looks every 30 seconds, then a machine may have to start. And **people stay on the copy they are on**: a new copy only gets those who come later. |
| `wsBackend.maxReplicas` | Most people at once / `targetConnections`, and 2 more |
| `resources.requests.cpu` | The CPU at `targetConnections` |
| `resources.requests.memory` | The memory at `maxConnections` |
| `resources.limits.memory` | 1.5 times the memory at G, and more than the most of the `long` run |

**The API.** Say that one copy uses **C** CPU in its last green step.

| Setting | Take |
| --- | --- |
| `httpBackend.resources.requests.cpu` | The CPU of an ordinary hour, at least a quarter of C |
| `httpBackend.targetCpuPercent` (HPA) | 60% of C, **as a percentage of the request**. With C = 900m and a request of 400m: 540 / 400 = 135. The number has no meaning without the request, so change both together. |
| `httpBackend.maxReplicas` | People at once / people of the last green step, times 1.7 (because of the 60%), and 1 more |
| Memory | As above |

### Several copies

Put the numbers in, give `minReplicas` and `maxReplicas` their real values, and check them:

1. `rush` with the people of the plan: 1,000, later 10,000. No copy may come over `maxConnections` before the new ones are there. If one does, take a smaller `targetConnections` or a larger `minReplicas`: only copies that are already running help in the first minutes.
2. `steady`, and while it runs, take a copy away and add one (`kubectl delete pod`, then an update). `edits_lost` and `code_lost` have to stay 0, and `back_ms` says how long people waited. Do it several times: a change is only lost when it was on its way in the moment of the stop. k6 near the servers shows less than there is: the further away people are, the more is on its way when a copy stops. KEDA itself takes copies away only after 30 quiet minutes, so for that use a `TIME` of more than an hour, or a shorter wait in the test system.
3. `long`: compare the memory after 1 hour and after 8. It may move, but it must not only go up. Then stop, and look if it comes back down after some minutes.

## Folders

- `lib`: `room.js` is one room with everybody in it, and knows what everybody should have got. `person.js` is one of them. `profiles.js` has the shapes of load.
- `login`: test logins.
- `local`: the helper for your own computer. It is not the one of `apps/e2e`: that one starts the site too, builds into the folders of the product, and deletes its database each time.
