# ADR 045: The Platform on AWS

## Status
Accepted, and nothing of it has been built. The live app stays on Vercel, Render and Neon. It moves only when the owner says so, and there is a tested way back (ADR 043).

## Context
On Render there is one drawing server and one API. An update disconnects everybody at the same moment, a crash takes everything down, and nobody can add a server when many people come. The goal is 1,000 people at once, later 10,000, without a break during updates.

## Decision
**Terraform describes the accounts, and Argo CD what runs in the cluster.** Terraform makes the network, Kubernetes (EKS), PostgreSQL (RDS), Valkey and the empty secrets. After that, Argo CD compares the cluster with Git and makes it the same. Nobody changes anything by hand, and a pull request shows each change before it happens.

**Two environments from the same description.** Staging is small, and is built for some hours and deleted again. Production has a lean and a full form. The full one has three zones, and a second database that takes over.

**The way in:** Cloudflare, a load balancer (NLB), Envoy, our servers. The load balancer takes only the addresses of Cloudflare, and Envoy asks for a certificate that only our Cloudflare has. So nobody gets around the firewall there.

**The site stays on Vercel**, and login, video and voice stay with Clerk, Stream and LiveKit. They are the hardest parts to run ourselves, and they are not what limits us.

**An update shows itself to a few people first.** The API gives 5, 25 and 50% of the requests to the new version. The drawing servers change one after another, because people stay on the server they are on. Argo Rollouts looks at errors, speed and crashes meanwhile, and goes back by itself.

**Two numbers decide how many servers run.** For the API it is the processor. For the drawing server it is open connections (KEDA), because a server full of quiet people needs memory and hardly any processor. Karpenter starts and stops machines, with a fixed limit, so that a mistake cannot start them without end.

**PgBouncer stands before PostgreSQL.** Each new server would open connections of its own, and a small database allows only about a hundred. Changes to the tables go around it, because Prisma holds a lock during the whole change.

**Each server may do only what it needs.** It has its own role at AWS, its own secret, and network rules that name whom it may talk to. No keys of AWS are kept anywhere.

**No login gets into the logs.** The address of the drawing server holds one. Envoy writes down only named fields, and the collector removes logins and AI keys from everything else. Two tests send real-looking keys through both and look if one comes out.

**Off until somebody needs them:** the worker, RabbitMQ, Amazon SES, reminders at AWS (ADR 039), and our own code runner (ADR 040). Each has one switch.

## Alternatives
- **ECS or App Runner.** Less to look after. But Argo Rollouts, KEDA and Envoy Gateway need Kubernetes, and the owner wants to learn and show that.
- **Everything in Terraform, also what runs in the cluster.** One tool less. But Terraform changes things only when somebody runs it, and does not notice when something is different later.
- **An AWS load balancer that reads requests (ALB) and no Envoy.** It cannot leave the login out of its log.
- **A service mesh (Linkerd) from the start.** It encrypts between the servers. It comes with the step for 10,000 people, together with Kafka and read replicas (ADR 049).

## Consequences
- **What was checked, all without an account:** Terraform with made-up answers of AWS, all charts against the real descriptions of their fields, the alerts, and the real Envoy and log collector.
- **What nobody has seen yet:** whether AWS accepts it all, how long it takes, and whether the numbers for memory and scaling are right. The first run in staging shows it, and then the load tests (ADR 046).
- Kubernetes costs money at night too, also when nobody is there. `infra/terraform/README.md` has the prices.
- The images are only for `linux/amd64`. The workflow that puts them into ECR came later (ADR 049).
- The numbers of the voice interviewer are not measured.
- While the repository is private, Argo CD needs a key to read it.
- A new setting in an `.env.example` also has to be in the chart. A check fails when it is forgotten.
