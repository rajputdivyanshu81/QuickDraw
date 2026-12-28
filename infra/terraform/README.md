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
  It is probably also too small for all this: [its machines](https://docs.aws.amazon.com/us_en/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html) do not include ours.
  Step 1 says when to change to the paid one.
- **Cloudflare credits do not pay for a domain name**, and after one year Cloudflare uses your card. That is what the
  [startup program](https://www.cloudflare.com/startups/) says. If your credits come from somewhere else, read their terms.
- You need a **domain on Cloudflare** for the API and the drawing server. Without one, only the picture bucket works.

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
in staging, and in production 12 on Spot plus 8 others. Those 20 as t3a.large at the full price are 10 machines, 0.49 an hour or
360 a month. Spot costs less, and other types cost more. These limits are the only real brake, so think before you raise them.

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
| `cloudflare` | Picture buckets, addresses, firewall. Not used yet: Turnstile, and addresses with a login for Grafana and Argo CD | Second, and again when the load balancer has its address |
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

1. **Programs.** You have Git Bash, Node and Docker already. In PowerShell:

   ```powershell
   winget install Hashicorp.Terraform Helm.Helm Amazon.AWSCLI
   winget install --id Kubernetes.kubectl -e --version 1.36.4     # the newest one does not fit our Kubernetes
   ```

   Then open a new window. `terraform version` must say 1.11 or more, and `kubectl version --client` between 1.35 and 1.37: it may be
   [one version away](https://kubernetes.io/releases/version-skew-policy/#kubectl) from our Kubernetes 1.36. An older one comes from Docker Desktop. Then update
   that, or put the folder of the new one before it in `PATH`. Keep 5 GB of the disk free: Terraform probably keeps a copy of the AWS provider
   (800 MB) for each part.
2. **As the root user of AWS, only once:** turn on MFA. Then Account > *IAM user and role access to Billing information* > Edit > *Activate IAM access*, or
   nobody else [sees anything about money](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/control-access-billing.html). Then make an IAM user or role
   for yourself, with MFA and the policy `AdministratorAccess`, and do not work as root any more.
3. Log in on your computer (`aws configure sso` or `aws login`) and check who you are, with the first block of [Step by step](#step-by-step).
4. Open Billing > Cost Explorer once. Without that, the watch for unusual spending cannot be made. It needs up to a day.
5. **Ask for more processors**, some days before you need them. It costs nothing. A new account may run only
   [5 of each kind](https://docs.aws.amazon.com/ec2/latest/instancetypes/ec2-instance-quotas.html) at once, or even fewer. In Mumbai, under Service Quotas > Amazon EC2, look at two numbers:

   | Name there | Staging uses up to | Production uses up to | Ask for |
   |---|---|---|---|
   | *Running On-Demand Standard (A, C, D, H, I, M, R, T, Z) instances* | 4 | 22 | 32 |
   | *All Standard (A, C, D, H, I, M, R, T, Z) Spot Instance Requests* | 6 | 4 | 16 |

6. Once per account, so that Spot machines work (an error that it exists already is fine):
   `aws iam create-service-linked-role --aws-service-name spot.amazonaws.com`

## Step by step

All commands are for Git Bash, if nothing else is written there. **In every new window**, opened in the folder of the project:

```bash
mkdir -p /c/tf/cache
export TF_PLUGIN_CACHE_DIR=C:/tf/cache           # big downloads stay out of OneDrive
# Only after `aws configure sso`, with the name that you gave it: export AWS_PROFILE=...
aws sts get-caller-identity                      # an error: log in again
```

**Each block begins with two lines: the folder of a part, and `TF_DATA_DIR`**, where Terraform notes down whose memory it uses. Each part
needs its own. If Terraform says `Backend configuration changed` or `Backend configuration block has changed`, it is the one of another part. Stop, and run the two lines again.
**Do not use `-migrate-state` or `-reconfigure` then**, although Terraform offers them: the memory of one part would land in the place of another.

**Run the lines of a block one after the other, and read every plan before you type yes.** Files named `terraform.tfvars` and `backend.hcl` hold your own values, and git
ignores them. `cp -n` never writes over them, so you can run a block again.

### 1. bootstrap: first the emails about money

```bash
cd "$(git rev-parse --show-toplevel)/infra/terraform/bootstrap"
export TF_DATA_DIR=C:/tf/bootstrap
cp -n terraform.tfvars.example terraform.tfvars  # fill it in, then go on
terraform init
terraform apply                                  # costs some cents a month
```

If it says `Limit exceeded on dimensional spend monitor creation`, AWS has made that monitor for you already. Find it with
`aws ce get-anomaly-monitors --region us-east-1` and set `existing_anomaly_monitor_arn`. Is there another project in this account that GitHub logs in to?
Then `aws iam list-open-id-connect-providers` shows `token.actions.githubusercontent.com`: set `github_login_exists = true`.

Then, in the same window, move Terraform's memory into the bucket that you just made. Here `-migrate-state` is right:

```bash
cp -n backend.tf.example backend.tf              # fill in the number of your account, then go on
terraform init -migrate-state
```

Check that the three budgets are there before you go on: Billing > Budgets. Only then, if your account has the Free plan, change to the paid one:
[Upgrade plan](https://console.aws.amazon.com/billing/home?#/freetier/upgrade). From then on AWS can take money from your card.

Now GitHub may put images into ECR, and needs to know where. Settings > Secrets and variables > Actions. First under *Secrets*:
`AWS_ACCOUNT_ID` with your 12 numbers. Then under *Variables*: `AWS_REGION` with `ap-south-1`, which switches it on. No key is needed. Then Actions >
*Publish images* > *Run workflow*, on `main`. It takes all six images and shows their tag and digests at the end. From then on each change of a server on `main` does this by itself. To stop it, delete the variable.
Everybody can read the log of a public repository. GitHub hides secrets in it and not variables, so the number has to be a secret.

### 2. cloudflare: buckets and addresses

First in the dashboard:

- [R2](https://developers.cloudflare.com/r2/get-started/) > Overview: finish the checkout. Without it, no bucket can be made. It costs nothing below the free amounts above.
- Make an API token with these rights, and nothing else: Workers R2 Storage and Turnstile (account, edit). With a domain also DNS, Zone Settings, Zone WAF, and
  SSL and Certificates (zone, edit).

```bash
cd "$(git rev-parse --show-toplevel)/infra/terraform/cloudflare"
export TF_DATA_DIR=C:/tf/cloudflare
export CLOUDFLARE_API_TOKEN=...                  # only in this window, in no file
cp -n terraform.tfvars.example terraform.tfvars
cp -n backend.hcl.example backend.hcl            # fill in both, then go on
terraform init -backend-config=backend.hcl
terraform apply                                  # costs nothing
```

"Apply `cloudflare` again" below always means this block.

Now the keys, by hand, because Terraform would keep them in its memory. Make a folder for them outside of OneDrive, `mkdir -p ~/quickdraw-secrets`,
and keep a copy in your password manager:

- R2 > Manage API tokens: *Object Read & Write*, only for the bucket of this environment. That is `R2_ACCESS_KEY_ID` and
  `R2_SECRET_ACCESS_KEY`.
- SSL/TLS > Origin Server > Create certificate, for `*.example.com` and `example.com` with your own domain. Save the two texts there as
  `tls.pem` and `tls-key.pem`. The key is shown only once.
- The certificate with which Cloudflare shows Envoy that a request comes from us:

  ```bash
  cd ~/quickdraw-secrets
  # Without the first word, Git Bash takes /CN= for a folder
  MSYS_NO_PATHCONV=1 openssl req -x509 -newkey rsa:4096 -nodes -days 3650 -subj "/CN=quickdraw-ca" -keyout ca-key.pem -out ca.pem
  MSYS_NO_PATHCONV=1 openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=quickdraw-cloudflare" \
    -addext "basicConstraints=critical,CA:FALSE" -CA ca.pem -CAkey ca-key.pem -keyout client-key.pem -out client.pem
  openssl verify -CAfile ca.pem client.pem       # client.pem: OK
  cd -                                           # back to the project
  ```

  Upload `client.pem` and `client-key.pem` under SSL/TLS > Origin Server > Authenticated Origin Pulls > *Zone-level*
  ([more](https://developers.cloudflare.com/ssl/origin-configuration/authenticated-origin-pull/set-up/zone-level/)). Then set `origin_pulls = true` and apply `cloudflare` again.

### 3. An environment

**It costs money from `terraform apply` until you delete it: staging 8.40 USD a day, production 11.40, or 22.20 in full.** So first do
[everything that does not need it](../README.md#1-what-you-can-do-before-the-money-starts): images, settings, the files for the secrets. And wait until AWS has
said yes to more processors, and for SES to [emails](#emails-reminders-and-rabbitmq).

What to write into `terraform.tfvars`:

- `cluster_admin_arns`: what `aws sts get-caller-identity` shows, if it has `:user/` in it. With SSO it shows an `assumed-role`, which does not
  work here. This shows the right one:
  `MSYS_NO_PATHCONV=1 aws iam list-roles --path-prefix /aws-reserved/sso.amazonaws.com/ --query "Roles[].Arn" --output text`
- `cluster_api_allowed_cidrs`: the address of your internet connection. **At home it changes now and then. Then every `kubectl` waits and fails**,
  maybe just when you want to delete everything. Write in the new one and apply again.
- `database_major_version`: when you will [move data here](../../docs/runbooks/move-servers.md), the version of the old database.

```bash
cd "$(git rev-parse --show-toplevel)/infra/terraform/envs/staging"
export TF_DATA_DIR=C:/tf/staging
cp -n terraform.tfvars.example terraform.tfvars
cp -n backend.hcl.example backend.hcl            # fill in both, then go on
terraform init -backend-config=backend.hcl
terraform apply                                  # after your yes it costs money
aws eks update-kubeconfig --region ap-south-1 --name quickdraw-staging
kubectl get nodes                                # two machines (in full three), all Ready
```

For production write `production` in place of `staging` everywhere. **The full version needs `-var-file=full.tfvars` at every apply**, also
when only your address has changed. Without it Terraform makes production lean again, and takes away a zone and the standbys. Before the first time,
turn on Hyderabad (ap-south-2) under Account > AWS Regions.

### 4. Users in the database

The admin password changes every week, so the apps get users of their own. One owns the tables and runs the migrations. The
other can only read and write rows.

```bash
cd "$(git rev-parse --show-toplevel)/infra/terraform/envs/staging"
export TF_DATA_DIR=C:/tf/staging
terraform output platform                        # nothing secret. Under database are host and admin_secret_arn.
# The address has a ! in it, so it needs '' and not ""
aws secretsmanager get-secret-value --region ap-south-1 --secret-id 'ADMIN_SECRET_ARN' --query SecretString --output text
```

The next command needs a real terminal, so open PowerShell for it. It asks for the password that you just got. Paste it before you press Enter for the first time.

```powershell
kubectl run psql -n default --rm -it --image=postgres:17-alpine -- psql "host=HOST dbname=quickdraw user=quickdraw_admin sslmode=require"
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
```

Then these two, **one after the other**. Each asks twice for a new password: the ones from your files (step 5). `\q` ends it.

```text
\password quickdraw_owner
\password quickdraw_app
```

### 5. Fill in the secrets

One JSON file for each app, `~/quickdraw-secrets/staging/<name>.secret.json`. After a destroy they are gone from AWS, so keep the files for the
next session. Which names there are, and what is in each, is in the table of [infra/README.md](../README.md#1-what-you-can-do-before-the-money-starts).
`DATABASE_USER` is `quickdraw_owner` in `migrations`, and `quickdraw_app` everywhere else.

A certificate has many lines, which JSON does not allow. This makes `gateway` from the three files of step 2:

```bash
mkdir -p ~/quickdraw-secrets/staging && cd ~/quickdraw-secrets
node -e 'const read = (file) => require("fs").readFileSync(file, "utf8"); console.log(JSON.stringify({ TLS_CRT: read("tls.pem"), TLS_KEY: read("tls-key.pem"), ORIGIN_PULL_CA: read("ca.pem") }))' > staging/gateway.secret.json
cd -                                             # back to the project
```

When staging runs:

```bash
# Terraform made the password of Valkey. Copy REDIS_URL from here into two files: http-backend and ws-backend. It is new after every destroy.
aws secretsmanager get-secret-value --region ap-south-1 --secret-id quickdraw/staging/redis --query SecretString --output text
```

```bash
cd ~/quickdraw-secrets/staging
for file in *.secret.json; do                    # shows one name for each file
  aws secretsmanager put-secret-value --region ap-south-1 --secret-id "quickdraw/staging/${file%.secret.json}" --secret-string "file://$file" --query Name --output text
done
cd -                                             # back to the project
```

### 6. Argo CD and Helm, then the addresses

[infra/README.md](../README.md) says how. Of all this it needs only two things: the number of your account and the address of the
database. All other names follow from them, so nothing has to be changed after a destroy.

When the load balancer of **staging** has an address (`kubectl get gateway -A`), put it into `load_balancer_hostname` of staging and apply `cloudflare`
again. Not for production: there you change the two records by hand, on [the day of the move](../../docs/runbooks/move-servers.md).

## The next session

Staging was deleted, and you want it again:

1. Open a new window, log in, and look whether your internet address is still the one in `terraform.tfvars`: `curl https://checkip.amazonaws.com`
2. Build it: the block of [step 3](#3-an-environment). It costs money from here on.
3. Make the [users in the database](#4-users-in-the-database) again, with the same passwords.
4. Copy the new `REDIS_URL` into your two files, and [upload all secrets](#5-fill-in-the-secrets) again.
5. [Argo CD](../README.md#3-argo-cd-once-by-hand) and the root file.
6. The new address of the load balancer, as in [step 6](#6-argo-cd-and-helm-then-the-addresses).
7. The same day: [delete it](#delete-staging).

## Emails, reminders and RabbitMQ

All three are off. Why there are three, and what the servers do with them, is in [ADR 039](../../docs/decisions/039-background-work.md). Each is a line in
`messaging` in `terraform.tfvars` of the environment, and works without the others. In this order:

1. Only for SES, and **days before you build anything**: a new account may only write to addresses that it has confirmed. Ask for more in the console,
   in Mumbai, SES > Account dashboard > [*Request production access*](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html). A new account
   sees a wizard there. Do not use it: it also makes a domain, and Terraform cannot make one that exists. Take the command on the page behind this link, with
   `--region ap-south-1`. AWS wants to know what you send and what you do with bounces. It answers within 96 hours, or later if it has questions. Until they say yes, stop here and keep Brevo.
2. Set `messaging` as in `terraform.tfvars.example`, still without `api_hostname`, and apply. AWS sends an email to `alarm_email`. Click on
   its link, or no alarm ever reaches you.
3. Only for SES, and before the others:
   - The domain needs three records, or SES sends nothing. `terraform output platform` shows them under `email_dns`. Put them into
     `cloudflare/terraform.tfvars` and apply `cloudflare` again, in a new window. Some minutes later this says `true`:
     `aws sesv2 get-email-identity --region ap-south-1 --email-identity mail-staging.example.com --query VerifiedForSendingStatus`
   - An account can have a domain only once, so staging needs another one than production.
   - Put `EMAIL_EVENTS_TOPIC_ARN` into the secret `http-backend` (`terraform output platform`, under `app_settings`), and wait until the API runs with it.
     Then set `api_hostname` and apply again. AWS asks the API once if it wants to hear of emails that come back, and the API answers by
     itself. If this fails after five minutes, AWS did not reach `https://<api_hostname>/email-events`.
   - Only now `app_settings` also has `EMAIL_PROVIDER`, which makes the servers use SES. **Do not set it earlier**: bounces would be lost, and AWS
     stops an account with too many. Try it with `success@simulator.amazonses.com` and `bounce@simulator.amazonses.com`.
4. `app_settings` shows what each server needs, with the right names. Put it into the secrets `http-backend` and `worker`, because it names your
   account. With SES, `EMAIL_FROM` has to be an address of the new domain. `RABBITMQ_URL` is in `quickdraw/<env>/rabbitmq`. `EMAIL_TASK_SECRET` you make up,
   the same for both.
5. Turn on the worker, and then its part of the API: [infra/README.md](../README.md#emails-in-the-background).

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
2. The image comes from GitHub: Actions > *Publish images* > *Run workflow*, with *Build everything again* for the newest fixes. At the end it shows the digest of
   `quickdraw/code-runner`. By hand it goes like this. AWS can only read layers with gzip, which is what Docker does by itself.

   ```bash
   cd "$(git rev-parse --show-toplevel)"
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
   cd "$(git rev-parse --show-toplevel)/infra/terraform/code-runner"
   export TF_DATA_DIR=C:/tf/code-runner
   cp -n terraform.tfvars.example terraform.tfvars
   cp -n backend.hcl.example backend.hcl            # fill in both, then go on
   terraform init -backend-config=backend.hcl
   terraform apply
   ```

5. In the same window: the image of the machines. **This script was never run against AWS**, only against a made-up one. Why it is not in Terraform is in `image.tf`.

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

To delete it, first empty `CODE_RUNNER_URL` **and** `CODE_RUNNER_SECRET` wherever the API runs, also at Render. Then Java and C++ go to the public services
again. With only one of the two empty, they stop. After that the image, which Terraform does not know, and the rest:

```bash
cd "$(git rev-parse --show-toplevel)/infra/terraform/code-runner"
export TF_DATA_DIR=C:/tf/code-runner
terraform init -backend-config=backend.hcl
aws lambda-microvms delete-microvm-image --region ap-south-1 --image-identifier "$(terraform output -raw image_arn)"
terraform destroy
```

## Delete staging

Terraform knows only what it made. Load balancers, disks and the nodes of Karpenter were made by Kubernetes. **If you skip step
1, they go on running and costing money, and the network cannot be deleted.**

**First look where you are.** The commands below delete whatever cluster you are in, also production.

```bash
aws eks update-kubeconfig --region ap-south-1 --name quickdraw-staging
kubectl config current-context                    # must end in cluster/quickdraw-staging. If not, stop.
kubectl get nodes                                 # no answer? Your internet address has changed, see step 3
```

Then one line after the other:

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
cd "$(git rev-parse --show-toplevel)/infra/terraform/envs/staging"
export TF_DATA_DIR=C:/tf/staging
terraform init -backend-config=backend.hcl
terraform destroy

# 3. Look, with your own eyes
bash ../../scripts/leftovers.sh
```

Then take out what belonged to this staging:

- `load_balancer_hostname` and `email_dns` of staging in `cloudflare/terraform.tfvars`, and apply `cloudflare` again. Otherwise your address points
  to nothing. The next staging gets others, and new passwords for RabbitMQ and Kafka.
- `api_hostname` in `envs/staging/terraform.tfvars`, if you had emails through SES. With it the next staging fails, because AWS calls an API that is
  not there yet.

`leftovers.sh` only looks. It asks AWS for each kind of thing that costs money, in Mumbai and Hyderabad. After staging alone,
these are fine: the repositories, the buckets `quickdraw-tfstate-...` and `quickdraw-cloudtrail-...` of `bootstrap`, and everything that is called
`quickdraw-code-runner`, if you have it. Look at Billing
> Bills again two days later: the numbers of AWS come late.

The logs `/aws/eks/quickdraw-staging/cluster` sometimes come back, because the cluster writes a last line. Then delete them by hand:
`MSYS_NO_PATHCONV=1 aws logs delete-log-group --region ap-south-1 --log-group-name /aws/eks/quickdraw-staging/cluster`

If the cluster is gone but servers, disks or load balancers are left, delete them in the EC2 console. Their name or tags say
`quickdraw-staging`. Then run `terraform destroy` again.

## Delete production

It is protected on purpose. **First look where you are**, with the block of that name in [Delete staging](#delete-staging), but for `production`. If your internet
address has changed, write the new one into `terraform.tfvars` now, and step 1 applies it.

1. Turn off the protection. **The full version also needs `-var-file=full.tfvars` here**, or Terraform first makes it lean:

   ```bash
   cd "$(git rev-parse --show-toplevel)/infra/terraform/envs/production"
   export TF_DATA_DIR=C:/tf/production
   terraform init -backend-config=backend.hcl
   terraform apply -var deletion_protection=false
   ```

   For the load balancer, set `loadBalancer.deletionProtection: false` in `infra/helm/gateway/values-production.yaml`, merge it, and wait until
   `kubectl get svc -n envoy-gateway-system -o yaml | grep deletion_protection` says `false`. Do this before you stop Argo CD, or the load balancer cannot be deleted.
2. **To keep the last copy of the database, keep its key.** Without the key nobody can open the copy, and Terraform deletes the key
   30 days later. Take it out of Terraform's memory (it then costs 1 USD a month, until you delete it by hand):
   `terraform state rm module.platform.aws_kms_key.data`
   **After this only `terraform destroy` in this folder, no `apply`:** it would make a new key, and put a new, empty database in the place of the old one.
3. Do all steps of [Delete staging](#delete-staging) with `production` in place of `staging`: the cluster, the folder and `TF_DATA_DIR`. RDS makes a
   last copy of the database, `quickdraw-production-final-...`.
4. Terraform stops at the backup vaults and at the buckets of Loki and Tempo, because there is something in them. Empty them in the
   console and run `terraform destroy` again.
5. The last copy and the old backups cost 0.095 per GB a month until you delete them: RDS > Snapshots, and RDS > Automated backups.
6. AWS keeps the names of the secrets for 14 days. To build production again before that, first delete each one for good:
   `aws secretsmanager delete-secret --region ap-south-1 --secret-id quickdraw/production/NAME --force-delete-without-recovery`

You do not come back to AWS? Then go on with the next part: the images, the audit log and the bucket of Terraform still cost a little.

## Leave AWS, keep Cloudflare

**Pictures of the live site may be in R2, wherever the servers are. So `cloudflare` stays.** But Terraform's memory of it is in a bucket at AWS, and has to
move before you delete that.

1. Destroy the environments, and `code-runner` (its image first, see there).
2. Move the memory of `cloudflare` to your computer:

   ```bash
   cd "$(git rev-parse --show-toplevel)/infra/terraform/cloudflare"
   export TF_DATA_DIR=C:/tf/cloudflare
   export CLOUDFLARE_API_TOKEN=...
   terraform init -backend-config=backend.hcl
   terraform state list                             # names the buckets. If it shows nothing, stop.
   printf 'terraform {\n  backend "local" {}\n}\n' > backend_override.tf
   terraform init -migrate-state                    # yes
   terraform state list                             # the same list again. If not, stop: it is still in the bucket.
   terraform plan                                   # says "No changes"
   ```

   From now on `terraform.tfstate` in this folder is the only memory. Git ignores it, because the secret of Turnstile is in it. Keep a copy in your
   password manager, and leave `backend_override.tf` there. When you apply `cloudflare` again, use only `terraform init`, without `-backend-config`.
   If you come back to AWS one day: make the bucket again (`bootstrap`), delete `backend_override.tf`, and run
   `terraform init -migrate-state -backend-config=backend.hcl` once.
3. Now `bootstrap`. Its images go, and its memory moves as well:

   ```bash
   cd "$(git rev-parse --show-toplevel)/infra/terraform/bootstrap"
   export TF_DATA_DIR=C:/tf/bootstrap
   terraform init
   terraform apply -var delete_images_on_destroy=true
   rm backend.tf
   terraform init -migrate-state                    # yes
   terraform state list                             # names the bucket. If not, stop: it is still in there.
   ```

4. In the S3 console, *Empty* the bucket `quickdraw-tfstate-...`. This cannot be undone.
5. `terraform destroy` in the same window. This also removes the budgets, so do it last.
6. `bash ../scripts/leftovers.sh` must show nothing any more. Keys show up as waiting for their deletion, which is free. Did you keep the last copy of
   the database and its key? They are still there and cost money, and no budget warns you any more.

## Delete Cloudflare too

**Only when no app uses the pictures any more. They are gone for good.** Look at Render > `http-backend` > Environment: `R2_BUCKET` must not be
`quickdraw-pictures-production`. The addresses and firewall rules that Terraform made go as well.

1. Empty the bucket of production in the dashboard of Cloudflare: Terraform does not delete it with pictures in it.
2. Destroy the rest. If its memory is still at AWS, `init` also needs `-backend-config=backend.hcl`:

   ```bash
   cd "$(git rev-parse --show-toplevel)/infra/terraform/cloudflare"
   export TF_DATA_DIR=C:/tf/cloudflare
   export CLOUDFLARE_API_TOKEN=...
   terraform init
   terraform destroy
   ```

3. In the dashboard, delete what you made by hand: the tokens and the two certificates.

## Rules that keep the price down

- **Old Kubernetes costs six times as much**: 0.60 an hour in place of 0.10, once a version is older than 14 months. That cannot
  happen here: with `support_type = "STANDARD"` AWS updates the cluster instead. Better do it yourself before:
  [1.36 is fine until 2027-08-02](https://docs.aws.amazon.com/eks/latest/userguide/kubernetes-versions.html). Change `kubernetes_version` in `terraform.tfvars` by
  one step, on staging first, and check that Karpenter and the others in `infra/helm` know that version.
- Old PostgreSQL costs extra as well. `engine_lifecycle_support` refuses that in the same way.
- Read replicas cost as much as the database. PostgreSQL cannot have them while RDS keeps the admin password, so with
  `read_replica_count` above 0 Terraform makes the password and puts it into `quickdraw/<env>/database-admin`.
  Our servers use one replica and only for a few reads, so more than 1 is wasted. [When and how](../../docs/runbooks/larger-database.md)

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
export TF_DATA_DIR=C:/tf/tests                   # not the one of a real part
terraform fmt -check -recursive infra/terraform
terraform init -backend=false && terraform validate && terraform test    # in each folder
terraform test -test-directory=tests-full -var-file=full.tfvars          # in envs/production after the line above: three zones
```
