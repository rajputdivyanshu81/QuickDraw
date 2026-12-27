# Move the servers and the database: Render and Neon to AWS, and back

The free setup (Vercel, Render, Neon, Brevo) is our home. AWS is a journey that may end one day. So the way back is as
important as the way there, and you practise both before the real day.

The site stays on Vercel all the time. What moves: the API, the drawing server, and the database. With **YOUR-DOMAIN** we mean your own domain.

## How it works

1. Close QuickDraw for about 30 minutes, so that nobody can write.
2. Copy the whole database into the new, empty one, and compare the two.
3. Point `api.YOUR-DOMAIN` and `ws.YOUR-DOMAIN` to the new servers.
4. Keep the old database, frozen, for two weeks.

**Why not without a stop?** PostgreSQL can also send every change to a second database while people work (*logical replication*). We do not need that:
our database is small, and a copy takes minutes. Neon can do it, but once turned on it stays on, it keeps the free database awake, and
the RDS database would have to be open to the internet for the way back. Counters would have to be copied by hand too.

## The scripts

All are in `packages/db/scripts`. They ask for passwords and never take them from the command line. They never look at `.env`.

| Script | What it does |
|---|---|
| `copy-database.ts --look` | Looks at both databases: version, size, what is in the way. Changes nothing. |
| `copy-database.ts` | Copies into an **empty** database, all or nothing, and compares |
| `compare-databases.ts` | Compares every row, counter, index and rule. Shows only names of tables and numbers. |
| `freeze-database.ts --on` / `--off` | Makes a database read-only for everybody, so that a forgotten server cannot write into the old one |

**Use PowerShell, or the terminal in VS Code**, in the main folder of the project: the window of Git Bash would show the passwords, so the scripts refuse to ask there.
Write each command on one line.

An address looks like `postgresql://USER@HOST/DATABASE`, **without the password**. For Neon, turn *Connection pooling* off before you copy it.

---

## Part 1. Prepare, weeks before (about 2 hours)

**Do the move to Clerk production first** ([guide](clerk-production.md)), and then wait at least a quiet week. If you do it the other way round, the frozen database
has old user ids and is no way back any more.

1. **Give the servers names that never change.** Render > `http-backend` > Settings > Custom Domains > add `api.YOUR-DOMAIN`. For `ws-backend` add
   `ws.YOUR-DOMAIN`. Render shows a CNAME record for each. Write both down, you need them for the way back. Add them at your DNS, on Cloudflare as *DNS only* (grey cloud), with a TTL of 1 minute or *Auto*.
   The free plan of Render allows two domains, which is just enough. *You should see* "Verified" and a certificate after some minutes, and
   `{"status":"ok"}` at `https://api.YOUR-DOMAIN/health`.
2. Vercel > Environment Variables: `NEXT_PUBLIC_HTTP_BACKEND` = `https://api.YOUR-DOMAIN`, `NEXT_PUBLIC_WS_URL` = `wss://ws.YOUR-DOMAIN`. **Redeploy.** Open a board and
   draw. From now on the site never has to be built again for a move: you only change two DNS records.
3. GitHub > Settings > Secrets and variables > Actions > Variables: `BACKEND_URL` = `https://api.YOUR-DOMAIN`. Then the daily job follows as well.
4. **Install the PostgreSQL tools** on your computer: version 17, or 18 if one of the databases has 18. With the installer from postgresql.org choose only
   *Command Line Tools*. Check: `& "C:/Program Files/PostgreSQL/17/bin/pg_dump" --version`.
5. **Which version has Neon?** Neon > project > Settings. RDS must have **the same number**: write it as `database_major_version` into the `terraform.tfvars` of staging and
   of production, before the first `apply` there. Otherwise you get 17. A newer RDS would work on the way there, but the way back into an older one can fail.
6. **Where are the passwords and keys?** Write down the *names* of all settings of both Render services. AWS needs the same ones, and [this table](../../infra/README.md#1-what-you-can-do-before-the-money-starts)
   says where. Leave `BREVO_API_KEY` in on AWS, also if AWS sends the emails: only with it can the reminders be taken back that Brevo has already.

## Part 2. Practise (half a day, about 2 USD)

People go on working meanwhile. Do the practice at least once, the way back included.

> **Leave these settings empty on servers that you only try:** `BREVO_API_KEY`, `EMAIL_PROVIDER`, `R2_...`, `STREAM_...`, `REMINDER_...`, `LIVEKIT_...`. Their database has real people in it.
> With the keys the copy would write emails to them, and could delete pictures that the live site still needs.
>
> The voice interviewer is off in staging, because LiveKit would give it interviews of the live site. Leave it so.

1. Build staging and start it **without our servers**: follow [infra/README.md](../../infra/README.md#the-order), steps 1 to 4. In step 4, add the line under "To start without our servers"
   before you apply the file. Our servers make tables when they start, and the database must be empty. The servers and the site for staging need the keys of the **production** instance of Clerk,
   because the copied people have those ids.
2. **Open a door to the database.** RDS cannot be reached from outside, which is right. For the copy, a small program in the cluster passes everything on:

   ```powershell
   kubectl config current-context      # must end in quickdraw-staging, and in parts 3 and 4 in quickdraw-production
   kubectl run db-door -n default --image=alpine/socat --restart=Never -- tcp-listen:5432,fork,reuseaddr tcp-connect:RDS-HOST:5432
   kubectl wait -n default pod/db-door --for=condition=Ready --timeout=3m
   kubectl port-forward -n default pod/db-door 15432:5432      # leave this window open
   ```

   Is it another cluster? `aws eks update-kubeconfig --region ap-south-1 --name quickdraw-staging` (or `quickdraw-production`) goes to the right one. RDS-HOST is the `host` that you needed for the users in the database.
   *You should see* "Forwarding from 127.0.0.1:15432".

   In a second window the address is now `postgresql://quickdraw_owner@127.0.0.1:15432/quickdraw`. Below this is **RDS**. It must be the user
   `quickdraw_owner`: then the servers, who are `quickdraw_app`, get their rights by themselves.
3. **Look:**

   ```powershell
   node packages/db/scripts/copy-database.ts --look --from "NEON" --to "RDS" --tools "C:/Program Files/PostgreSQL/17/bin"
   ```

   *You should see* the same version on both sides, "empty" for the new one, and one thing in the way: the old one is not frozen. That is right for a practice.
4. **Copy:** the same command with `--practice` in place of `--look`. Type the name of the new database, then both passwords. *You should see* `THE SAME: ... tables with ... rows`.
   Small differences are normal, because people are working. **Write down how many seconds it took.**
5. **Start our servers:** apply the file of step 1 again, without the extra line, and go on with [the addresses](../../infra/README.md#5-the-addresses). *You should see* all pods *Running* (only `migrations` is *Completed*),
   `{"status":"ok"}` at `/health`, and no error about the database or the migration in the logs. **Write down how many minutes it took.** Then click through everything on the site for staging,
   **but never try *Delete account*:** the logins are the real ones, so it would also delete the login of the live site.
6. **Now the way back.** Neon > *New project* `practice-back`, same version as RDS. Then the same command with the two addresses swapped. *You should see* `THE SAME`.
7. **Clean up.** Delete the Neon project `practice-back`. `kubectl delete pod db-door -n default`. Then delete staging, exactly as `infra/terraform/README.md` says, and look at the bill two days later.

*"The new database is not empty"?* Then our servers started already. As `quickdraw_admin`, and **only on the new one**:

```sql
DROP SCHEMA public CASCADE;
CREATE SCHEMA public AUTHORIZATION quickdraw_owner;
GRANT USAGE ON SCHEMA public TO quickdraw_app;
ALTER DEFAULT PRIVILEGES FOR ROLE quickdraw_owner IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO quickdraw_app;
ALTER DEFAULT PRIVILEGES FOR ROLE quickdraw_owner IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO quickdraw_app;
```

## Part 3. The day: to AWS (30 to 60 minutes closed)

### The days before

QuickDraw stays open. **From step 1 on, production costs money every day** ([how much](../../infra/terraform/README.md#what-it-costs)), so one or two days before are enough.

1. Build production and start it without our servers, as in part 2, step 1, but without a second site: the live one stays. Fill in all secrets now, with the real settings. *You should see* only `Healthy` at `kubectl get applications -n argocd`, and
   an address and `True` at `kubectl get gateway -A`.
2. **Try the way in.** Make a CNAME record `try` to that address at Cloudflare, with the orange cloud, and open `https://try.YOUR-DOMAIN`. *You should see* error 404: our gateway answers, and there are no
   servers behind it yet. An error from 520 to 526 comes from Cloudflare, and then mostly a certificate is wrong. The one in the secret `gateway` must be for `*.YOUR-DOMAIN`. When it works, delete the record `try`.

### The day

Choose a time without interviews. Open the door (part 2, step 2) before you begin.

**What happens to people who are connected?** Their board says that it lost the connection and tries again. The code editor keeps what it could not send in the browser, and sends it later. A shape that
somebody draws after step 2 can be lost. When the new servers answer, open pages connect again by themselves.

| | Step | What you should see | Minutes |
|---|---|---|---|
| 1 | GitHub > Actions > *Interview reminders* > run it once, wait, then **Disable workflow** | Green tick, then "disabled" | 3 |
| 2 | Render: **Suspend** `http-backend` and `ws-backend` | "Suspended" twice. Suspended, not only asleep: a visitor wakes a sleeping server. | 2 |
| 3 | `node packages/db/scripts/freeze-database.ts --database "NEON" --on` | "Frozen." | 1 |
| 4 | `copy-database.ts --look`, as in part 2 | "Ready to copy." | 1 |
| 5 | The same without `--look` and without `--practice` | `THE SAME`. **If it says NOT THE SAME, stop and go back.** | 2 to 15 |
| 6 | Start our servers: apply [the file of production](../../infra/README.md#4-start-everything) again, without the extra line. Their migration finds that everything is done. | All pods *Running* at `kubectl get pods -n quickdraw`, only `migrations` is *Completed* | 10 |
| 7 | Try the new API before anybody uses it: `kubectl port-forward` to it and open `/health`. Look into the logs of both servers. | `{"status":"ok"}`, and no error about the database | 3 |
| 8 | DNS: change `api` and `ws` to the address of the load balancer (`kubectl get gateway -A`). On Cloudflare the cloud is now **orange**, because our certificate there works only behind Cloudflare. | After 1 to 5 minutes `https://api.YOUR-DOMAIN/health` answers. `nslookup api.YOUR-DOMAIN` no longer names Render. | 5 |
| 9 | Check: log in, open an old board, draw, reload. Two browsers in one board. A video call. A picture on a board. *Interviews*. | All as before | 10 |
| 10 | Enable the workflow, and run it once by hand | Green tick | 2 |
| 11 | `kubectl delete pod db-door -n default` | | 1 |
| 12 | In the next days: make the empty project for the way home (below) | | 3 |

**Who looks after the records `api` and `ws`?** You, by hand, in the dashboard of Cloudflare. Terraform (`infra/terraform/cloudflare`) can make the same two records as soon as `load_balancer_hostname` is set.
It would fail, because they exist, or later point them back to AWS. So leave `load_balancer_hostname` of production empty.

**Reminders** that Brevo already has are sent by Brevo, wherever our servers are. New ones wait where the settings say. An interview stays with the service that has its reminder until its plan changes, so nobody gets two.

**Never** resume the services on Render while AWS is live. Two servers with two databases would split the boards, and the daily cleaning of one would delete pictures of the other.

### Going back from here

| When | How | What is lost |
|---|---|---|
| Until step 8 | After step 6, first stop our servers on AWS: apply the file with the extra line again, wait until `kubectl get applications -n argocd` no longer shows `quickdraw`, then `kubectl delete namespace quickdraw` (Argo CD makes it again, empty). Then `freeze-database.ts --off` for Neon, resume Render, enable the workflow. Empty the new database before you try again. | Nothing |
| After step 8, and **nobody has saved anything yet** | DNS back to the values of Render (grey cloud), then as above | Nothing. But one login is already a saved row. `compare-databases.ts` says whether there is a difference. |
| Later | Not by turning Neon on again: it misses everything since the move, and accounts that were deleted would be back. Do part 4, it takes the same time. | Nothing |

## Part 4. Back home: AWS to Render and Neon (30 to 60 minutes closed)

**Do this at least a month before the day on which AWS begins to cost you money**, so that there is time if something goes wrong. Put the date in your calendar now. What each size costs is in `infra/terraform/README.md`.

**Make the new home right after the move to AWS**, while you remember how: Neon > *New project* `quickdraw-home`, same region as before and **same version as RDS**. Leave it empty. It costs nothing.
Copy two addresses of it: with pooling for the servers, and without for the copy. Below this is **NEON-HOME**. The old project cannot be used: it is not empty, and you delete it after 14 days.

**Is the way still open? Look once a month** with `copy-database.ts --look --from "RDS" --to "NEON-HOME"` (open the door first, part 2, step 2):

- The database must stay **below about 900 MB**. A free Neon branch holds 1 GB. If ours is larger, move the pictures out to R2 first, or delete old practice boards.
- The version of Neon must not be older than that of RDS.
- Both services still exist at Render. We found nothing in Render's pages about services that stay suspended for months, so look.

| | Step | What you should see | Minutes |
|---|---|---|---|
| 1 | Open the door (part 2, step 2) and look: `copy-database.ts --look --from "RDS" --to "NEON-HOME"` | The new one is empty, and only the freezing is in the way | 3 |
| 2 | Render > Environment: `DATABASE_URL` of both services = the new address with pooling. Compare all other names with those on AWS. Leave the services suspended. No `EMAIL_PROVIDER`, no `RABBITMQ_URL`: at home Brevo sends, and there is no worker. **Also turn off the protection of the load balancer now** ([Delete production](../../infra/terraform/README.md#delete-production), the end of step 1). After step 4 Argo CD cannot do it any more. | | 5 |
| 3 | GitHub: run *Interview reminders* once, then disable it | Green tick | 3 |
| 4 | Stop the API and the drawing server on AWS, but not the worker yet. **First look where you are:** `kubectl config current-context` must end in `quickdraw-production`. Then stop Argo CD, or it starts them again: `kubectl scale statefulset,deployment --all -n argocd --replicas=0`. Delete the autoscalers (`kubectl delete hpa,scaledobject --all -n quickdraw`), then `kubectl scale rollouts.argoproj.io http-backend ws-backend -n quickdraw --replicas=0` | `kubectl get pods -n quickdraw` shows no server | 3 |
| 5 | Stop the voice interviewer, if it is on: `kubectl scale deployment ai-interviewer-agent -n quickdraw --replicas=0`. If there is a worker: wait until it has sent everything. Look again as in step 1: it says when emails are still waiting. Then stop the worker too. | Nothing is waiting | 2 |
| 6 | Freeze RDS: `freeze-database.ts --database "postgresql://quickdraw_admin@127.0.0.1:15432/quickdraw" --on`. Here it is the user `quickdraw_admin`, because only the owner of the database may do that. | "Frozen." | 2 |
| 7 | `copy-database.ts --from "RDS" --to "NEON-HOME"` | `THE SAME` | 2 to 15 |
| 8 | Only if reminders waited at AWS (step 5 or 7 says so): in the SQL editor of the **new** Neon project, run the line below. Nobody else would ever send them. | The number of interviews | 1 |
| 9 | Render: **Resume** both services, then *Manual Deploy* > **Deploy latest commit**: while they were suspended they may have missed new versions. Start the voice interviewer again where it ran before the move, `render.yaml` does not have it. | *Live* | 10 |
| 10 | DNS: `api` and `ws` back to the values of Render, cloud **grey**. Then Render > Custom Domains > **Verify** at both. | A certificate at both. After months away it may have to be made again, so give it up to half an hour. `https://api.YOUR-DOMAIN/health` answers. | 5 to 30 |
| 11 | Check as in part 3, step 9 | | 10 |
| 12 | Enable the workflow and run it. It gives the reminders of the next three days to Brevo. | Green tick | 2 |

```sql
UPDATE "Interview" SET "reminderBatch" = NULL, "remindersSent" = '{}' WHERE "reminderBatch" LIKE 'aws-%' AND "startsAt" > now();
```

**Going back once more:** until step 10 nothing is lost. `freeze-database.ts --off` for RDS, and start Argo CD again, which starts everything else and makes the autoscalers again:
`kubectl scale statefulset,deployment --all -n argocd --replicas=1`. The autoscaler of the API does not start from 0, so then also
`kubectl scale rollouts.argoproj.io http-backend ws-backend -n quickdraw --replicas=2`. After step 10 only with a new copy.

**Then delete AWS** when the 14 days below are over. Until then it costs as much as before. First [Delete production](../../infra/terraform/README.md#delete-production), then
[Leave AWS, keep Cloudflare](../../infra/terraform/README.md#leave-aws-keep-cloudflare). `cloudflare` stays, because the pictures of the live site may be there.

## Afterwards, in both directions

- Leave the old database frozen and untouched for **14 days**. After that, delete it: it still has the data of people who deleted their account since.
- Redis holds nothing that has to move. It fills itself.
- Pictures in R2, recordings at Stream and logins at Clerk do not move. Only our servers did.

## What can go wrong

| Message | Reason and what to do |
|---|---|
| "The old database is not frozen" | Step "freeze" is missing. Only for a practice: `--practice`. |
| "pg_dump has version ..." | Install the newer PostgreSQL tools and name their folder with `--tools` |
| "pg_restore failed" | The new database is still empty. Read the line below it, repair, and start the copy again. |
| Password is wrong | On RDS the password of `quickdraw_admin` changes every week. Get the new one, see `infra/terraform/README.md`. |
| "NOT THE SAME", only the rows of one or two tables | Something still writes into the old one. Is it frozen? Are both services suspended? |
| "In B these counters would give out a number that is taken" | New boards would fail. Do not switch. Empty the new one and copy again. |
| Error "read-only transaction" in the logs of a server | It still uses the frozen database. Compare its `DATABASE_URL`. |
| The site shows errors after the DNS change on some computers only | They remember the old address for some minutes. Wait. |

Limits of the free plans change. Look again before the day: [Neon](https://neon.com/docs/introduction/plans), [Render](https://render.com/docs/free),
[versions of RDS](https://docs.aws.amazon.com/AmazonRDS/latest/PostgreSQLReleaseNotes/postgresql-release-calendar.html). Read in December 2026.
