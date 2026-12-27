# ADR 039: Emails and Reminders in the Background

## Status
Accepted. Every part is used only when its settings are there. Without them ADR 029 and the daily job on GitHub stay as they are. Builds on ADR 036 and 038. Not tried on AWS yet, see the end.

## Context
The API sends each email while somebody waits for the answer. When the server stops in the middle, nobody knows what happened to the email. Reminders wait at Brevo, because our server may be asleep when they are due, and every change of a plan has to be taken back there.

On AWS we want Amazon SES. It sends at once and cannot keep an email until later, so reminders need another place to wait.

## Decision
**Three switches, each on its own.** `EMAIL_PROVIDER=ses` sends through SES. `REMINDER_QUEUE_ARN` with `REMINDER_ROLE_ARN` lets reminders wait at EventBridge Scheduler. `RABBITMQ_URL` with `EMAIL_TASK_SECRET` lets a worker send the emails. The libraries for them are not loaded before that.

**`apps/worker` is a new process for the last two.** It uses the code of the API, so there is one place that writes our emails. Any number of copies can run, because the database decides who sends what.

### Reminders
**Only the time waits at the Scheduler.** For each reminder there is one schedule that deletes itself afterwards. It holds the number of the interview, a random batch and the minutes, and nothing about people. The email is written when it is due, from the plan as it is then.

**Nothing has to be taken back.** Every change of the plan gives the interview another batch. A message with an old batch means nothing and is dropped. The same goes for interviews that were cancelled, started or deleted.

**Each person gets each reminder at most once.** SQS can deliver a message twice, also to two workers at once. So each email is claimed in the database just before it is sent, in the same step that checks the plan again. What was surely not sent is tried again. If no answer came, or a worker died after its claim, nobody knows. Then it is not sent again: a missing reminder is better than one that comes many times.

**The Scheduler puts messages into SQS, and the worker takes them.** The other way was SNS, which calls an address of our API. SQS needs no address that is open to the internet. Messages wait while we are down, and repeating and the dead-letter queue are built in. SNS wants an answer within 15 seconds and gives up after its list of tries.

**The daily run stays.** Interviews are handed over 72 hours before they start, as with Brevo. The run also makes schedules again that a stopped server had only claimed. Making one twice makes one.

**Changing the service, in either direction.** `reminderBatch` says who has the reminders of an interview: `aws-…` is the Scheduler, everything else is Brevo. An interview stays where it is until its plan changes or it is over. So nobody is reminded twice, and nobody is forgotten.

1. To AWS: start the worker, then change the settings of the API, then call `POST /reminders/run` once. Leave `BREVO_API_KEY` there for 72 more hours, because plans that change have to be taken back at Brevo.
2. Back to Brevo: change the settings of the API, and call the run once. Leave the worker and the queue there for 72 more hours. The worker still sends what waits.

When all of AWS is turned off at once, nobody sends what waits there. Then `docs/runbooks/move-servers.md` empties `reminderBatch` in the database, and the run gives these interviews to Brevo. Reminders whose time has passed are left out, so nobody gets one twice. One that was due between the two steps is lost.

During a release both settings are used at once for a while. The claim of the batch gives each interview to one of them, and whoever finds another batch there afterwards takes its own back.

### Emails in the queue
**An email is a row in `EmailTask` until it was sent.** The row is saved before the person gets an answer. RabbitMQ only gets its id. A message that gets lost is found by a sweep every 10 seconds, which also sends the email itself when RabbitMQ is away. So between the database and the queue nothing can be lost, and RabbitMQ is only there to be fast.

The row is not saved in one transaction with the plan. If the server stops between the two, the person gets an error or no answer, and can send the invitation again after ten minutes.

**The row is encrypted**, with a key that only the API and the worker have. An invitation needs its link, and we keep only a hash of that everywhere else. The row goes when the email was sent, and after about an hour and a half at the latest while a worker runs. We could also let the worker make the link. Then a second try would send another link than the first, and one of the two would not work.

**Nothing old is sent.** An invitation is written when it is sent. News about a plan that has changed again is dropped, because newer news follows.

**A failure is tried again after 10 seconds, 1, 5, 20 and 60 minutes.** Then the email is given up, and the page does not say "invited" any more. Unless it may have arrived, its link stops too, and it does not count for the day. Reminders that wait already are taken back. Its id goes to `quickdraw.emails.failed`, for an alarm. An address that SES refuses is given up at once.

**These emails come at least once.** If a worker dies after SES took an email and before the row is gone, another one sends it again two minutes later. An invitation that comes twice does less harm than one that never comes.

### Emails that come back
**SES reports them through SNS to `POST /email-events`.** Anybody can call that. So the topic must be ours, the certificate must come from SNS in the region of the topic, and the signature must fit, before anything is believed. A subscription is confirmed only after the same checks.

**We do not write any more to an address that does not exist, or to a person who complained.** We keep a hash of the address, the reason and the date, for a year. It goes with the account of that person, and is in their data. The interviewer reads that this address does not take our emails, and can copy the invitation.

### What stays out of the queue
Deleting files, recordings and accounts. The daily run does it, every step can be repeated, and nobody waits for it (ADR 036). A second way to do the same would only be more to look after. To make it faster, call the run every hour.

RabbitMQ is for tasks and Redis for what is live (ADR 038). We have no use for Kafka yet.

## Alternatives
- **The email itself in RabbitMQ.** One table less, but the link would be readable there, and an email could get lost between the database and the queue.
- **Only the table, without RabbitMQ.** It works, and is what happens when RabbitMQ is away. Emails would go out up to 10 seconds later, and every copy would ask the database all the time.
- **Queues in RabbitMQ that wait before each new try.** The row already knows when it is due.
- **Schedules made when the interview is planned**, also months ahead. The daily run would not be needed for them, but every reminder would need two ways to wait.

## Consequences
- The migration must run before the new servers start. It only adds things.
- `EMAIL_TASK_SECRET` must be the same for the API and the worker. After a change, emails that wait cannot be read. They are given up after an hour and a half, and the page still says "invited". So change it only while `EmailTask` is empty.
- To turn RabbitMQ off, take the settings from the API first, and stop the worker when `EmailTask` is empty.
- With the queue, "sent" on the page means that we will send it. When it is given up, the page only shows that nobody is invited.
- A worker that is killed after an email went out, but before it wrote that down, does not know that it arrived. If all later tries are refused too, the link in that email stops. This needs a crash and then an hour and a half of failures, so we leave it.
- The email about a cancelled interview when somebody deletes their account does not go through the queue. That person has to hear now if it failed.
- With SES and without the Scheduler or a key for Brevo, nobody is reminded. The daily run fails then, so that somebody sees it.
- Turn off the list of blocked addresses at SES itself, for our configuration set. Otherwise addresses are kept in a second place, which the deletion of an account does not reach.
- **What is proven.** Many workers at once, moved, cancelled and started interviews, and both directions of the change were tested on PostgreSQL. A worker was killed in the middle and RabbitMQ was stopped and started, with a real RabbitMQ 4 and the finished servers. Everybody got one email. When we took out the claims, the check of the signature or the check of the plan, tests failed.
- **What is not.** SES, SNS, SQS and the Scheduler were small copies of our own. Nothing was tried on AWS, nor with Amazon MQ or an encrypted connection to it.
