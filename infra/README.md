# QuickDraw on Kubernetes

This folder describes our servers on AWS. **Nothing here runs yet**, and the free setup (Vercel, Render, Neon) stays our home.
[terraform/README.md](terraform/README.md) comes first: it says what this costs, builds the cluster, and deletes it again.

The site itself is not in here. It stays on Vercel.

## The parts

```text
browser -> Cloudflare -> load balancer -> Envoy -> http-backend, ws-backend -> PgBouncer -> PostgreSQL
                                                            |
                                                            +-> Redis (Valkey)
ai-interviewer-agent -> LiveKit, which is not ours
worker -> emails and reminders. Turned off until you need it.
```

| Folder | What is in it |
|---|---|
| `terraform/` | Network, Kubernetes, database, Valkey, buckets, roles, empty secrets, Cloudflare. Turned off: emails through SES, reminders, RabbitMQ, Kafka, our code runner |
| `helm/quickdraw/` | Our servers, PgBouncer, the changes to the tables, the ways in, network rules, scaling, the checks of an update |
| `helm/gateway/` | The load balancer and Envoy, which let in only Cloudflare |
| `argocd/bootstrap/` | The two files that you apply by hand. From then on Git decides. |
| `argocd/apps/` | The list of everything that runs, with fixed versions and the order |
| `argocd/values/` | Our settings for the charts of others. `<name>-staging.yaml` holds what staging does in another way. |
| `argocd/platform/` | Small charts of our own: namespaces and disks, the machines of Karpenter, alerts and the dashboard |
| `helm/checks/`, `argocd/checks/` | Tests that need no cluster |

Who does what in the cluster:

- **Argo CD** compares the cluster with Git all the time, and makes it the same.
- **Karpenter** starts and stops machines. **KEDA** and Kubernetes itself start and stop servers.
- **Argo Rollouts** gives a new version to a few people first, looks at the numbers, and goes back by itself if they are bad.
- **External Secrets** brings the secrets from AWS Secrets Manager.
- **Prometheus, Loki, Tempo and Grafana** keep numbers, logs and traces.

One cluster for each environment: `quickdraw-staging` and `quickdraw-production`. In both, our servers live in the namespace `quickdraw`.

## The order

Do it with staging first. Everything below is for staging. For production write `production` instead. The commands are for Git Bash.
Open a new window in the main folder of the project for each step, and log in as [the Terraform guide](terraform/README.md#step-by-step) says.

### 1. What you can do before the money starts

The environment costs money every hour ([how much](terraform/README.md#what-it-costs)). None of this needs it, so do it before:

1. In [terraform/README.md](terraform/README.md): "Before the first time", then steps 1 and 2.
2. **Images.** [Publish images](../.github/workflows/publish-images.yml) puts all of them into ECR after each change of a server on `main`, once GitHub knows your account
   ([how](terraform/README.md#1-bootstrap-first-the-emails-about-money)). Its page on GitHub shows the tag: the commit that they were built from, all 40 letters and numbers.
3. **A site for staging.** The live site belongs to the live servers. So make a second project from this repository on Vercel, with the root directory
   `apps/excelidraw-frontend` and the settings of `.env.example` there. `NEXT_PUBLIC_HTTP_BACKEND` is `https://` and your address for the API, `NEXT_PUBLIC_WS_URL` is `wss://` and
   the one for the drawing server. Both keys of Clerk are from the same instance as the `CLERK_SECRET_KEY` of the servers. A production instance works only on your own domain, so
   the site needs an address there: add it at Vercel, in the project under *Domains*, and make the record that Vercel shows at Cloudflare, as *DNS only*. Put the address of the site
   into `site_origins` of staging in `terraform/cloudflare`, and [apply `cloudflare` again](terraform/README.md#2-cloudflare-buckets-and-addresses).
   **Never try *Delete account* on this site:** with the Clerk of the live site, that also deletes the login there.
4. **Settings in Git**, in `helm/quickdraw/values-staging.yaml`. Then merge them into `main`: Argo CD reads from GitHub, not from your computer.
   - `hosts`: your addresses for the API and the drawing server.
   - `image.tag`: the commit from 2.
   - `config`: what is not secret, such as `SITE_URL`, the address from 3. The names are explained in `apps/*/.env.example`.
   - `network`: only if you changed the network in Terraform (`data_subnet_cidrs`).
5. **The files for the secrets**, one for each row of the table below, in a [folder outside of the project](terraform/README.md#5-fill-in-the-secrets). Not for parts
   that are off: `worker`, `monitoring`, and in staging `ai-interviewer-agent`. Only `REDIS_URL` has to wait for step 2.

`quickdraw/staging/<name>` in Secrets Manager, each one JSON with names and values:

| Name | Must be in it | Only if you use it |
|---|---|---|
| `http-backend` | `DATABASE_USER`, `DATABASE_PASSWORD`, `REDIS_URL`, `CLERK_SECRET_KEY` | `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `STREAM_API_KEY`, `STREAM_API_SECRET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `BREVO_API_KEY`, `REMINDER_SECRET`, `SENTRY_DSN`, `CODE_RUNNER_SECRET`, `RABBITMQ_URL`, `EMAIL_TASK_SECRET`, `VOICE_UNLIMITED_USERS` |
| `ws-backend` | `DATABASE_USER`, `DATABASE_PASSWORD`, `REDIS_URL`, `CLERK_SECRET_KEY` | `SENTRY_DSN`, `KAFKA_PASSWORD` |
| `ai-interviewer-agent` | `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `DEEPGRAM_API_KEY` | |
| `worker` | `DATABASE_USER`, `DATABASE_PASSWORD`, `CLERK_SECRET_KEY` | `BREVO_API_KEY`, `RABBITMQ_URL`, `EMAIL_TASK_SECRET`, `SENTRY_DSN`. Terraform makes this secret only with `reminders` or `rabbitmq`, see the [worker](#emails-in-the-background) |
| `pgbouncer` | `DATABASE_USER`, `DATABASE_PASSWORD`, `STATS_PASSWORD` (any long text) | |
| `migrations` | `DATABASE_USER`, `DATABASE_PASSWORD` of the user that owns the tables | |
| `gateway` | `TLS_CRT`, `TLS_KEY`, `ORIGIN_PULL_CA`. Do not paste them, [make the file like this](terraform/README.md#5-fill-in-the-secrets) | |
| `monitoring` | | `ALERT_WEBHOOK_URL`, see [Alerts](#look-at-it) |

- `http-backend`, `ws-backend`, `worker` and `pgbouncer` need **the same** database user and password. The password must have no `"` in it.
- `DATABASE_URL` is not a secret here. The charts put it together from the user, the password and the address.
- **Write everything in Git as if everybody could read it.** The repository was public before and may be again. Settings that are not secret but that you do not want to show (`LIVEKIT_URL`, `EMAIL_FROM`, `R2_ENDPOINT`, `VOICE_UNLIMITED_USERS`, everything with
  the number of your AWS account in it) can go into the secret as well, under the same name. If a name is in both places, the secret wins.
- **The voice interviewer** (`ai-interviewer-agent`) needs all four. Without `LIVEKIT_URL` it stops at once, and then `quickdraw` never gets healthy. No key of Deepgram? Set
  `aiInterviewerAgent.enabled: false` in the values, and leave its secret empty. In staging it is off already: with the LiveKit project of the live site, it would take interviews from
  there. So leave the names with `LIVEKIT_` out of `http-backend` too, or use another LiveKit project for staging.

### 2. The environment, its users and secrets

**From here on it costs money, until you [delete it](terraform/README.md#delete-staging).** Follow [terraform/README.md](terraform/README.md), steps 3 to 5. **Fill in every secret
before step 4 below**, except those of parts that are off: `worker`, `monitoring`, and in staging `ai-interviewer-agent`. An empty secret counts as broken, and Argo CD then stops in
front of it.

### 3. Argo CD, once by hand

The first line chooses the cluster: its answer must have `cluster/quickdraw-staging` in it. The others run only if that worked. *You should see* `STATUS: deployed` after some
minutes, and then two lines with `created` or `configured`.

```bash
aws eks update-kubeconfig --region ap-south-1 --name quickdraw-staging &&
helm upgrade --install argo-cd argo-cd --repo https://argoproj.github.io/argo-helm --version 10.20.12 \
  --namespace argocd --create-namespace --values infra/argocd/values/argo-cd.yaml --wait &&
kubectl apply -f infra/argocd/bootstrap/project.yaml
```

The version is the one in `argocd/apps/values.yaml`. From now on Argo CD updates itself.

**Is the repository private?** Then Argo CD needs a key that can only read it. On GitHub, under Settings > Developer settings, make a
fine-grained token for only this repository with only "Contents: read". Copy it. Run the first line alone, paste the token (you see nothing) and
press Enter:

```bash
read -rs token
kubectl create secret generic quickdraw-repo -n argocd --from-literal=type=git --from-literal=username=git \
  --from-literal=url=https://github.com/rajputdivyanshu81/QuickDraw.git --from-literal=password="$token"
kubectl label secret quickdraw-repo -n argocd argocd.argoproj.io/secret-type=repository
unset token
```

The token ends on the day that you choose. After that everything goes on running, but Argo CD sees no new versions until it gets another one.

### 4. Start everything

Two values come from AWS, and they stay out of Git: the number of your account and the address of the database.

```bash
account=$(aws sts get-caller-identity --query Account --output text)
database=$(aws rds describe-db-instances --region ap-south-1 --db-instance-identifier quickdraw-staging --query 'DBInstances[0].Endpoint.Address' --output text)
aws eks update-kubeconfig --region ap-south-1 --name quickdraw-staging &&
sed "s/ACCOUNT_ID/$account/; s/DATABASE_HOST/$database/" infra/argocd/bootstrap/root-staging.yaml | kubectl apply -f -
kubectl get applications -n argocd --watch
```

All other names (roles, buckets, images) follow from the account number. The load balancer controller finds the network by its name, so nothing
has to be changed when staging was deleted and built again.

Expect about half an hour (nobody has measured it yet). It goes in the order of the `wave` numbers in `argocd/apps/values.yaml`. A wave starts when the one before is healthy.
*You should see* `Synced` and `Healthy` at all of them in the end.

If one hangs, `kubectl describe application <name> -n argocd` says why. An empty secret and an image that is missing are the usual reasons. Repair it (a merge counts too), and it goes on
by itself at one of the next tries. **But after an hour or more, up to three when an image is missing, Argo CD gives up**, and does not try the same commit again. Then start
the part that hangs and `root` by hand, with *Sync* on [its page](#look-at-it) or like this:

```bash
kubectl annotate externalsecret --all -A force-sync="$(date +%s)" --overwrite     # reads all secrets again
for app in gateway root; do                                                       # your part in place of gateway
  kubectl patch application $app -n argocd --type merge -p \
    '{"operation":{"retry":{"limit":10},"sync":{"syncOptions":["ServerSideApply=true","RespectIgnoreDifferences=true","PruneLast=true"]}}}'
done
```

**To start without our servers** (the database has to stay empty for [moving the data](../docs/runbooks/move-servers.md)): before you apply the file, add a third line under
`parameters`. When the data is there, apply it again without the line.

```yaml
        - { name: parts.quickdraw.enabled, value: "false" }
```

### 5. The addresses

`kubectl get gateway -A` shows the address of the load balancer. Put it into `load_balancer_hostname` of staging in `terraform/cloudflare` and
[apply `cloudflare` again](terraform/README.md#2-cloudflare-buckets-and-addresses).
**Only for staging:** for production it stays empty, and you change the two addresses by hand on [the day of the move](../docs/runbooks/move-servers.md).

*You should see* `{"status":"ok"}` at `https://<your address for the API>/health` after some minutes. Then open the site from step 1 in two browsers, and draw on the same board.

A request that does not come through Cloudflare gets no answer: the firewall of the load balancer knows only Cloudflare, and Envoy asks for the certificate
that you gave to Cloudflare for origin pulls. So before `origin_pulls = true` in `terraform/cloudflare` nothing works, and that is right.

## A new version

1. GitHub builds the images from a commit on `main`, starts and scans them, and pushes them to ECR (`Publish images` under Actions). A commit that changes no server gets none.
2. A pull request changes `image.tag` in `helm/quickdraw/values-staging.yaml`, later in `values-production.yaml`.
3. Argo CD first changes the tables. If that fails, it stops, and the old version goes on ([what to do](#when-the-tables-could-not-be-changed)).
4. **The API** gives 5%, 25% and 50% of the requests to the new version, for five minutes each. **The drawing server** changes one server after another.
5. If too many requests fail or are slow, the API or the drawing server goes back by itself, each one alone. The voice interviewer, the worker, PgBouncer and the tables do not.
   You see it in the alert `QuickDrawUpdateStopped`. Then revert the pull request, so that all have one version again.

Rules that the charts cannot check:

- **Changes to the tables may only add.** The old version still works with them for a while. Remove something one release later.
- **The same for messages between the drawing servers** (through Redis): old and new servers work in the same rooms.
- To go back, revert the pull request. The tables stay as they are.
- With few visitors the checks have little to look at: under 20 requests in five minutes they say nothing. Look at the dashboard yourself.

After you changed a secret in AWS, also change `secretsRevision` in the values. Then it is fetched at once, and the servers start again with it, one after another.

To try a branch in staging, change `targetRevision` in the root file **and** add the parameter `revision` with the same name:
the first is for the list, the second for our charts.

### When the tables could not be changed

Prisma remembers a change that failed, and refuses all later ones. So no new version can come, and reverting the pull request does not help. Why it failed is in Grafana, under
Explore > Loki: `{k8s_container_name="migrations"}`. With `lock timeout` it waited more than 5 seconds for a table that others used, and nothing of it was kept. For
any other reason, repair the change itself first.

Open the door to the database ([part 2, step 2](../docs/runbooks/move-servers.md#part-2-practise-half-a-day-about-2-usd)). Then in a second window, with Git Bash:

```bash
cd packages/db
export DATABASE_URL=$(kubectl get secret migrations -n quickdraw -o jsonpath='{.data.DATABASE_URL}' | base64 -d | sed 's#?.*##; s#@[^/]*/#@127.0.0.1:15432/#')
pnpm exec prisma migrate status
```

**It must say `at "127.0.0.1:15432"`. If not, stop:** it is another database. Below that is the name of the change that failed. Forget the failure, with this name and
**in the same window**: only there is the address set, and a new one would take the live database from your `.env`:

```bash
pnpm exec prisma migrate resolve --rolled-back 20260101000000_the_name
```

*You should see* "marked as rolled back". Close both windows, because the second one knows the password, and run `kubectl delete pod db-door -n default`. Then start `quickdraw` again when
few people are there, as at the end of [step 4](#4-start-everything).

## Emails in the background

The API sends emails itself. With the worker (`apps/worker`) it only writes them down, and reminders can wait at AWS instead of Brevo. Why and how is in
[ADR 039](../docs/decisions/039-background-work.md). It is off, and nothing else needs it. To turn it on, **in this order**:

1. Turn it on in Terraform: [Emails, reminders and RabbitMQ](terraform/README.md#emails-reminders-and-rabbitmq). Then fill in the secret `worker`.
   `EMAIL_TASK_SECRET` is a random text of 32 characters or more. The settings for AWS are in `terraform output platform`, under `app_settings`.
   Terraform writes `RABBITMQ_URL` into `quickdraw/<environment>/rabbitmq`. Copy it from there.
   For everything that both have, use the same values as in the secret `http-backend`.
2. In `helm/quickdraw/values-<environment>.yaml`, set `worker.enabled: true`, and with RabbitMQ also `network.rabbitmqCidrs`, with the same networks as `redisCidrs`. Merge, and wait until the
   worker runs. It stops at once when it has nothing to do or cannot send emails, and its log says which.
3. Give the API its part: `RABBITMQ_URL` and `EMAIL_TASK_SECRET` in its secret, or the settings with `REMINDER_`, `SES_` and `EMAIL_`. Change `secretsRevision`. Then call
   `POST /reminders/run` once.

To turn it off, go the other way round: first take the settings from the API, and stop the worker when the table `EmailTask` is empty.

`SITE_URL`, `EMAIL_FROM`, `EMAIL_PROVIDER`, `AWS_REGION` and `SES_CONFIGURATION_SET` in `config` of `http-backend` count for the worker too. If one of them is in the secret
`http-backend` instead, put it into the secret `worker` as well.

The rights at AWS come from Terraform, by the names of the service accounts `http-backend` and `worker` (EKS Pod Identity). There are no keys.

## Look at it

Nothing of this is open to the internet. Your computer gets a door through Kubernetes, for as long as the window stays open:

```bash
kubectl get secret grafana-admin -n monitoring -o jsonpath='{.data.password}' | base64 -d; echo
kubectl port-forward -n monitoring svc/kube-prometheus-stack-grafana 3300:80     # http://localhost:3300, dashboard "QuickDraw"

kubectl get secret argocd-initial-admin-secret -n argocd -o jsonpath='{.data.password}' | base64 -d; echo
kubectl port-forward -n argocd svc/argo-cd-argocd-server 8443:443               # https://localhost:8443, user admin
```

**Alerts** are visible in Grafana. To get them in Slack as well, first fill in `quickdraw/staging/monitoring`, and only then set `alertMessages: true` in
`argocd/apps/values-staging.yaml`.

## Privacy

The address of the drawing server holds a login (`?token=`), and some requests hold the AI key of a person. So:

- Envoy writes down only the fields in `helm/gateway/templates/envoyproxy.yaml`: no text after the `?`, no headers with logins, no bodies.
- The collector removes the text after a `?`, logins and AI keys from logs and traces, in case a program writes them by mistake.

Two tests start the real Envoy and the real collector, send logins and keys, and fail if one of them comes out. **Do not add a field to these logs without running them.**

## Costs

- **Karpenter's limits are the brake.** `argocd/platform/karpenter-nodes/values-<environment>.yaml` says how many processors it may start at most.
  Without a limit, a mistake in the scaling would start machines until somebody sees it.
- Deleting is in [terraform/README.md](terraform/README.md) ("Delete staging"). Do not only run `terraform destroy`: machines, disks and the load balancer
  were made by Kubernetes, and would go on costing money.
- Taking a part out of `argocd/apps/values.yaml` does not delete what it made. That is on purpose, so that a mistake in Git deletes nothing.

## Network rules

Each server may talk only to what it needs (`helm/quickdraw/templates/networkpolicies.yaml`). **AWS follows these rules only because Terraform turns them on** in the add-on `vpc-cni`
(`enableNetworkPolicy` in `terraform/modules/platform/eks.tf`). Without it nothing happens, and Kubernetes does not warn you. Check it once:

```bash
kubectl get daemonset aws-node -n kube-system -o yaml | grep enable-network-policy         # must say =true
kubectl exec -n quickdraw deploy/pgbouncer -c pgbouncer -- nc -z -w 3 1.1.1.1 443 && echo "OPEN, the rules do nothing"
```

## The tests

They need no cluster and no account, and they cannot reach one. GitHub runs them for each pull request (`.github/workflows/infra.yml`).

```bash
# Linux or WSL, with python3 and openssl. The programs have about 450 MB.
bash infra/argocd/checks/tools.sh ~/quickdraw-tools
python3 -m venv ~/quickdraw-python
~/quickdraw-python/bin/pip install --require-hashes -r infra/argocd/checks/requirements.txt
PATH=~/quickdraw-tools:~/quickdraw-python/bin:$PATH bash infra/argocd/checks/check.sh staging
```

They fill in all charts like Argo CD does, and then look whether each field exists, whether each setting in `.env.example` reaches its server, whether alerts
go off when they should, whether Envoy accepts our rules, and whether logins stay out of the logs.

What they cannot see: whether AWS gives the rights, whether machines come in time, and whether the numbers for memory and scaling are right. **All of those
numbers are first guesses.** Set them after a load test in staging.

## What comes later

| What | Where it goes |
|---|---|
| RabbitMQ | Not in the cluster but as Amazon MQ, in Terraform, where it is turned off. Everything for it is ready here, see [Emails in the background](#emails-in-the-background). |
| Our own runner for Java and C++ (`apps/code-runner`) | Not in the cluster either: it runs the code of strangers, so it gets AWS Lambda for itself ([how](terraform/README.md#our-own-code-runner), [why](../docs/decisions/040-own-code-runner.md)). Here only `CODE_RUNNER_URL` in `config` and `CODE_RUNNER_SECRET` in the secret of `http-backend`. |
| Kafka | Not in the cluster but as Amazon MSK, in Terraform, where it is turned off. How to turn it on: [Kafka](terraform/README.md#kafka). |
| Linkerd, Chaos Mesh | Ready and turned off: `linkerd` and `chaosMesh` in `argocd/apps/values.yaml`. Read [ADR 049](../docs/decisions/049-release-and-growth.md) before you turn one on. |

`helm/checks/quickdraw.py` fails when a new setting in an `.env.example` does not reach its server. So a new one cannot be forgotten here.
