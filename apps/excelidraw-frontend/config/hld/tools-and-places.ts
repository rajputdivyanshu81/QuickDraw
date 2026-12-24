import type { SystemDesignProblem } from "./types";

export const TOOLS_AND_PLACES: SystemDesignProblem[] = [
    {
        id: "google-search",
        title: "Design a Web Search Engine (Google Search)",
        difficulty: "Medium",
        description: "Design a web search engine like Google Search, where a user types a few words and gets the most useful pages from across the web. Another team fetches the pages and hands them to you, so collecting pages, ads and typing suggestions are out of scope.",
        functionalRequirements: [
            "Users can search with one or more words and get a list of matching pages, best match first.",
            "Each result shows the page title, its link and a short piece of text with the searched words in it.",
            "Users can move through the results, 10 at a time.",
            "New, changed and deleted pages handed over by the other team show up correctly in later searches.",
            "Users can limit a search to one website, one language or a recent time range."
        ],
        nonFunctionalRequirements: [
            "Low latency: 95% of searches return in under 300ms, measured at the servers.",
            "Highly available: Search should work 99.99% of the time, and losing some machines may make results slightly worse but must not stop them.",
            "Fresh: A news page should be searchable within 5 minutes of being handed over, and any other page within 3 days.",
            "Good ranking: Trustworthy and relevant pages come first, and pages that try to cheat their way up are pushed down.",
            "Scalable: The number of pages may double in 3 years without searches getting slower."
        ],
        scaleEstimations: [
            "Assume 5 billion searches per day: 5B / 86,400 = ~58,000 searches/second on average.",
            "Assume the peak is 2 times the average: ~116,000 searches/second.",
            "Assume 50 billion pages at 100KB of text and markup each: 50B * 100KB = 5 Petabytes for one copy.",
            "Assume 1 billion new or changed pages per day: 1B / 86,400 = ~11,600 pages/second on average.",
            "Page data coming in = 1B * 100KB = 100 Terabytes per day.",
            "Assume 5KB for a page of 10 results: 5B * 5KB = 25 Terabytes sent to users per day."
        ]
    },
    {
        id: "online-code-editor",
        title: "Design an Online Code Editor",
        difficulty: "Medium",
        description: "Design a website where people write code in the browser, run it and see the output, for example a student trying Python on a school laptop with nothing installed. Several people editing the same file together is out of scope.",
        functionalRequirements: [
            "Users can create a project with one or more files, and edit it in the browser.",
            "Users can run their code in one of 10 supported languages, and give it input to read.",
            "Users see printed output and errors while the program is still running, and can stop it at any time.",
            "Work is saved as the user types, and is there when they open the project on another device.",
            "Users can share a link that lets others view the project, run it and make their own copy."
        ],
        nonFunctionalRequirements: [
            "Safe: Code from strangers must not read other users' data, harm the service or attack other sites.",
            "Fair: One run gets at most 10 seconds, 256MB of memory and 1MB of output, and a heavy user must not slow down everyone else.",
            "Low latency: 95% of runs start within 2 seconds of pressing Run, even at peak.",
            "Highly available: Editing and saving should work 99.9% of the time, even when code cannot be run.",
            "Durable: At most the last 5 seconds of typing may be lost if the browser crashes."
        ],
        scaleEstimations: [
            "Assume 2 million users per day, each running code 10 times: 20 million runs per day.",
            "Average runs = 20M / 86,400 = ~230/second. Assume a peak of 5 times that during class hours: ~1,160 runs/second.",
            "Assume a run takes 3 seconds on average: 1,160 * 3 = ~3,500 programs running at once at peak.",
            "If each one used its full 256MB: 3,500 * 256MB = ~900GB of memory at peak.",
            "Assume each user types for 10 minutes per day and work is saved every 5 seconds: 2M * 120 / 86,400 = ~2,800 saves/second on average.",
            "Assume 1 million new projects per day at 20KB each: 20GB per day, or 20GB * 365 = ~7.3 Terabytes per year."
        ]
    },
    {
        id: "yelp",
        title: "Design a Location Based Service (Yelp)",
        difficulty: "Hard",
        description: "Design a service like Yelp that helps people find good places around them, for example a visitor looking for a well-rated cafe within 2 km that is open now. Bookings, payments and directions are out of scope.",
        functionalRequirements: [
            "Users can search for places near a location, within a distance they choose from 500 m to 50 km.",
            "Users can narrow the results by words, category, price, rating and open now, and sort them by distance or rating.",
            "Users can open a place to see its details, photos, reviews and average rating.",
            "Signed-in users can write one review per place, with a rating from 1 to 5 and photos, and can edit or delete it later.",
            "Owners can add a place and update its details, such as its address and opening hours."
        ],
        nonFunctionalRequirements: [
            "Low latency: 95% of searches return in under 200ms, in a packed city centre as well as in an empty countryside.",
            "Highly available: Search and place pages should work 99.99% of the time.",
            "Fresh: A new or changed place shows up in search within 5 minutes, and a new review changes the average rating within 1 minute.",
            "Correct: The author sees their own review at once, and the average rating must not drift away from the real reviews over time.",
            "Trustworthy: Fake reviews and bulk copying of the listings should be hard."
        ],
        scaleEstimations: [
            "Assume 200 million places at 2KB of details each: 200M * 2KB = 400GB, without photos and reviews.",
            "Assume 100 million users per day, each searching 5 times: 500M / 86,400 = ~5,800 searches/second on average.",
            "Assume a peak of 3 times the average around meal times: ~17,400 searches/second.",
            "Assume 5 million new reviews per day at 1KB each: ~58 reviews/second and 5GB per day.",
            "Searches to new reviews = 500M to 5M, or 100 to 1.",
            "Assume 2 million new photos per day at 500KB each: 1 Terabyte per day, or ~365 Terabytes per year."
        ]
    },
    {
        id: "uber",
        title: "Design a Ride Hailing Service (Uber)",
        difficulty: "Hard",
        description: "Design a service like Uber that connects a rider who needs a trip now with a driver close by, and follows the trip until it ends. Assume that maps, travel times and card payments come from other services that you can call.",
        functionalRequirements: [
            "Riders can enter a pickup point and a destination, and see a price and a waiting time before they ask for a ride.",
            "The system offers the trip to a suitable driver nearby, and moves on to another driver if the first says no or does not answer in 15 seconds.",
            "Drivers can go online or offline, accept or refuse a trip, and mark it as started and finished.",
            "Riders can see their driver move on a map, from the moment the driver accepts until the trip ends.",
            "Either side can cancel before the trip starts, and both can see their past trips and what was charged."
        ],
        nonFunctionalRequirements: [
            "Correct: A trip has at most one driver, and a driver is never on two trips at once, even when many riders ask at the same moment.",
            "Fast matching: 95% of riders in a busy area get a driver within 30 seconds, or a clear answer that no one is free.",
            "Live: A driver's position on the rider's map is never more than 5 seconds old while the driver has a signal.",
            "Highly available: Asking for a ride should work 99.99% of the time, and trouble in one city must not affect others.",
            "Reliable: A trip survives a lost phone signal, an app restart or a server crash, and is charged exactly once."
        ],
        scaleEstimations: [
            "Assume 20 million trips per day: 20M / 86,400 = ~230 trips/second on average.",
            "Assume a peak of 3 times the average: ~700 new trips/second.",
            "Assume 3 million drivers online at peak, each sending a position every 4 seconds: 3M / 4 = 750,000 updates/second.",
            "Assume 100 bytes per position: 750,000 * 100 bytes = 75MB/second coming in at peak.",
            "Assume a trip lasts 15 minutes: 700 * 900 seconds = ~630,000 trips in progress at peak.",
            "Assume 2KB per trip record: 20M * 2KB = 40GB per day, or ~15 Terabytes per year."
        ]
    },
    {
        id: "google-docs",
        title: "Design a Collaborative Document Editor (Google Docs)",
        difficulty: "Hard",
        description: "Design an online document editor like Google Docs, where several people can type in the same document at once, for example a team writing meeting notes together. Focus on text documents, and leave out spreadsheets, slides and printing.",
        functionalRequirements: [
            "Users can create, open, edit and delete documents with text and simple formatting.",
            "Several people can edit the same document at once, and each sees the others' changes and cursors as they happen.",
            "The owner can share a document with people or by link, and let them view or edit.",
            "Users can see earlier versions, see who changed what, and go back to an earlier version.",
            "Users can keep typing with no connection, and their changes are added to the document when they are back online."
        ],
        nonFunctionalRequirements: [
            "Consistent: Once everyone has received all the changes, they all see exactly the same document, even if two people typed in the same place.",
            "Durable: A change that the app shows as saved is never lost.",
            "Low latency: A user's own typing appears at once, and reaches the others in the document within 300ms for 95% of changes.",
            "Highly available: Opening and editing should work 99.99% of the time, and a server crash may interrupt editing for at most 10 seconds.",
            "Secure: Every read and every change is checked, and removing someone's access takes effect within 10 seconds, even if they have the document open."
        ],
        scaleEstimations: [
            "Assume 50 million users per day, each making 3,000 small changes (such as a few typed letters): 150 billion changes per day.",
            "Average = 150B / 86,400 = ~1.7 million changes/second. Assume a peak of 3 times that: ~5.2 million changes/second.",
            "Assume each change is seen by 2 other people on average: 5.2M * 2 = ~10.4 million deliveries/second at peak.",
            "Assume 100 bytes per change: 150B * 100 bytes = 15 Terabytes of changes per day.",
            "Assume 20 million new documents per day at 50KB each: 20M * 50KB = 1 Terabyte per day.",
            "Assume most documents have 1 to 5 people in them, and up to 100 people can edit one document at once."
        ]
    },
    {
        id: "google-maps",
        title: "Design a Maps and Navigation Service (Google Maps)",
        difficulty: "Hard",
        description: "Design a maps service like Google Maps, where people look around the world map, find a place and get guided there by the fastest road. Assume that map and road data is supplied by another team, and leave out reviews, street photos and public transport.",
        functionalRequirements: [
            "Users can view the world map, move around it and zoom from a whole country down to a single street.",
            "Users can find a place or an address by name.",
            "Users can get up to 3 routes between two points by car, by bike or on foot, with the distance and arrival time of each.",
            "During a trip, users get turn-by-turn guidance, a live arrival time, and a new route if they miss a turn or a much faster road opens up.",
            "The map shows how fast traffic is moving, worked out from the positions that phones send during trips."
        ],
        nonFunctionalRequirements: [
            "Low latency: 95% of routes return in under 1 second, even across a continent, and 95% of map views load in under 500ms.",
            "Accurate: For 90% of trips, the real travel time is within 15% of the first estimate.",
            "Fresh: A traffic jam or a closed road changes routes and arrival times within 2 minutes.",
            "Highly available: The map and routes should work 99.99% of the time, and guidance goes on through 10 minutes without a signal.",
            "Private: Stored positions must not reveal where one person has been."
        ],
        scaleEstimations: [
            "Assume 500 million users per day, each loading 5MB of map data: 2.5 Petabytes per day, or ~230 Gbps on average.",
            "Assume a peak of 3 times the average: ~690 Gbps of map data.",
            "Assume 1 route request per user per day: 500M / 86,400 = ~5,800/second on average and ~17,400/second at peak.",
            "Assume every route starts a 20-minute guided trip: 17,400 * 1,200 seconds = ~21 million trips in progress at peak.",
            "Assume each of those phones sends its position every 5 seconds: 21M / 5 = ~4.2 million positions/second.",
            "Assume 500 million pieces of road at 200 bytes each: 500M * 200 bytes = 100GB of road data."
        ]
    },
    {
        id: "dropbox",
        title: "Design a File Sharing System (Dropbox)",
        difficulty: "Hard",
        description: "Design a file storage and sharing service like Dropbox, where a folder stays the same on a user's laptop, phone and the web. Editing a document together inside the browser is out of scope.",
        functionalRequirements: [
            "Users can upload, download, rename, move and delete files and folders from any device.",
            "A change made on one device shows up on all of the user's other devices without them asking for it.",
            "Users can share a file or folder with other people, to view or to edit, or through a link that can expire.",
            "Users can get back a deleted file or any earlier version for 30 days.",
            "Users can work with no connection, and if the same file was changed on two devices, both versions are kept and the user is told."
        ],
        nonFunctionalRequirements: [
            "Durable: Stored files must not be lost, with a target of 99.999999999% per year.",
            "Fast sync: A 1MB change reaches the user's other online devices within 10 seconds for 95% of changes.",
            "Reliable: Files can be up to 50GB, and an upload that breaks off carries on from near where it stopped.",
            "Light on data: A small edit to a large file should not use as much of the user's connection as sending the whole file again.",
            "Secure: Files are protected on the way and when stored, and only people with access can open them."
        ],
        scaleEstimations: [
            "Assume 500 million accounts with 10GB each: 500M * 10GB = 5 Exabytes, before extra copies and old versions.",
            "Assume 100 million users per day, each adding or changing 2 files: 200M / 86,400 = ~2,300 uploads/second on average.",
            "Assume a peak of 3 times the average: ~6,900 uploads/second.",
            "Assume 2MB sent per upload: 200M * 2MB = 400 Terabytes per day, or ~37 Gbps on average and ~111 Gbps at peak.",
            "Assume each change goes to 2 other devices: 800 Terabytes sent out per day, or ~74 Gbps on average.",
            "Assume a 20 Mbps connection: a 50GB file takes 400,000 Mb / 20 = 20,000 seconds, or ~5.6 hours."
        ]
    },
    {
        id: "code-deployment",
        title: "Design a Code Deployment System",
        difficulty: "Hard",
        description: "Design the system a large company uses to get code from a chosen commit to running on all of its servers, for example an engineer sending out a small fix on a busy afternoon. Storing source code and reviewing changes are out of scope.",
        functionalRequirements: [
            "Engineers can pick a commit and have it built and tested, with the result and logs visible while it runs.",
            "Engineers can release a version that passed to a test environment first, and then to live servers in one or more regions.",
            "The system watches every release, and stops it on its own if errors rise or servers stop answering.",
            "Engineers can pause or cancel a release, or go back to an earlier version with one action.",
            "Anyone in the company can see which version runs on which servers, and who released it and when."
        ],
        nonFunctionalRequirements: [
            "Fast: A healthy release reaches 50,000 servers around the world within 30 minutes, and going back to the last good version takes under 5 minutes.",
            "Safe: Users see no downtime during a release, and a bad version is stopped before it is on more than 5% of the servers.",
            "Reliable: If any part of this system crashes, no build or release is lost or done twice, and live services keep running.",
            "Correct: A service has at most one release in progress per region, and offline servers get the right version when they return.",
            "Secure: Only allowed people can release a service, servers run only what this system built, and every action is recorded for 1 year."
        ],
        scaleEstimations: [
            "Assume 10,000 builds per day at 10 minutes each: 10,000 * 10 / 1,440 minutes = ~70 builds running at once on average.",
            "Assume a peak of 5 times the average in working hours: ~350 builds at once.",
            "Assume each build makes 500MB of files to install: 10,000 * 500MB = 5 Terabytes per day, or 150 Terabytes for 30 days.",
            "Assume the largest service runs on 50,000 servers: 50,000 * 500MB = 25 Terabytes to deliver for one release.",
            "Doing that in 30 minutes = 25TB / 1,800 seconds = ~14GB/second, or ~111 Gbps in total.",
            "Assume 200,000 servers in all, each reporting its state every 10 seconds: 20,000 reports/second."
        ]
    }
];
