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

**Karpenter may start far more than the table counts.** Its limits are in `infra/argocd/platform/karpenter-nodes`: 12 processors
in staging, 48 in production plus 32 on Spot. 48 processors as t3a.large are 24 machines, 1.18 an hour or 864 a month, and
other types cost more. Lower these limits: they are the only real brake.

Comes on top, by use:

- Traffic to people: the first 100 GB a month are free, then 0.1093 per GB. Traffic through the NAT gateway: 0.056 per
  GB. Traffic between zones: 0.01 per GB in each direction. Load balancer: 0.006 for each capacity unit an hour.
- Images in ECR: 0.10 per GB a month. State, Loki and Tempo in S3: 0.025 per GB a month.
- t4g and t3a machines may use more than their share of the processor for extra money. For the database that is 0.075
  for each processor hour. For the nodes: not found.
- Copy of the backups in Hyderabad (full only): 0.086 per GB for the way there.
- GuardDuty (off): 30 days free, then 1.10 per GB of network data and 4.40 per million events.
- CloudTrail (on): the first copy of management events is free, only its files in S3 cost something.
- Budgets with emails are [free](https://aws.amazon.com/aws-cost-management/aws-budgets/pricing/).

**Not found:** the price of Spot machines in Mumbai (it changes all the time; staging uses them, so it should be cheaper
than in the table), what AWS Backup itself takes for normal RDS copies (the table uses the price of RDS), and how tax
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
[AWSDataTransfer](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSDataTransfer/current/ap-south-1/index.csv)
</details>

## What is where

| Folder | What | When |
|---|---|---|
| `bootstrap` | The bucket for Terraform's memory, the emails about money, the logins for GitHub, the image store, the audit log | Once, first |
| `cloudflare` | Picture buckets, Turnstile, addresses, firewall, login for Grafana and Argo CD | Second, and again when the load balancer has its address |
| `envs/staging` | Small and quick to delete | For a session |
| `envs/production` | Lean by default. `-var-file=full.tfvars`: three zones, each with a standby | When people need it |
| `modules/platform` | What both environments are made of: network, Kubernetes, database, Valkey, secrets, backups | Not on its own |
| `testing` | Made-up answers of AWS for the tests | |

Images, the audit log and GuardDuty are in `bootstrap` because an account has them once. In staging, a delete would take
away the images of production.

Kafka or Amazon MQ, SES, SNS and EventBridge come later: as `modules/platform/messaging.tf`, with rights for the role
`http-backend` in `app_secrets.tf`.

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
terraform output platform                        # what infra/helm asks for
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

```bash
# Terraform made the password of Valkey. Copy REDIS_URL from here. It is new after every destroy.
aws secretsmanager get-secret-value --secret-id quickdraw/staging/redis --query SecretString --output text
aws secretsmanager put-secret-value --secret-id quickdraw/staging/http-backend --secret-string file://http-backend.secret.json
```

### 6. Argo CD and Helm, then the addresses

`terraform output platform` has what they ask for: account, VPC, roles, address of the database. Put it into the values of
`infra/argocd` and `infra/helm`. The VPC gets a new id after every destroy, the others stay the same. When the load balancer has an address (`kubectl get gateway -A`), put it into `load_balancer_hostname` in
`cloudflare/terraform.tfvars` and apply there again.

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

Then remove `load_balancer_hostname` of staging in `cloudflare` and apply. Otherwise your address points to nothing.

`leftovers.sh` only looks. It asks AWS for each kind of thing that costs money, in Mumbai and Hyderabad. After staging alone,
these are fine: the repositories, and the buckets `quickdraw-tfstate-...` and `quickdraw-cloudtrail-...` of `bootstrap`. Look at Billing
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

1. Destroy the environments, then `cloudflare`. The picture bucket of production has to be emptied by hand.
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
