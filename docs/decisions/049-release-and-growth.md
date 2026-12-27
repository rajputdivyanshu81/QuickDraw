# ADR 049: Releases, Room for 10,000 People, Linkerd and Chaos Mesh

## Status
Accepted, and off until the variable `AWS_REGION` is set on GitHub. No image has been pushed yet. Nothing uses the numbers for 10,000 people. Linkerd and Chaos Mesh are off, and Linkerd should stay off for now.

## Context
Nothing could be released to AWS: the images were built and checked on GitHub, and then thrown away (ADR 044). The chart takes one tag for all servers, the commit that they were built from. ECR refuses to change a tag that it has.

The repository will be public. Everybody can open a pull request then, and read the logs.

The numbers in the chart are for 1,000 people, with room for 4,000. The next goal is 10,000 at the same time.

Two tools were kept for this step (ADR 045). Linkerd puts a small program, the proxy, beside each server, and the proxies encrypt what the servers say to each other. Chaos Mesh breaks things on purpose. The danger is in the first one: our drawing server saves the last drawings after it was told to stop (ADR 038). A proxy that stops earlier takes the way to the database away, and these drawings are lost.

## Decision
### 1. Publishing the images
**`publish-images.yml` runs on `main` and by hand, never on a pull request.** It calls `images.yml`, which builds, starts and scans the images as for a pull request. So `main` is built once and not twice.

**What was checked is what gets pushed.** The checked images are kept as files for a day, and a second job pushes these files. A new build could already be something else.

**Only this second job can log in at AWS.** It runs a script of our own and Docker, and nothing from npm. No key of AWS is stored: GitHub shows a pass that Terraform trusts only for `main` (`infra/terraform/bootstrap/github.tf`). Its role may push to our six repositories and do nothing else. That was enough, so no right was added.

**All servers or none.** When one of the five fails its check, none is pushed, because the chart could not use the others. The code runner goes on its own.

**Nothing is pushed twice.** A tag that is there is left alone, so a run that broke can be started again. For the fixes of Linux there is a switch that builds the same commit from nothing. Its tag gets a number at the end.

**A commit that changes no server builds nothing.** Before, each one on `main` built all six images, also when only the site had changed.

**ECR never deletes what production runs.** It kept the newest 15 images, whatever was in use. Now every change of a server makes one, so a busy week could have deleted the image of production, and nobody would have seen it until a new machine could not load it. So a release gives its images a second tag: `keep-released-images.yml` runs when `values-production.yaml` changes on `main`, and adds `production-<commit>`. A rule of its own keeps the last 20 of these, and ECR does not let a later rule touch them. The same workflow says so when a release names an image that does not exist. The others are kept up to 50 of each kind. An image is pushed without extra entries about its origin, because ECR counts each of them as an image.

### 2. Logins for the load tests
**The chart has a place for their key** (ADR 046): `loadTest.publicKey`. With it, the servers take the logins of the made-up people and no others. That would open every account, so there are two locks. The chart cannot be filled in when the environment is not `staging`, when the name of the database does not start with `load`, or when somebody puts in the private key. And the file that the servers load looks at the name of the database again.

### 3. Numbers for 10,000 people
**They stand in `infra/argocd/apps/values-10000.yaml`, and nothing uses that file.** Its first lines say how to use it, in staging for the tests or in production. **All of them are guesses** until the load tests ran on AWS. They come from the habits in `apps/load-tests/lib/habits.js`, which are guesses too: about 2,800 rooms, most with two to five people.

**What breaks first is Redis.** The people of a room are on different servers, so nearly every message goes through Redis, and Redis sends it to each server that has the room open.

| People online | Drawing servers | Messages a second into Redis | Out of Redis | Out of Redis, Mbit/s |
|---|---|---|---|---|
| 1,000 | 3 | 6,400 | 14,300 | 38 |
| 2,000 | 5 | 13,800 | 37,400 | 99 |
| 4,000 | 10 | 28,600 | 95,500 | 252 |
| 10,000 | 25 | 72,600 | 300,000 | 790 |

The smallest Redis of AWS, which production starts with, may send 64 Mbit/s all the time and more only for a while. That is enough for about 1,500 people. A `cache.m7g.xlarge` has room for the 790, but another limit is near: one thread of Redis sends all these messages, and nobody has measured how many it can do. More drawing servers make it worse, because each of them wants the messages.

**So a larger Redis only moves the problem. The way out is in the code:** six of seven messages are pointers. A server can put all pointers of a room that came within 50 ms into one message, however many people move theirs. This belongs into `apps/ws-backend` and is not part of this step. Do it before the test with 10,000.

The rest of the chain, in the order of the way in:

| Part | Number | Why |
|---|---|---|
| Load balancer | nothing to set | It carries about 55,000 connections to each Envoy |
| Envoy | 4 to 10, with 1 processor each | About 300,000 small messages a second to the browsers, each one encrypted. An open WebSocket costs memory and no processor, and only the processor starts new ones |
| Drawing servers | 18 to 27, 400 people on each | The autoscaler adds two in a minute. When a lesson starts, everybody comes in less time than that, so 18 have to be there before |
| An update of them | 3 at a time | About 40 minutes in place of 80. Some people are moved twice, because they land on an old server first |
| API | 6 to 20 | An update runs both versions side by side |
| PgBouncer | 3, with 25 connections each | 100 connections to PostgreSQL during an update, and up to 560 from the servers. One takes 1,000 |
| PostgreSQL | `db.m7g.large` with a standby, up to 500 GB | About 1,350 changes a second and 1 GB of new drawings an hour. The machines of the `t4g` kind are only fast for a while |
| Karpenter | up to 64 processors | About 35 are asked for, and 50 during an update. AWS gives a new account far fewer, so ask first |
| File handles | nothing to set | Each connection needs one. The machines of EKS allow 65,536 for each container, and a server or an Envoy needs a few thousand |

Two more things stand outside of the cluster. The names of people come from Clerk, which answers 1,000 questions in 10 seconds. When everybody comes at once some get no answer, and then the name from our database is shown. And about 270 GB an hour go out to the browsers, which is the largest part of the costs. Bundled pointers help there too.

### 4. Linkerd, ready and off
**Our advice is to leave it off, because AWS can do the encryption for nothing.** Redis, RabbitMQ and PostgreSQL are encrypted already. Two ways inside of our network are not: from Envoy to the servers, and from the servers to PgBouncer. Newer machines of AWS encrypt between each other by themselves ([list](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/data-protection.html#encryption-transit)). The cheap `t3` and `t4g` are not among them, so it is one more line in `infra/argocd/platform/karpenter-nodes/templates/nodes.yaml`, and machines that cost a little more:

```yaml
- { key: karpenter.k8s.aws/instance-encryption-in-transit-supported, operator: In, values: ["true"] }
```

Linkerd is worth its price when each server also has to prove who it is.

**Free for everybody, with a catch.** The source and the weekly "edge" releases are under Apache 2.0. The project itself has given out no stable versions since 2024. Those come from the company Buoyant, need an account and a licence key, and are free only for companies with fewer than 50 people. We take an edge release, so nobody needs an account. Not each of them is good: the project marks some as RECOMMENDED, months later. In December 2026 the newest one with that mark is `edge-26.8.4` of August, so that is the version here. Whoever updates looks for the mark first, and all three charts change together.

**Why the last drawings still reach the database.** Since version 2.20 the proxy is a "native sidecar": Kubernetes starts it before the server, and tells it to stop only when the server has ended. Both share the same 90 seconds. The server needs at most 44 of them, 20 until nobody new comes and 24 to save. PgBouncer, on the other end, waits 50 seconds and has a proxy that also outlives it. An older setting tells both to stop at the same moment, and then no new connection to the database works. So the setting is written down here although it is the default, and a check fails when it is turned off.

**What goes through the proxies, and what goes past them:**

| | |
|---|---|
| Browser to Envoy | Past. It is encrypted by TLS, and Envoy would no longer see from which address somebody comes |
| Envoy to the API and the drawing servers | Through. A WebSocket is passed on as it is, for hours |
| Servers to PgBouncer | Through, marked as "not HTTP", or the proxy would wait for a request that never comes |
| Redis, RabbitMQ, Kafka, PostgreSQL, the internet | Past, by their ports. They have their own encryption, and do not depend on Linkerd this way |
| Prometheus | Past, as before |
| The migration and the voice interviewer | No proxy. The migration has to end, and talks to PostgreSQL directly |

The network rules open one more port between the servers (4143) and the three ports of Linkerd, only when it is on. The start of the network redirection is done once on each machine, because our servers may not change their network. Before a server starts, Linkerd tests that redirection with a call to port 20001, so this port must never be on the list of those that go past the proxy. A check looks at that, because otherwise no server would start. PgBouncer is asked from inside if it is well: from outside, its proxy would say yes for it.

**No key is in git, and nobody has to remember a date.** cert-manager makes them all in the cluster. The one that Linkerd signs with is new every 60 days, with a month to spare, and the proxies get theirs each day. The root is good for ten years. An alert comes when one was not renewed. When a new server starts while Linkerd is away it gets no proxy and works without encryption, and an alert says that too. The other choice was that it does not start.

**What it costs.** Each proxy asks for 0.05 processors and 64 MB, and may take 512 MB. Together with Linkerd itself that is about 1 processor and 2 GB in production. Every message to a browser goes through two more programs, so with 10,000 people it is several processors more. Nobody has measured that.

**Turning it on:** `linkerd: true` in `values-staging.yaml` of `infra/argocd/apps`. Then run `infra/chaos/drawing-server-stops.yaml` while the load test draws. Production only after not one drawing was lost. **Turning it off again** leaves Linkerd in the cluster, unused, until somebody deletes its applications and namespaces.

### 5. Chaos Mesh, only in staging
**The chart refuses it everywhere else**, because its helper on each machine may do anything there. It is under Apache 2.0. It may break things only in the namespace `quickdraw`, and it has no website.

**Argo CD installs the tool and never an experiment.** They are in `infra/chaos`, where Argo CD does not look. A person starts one with `kubectl apply -f` and deletes it afterwards. Each file says what has to stay true:

| Experiment | What has to stay true |
|---|---|
| `drawing-server-stops` | Not one drawing is lost |
| `drawing-server-dies` | Only its last moment is lost, everybody is back within seconds |
| `redis-away`, one minute | People go on drawing, it is saved, and afterwards everybody sees the same board |
| `database-away`, ten seconds | What people draw meanwhile is saved, only later |
| `database-slow`, two minutes | It is slower, and nothing is lost |

Staging has one drawing server when it is quiet, so there everybody waits for the new one. Set `wsBackend.minReplicas` to 2 to see what production does.

## Alternatives
- **The stable Linkerd of Buoyant.** Better tested, and it renews the root by itself. But it needs an account, and the owner of a larger company would have to pay.
- **Istio or Cilium for the encryption.** Istio is more to look after for the same result. Cilium would replace the network of AWS that our rules are written for.
- **Let the servers refuse everybody without a proxy.** Then a problem of Linkerd is an outage of QuickDraw. First it has to run for a while.
- **AWS Fault Injection Service in place of Chaos Mesh.** Nothing to install, but it costs money for each minute, and the experiments would only work at AWS.
- **Keep a very long list of images instead of a second tag.** Then it depends on how often somebody releases, and it costs more.
- **A Redis cluster, which has more than one thread.** Its normal messages go to all its parts, so that is no gain. The kind that does not (`SSUBSCRIBE`) needs another library setup in every server. Bundling helps more and is smaller.
- **Numbers for 10,000 in `values-production.yaml`.** Production would pay for them from the first day.
- **One job that builds and pushes.** Simpler, but the packages from npm would run next to the login of AWS.
- **A workflow that starts when `images.yml` is done (`workflow_run`).** It also starts after a pull request, and looks like `main` to AWS. One forgotten line would open the door.
- **Build again from the cache in the second job.** No files to keep, but when the cache is gone it pushes something that nobody checked.

## Consequences
- **The number of the AWS account is a secret on GitHub**, although it opens nothing by itself. Everybody can read the log of a public repository, and GitHub hides secrets there and not variables. A condition of a job cannot look at a secret, so `AWS_REGION` alone switches the workflows on. When the number is missing then, or was made a variable by mistake, they stop and say so.
- While the repository is private, the free plan of GitHub counts the kept files: about 1 GB for a day, each time.
- After a push AWS also scans each image. Nobody is told what it finds.
- With the Redis that production starts with, the goal of 1,000 people is fine, and the room for 4,000 is not there: it needs a larger one from about 1,500 on.
- With Linkerd, a proxy that crashes or runs out of memory disconnects everybody on its server, also when the server is well.
- Linkerd's own numbers do not reach Prometheus, so its proxies are not on the dashboard.
- When PostgreSQL is away for more than about 20 seconds, drawings are lost and the browser is not told. This was so before, and `database-away` stays below it.

**What was checked, all on one laptop:**
- With everything off, the 459 objects of staging and the 463 of production are the same as before this change, field by field, the rights of Argo CD included. Only the certificate that the chart of the load balancer controller makes is another one, as it is each time.
- The steps of the workflows ran on Linux with stand-ins for AWS and Docker, which allow only what the role may do. Tried were: everything is new, the same commit again, the third of five pushes fails and is started again, AWS says no, one server failed its check, a list in place of an image, and layers without gzip. Then once more with the real Docker, very small images and a registry on the same computer. The step that chooses the images ran on made-up commits, and `actionlint` finds nothing in the four workflows of this step.
- Each field of all parts exists and has the right type, also with Linkerd, Chaos Mesh, the experiments and the numbers for 10,000. The two new alerts come when they should.
- Production refuses the key of the load tests and Chaos Mesh. When these lines are taken out, the check says so.
- `mesh.py` was given 18 mistakes and `chaos.py` 7, and they find each one. At first `mesh.py` missed a closed way to PgBouncer's proxy and broke off at two others, which is repaired. The worst mistake was found by reading Linkerd's source: the ports that go past the proxy held the one that Linkerd tests itself with, so no server would have started. The check looks at that now.
- PgBouncer's image has the small program (`nc`) that its health check uses with Linkerd. This test needed one more line in its settings (`unix_socket_dir =`): with the ones in the chart PgBouncer ends at once, because it wants to write a file and may not. That is older than this step.
- Trivy finds nothing unsafe in our own parts.

**What was not tried:**
- All of it was filled in with helm 3.18. The checks on GitHub use helm 4, like Argo CD, and also run Envoy and the collector, which was left out here.
- Linkerd and Chaos Mesh never ran in a cluster. That the proxy waits comes from the documentation and from the chart, not from a test of ours.
- The machines of EKS may lack a part of Linux that `database-slow` needs.
- The workflows have never run on GitHub. That they stay away from pull requests, and do nothing without `AWS_REGION`, was only read. Nothing was pushed to a real ECR.
- The new rule for old images has a test in Terraform that did not run here.
- The servers have only met 200 made-up people on one laptop, so each number for 10,000 can be wrong.
