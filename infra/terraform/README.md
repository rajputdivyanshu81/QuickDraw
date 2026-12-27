# QuickDraw on AWS and Cloudflare, with Terraform

This folder describes the servers of QuickDraw. **Nothing here has been built yet.** `terraform plan` only looks.
`terraform apply` builds, and from then on the clock of AWS runs. The site itself stays on Vercel and is not in here.

## Read this first: what credits do not cover

- **Budgets warn, they stop nothing.** AWS counts 8 to 12 hours late. What you forget to delete goes on costing money.
- **AWS credits do not pay taxes**, the AWS Marketplace, domain names, or anything paid in advance (Savings Plans,
  Reserved Instances). [Terms](https://aws.amazon.com/awscredits/)
- **When the credits are used up or too old, AWS takes the money from your card.** Look up their end date now:
  Billing > Credits. Only the "Free plan" of new accounts can never send a bill, but it closes your account at the end,
  and it takes no credits from other programs. [Plans](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html)
- **Cloudflare credits do not pay for a domain name**, and after one year Cloudflare uses your card. That is what the
  [startup program](https://www.cloudflare.com/startups/) says. If your credits come from somewhere else, read their terms.
- You need a **domain on Cloudflare** for the API, the drawing server and the admin pages. Without one, only the
  picture bucket and Turnstile work.

## What it costs

Prices are for Mumbai (ap-south-1), without tax, read on 2026-12-27 from the public price lists of AWS (links below).
A month has 730 hours. Your own numbers will differ: this counts what runs, and very little traffic.

| Part | Staging | Production, lean | Production, full |
|---|---|---|---|
| Zones | 2 | 2 | 3 |
| Kubernetes control plane, 0.10 an hour | 73.00 | 73.00 | 73.00 |
| NAT gateway and its address, 0.056 + 0.005 an hour | 44.53 (1) | 44.53 (1) | 133.59 (3) |
| Fixed nodes | 32.70 (2 t4g.medium) | 65.41 (2 t4g.large) | 127.68 (3 m7g.large) |
| Nodes from Karpenter, a guess: t3a.large, 0.0493 an hour | 35.99 (1) | 71.98 (2) | 107.97 (3) |
| Disks, 0.0912 per GB | 8.21 (90 GB) | 10.94 (120 GB) | 16.42 (180 GB) |
| PostgreSQL | 15.33 (t4g.micro) | 30.66 (t4g.small) | 121.91 (t4g.medium, with standby) |
| Its disk, 20 GB | 2.62 | 2.62 | 5.24 |
| Valkey (Redis) | 11.68 (1 micro) | 11.68 (1 micro) | 47.89 (2 small) |
| Load balancer, 0.0239 an hour, and its addresses | 24.75 | 24.75 | 28.40 |
| 2 or 3 keys (1.00 each), 9 secrets (0.40 each) | 5.60 | 5.60 | 6.60 |
| Logs of the control plane, 0.67 per GB, a guess | 0.67 (1 GB) | 3.35 (5 GB) | 3.35 (5 GB) |
| Backups on top, 0.095 per GB, a guess | - | 1.90 (20 GB) | 3.80 (40 GB) |
| **USD per month** | **255** | **346** | **676** |
| **USD per day** | **8.40** | **11.40** | **22.20** |
| **USD per hour** | **0.35** | **0.47** | **0.93** |
| **100 USD lasts, if it never stops** | 286 hours, 12 days | 211 hours, 9 days | 108 hours, 4.5 days |

Staging for four hours costs about **1.40 USD**, so 100 USD are about 70 such sessions. **Production costs the same
at night, also when nobody is there.** For a project without paying users, staging by the hour is the version that fits.

**Karpenter may start more than the table counts.** Its limits are in `infra/argocd/platform/karpenter-nodes`: 6 processors on Spot
in staging, 16 in production plus 4 on Spot. 16 processors as t3a.large are 8 machines, 0.39 an hour or 288 a month, and
other types cost more. These limits are the only real brake, so think before you raise them.

**Off, and not in the table.** Each part costs this from the hour it is turned on:

| Part | USD per month | By use |
|---|---|---|
| `ses_domain`: emails through SES | 0.30 (3 alarms) | 0.10 per 1,000 emails |
| `reminders`: EventBridge Scheduler and SQS | 0.70 (3 alarms, 1 secret) | 14 million reminders and 1 million requests to the queue a month are free, then 1.05 and 0.40 per million |
| `rabbitmq`: Amazon MQ, one mq.m7g.medium | **95.09** (71.39 the machine, 22.80 its 200 GB disk, 0.90 for 1 alarm and 2 secrets) | - |
| All three | 95.69, or 0.13 an hour | |
| `code-runner`: our own Java and C++ | 0.40 (1 secret), and 0.09 per GB for each version of its image | about 0.002 for each program ([ADR 040](../../docs/decisions/040-own-code-runner.md)) |

`kafka` is off too, and not in this table because its price was not looked up: [Kafka](#kafka) says what it is made of.

RabbitMQ costs that also when nobody sends an email. There is nothing smaller: AWS no longer makes mq.t3.micro. Three machines
in place of one would be 214 without their disks. Reminders and SES work without it.

Comes on top, by use:

- Traffic to people: the first 100 GB a month are free, then 0.1093 per GB. Traffic through the NAT gateway: 0.056 per
  GB. Traffic between zones: 0.01 per GB in each direction. Load balancer: 0.006 for each capacity unit an hour.
- Images in ECR: 0.10 per GB a month. State, Loki and Tempo in S3: 0.025 per GB a month.
- t4g and t3a machines may use more than their share of the processor for extra money. For the database that is 0.075
  for each processor hour. For the nodes: not found.
- Copy of the backups in Hyderabad (full only): 0.086 per GB for the way there.
- GuardDuty (off): 30 days free, then 1.10 per GB of network data and 4.40 per million events.
- CloudTrail (on): the first copy of management events is free, only its files in S3 cost something.
- Emails about alarms: the first 1,000 a month are free. Messages from SES to the API: the first 100,000.
- Budgets with emails are [free](https://aws.amazon.com/aws-cost-management/aws-budgets/pricing/).

**Not found:** the price of Spot machines in Mumbai (it changes all the time; staging uses them, so it should be cheaper
than in the table), what AWS Backup itself takes for normal RDS copies (the table uses the price of RDS), if RabbitMQ pays for
all 200 GB of its disk or only for what is on it (the table counts all), how big a version of the runner's image is, and how tax
is counted when credits pay.

**Cloudflare: 0 USD** for what is in here, on the free plan. [Pictures](https://developers.cloudflare.com/r2/pricing/): 10 GB,
1 million uploads and 10 million downloads a month are free, then 0.0185 per GB a month. 100 GB of pictures would cost
1.67 a month. [Turnstile](https://developers.cloudflare.com/turnstile/plans/):
20 widgets free. [Zero Trust](https://www.cloudflare.com/plans/zero-trust-services/): 50 people free.

<details><summary>Where the AWS prices come from</summary>

Each is a public file, with its own date inside, at
`https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/<service>/current/ap-south-1/index.csv`:

[AmazonEKS](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonEKS/current/ap-south-1/index.csv) (2026-12-15),
AmazonEC2 (200 MB: nodes, disks, NAT),
[AmazonVPC](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonVPC/current/ap-south-1/index.csv) (2026-12-14, addresses),
[AWSELB](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSELB/current/ap-south-1/index.csv) (2026-12-10),
[AmazonRDS](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonRDS/current/ap-south-1/index.csv) (2026-12-18),
[AmazonElastiCache](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonElastiCache/current/ap-south-1/index.csv) (2026-12-24),
[awskms](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/awskms/current/ap-south-1/index.csv),
[AWSSecretsManager](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSSecretsManager/current/ap-south-1/index.csv),
[AmazonCloudWatch](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonCloudWatch/current/ap-south-1/index.csv),
[AmazonECR](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonECR/current/ap-south-1/index.csv),
[AmazonS3](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonS3/current/ap-south-1/index.csv),
[AWSCloudTrail](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSCloudTrail/current/ap-south-1/index.csv),
[AmazonGuardDuty](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonGuardDuty/current/ap-south-1/index.csv),
[AWSBackup](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSBackup/current/ap-south-1/index.csv),
[AWSDataTransfer](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSDataTransfer/current/ap-south-1/index.csv),
[AmazonMQ](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonMQ/current/ap-south-1/index.csv) (2026-09-11),
[AmazonSES](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonSES/current/ap-south-1/index.csv) (2026-12-18),
[AmazonSNS](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonSNS/current/ap-south-1/index.csv) (2026-12-15),
[AWSQueueService](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSQueueService/current/ap-south-1/index.csv) (2026-12-10),
[AWSEvents](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSEvents/current/ap-south-1/index.csv) (2026-12-10, reminders),
[AWSLambda](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSLambda/current/ap-south-1/index.csv) (2026-12-10, also MicroVMs)
</details>

## What is where

| Folder | What | When |
|---|---|---|
| `bootstrap` | The bucket for Terraform's memory, the emails about money, the logins for GitHub, the image store, the audit log | Once, first |
| `cloudflare` | Picture buckets, Turnstile, addresses, firewall, login for Grafana and Argo CD | Second, and again when the load balancer has its address |
| `envs/staging` | Small and quick to delete | For a session |
| `envs/production` | Lean by default. `-var-file=full.tfvars`: three zones, each with a standby | When people need it |
| `modules/platform` | What both environments are made of: network, Kubernetes, database, Valkey, secrets, backups. Turned off: emails, reminders, RabbitMQ (`messaging.tf`), Kafka (`kafka.tf`) | Not on its own |
| `code-runner` | A closed network and a small function that run Java and C++ of people, one for all environments | Only if you want your own in place of the free public ones |
| `scripts` | What Terraform cannot do: look for leftovers, and make the image of the code runner | |
| `testing` | Made-up answers of AWS for the tests | |

Images, the audit log and GuardDuty are in `bootstrap` because an account has them once. In staging, a delete would take
away the images of production.

A server can have two roles. The one in `app_secrets.tf` is for External Secrets, which reads its settings. The one in `messaging.tf` is
for the server itself, and is there only when it has something to do at AWS. EKS gives it to the server by the name of its service account.

## Before the first time

1. In AWS, do not work as the root user. Make an IAM user or role for yourself, with MFA.
2. Log in on your computer (`aws configure sso` or `aws login`) and check who you are: `aws sts get-caller-identity`.
3. Open Billing > Cost Explorer once. Without that, the watch for unusual spending cannot be made. It needs up to a day.
4. Once per account, so that Spot machines work (an error that it exists already is fine):
   `aws iam create-service-linked-role --aws-service-name spot.amazonaws.com`
5. This project is in OneDrive, and one download of the AWS provider has about 800 MB. Keep it out of there, in Git Bash:

   ```bash
   mkdir -p /c/tf/cache
   export TF_PLUGIN_CACHE_DIR=C:/tf/cache
   export TF_DATA_DIR=C:/tf/bootstrap   # another folder for each part: C:/tf/staging, C:/tf/production, C:/tf/cloudflare
   ```

## Step by step

**Read every plan before you type yes.** Files named `terraform.tfvars` and `backend.hcl` hold your own values, and git
ignores them.

### 1. bootstrap: first the emails about money

```bash
cd infra/terraform/bootstrap
cp terraform.tfvars.example terraform.tfvars     # fill it in
terraform init
terraform apply
```

If it says `Limit exceeded on dimensional spend monitor creation`, AWS has made that monitor for you already. Find it with
`aws ce get-anomaly-monitors --region us-east-1` and set `existing_anomaly_monitor_arn`.

Then move Terraform's memory into the bucket that you just made:

```bash
cp backend.tf.example backend.tf                 # fill in the bucket: terraform output state_bucket
terraform init -migrate-state
```

Check that the three budgets are there before you go on: Billing > Budgets.

### 2. cloudflare: buckets and Turnstile

Make an API token in the dashboard with these rights, and nothing else: Workers R2 Storage, Turnstile, and Access: Apps
and Policies (account, edit). With a domain also DNS, Zone Settings, Zone WAF, and SSL and Certificates (zone, edit).

```bash
cd ../cloudflare
cp terraform.tfvars.example terraform.tfvars
cp backend.hcl.example backend.hcl
export CLOUDFLARE_API_TOKEN=...                  # only in this window, in no file
terraform init -backend-config=backend.hcl
terraform apply
```

By hand in the dashboard, because Terraform would keep these keys in its memory:

- R2 > Manage API tokens: *Object Read & Write*, only for the bucket of this environment. That is `R2_ACCESS_KEY_ID` and
  `R2_SECRET_ACCESS_KEY`.
- SSL/TLS > Origin Server: a certificate for both host names. That is `TLS_CRT` and `TLS_KEY` of the gateway.
- For Grafana and Argo CD: choose a team name under Zero Trust, and turn on the one-time PIN as a way to log in.
- Origin pulls: make a small CA and a client certificate with `openssl`, and upload the client certificate
  ([how](https://developers.cloudflare.com/ssl/origin-configuration/authenticated-origin-pull/set-up/zone-level/)). The CA is
  `ORIGIN_PULL_CA` of the gateway. Then set `origin_pulls = true` and apply.

### 3. An environment

```bash
cd ../envs/staging                               # or ../envs/production
cp terraform.tfvars.example terraform.tfvars
cp backend.hcl.example backend.hcl
terraform init -backend-config=backend.hcl
terraform plan -out=staging.tfplan               # production, full: add -var-file=full.tfvars
terraform apply staging.tfplan
terraform output platform                        # names, addresses and settings, nothing secret
aws eks update-kubeconfig --region ap-south-1 --name quickdraw-staging
```

Before `full.tfvars`: turn on Hyderabad (ap-south-2) under Account > AWS Regions.

### 4. Users in the database

The admin password changes every week, so the apps get users of their own. One owns the tables and runs the migrations. The
other can only read and write rows.

```bash
aws secretsmanager get-secret-value --secret-id "<admin_secret_arn>" --query SecretString --output text
kubectl run psql -n default --rm -it --image=postgres:17-alpine -- \
  psql "host=<host> dbname=quickdraw user=quickdraw_admin sslmode=require"
```

```sql
CREATE ROLE quickdraw_owner LOGIN;
CREATE ROLE quickdraw_app LOGIN;
GRANT quickdraw_owner TO quickdraw_admin;
GRANT CREATE ON DATABASE quickdraw TO quickdraw_owner;
ALTER SCHEMA public OWNER TO quickdraw_owner;
GRANT USAGE ON SCHEMA public TO quickdraw_app;
ALTER DEFAULT PRIVILEGES FOR ROLE quickdraw_owner IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO quickdraw_app;
ALTER DEFAULT PRIVILEGES FOR ROLE quickdraw_owner IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO quickdraw_app;
\password quickdraw_owner
\password quickdraw_app
```

### 5. Fill in the secrets

One JSON file for each app, outside of this repository. After a destroy they are gone from AWS, so keep the files for the
next session, in a password manager for example.

| Secret | What is in it |
|---|---|
| `quickdraw/<env>/http-backend` | `DATABASE_USER`, `DATABASE_PASSWORD` (quickdraw_app), `REDIS_URL`, and the secret ones of `apps/http-backend/.env.example` |
| `quickdraw/<env>/ws-backend` | `DATABASE_USER`, `DATABASE_PASSWORD` (quickdraw_app), `REDIS_URL`, `CLERK_SECRET_KEY` |
| `quickdraw/<env>/pgbouncer` | `DATABASE_USER`, `DATABASE_PASSWORD` (quickdraw_app), `STATS_PASSWORD` |
| `quickdraw/<env>/migrations` | `DATABASE_USER`, `DATABASE_PASSWORD` (quickdraw_owner) |
| `quickdraw/<env>/ai-interviewer-agent` | `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `DEEPGRAM_API_KEY` |
| `quickdraw/<env>/gateway` | `TLS_CRT`, `TLS_KEY`, `ORIGIN_PULL_CA` |
| `quickdraw/<env>/monitoring` | `ALERT_WEBHOOK_URL`, only if you want messages about alerts in Slack |
| `quickdraw/<env>/worker` | Only there with `reminders` or `rabbitmq`: `DATABASE_USER`, `DATABASE_PASSWORD` (quickdraw_app), `CLERK_SECRET_KEY`, and the settings of [Emails and reminders](#emails-reminders-and-rabbitmq) |

```bash
# Terraform made the password of Valkey. Copy REDIS_URL from here. It is new after every destroy.
aws secretsmanager get-secret-value --secret-id quickdraw/staging/redis --query SecretString --output text
aws secretsmanager put-secret-value --secret-id quickdraw/staging/http-backend --secret-string file://http-backend.secret.json
```

### 6. Argo CD and Helm, then the addresses

[infra/README.md](../README.md) says how. Of all this it needs only two things: the number of your account and the address of the
database. All other names follow from them, so nothing has to be changed after a destroy. When the load balancer has an address
(`kubectl get gateway -A`), put it into `load_balancer_hostname` in `cloudflare/terraform.tfvars` and apply there again.

## Emails, reminders and RabbitMQ

All three are off. Why there are three, and what the servers do with them, is in [ADR 039](../../docs/decisions/039-background-work.md). Each is a line in
`messaging` in `terraform.tfvars` of the environment, and works without the others. In this order:

1. Set `messaging` as in `terraform.tfvars.example`, still without `api_hostname`, and apply. AWS sends an email to `alarm_email`. Click on
   its link, or no alarm ever reaches you.
2. Only for SES, and before the others:
   - The domain needs three records, or SES sends nothing. `terraform output platform` shows them under `email_dns`. Put them into
     `cloudflare/terraform.tfvars` and apply there. Some minutes later this says `true`:
     `aws sesv2 get-email-identity --region ap-south-1 --email-identity mail-staging.example.com --query VerifiedForSendingStatus`
   - An account can have a domain only once, so staging needs another one than production.
   - **A new account may only write to addresses that it has confirmed.** Ask for more in the console, SES > Account dashboard > *Request
     production access*. AWS wants to know what you send and what you do with bounces. Until they say yes, stop here and keep Brevo.
   - Put `EMAIL_EVENTS_TOPIC_ARN` into the secret `http-backend` (`terraform output platform`, under `app_settings`), and wait until the API runs with it.
     Then set `api_hostname` and apply again. AWS asks the API once if it wants to hear of emails that come back, and the API answers by
     itself. If this fails after five minutes, AWS did not reach `https://<api_hostname>/email-events`.
   - Only now `app_settings` also has `EMAIL_PROVIDER`, which makes the servers use SES. **Do not set it earlier**: bounces would be lost, and AWS
     stops an account with too many. Try it with `success@simulator.amazonses.com` and `bounce@simulator.amazonses.com`.
3. `app_settings` shows what each server needs, with the right names. Put it into the secrets `http-backend` and `worker`, because it names your
   account. With SES, `EMAIL_FROM` has to be an address of the new domain. `RABBITMQ_URL` is in `quickdraw/<env>/rabbitmq`. `EMAIL_TASK_SECRET` you make up,
   the same for both.
4. Turn on the worker, and then its part of the API: [infra/README.md](../README.md#emails-in-the-background).

When an alarm comes, look into the queue that it names. AWS deletes everything there after 14 days.

- `...-reminders-dead`: the log of the worker says why. SQS > the queue > *Start DLQ redrive* tries them again.
- `...-scheduler-dead`: each message says in its attributes why it did not reach the queue. AWS cannot send these again by itself. Copy the text into a
  new message in `...-reminders`.
- `...-email-events-dead`: the API did not hear that an address is bad. **These messages hold addresses of people.** AWS cannot send them again either.

RabbitMQ gives no numbers for a single queue at AWS, so its alarm looks at all of them together: something has waited for half an hour. Either no
worker runs, or an email was given up, and then the log of the worker says why. RabbitMQ keeps its number for 14 days. **As long as one is there,
the alarm stays red and says nothing about new ones.** The web page of RabbitMQ cannot be reached: only the port for messages is open, and only from the nodes.

To turn a part off, first take its settings away from the servers. **Turning off `reminders` deletes all reminders that wait**, and `terraform destroy` too.

## Kafka

A history of the boards: which room number, what kind of change, and when. **Nothing reads it yet**, so there is no reason to pay for it before
somebody has a question. What is in it and why is in [ADR 048](../../docs/decisions/048-history-in-kafka.md). **Nothing of this was tried on AWS.**

1. Look up what it costs at [the prices of MSK](https://aws.amazon.com/msk/pricing/): one `kafka.t3.small` broker in each zone, 20 GB of disk for each,
   and a secret. It costs that every hour, also when nobody draws.
2. Say in the privacy page that the times of changes on a board are kept for a month.
3. Set `kafka = { enabled = true }` and apply. AWS takes about half an hour to make the brokers. Terraform also makes the topic,
   for which whoever applies needs rights of `kafka-cluster:` too. An administrator has them.
4. `terraform output platform` shows `KAFKA_BROKERS` and `KAFKA_USERNAME` under `kafka`. They go into `config.ws-backend` of the chart, and `kafkaCidrs` with
   the same networks as `redisCidrs` under `network`. The password goes into the secret `ws-backend` as `KAFKA_PASSWORD`:
   `aws secretsmanager get-secret-value --secret-id AmazonMSK_quickdraw-staging --query SecretString --output text`

The log of the drawing server then says `Kafka takes the history of the boards.` with the first change. `quickdraw_history_lost_total` counts what was thrown away.

For a new password, raise `password_version`, apply, and copy it again. Until then the old one may stop working: drawings go on, and events wait.
To turn it off, first empty `KAFKA_BROKERS`. Turning it off in Terraform deletes the whole history.

## Our own code runner

Java and C++ of people go to free public services, until this is there. Read [ADR 040](../../docs/decisions/040-own-code-runner.md) first. **Nothing of it was tried on AWS.**

1. In `bootstrap`, apply once more, if `quickdraw/code-runner` is not in ECR yet.
2. Build the image and push it. AWS can only read layers with gzip, which is what Docker does by itself.

   ```bash
   repository=<account>.dkr.ecr.ap-south-1.amazonaws.com/quickdraw/code-runner
   aws ecr get-login-password --region ap-south-1 | docker login --username AWS --password-stdin "${repository%%/*}"
   docker build --platform linux/amd64 --provenance=false -t "$repository:<commit>" apps/code-runner
   docker push "$repository:<commit>"
   aws ecr describe-images --region ap-south-1 --repository-name quickdraw/code-runner --image-ids imageTag=<commit> --query 'imageDetails[0].imageDigest' --output text
   ```

3. A new account may run only few functions at once, and AWS keeps 100 of them for others. This number has to be 130 or more:
   `aws lambda get-account-settings --region ap-south-1 --query AccountLimit.ConcurrentExecutions`. If not, ask for more under Service Quotas >
   AWS Lambda, or set a lower `programs_at_once`.
4. Terraform. The digest from step 2 is `runner_digest`.

   ```bash
   pnpm --filter code-runner pack:dispatcher
   cd infra/terraform/code-runner
   cp terraform.tfvars.example terraform.tfvars
   cp backend.hcl.example backend.hcl
   terraform init -backend-config=backend.hcl
   terraform apply
   ```

5. The image of the machines. **This script was never run against AWS**, only against a made-up one. Why it is not in Terraform is in `image.tf`.

   ```bash
   bash ../scripts/runner-image.sh
   ```

6. Attack it before strangers do. All attacks have to fail:

   ```bash
   export CODE_RUNNER_SECRET=$(aws secretsmanager get-secret-value --region ap-south-1 --secret-id quickdraw/code-runner --query SecretString --output text)
   ATTACK_URL=$(terraform output -raw code_runner_url) pnpm --filter code-runner test attacks
   ```

7. Give the API `CODE_RUNNER_URL` (`terraform output -raw code_runner_url`) and `CODE_RUNNER_SECRET`.

Every month: steps 2, 4 and 5 again, for the fixes of Ubuntu, Java and AWS. For a new secret, raise `secret_version`, apply, and copy it to the API.
In between, Java and C++ do not work.

**Everybody can call the address.** Without the secret nothing starts, but each call costs a little: up to 200 USD a month if somebody does
it day and night. `terraform apply -var programs_at_once=0` closes the door.

To delete it, first the image, which Terraform does not know:

```bash
aws lambda-microvms delete-microvm-image --region ap-south-1 --image-identifier "$(terraform output -raw image_arn)"
terraform destroy
```

## Delete staging

Terraform knows only what it made. Load balancers, disks and the nodes of Karpenter were made by Kubernetes. **If you skip step
1, they go on running and costing money, and the network cannot be deleted.**

```bash
# 1. Let Kubernetes clean up. First Argo CD, or it puts everything back.
kubectl scale statefulset,deployment --all -n argocd --replicas=0
kubectl delete gateway --all -A
kubectl delete namespace quickdraw                # a running interview may hold this up for an hour
kubectl get svc -A | grep LoadBalancer            # wait until this shows nothing
kubectl delete prometheus,alertmanager --all -n monitoring
kubectl delete deployment,statefulset --all -n monitoring
kubectl delete pvc --all -A
kubectl delete pdb --all -A                       # or the nodes wait up to two hours for each other
kubectl delete nodepools --all
kubectl get nodeclaims,pv                         # wait until this shows nothing
kubectl delete ec2nodeclass --all                 # Karpenter then deletes what it made in IAM

# 2. The rest
cd infra/terraform/envs/staging
terraform destroy

# 3. Look, with your own eyes
bash ../../scripts/leftovers.sh
```

Then remove `load_balancer_hostname` and `email_dns` of staging in `cloudflare` and apply. Otherwise your address points to nothing. The next
staging gets other `email_dns`, and new passwords for RabbitMQ and Kafka.

`leftovers.sh` only looks. It asks AWS for each kind of thing that costs money, in Mumbai and Hyderabad. After staging alone,
these are fine: the repositories, the buckets `quickdraw-tfstate-...` and `quickdraw-cloudtrail-...` of `bootstrap`, and everything that is called
`quickdraw-code-runner`, if you have it. Look at Billing
> Bills again two days later: the numbers of AWS come late.

The logs `/aws/eks/quickdraw-staging/cluster` sometimes come back, because the cluster writes a last line. Then delete them by hand:
`aws logs delete-log-group --log-group-name /aws/eks/quickdraw-staging/cluster`

If the cluster is gone but servers, disks or load balancers are left, delete them in the EC2 console. Their name or tags say
`quickdraw-staging`. Then run `terraform destroy` again.

## Delete production

It is protected on purpose.

1. Turn off the protection: `terraform apply -var deletion_protection=false`. For the load balancer, set
   `loadBalancer.deletionProtection: false` in `infra/helm/gateway/values-production.yaml`, merge it, and wait until Argo CD has
   applied it. Do this before you stop Argo CD, or the load balancer cannot be deleted.
2. **To keep the last copy of the database, keep its key.** Without the key nobody can open the copy, and Terraform deletes the key
   30 days later. Take it out of Terraform's memory (it then costs 1 USD a month, until you delete it by hand):
   `terraform state rm module.platform.aws_kms_key.data module.platform.aws_kms_alias.data`
3. Do the steps for staging in `envs/production`. RDS makes a last copy of the database, `quickdraw-production-final-...`.
4. Terraform stops at the backup vaults and at the buckets of Loki and Tempo, because there is something in them. Empty them in the
   console and run `terraform destroy` again.
5. The last copy and the old backups cost 0.095 per GB a month until you delete them: RDS > Snapshots, and RDS > Automated backups.

## Delete everything

1. Destroy the environments, `code-runner` (its image first, see there), then `cloudflare`. The picture bucket of production has to be emptied by hand.
2. In `bootstrap`: `terraform apply -var delete_images_on_destroy=true`.
3. Take the memory out of the bucket: delete `backend.tf`, then `terraform init -migrate-state`.
4. In the S3 console, *Empty* the bucket `quickdraw-tfstate-...`. This cannot be undone.
5. `terraform destroy`. This also removes the budgets, so do it last.
6. `bash ../scripts/leftovers.sh` must show nothing any more. Keys show up as waiting for their deletion, which is free.

## Rules that keep the price down

- **Old Kubernetes costs six times as much**: 0.60 an hour in place of 0.10, once a version is older than 14 months. That cannot
  happen here: with `support_type = "STANDARD"` AWS updates the cluster instead. Better do it yourself before:
  [1.36 is fine until 2027-08-02](https://docs.aws.amazon.com/eks/latest/userguide/kubernetes-versions.html). Change `kubernetes_version` by
  one step, on staging first, and check that Karpenter and the others in `infra/helm` know that version.
- Old PostgreSQL costs extra as well. `engine_lifecycle_support` refuses that in the same way.
- Read replicas cost as much as the database. PostgreSQL cannot have them while RDS keeps the admin password, so with
  `read_replica_count` above 0 Terraform makes the password and puts it into `quickdraw/<env>/database-admin`.

## Privacy

The address of the drawing server holds a login (`?token=`). So on Cloudflare:

- a rule turns off all firewall events for that host, because an event keeps the request that caused it. That also turns off the
  limits there, and Envoy has to have its own;
- there is no Logpush, no Worker and no other log of requests or bodies in here. Do not add one.

Not certain: the docs of Cloudflare do not say whether the samples in *Security Analytics* and the events of its protection against
floods show the part after the `?`. Both cannot be turned off. Only you see them, and the logins are short. The real fix is to
send the login in the first message, and not in the address.

## Tests

They need no account and build nothing.

```bash
terraform fmt -check -recursive infra/terraform
terraform init -backend=false && terraform validate && terraform test    # in each folder
terraform test -test-directory=tests-full -var-file=full.tfvars          # in envs/production, the version with three zones
```
