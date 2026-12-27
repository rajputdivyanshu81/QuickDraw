# ADR 048: A History of the Boards in Kafka

## Status
Accepted. Off until `KAFKA_BROKERS` is set. Not tried on AWS, see the end. Builds on ADR 036, 038, 039 and 041.

## Context
Each part has one job: Redis for what is live, RabbitMQ for tasks, and Kafka for the history of what happened on the boards. PostgreSQL always has the drawings themselves. It only knows how a board looks now, not when somebody drew on it: a drawing has no time there.

Nothing reads this history yet. So it must not cost anything: no drawing may wait for it, and no secret may end up in it.

## Decision

### What is written down
**Three things: the room number, what happened, and when.** `{"room":42,"kind":"shape_added","at":1764547200000}`. The kinds are `shape_added`, `shape_changed` and `shape_deleted`, and nothing else is written: no chat, no code, no steps of an interview, no pointers.

**Not who, not what, and not how much.** No drawing, no text, no user id, no name, no share key. Not the size either: nobody needs it, and the length of a text says something about the text. What is not in there never has to be deleted, and cannot leak.

**The room number is the key**, so all events of a board are in one partition. Events from one server are in order. Two servers that write about the same board at the same moment are only about in order, and `at` is the clock of each server.

**Kept for 30 days, then gone.** Kafka only deletes whole files, once the newest event in them is old enough. A file holds one day at most, so an event is gone after 31 days. When there is so much that the disk could fill up, the oldest go earlier.

### Deleting an account
**There is nothing to delete in Kafka, but the events are not anonymous.** While a board exists, our database knows whose it is. Who has both can see when a board was used, and that is about a person. That is why the time is short.

- After an account is deleted, its boards are gone, and a room number is never given twice. Then the number leads nowhere in our database.
- It still leads somewhere in a backup of the database until that is gone too (up to 35 days), and for somebody who wrote the number of a board down.
- Boards of other people, where this person only took part, stay. Their events never said who it was.
- A deleted board needs nothing either, for the same reasons.

The privacy page does not mention this history. It needs a sentence before the owner turns it on.

### How it is written
**Only after the database has saved and the others have got the drawing.** Nothing waits for Kafka. An event goes into a list in memory, and every half second a batch of up to 1,000 goes out. A deletion that deleted nothing is not an event.

**The list has an end.** With 20,000 events waiting, new ones are thrown away and counted in `quickdraw_history_lost_total`. A batch that Kafka did not take is tried again every 5 seconds. If only the answer got lost, the events are in Kafka twice.

**The Kafka client runs in a thread of its own.** It connects, logs in, packs and waits there. In the client we chose, some odd answers of a broker end in an error that nobody can catch, for example about a topic without partitions. In the main thread that would end the drawing server. Here only the thread ends, and a new one starts. The same when Kafka takes the batch and never answers. The log says once that Kafka is away and once that it is back, and only with a code, because messages of the client can name machines.

**When a server stops, it sends what waits, for 2.5 seconds at most.** This runs next to the goodbye to Redis, after drawings and code are saved. So stopping still takes 24 seconds at most (ADR 038). What is left then is counted in the log.

**A wrong setting stops the server at the start**, with a message that names the setting. A Kafka that is away does not.

### Which client
`@platformatic/kafka` 2.23.0, exactly this version. Looked at on 2026-12-27:

| | Last release | Licence | Native code | |
| --- | --- | --- | --- | --- |
| `kafkajs` | February 2023 | MIT | No | Nobody looks after it any more |
| `@confluentinc/kafka-javascript` | December 2026 | MIT | Yes | Downloads a program while it is installed. A fault in native code ends the whole server, also from a thread |
| `node-rdkafka` | December 2025 | MIT | Yes, built while it is installed | The same, and our images have no compiler |
| `@platformatic/kafka` | December 2026 | Apache 2.0 | Only a small finished helper for checksums. It works without it too | Needs Node 22.22, our image has 22.24 |

It is a young project with a release every week. That is one more reason for the thread and for the exact version. With everything it needs it adds about 11 MB to the image. That is a sum of the sizes in the registry, no image was built.

### The broker on AWS
**Amazon MSK with the smallest standard brokers, one in each zone**, in `infra/terraform/modules/platform/kafka.tf`, off until `kafka = { enabled = true }`.

- **MSK Serverless** has nothing to size, but only lets in who logs in with IAM. The drawing server would need a role and AWS code that signs, only for that. We would also have to make the topic from a program.
- **MSK Express** is made for much more: its smallest machine is several times larger.
- **Kafka in our own cluster (Strimzi)** needs an operator, disks and updates that somebody has to look after, for something that nobody reads yet.

**Login with a name and a password (SCRAM) over TLS.** It works the same with every Kafka, so leaving AWS changes only settings. The password is made on each run, as for Valkey, and never is in the state of Terraform. The user may do everything in this one Kafka, because only this server uses it. A reader should get a user of its own and rules, or log in with IAM.

## What it could be used for
How busy boards are at which hour, whether the guesses in the load tests are right (ADR 046), and how large the servers have to be. It cannot show an old state of a board, and that is on purpose. Nothing uses it now.

## Alternatives
- **A table in PostgreSQL.** The simplest. But every movement of a shape would be one more row in the database that has to stay fast. For a few numbers a day it would be enough, and until somebody has a question, neither is needed. This is the reason why it is off.
- **An outbox:** save the event with the drawing, and send it from there. Nothing would be lost, but every drawing would cost more. For counting, a few lost events do not matter.
- **The client in the main thread.** Less code, and it does not hold against the odd answers above.

## Consequences
- The history has gaps: a server that crashes loses the last half second, and a long failure of Kafka loses what did not fit into the list. Never use it to restore something.
- Turned on, each drawing server has one more thread, with 64 MB for its objects at most. At rest it needs 27 MB more memory. Without the setting, memory is as before (113 MB).
- The topic `quickdraw.board-events` must exist. The server does not make it, because then nobody would have chosen how long it is kept. Terraform makes it on AWS.
- Going back is easy: empty `KAFKA_BROKERS`, and the server is as before.
- **What was tried.** The built server with PostgreSQL and a real Kafka 4.2.2 in Docker, on one busy laptop, with two people in one room. Every drawing was saved and reached the other person in all of these:

  | Kafka | Drawings | In Kafka | Thrown away |
  | --- | --- | --- | --- |
  | Works | 1,000 | 1,000 | 0 |
  | Away at the start | 1,000 | 1,000 | 0 |
  | Stopped in the middle | 1,000 | 1,000 | 0 |
  | Hangs for 45 seconds | 1,500 | 1,517, so 17 are there twice | 0 |
  | Hangs until the list is full | 22,000 | 20,000 | 2,000 |

- **Drawings are not slower.** Two servers ran at the same time, one with a Kafka that hangs and one without the setting. In quiet rounds half of the drawings took 4.6 and 4.8 ms with Kafka, and 4.2 and 4.6 ms without. With a full list it was 3.6 to 4.2 ms and 3.5 to 3.9 ms. When the laptop was busy, both had the same slow moments.
- **Stopping while Kafka hangs** took 2.6 to 3.0 seconds instead of 0.1 to 0.3. In three tries the server was stopped when half of 300 drawings had arrived, and all 300 were saved each time. Their events were given up after the 2.5 seconds, as decided.
- **What was not tried:** Amazon MSK, the login with a name and a password against a real Kafka, more than one broker, and the Terraform files. The AWS documents do not say whether Terraform can make the topic when the login with IAM is off.
