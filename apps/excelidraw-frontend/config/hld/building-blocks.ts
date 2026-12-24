import type { SystemDesignProblem } from "./types";

export const BUILDING_BLOCKS: SystemDesignProblem[] = [
    {
        id: "autocomplete",
        title: "Design an Autocomplete for Search Engines",
        difficulty: "Easy",
        description: "Design the suggestion box of a search engine: as a user types, it shows the searches they most likely want. Suggestions come from what people have searched for before and must keep up with new trends.",
        functionalRequirements: [
            "While the user types, show up to 10 suggestions that start with the text typed so far.",
            "Put the most likely suggestions first, based on how often and how recently people searched for them.",
            "Learn from new searches, so that a phrase that suddenly becomes popular starts to appear.",
            "Never suggest blocked phrases, such as hateful or illegal ones. Staff can add to the blocked list at any time.",
            "Support several languages, and let popular suggestions differ by country."
        ],
        nonFunctionalRequirements: [
            "Low latency: 99% of suggestion requests are answered within 100ms, so the list keeps up with typing.",
            "Highly available: 99.99% uptime. If suggestions fail, the user can still search as normal.",
            "Freshness: a newly trending phrase appears within 15 minutes, and a newly blocked phrase disappears within 5 minutes.",
            "Privacy: text that only a few people have typed, such as a name or phone number, must not be suggested to others."
        ],
        scaleEstimations: [
            "Assume 200 million daily users making 10 searches each: 200M * 10 = 2 billion searches per day.",
            "Assume 5 suggestion requests per search: 2B * 5 = 10 billion requests per day.",
            "Suggestion requests = 10B / 86,400 = ~116,000 per second on average, and ~350,000 per second at a peak of 3 times the average.",
            "Assume 100 million different phrases worth suggesting, 30 bytes each: 100M * 30 bytes = 3GB of plain text.",
            "Assume 1% of searches are phrases never seen before: 2B * 1% = 20 million new phrases per day, or 20M * 30 bytes = 600MB per day.",
            "One answer = 10 suggestions * 30 bytes = 300 bytes, so peak outgoing data = 350,000 * 300 bytes = ~105MB per second."
        ]
    },
    {
        id: "load-balancer",
        title: "Design a Load Balancer",
        difficulty: "Easy",
        description: "Design a load balancer that sits in front of a large group of web servers and gives each incoming request to one of them. Users see a single address and should not notice when a server fails, is added or is taken away.",
        functionalRequirements: [
            "Accept HTTP and HTTPS requests at one address and pass each one to a server that can handle it.",
            "Share the work fairly, including when some servers are bigger than others or some requests take much longer.",
            "Stop sending requests to a server that has failed or become very slow, and use it again once it recovers.",
            "Let operators add or remove servers while the system is running, without cutting off requests in progress.",
            "Let operators send different paths or host names to different groups of servers, and keep a user on the same server when an app needs it."
        ],
        nonFunctionalRequirements: [
            "Highly available: 99.99% uptime, which allows about 53 minutes of downtime per year. The load balancer must not be a single point of failure.",
            "Low overhead: it adds less than 5ms to 99% of requests.",
            "Fast reaction: a failed server stops receiving new requests within 5 seconds.",
            "Scalable: capacity can grow to 10 times today's traffic without changing the address that users connect to.",
            "Visibility: operators can see request counts, error rates and response times for each server within 1 minute."
        ],
        scaleEstimations: [
            "Assume 8.64 billion requests per day: 8.64B / 86,400 = 100,000 requests per second on average.",
            "Assume a peak of 5 times the average: 500,000 requests per second.",
            "Assume a 2KB request and a 20KB response: 500,000 * 22KB = 11GB per second, or 88Gbps passing through at peak.",
            "Assume a request takes 200ms on average: 500,000 * 0.2s = 100,000 requests in progress at peak.",
            "Assume one web server handles 1,000 requests per second: 500,000 / 1,000 = 500 busy servers at peak.",
            "If one of those servers dies and nobody notices for 5 seconds, up to 1,000 * 5 = 5,000 requests can fail."
        ]
    },
    {
        id: "cdn",
        title: "Design a Content Delivery Network (CDN)",
        difficulty: "Easy",
        description: "Design a network that delivers the images, scripts and downloads of many customer websites to users around the world. Users should get files quickly wherever they are, while the customers' own servers stay lightly loaded.",
        functionalRequirements: [
            "Deliver a customer's files to users from a location close to them.",
            "Get a file from the customer's own server when the network does not have it yet.",
            "Let customers decide how long each file may be reused before it must be checked again.",
            "Let customers remove or replace a file everywhere before that time is over.",
            "Show customers their traffic, errors and the share of requests that reached their own servers."
        ],
        nonFunctionalRequirements: [
            "Low latency: for popular files, 95% of users receive the first byte within 50ms.",
            "Highly available: 99.99% uptime, even if a whole location goes offline.",
            "Origin protection: fewer than 5% of requests reach customers' own servers, and a sudden rush for one new file must not overload them.",
            "Fast removal: a file that a customer removes stops being served worldwide within 30 seconds.",
            "Security: all files can be served over HTTPS, and a flood of traffic to one customer must not slow down the others."
        ],
        scaleEstimations: [
            "Assume 5 billion file requests per day: 5B / 86,400 = ~58,000 per second on average, and ~174,000 per second at a peak of 3 times the average.",
            "Assume an average file of 200KB: 5B * 200KB = 1PB delivered per day.",
            "Bandwidth = 1PB * 8 bits / 86,400 = ~93Gbps on average, and ~278Gbps at peak.",
            "Assume 100 locations: 278Gbps / 100 = ~2.8Gbps each at peak if spread evenly, though big cities will need several times more.",
            "Assume 500 million different files: 500M * 200KB = 100TB. If 10% of them receive most requests, the popular files take 10TB.",
            "With the 5% limit, customers' own servers together receive at most 174,000 * 5% = ~8,700 requests per second at peak."
        ]
    },
    {
        id: "key-value-store",
        title: "Design a Distributed Key-Value Store",
        difficulty: "Easy",
        description: "Design a database that stores a value under a key and finds it again by that key, with the data spread over many machines. Applications use it for things like user profiles and shopping carts, so it must stay fast and must not lose data.",
        functionalRequirements: [
            "Save, read and delete a value by its key.",
            "Accept keys of up to 256 bytes and values of up to 1MB, without needing to understand what the value contains.",
            "Let the caller choose for each read between the fastest answer and the latest saved value.",
            "Let the caller set a time after which a key disappears by itself.",
            "Let operators add or remove machines while the store keeps working."
        ],
        nonFunctionalRequirements: [
            "Durable: once a save is confirmed, the data survives the permanent loss of any one machine.",
            "Highly available: 99.99% uptime for reads and writes, including while a machine is down or being replaced.",
            "Low latency: 99% of reads and writes of an average-size item finish within 10ms inside one region.",
            "Clear conflicts: if two callers change the same key at the same moment, the result follows a rule that callers can rely on.",
            "Scalable: adding machines increases both storage and request capacity, and only a small part of the data has to move."
        ],
        scaleEstimations: [
            "Assume 10 billion keys at 1KB each, key and value together: 10B * 1KB = 10TB before any extra copies.",
            "Assume 20 billion reads per day: 20B / 86,400 = ~231,000 per second on average.",
            "Assume 2 billion writes per day: 2B / 86,400 = ~23,000 per second on average.",
            "At a peak of 3 times the average: ~694,000 reads and ~69,000 writes per second.",
            "Assume 1% of writes create a new key: 20M * 1KB = 20GB of new data per day, or ~7.3TB per year.",
            "Assume one machine holds 2TB: 10TB / 2TB = 5 machines for the data alone today, and 9 after one year (17.3TB)."
        ]
    },
    {
        id: "distributed-cache",
        title: "Design a Distributed Cache",
        difficulty: "Easy",
        description: "Design a shared in-memory cache that keeps often-used data close to an application, so that most reads never reach its slower main database. The data does not fit on one machine, and the cache may lose data because the database still has the original.",
        functionalRequirements: [
            "Save, read and delete an item by its key.",
            "Let the caller set how long each item stays valid. Expired items are never returned.",
            "When memory is full, make room by removing the items that are least likely to be needed again.",
            "Read or save many keys in one request.",
            "Show operators the hit rate, memory use and request count of each machine."
        ],
        nonFunctionalRequirements: [
            "Low latency: 99% of reads finish within 2ms inside one data center.",
            "Highly available: 99.99% uptime. Losing one machine must not push the main database past its limit.",
            "Uneven demand: one very popular item may receive 5% of all reads and must not slow down the others.",
            "Freshness: once a delete is confirmed, the old value stops being returned within 1 second.",
            "Scalable: machines can be added at busy times without a large drop in the hit rate."
        ],
        scaleEstimations: [
            "Assume a peak of 1 million reads and 100,000 writes per second.",
            "Assume 500 million items at 2KB each: 500M * 2KB = 1TB of data to hold in memory, before any extra copies.",
            "Assume 64GB of usable memory per machine: 1TB / 64GB = ~16 machines for the data alone.",
            "Assume 95% of reads find their item: 1M * 5% = 50,000 reads per second still go to the main database, which can safely handle 80,000.",
            "Peak outgoing data = 1M reads * 2KB = 2GB per second at most, or 16Gbps.",
            "The most popular item alone = 1M * 5% = 50,000 reads per second."
        ]
    },
    {
        id: "auth-system",
        title: "Design an Authentication System",
        difficulty: "Easy",
        description: "Design the sign-in system that a company's websites and mobile apps all share. It creates accounts, checks who a user is and lets the other services know who is making each request.",
        functionalRequirements: [
            "Create an account with an email and password, and confirm that the email belongs to the user.",
            "Sign in with a password or with an existing account from another provider, such as Google.",
            "Let users add a second step to sign-in, such as a code from their phone.",
            "Keep users signed in for up to 30 days on each device, and let them see their devices and sign out of one or all of them.",
            "Let users who forgot their password set a new one safely, and let other services check who sent a request."
        ],
        nonFunctionalRequirements: [
            "Security: someone who steals the whole user database must not be able to read passwords or use it directly to sign in.",
            "Abuse protection: guessing passwords for one account, or trying leaked passwords on many accounts, must be slowed down without locking out the real user for long.",
            "Low latency: checking a signed-in request adds less than 10ms, and 99% of sign-ins finish within 1 second.",
            "Highly available: 99.99% uptime, because no other product works without it.",
            "Fast sign-out: after a user signs out of a device or changes the password, the old access stops working within 1 minute."
        ],
        scaleEstimations: [
            "Assume 100 million accounts at 1KB each: 100M * 1KB = 100GB.",
            "Assume 50 million daily users, of whom 1 in 5 signs in again each day: 10M / 86,400 = ~116 sign-ins per second.",
            "Assume a morning peak of 10 times the average: ~1,160 sign-ins per second.",
            "Assume each daily user makes 100 requests that need an identity check: 5B / 86,400 = ~58,000 checks per second, and ~290,000 at a peak of 5 times the average.",
            "Assume 150 million signed-in devices with 500 bytes of details each: 150M * 500 bytes = 75GB.",
            "Assume 2 million failed attempts per day on top of 10 million sign-ins, with 200 bytes of history each, kept for 90 days: 12M * 200 bytes * 90 = 216GB."
        ]
    },
    {
        id: "notification-service",
        title: "Design a Notification Service",
        difficulty: "Medium",
        description: "Design a service that other teams in a company use to reach users by push notification, email and SMS. It carries urgent messages such as sign-in codes as well as marketing campaigns sent to millions of people.",
        functionalRequirements: [
            "Let other teams send a message to one user or to a large group, now or at a chosen time.",
            "Deliver by push, email or SMS, using a saved template that is filled in for each user in their own language.",
            "Respect each user's choices: which kinds of message they accept, on which channels, and quiet hours in their own time zone. Security messages such as sign-in codes ignore quiet hours.",
            "Try again when an outside provider fails, and let teams name a second channel to use if the first does not work.",
            "Show whether each message was sent, delivered, opened or failed, as far as the channel can tell."
        ],
        nonFunctionalRequirements: [
            "Fast when urgent: 99% of urgent messages are handed to the provider within 5 seconds, even during a large campaign.",
            "Reliable: a message that was accepted is never silently lost.",
            "No annoying repeats: a user should not receive the same message twice when the sender or this service tries again. Rare repeats are acceptable if a provider gives no clear answer.",
            "Highly available: 99.99% uptime for accepting messages, even while an outside provider is down.",
            "Provider limits: each outside provider allows only a certain number of messages per second, and this must not be exceeded."
        ],
        scaleEstimations: [
            "Assume 50 million daily users receiving 10 messages each: 500 million per day, or 500M / 86,400 = ~5,800 per second on average.",
            "Assume 80% push, 15% email and 5% SMS: 400 million, 75 million and 25 million per day.",
            "Assume 2% are urgent: 10 million per day, or ~116 per second on average.",
            "Assume a campaign to 20 million users that must go out within 10 minutes: 20M / 600s = ~33,000 messages per second.",
            "Assume 500 bytes of history per message: 500M * 500 bytes = 250GB per day, or 22.5TB for 90 days.",
            "If the SMS provider is down for 1 hour, about 25M / 24 = ~1 million SMS messages are left waiting."
        ]
    },
    {
        id: "job-scheduler",
        title: "Design a Distributed Job Scheduler",
        difficulty: "Medium",
        description: "Design a service that runs jobs for many teams at the time they ask for, such as a nightly report or a reminder in 20 minutes. Jobs run on a large group of machines, any of which can fail in the middle of a job.",
        functionalRequirements: [
            "Create a job that runs once at a given time, or repeatedly on a schedule in a chosen time zone.",
            "Pause, resume, change or cancel a job, and start it by hand.",
            "Run a failed job again, with a limit on attempts and a wait between them, both chosen by the team.",
            "Let a job start only after other jobs have succeeded, and let teams give important jobs priority.",
            "Show the state, result and logs of every run, and tell the team when a job has finally failed."
        ],
        nonFunctionalRequirements: [
            "On time: 99% of jobs start within 5 seconds of their planned time, as long as machines are free.",
            "Reliable: a planned run is never forgotten. If the machine running it dies, the job starts again elsewhere within 1 minute.",
            "Repeated runs: a run should normally happen once. After a failure it may happen twice, and the job must be able to tell that it is a repeat.",
            "Highly available: 99.99% uptime, and jobs keep starting when any single machine is lost.",
            "Fair: one team that creates a huge number of jobs must not delay the jobs of other teams."
        ],
        scaleEstimations: [
            "Assume 10 million runs per day: 10M / 86,400 = ~116 starts per second on average.",
            "Assume 100,000 jobs are due at exactly midnight. To start them within 5 seconds: 100,000 / 5 = 20,000 starts per second.",
            "Assume a run takes 30 seconds on average: 116 * 30s = ~3,500 jobs running at once, and close to 100,000 just after midnight.",
            "Assume one machine runs 20 jobs at a time: ~175 busy machines on average, and ~5,000 just after midnight.",
            "Assume 5 million saved jobs at 2KB each: 5M * 2KB = 10GB.",
            "Assume 1KB of history per run, not counting logs, kept for 30 days: 10M * 1KB * 30 = 300GB."
        ]
    },
    {
        id: "message-queue",
        title: "Design a Distributed Message Queue (like Kafka)",
        difficulty: "Medium",
        description: "Design a system that lets applications send messages to named topics and lets other applications read them at their own speed. Messages stay available for several days, so a reader that was offline can catch up or read them again.",
        functionalRequirements: [
            "Create topics, send messages to them and read messages from them.",
            "Let several applications read the same topic independently, so that each of them sees every message.",
            "Let many copies of one application share the work of reading a topic.",
            "Keep messages in order when they carry the same key, such as the same order number.",
            "Keep messages for a set time, 7 days by default, and let a reader continue where it stopped or go back to an earlier point."
        ],
        nonFunctionalRequirements: [
            "Durable: once a message is confirmed to the sender, it survives the permanent loss of any one machine.",
            "No lost work: if a reader crashes, the messages it had not finished are read again. Readers must be able to deal with a message that arrives twice.",
            "Low latency: 99% of messages can be read within 100ms of being sent, when the reader is keeping up.",
            "Highly available: 99.99% uptime for sending and reading, including while a machine is being replaced.",
            "Independent: a slow reader, or one reading old messages, must not slow down senders or other readers."
        ],
        scaleEstimations: [
            "Assume 500,000 messages per second on average, and 1 million per second at peak.",
            "Assume 1KB per message: 1M * 1KB = 1GB per second coming in at peak, or 8Gbps.",
            "Assume 3 applications read each message on average: 3GB per second going out at peak, or 24Gbps.",
            "Storage = 500,000 * 86,400 * 1KB = 43.2TB per day, or ~302TB for 7 days, before any extra copies.",
            "Assume 10,000 topics, where the busiest one gets 10% of all messages: 100,000 per second at peak, or 100MB per second.",
            "A reader of the busiest topic that is offline for 1 hour at average traffic falls behind by 50,000 * 3,600 = 180 million messages, or 180GB."
        ]
    },
    {
        id: "analytics-platform",
        title: "Design an Analytics Platform (Metrics & Logging)",
        difficulty: "Medium",
        description: "Design a platform that collects measurements and log lines from thousands of servers, so that engineers can see how their systems are doing. They use it for live dashboards, for alerts and for finding the cause of a problem.",
        functionalRequirements: [
            "Collect number readings, such as processor use or request count, and log lines from every server.",
            "Show charts of any reading over a chosen time range, grouped by details such as service, region or server.",
            "Search logs by time, service, level and words in the text.",
            "Let engineers set alert rules, such as \"error rate above 5% for 3 minutes\", and notify the right team once.",
            "Let teams save dashboards and share them."
        ],
        nonFunctionalRequirements: [
            "Freshness: new readings and log lines can be seen within 10 seconds, and an alert is sent within 1 minute of its rule becoming true.",
            "Fast queries: 95% of charts covering the last 24 hours load within 1 second, and a search of one day of a service's logs within 5 seconds.",
            "Kept long enough: full-detail readings for 30 days, less detailed readings for 13 months, and logs for 14 days.",
            "Works in a crisis: collecting and alerting continue when log volume suddenly triples, and a short outage of the platform does not lose readings.",
            "Harmless: a slow or broken platform must never slow down the servers it watches."
        ],
        scaleEstimations: [
            "Assume 10,000 servers with 500 different readings each, taken every 10 seconds: 5M / 10 = 500,000 readings per second.",
            "Assume 16 bytes per reading: 500,000 * 16 bytes = 8MB per second, or ~691GB per day and ~21TB for 30 days.",
            "Assume 100 log lines per second from each server at 200 bytes each: 1 million lines, or 200MB, per second.",
            "Log storage = 200MB * 86,400 = ~17.3TB per day, or ~242TB for 14 days, before making it any smaller.",
            "When log volume triples, 3 million lines or 600MB arrive per second.",
            "Assume 2,000 open dashboards with 10 charts each, updated every 10 seconds: 2,000 * 10 / 10 = 2,000 chart queries per second."
        ]
    },
    {
        id: "web-crawler",
        title: "Design a Distributed Web Crawler",
        difficulty: "Hard",
        description: "Design a system that visits billions of web pages and saves their content for a search engine. It starts from a list of known addresses and finds new pages by following the links on the pages it visits.",
        functionalRequirements: [
            "Start from a given list of addresses, download each page, save it and follow its links to new pages.",
            "Follow the rules that each website publishes for crawlers in its robots.txt file.",
            "Avoid downloading the same address again before it is due, and recognize pages that have the same or almost the same content.",
            "Visit pages again to pick up changes, and visit important or often-changing pages more frequently.",
            "Let operators block a website, change its speed limit and see the progress and errors for each site."
        ],
        nonFunctionalRequirements: [
            "Polite: at most 1 request per second to any one website across the whole system, or fewer if the site asks for it.",
            "Fresh: selected news pages are visited again within 1 hour, and all other pages within 30 days, unless a website's speed limit makes that impossible.",
            "Reliable: a failed machine or a full restart must not lose the list of pages still to visit or start the crawl from the beginning.",
            "Robust: broken pages, very slow servers, huge files and sites with endless generated links must not stop or trap the crawler.",
            "Scalable: adding machines increases the number of pages per second without breaking the limit for each website."
        ],
        scaleEstimations: [
            "Assume 5 billion pages, each visited once every 30 days: 5B / (30 * 86,400) = ~1,930 pages per second.",
            "Assume 1 million news pages are also visited every hour: 1M / 3,600 = ~280 per second, for a total of ~2,200 pages per second.",
            "Assume 100KB per page: 2,200 * 100KB = 220MB per second, or ~1.8Gbps of downloads.",
            "Keeping only the latest version of each page: 5B * 100KB = 500TB, before making it any smaller.",
            "Assume 50 links per page: 2,200 * 50 = 110,000 links per second to check. Assume 20 billion known addresses at 100 bytes each: 2TB.",
            "Assume a download takes 1 second: ~2,200 pages in progress at once. At 1 request per second, one website can give at most ~2.6 million pages in 30 days."
        ]
    },
    {
        id: "object-storage",
        title: "Design a Distributed Cloud Storage Service (like S3)",
        difficulty: "Hard",
        description: "Design a cloud service where customers store files of any kind, from small images to huge backups, and read them back over the internet. It must hold a practically unlimited amount of data and almost never lose a file.",
        functionalRequirements: [
            "Create named buckets, and upload, download and delete files in them. A file is replaced as a whole, never edited in place.",
            "Accept files from a few bytes up to 5TB, and continue a large upload after a network failure without starting again.",
            "List the files in a bucket, including only those whose names start with a given text.",
            "Let customers decide who may read or write, and create a link that gives access to one file for a limited time.",
            "Optionally keep older versions of a file, and delete files automatically after a chosen age."
        ],
        nonFunctionalRequirements: [
            "Durable: 99.999999999% (11 nines) per file per year. Files survive failed disks, silent damage on a disk and the loss of a whole data center.",
            "Highly available: 99.99% uptime for reads and writes.",
            "Up to date: once an upload or delete is confirmed, every later read and list shows it.",
            "Fast: 99% of downloads of a 1MB file start within 200ms, and large files can use the customer's full connection speed.",
            "Affordable: the extra space used to protect files should be at most 100% of their size for new files, and well below that for old, rarely read ones."
        ],
        scaleEstimations: [
            "Assume 100 billion files at 1MB on average: 100B * 1MB = 100PB, before any space used to protect them.",
            "Assume 100 million uploads per day: 100M / 86,400 = ~1,160 per second. 100M * 1MB = 100TB per day, or ~36.5PB per year.",
            "Assume 1 billion downloads per day: 1B / 86,400 = ~11,600 per second on average, and ~34,700 at a peak of 3 times the average.",
            "Download bandwidth = 1PB * 8 bits / 86,400 = ~93Gbps on average, and ~278Gbps at peak.",
            "Assume 500 bytes of details per file, such as name, size and owner: 100B * 500 bytes = 50TB.",
            "At 1Gbps, a 5TB upload takes 5TB / 125MB per second = ~11 hours. At 11 nines, losing about 1 of the 100 billion files per year is expected."
        ]
    },
    {
        id: "distributed-locking",
        title: "Design a Distributed Locking Service",
        difficulty: "Hard",
        description: "Design a service that lets programs on many machines agree that only one of them works on a shared thing at a time, such as one invoice or one file. Programs can crash, pause or lose their network connection while they hold a lock.",
        functionalRequirements: [
            "Take a lock by name. If it is already held, either fail at once or wait for up to a chosen time.",
            "Release a lock. Only the program that holds it can do so.",
            "Free a lock automatically if its holder crashes, and let a healthy holder keep it for as long as the work takes.",
            "Serve waiting programs in the order in which they asked.",
            "Let operators see who holds a lock, since when and who is waiting, and free it by force."
        ],
        nonFunctionalRequirements: [
            "Correct: the service never gives the same lock to two programs at once. If it cannot be sure, it refuses the request.",
            "Safe after a pause: a program that was frozen for a minute and still believes it holds a lock must not be able to damage the shared data.",
            "Low latency: 99% of requests for a free lock are answered within 10ms inside one region.",
            "Highly available: 99.99% uptime. Losing any one machine must not lose locks that are held, and service continues within 10 seconds.",
            "Quick recovery: a lock whose holder crashed can be taken by another program within 15 seconds."
        ],
        scaleEstimations: [
            "Assume 20,000 locks are taken and 20,000 released per second: 40,000 take and release requests per second on average.",
            "Assume a peak of 3 times the average: 120,000 take and release requests per second.",
            "Assume a lock is held for 5 seconds on average: 20,000 * 5s = 100,000 locks held at once, and 300,000 at peak.",
            "Assume 200 bytes per held lock: 300,000 * 200 bytes = 60MB at peak.",
            "Assume 100,000 programs use the service and 1 in 1,000 crashes each day: ~100 crashes per day, each of which may leave locks behind.",
            "Assume 1,000 programs want the same lock at once and each holds it for 50ms: the last one waits 1,000 * 50ms = ~50 seconds."
        ]
    }
];
