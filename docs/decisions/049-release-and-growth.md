# ADR 049: Publishing the Images, and a Key for the Load Tests

## Status
Accepted, and off until the two variables for AWS are set on GitHub. No image has been pushed yet.

## Context
Nothing could be released to AWS: the images were built and checked on GitHub, and then thrown away (ADR 044). The chart takes one tag for all servers, the commit that they were built from. ECR refuses to change a tag that it has.

The repository will be public. Everybody can open a pull request then, and read the logs.

## Decision
**`publish-images.yml` runs on `main` and by hand, never on a pull request.** It calls `images.yml`, which builds, starts and scans the images as for a pull request. So `main` is built once and not twice.

**What was checked is what gets pushed.** The checked images are kept as files for a day, and a second job pushes these files. A new build could already be something else.

**Only this second job can log in at AWS.** It runs a script of our own and Docker, and nothing from npm. No key of AWS is stored: GitHub shows a pass that Terraform trusts only for `main` (`infra/terraform/bootstrap/github.tf`). Its role may push to our six repositories and do nothing else. That was enough, so no right was added.

**All servers or none.** When one of the five fails its check, none is pushed, because the chart could not use the others. The code runner goes on its own.

**Nothing is pushed twice.** A tag that is there is left alone, so a run that broke can be started again. For the fixes of Linux there is a switch that builds the same commit from nothing. Its tag gets a number at the end.

**A commit that changes no server builds nothing.** Before, each one on `main` built all six images, also when only the site had changed.

**ECR never deletes what production runs.** It kept the newest 15 images, whatever was in use. Now every change of a server makes one, so a busy week could have deleted the image of production, and nobody would have seen it until a new machine could not load it. So a release gives its images a second tag: `keep-released-images.yml` runs when `values-production.yaml` changes on `main`, and adds `production-<commit>`. A rule of its own keeps the last 20 of these, and ECR does not let a later rule touch them. The same workflow says so when a release names an image that does not exist. The others are kept up to 50 of each kind. An image is pushed without extra entries about its origin, because ECR counts each of them as an image.

**The chart has a place for the key of the load tests** (ADR 046): `loadTest.publicKey`. With it, the servers take the logins of the made-up people and no others. That would open every account, so there are two locks. The chart cannot be filled in when the environment is not `staging`, when the name of the database does not start with `load`, or when somebody puts in the private key. And the file that the servers load looks at the name of the database again.

## Alternatives
- **One job that builds and pushes.** Simpler, but the packages from npm would run next to the login of AWS.
- **A workflow that starts when `images.yml` is done (`workflow_run`).** It also starts after a pull request, and looks like `main` to AWS. One forgotten line would open the door.
- **Build again from the cache in the second job.** No files to keep, but when the cache is gone it pushes something that nobody checked.

## Consequences
- **The number of the AWS account can be read in the log** once the repository is public, because GitHub writes variables into it. The rest of the log hides it. The number opens nothing by itself. To hide it everywhere, make it a secret with the same name, and write `secrets.` in place of `vars.` in the job that pushes. The conditions can only look at `AWS_REGION` then.
- While the repository is private, the free plan of GitHub counts the kept files: about 1 GB for a day, each time.
- After a push AWS also scans each image. Nobody is told what it finds.
- **What was not tried:** the workflow has never run on GitHub, and nothing was pushed to a real ECR.
