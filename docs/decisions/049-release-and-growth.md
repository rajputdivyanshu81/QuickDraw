# ADR 049: Releases, and Room for 10,000 People

## Status
Accepted, and off until the two variables for AWS are set on GitHub. No image has been pushed yet.

## Context
Nothing could be released to AWS: the images were built and checked on GitHub, and then thrown away (ADR 044). The chart takes one tag for all servers, the commit that they were built from. ECR refuses to change a tag that it has.

The repository will be public. Everybody can open a pull request then, and read the logs.

The numbers in the chart are for 1,000 people, with room for 4,000. The next goal is 10,000 at the same time.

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

## Alternatives
- **Keep a very long list of images instead of a second tag.** Then it depends on how often somebody releases, and it costs more.
- **A Redis cluster, which has more than one thread.** Its normal messages go to all its parts, so that is no gain. The kind that does not (`SSUBSCRIBE`) needs another library setup in every server. Bundling helps more and is smaller.
- **Numbers for 10,000 in `values-production.yaml`.** Production would pay for them from the first day.
- **One job that builds and pushes.** Simpler, but the packages from npm would run next to the login of AWS.
- **A workflow that starts when `images.yml` is done (`workflow_run`).** It also starts after a pull request, and looks like `main` to AWS. One forgotten line would open the door.
- **Build again from the cache in the second job.** No files to keep, but when the cache is gone it pushes something that nobody checked.

## Consequences
- **The number of the AWS account can be read in the log** once the repository is public, because GitHub writes variables into it. The rest of the log hides it. The number opens nothing by itself. To hide it everywhere, make it a secret with the same name, and write `secrets.` in place of `vars.` in the job that pushes. The conditions can only look at `AWS_REGION` then.
- While the repository is private, the free plan of GitHub counts the kept files: about 1 GB for a day, each time.
- After a push AWS also scans each image. Nobody is told what it finds.
- With the Redis that production starts with, the goal of 1,000 people is fine, and the room for 4,000 is not there: it needs a larger one from about 1,500 on.
- **What was not tried:** the workflows have never run on GitHub, and nothing was pushed to a real ECR. The servers have only met 200 made-up people on one laptop, so each number for 10,000 can be wrong.
