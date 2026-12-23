import type { SystemDesignProblem } from "./types";

export const SOCIAL_AND_MEDIA: SystemDesignProblem[] = [
    {
        id: "whatsapp",
        title: "Design WhatsApp (Messaging)",
        difficulty: "Medium",
        description: "Design a messaging app like WhatsApp where people chat one to one and in groups from their phones. Phones often lose their connection, and messages must still arrive once they are back.",
        functionalRequirements: [
            "Users can send text messages to one person or to a group of up to 1,000 members.",
            "Users can send photos, videos and voice notes in a chat.",
            "The sender can see when a message was sent, delivered and read.",
            "Messages sent to someone who is offline arrive when they reconnect, if that is within 30 days.",
            "Users can see whether a contact is online or when they were last seen."
        ],
        nonFunctionalRequirements: [
            "Low latency: A message should reach an online recipient within 500ms for 99% of messages.",
            "Reliability: Once the sender sees \"sent\", the message must never be shown twice, or lost before the 30 days pass.",
            "Ordering: Everyone in a chat should see its messages in the same order.",
            "Privacy: Only the people in a chat can read its messages, not the service itself.",
            "Highly available: Sending and receiving should work 99.99% of the time."
        ],
        scaleEstimations: [
            "Assume 500 million daily active users, with up to 100 million online at the same moment.",
            "Each user sends 40 messages per day: 500M * 40 = 20 billion messages/day = ~231,000 per second, or ~694,000 at a 3x peak.",
            "10% of messages go to groups with 20 other members on average, so messages to deliver = 18B + (2B * 20) = 58 billion/day = ~671,000 per second.",
            "Average text size of 200 bytes: 20B * 200 bytes = 4TB/day.",
            "5% of messages carry media of 300KB on average: 1B * 300KB = 300TB/day."
        ]
    },
    {
        id: "spotify",
        title: "Design Spotify (Music Streaming)",
        difficulty: "Medium",
        description: "Design a music streaming service like Spotify where listeners can find any song in a large licensed catalogue and play it straight away. Artists are paid by the number of plays, so every play has to be counted correctly.",
        functionalRequirements: [
            "Users can search for songs, albums and artists, and play any song.",
            "Users can create playlists, share them, and edit a playlist together with friends.",
            "Paying users can download songs and listen without a connection.",
            "Users can start listening on one device and continue from the same point on another.",
            "A song counts as played after 30 seconds, and artists can see their play counts."
        ],
        nonFunctionalRequirements: [
            "Low latency: A song should start within 300ms of pressing play for 95% of plays.",
            "Smooth playback: Fewer than 1% of plays should pause because of loading, including on mobile networks.",
            "Accuracy: Each play is counted once for payment, including plays made offline and reported later.",
            "Rights: A song must stop being playable within 1 hour of its licence ending in a country. A downloaded copy may last until the device next connects, for at most 30 days.",
            "Highly available: Playback should work 99.99% of the time, even if search is down."
        ],
        scaleEstimations: [
            "Assume 200 million daily active users who each play 25 songs: 5 billion plays/day = ~58,000 per second on average.",
            "Average song of 3.5 minutes at 160kbps = 210s * 160kbps / 8 = 4.2MB.",
            "Catalogue of 100 million songs: 100M * 4.2MB = 420TB for one copy at this quality.",
            "Audio sent to listeners, if songs are played to the end = 5B * 4.2MB = 21PB/day = ~1.9Tbps on average.",
            "Listeners at the same moment = 5B * 210s / 86,400s = ~12 million on average.",
            "Play records of 100 bytes each: 5B * 100 bytes = 500GB/day."
        ]
    },
    {
        id: "tinder",
        title: "Design Tinder (Matching and Dating)",
        difficulty: "Medium",
        description: "Design a dating app like Tinder that shows people nearby one profile at a time, to like or pass. When two people like each other they become a match and can start to talk.",
        functionalRequirements: [
            "Users can create a profile with photos, a short bio, and preferences for age, gender and distance.",
            "Users see a series of profiles that fit their preferences and are within their chosen distance.",
            "Users can like or pass on a profile, and should not be shown that profile again.",
            "When two users like each other, both are told about the match and can exchange messages.",
            "Users can unmatch or block someone, and then neither sees the other again."
        ],
        nonFunctionalRequirements: [
            "Low latency: The next profile should appear within 200ms of a swipe.",
            "Correctness: Two likes must always create exactly one match, even if both people swipe at the same moment.",
            "Freshness: When a user travels to a new city, they should see people there within 1 minute of opening the app.",
            "Privacy: Other users can see a rough distance, but never be able to work out an exact location.",
            "Highly available: Swiping should work 99.9% of the time, and a swipe that was accepted is never lost."
        ],
        scaleEstimations: [
            "Assume 50 million daily active users who each swipe 100 times: 5 billion swipes/day = ~58,000 per second, or ~174,000 at a 3x evening peak.",
            "1% of swipes lead to a match: 50 million matches/day = ~579 per second.",
            "Swipe record of 50 bytes: 5B * 50 bytes = 250GB/day = ~91TB per year.",
            "200 million profiles with 5 photos of 300KB: 200M * 5 * 300KB = 300TB of photos.",
            "Each user opens the app 5 times per day and shares their location each time: 250 million updates/day = ~2,900 per second."
        ]
    },
    {
        id: "facebook",
        title: "Design Facebook (Friends and News Feed)",
        difficulty: "Medium",
        description: "Design a social network like Facebook where people become friends and share posts with an audience they choose. The home page shows each person a feed of what their friends shared, with the posts they care about most first.",
        functionalRequirements: [
            "Users can send, accept and decline friend requests, and remove a friend.",
            "Users can post text, photos and videos, and choose who sees each post: everyone, friends, or a selected list.",
            "Users see a feed of their friends' posts, ordered by how relevant each post is to them.",
            "Users can react to a post, comment on it, and see the counts.",
            "Users get suggestions of people they may know, with the number of mutual friends."
        ],
        nonFunctionalRequirements: [
            "Low latency: The first page of the feed should load within 500ms for 95% of requests.",
            "Privacy: A user must never see a post they are not allowed to see. Removing a friend or changing a post's audience applies within 5 seconds.",
            "Freshness: A new post should be able to appear in friends' feeds within 1 minute.",
            "Consistency: Users should see their own posts, comments and reactions straight away.",
            "Highly available: The feed should load 99.99% of the time, even if ordering by relevance is not working."
        ],
        scaleEstimations: [
            "Assume 2 billion accounts and 1 billion daily active users.",
            "Average of 300 friends per user (limit 5,000): 2B * 300 / 2 = 300 billion friendships.",
            "Each daily user opens the feed 10 times: 10 billion loads/day = ~116,000 per second, or ~231,000 at a 2x peak.",
            "200 million new posts/day = ~2,300 per second, or 0.1 per account. A user with 300 friends has 300 * 0.1 = ~30 new friend posts per day.",
            "10 reactions or comments per daily user: 10 billion/day = ~116,000 per second.",
            "25% of posts have media of 2MB on average: 50M * 2MB = 100TB/day."
        ]
    },
    {
        id: "twitter",
        title: "Design Twitter (Public Posts and Trends)",
        difficulty: "Medium",
        description: "Design a service like Twitter where anyone can publish short public posts and follow any account without approval. People use it to follow live events, so new posts and trending topics must show up within seconds.",
        functionalRequirements: [
            "Users can publish posts of up to 280 characters, and reply to or repost the posts of others.",
            "Users can follow and unfollow any account; following does not need to be returned.",
            "Users see a timeline of posts from the accounts they follow, newest first.",
            "Users can search all public posts by word or hashtag, including posts made seconds ago.",
            "Users can see the topics that are trending in their country."
        ],
        nonFunctionalRequirements: [
            "Low latency: A timeline should load within 200ms for 95% of requests.",
            "Freshness: A post should reach the timelines of followers within 5 seconds, or 30 seconds for the largest accounts.",
            "Search and trends: A new post is searchable within 10 seconds, and trends reflect the last few minutes.",
            "Sudden load: Posting and reading must keep working when a live event brings 10 times the normal posts.",
            "Highly available: Timelines should load 99.99% of the time. It is fine if two users see a new post a few seconds apart."
        ],
        scaleEstimations: [
            "Assume 200 million daily active users and 300 million new posts/day = ~3,500 per second, or ~35,000 during a 10x live event.",
            "An account has 200 followers on average, but the largest have 100 million.",
            "Each user loads their timeline 20 times per day: 200M * 20 = 4 billion loads/day = ~46,000 per second.",
            "With 20 posts per load, posts shown = 4B * 20 = 80 billion/day.",
            "2 searches per user per day: 400 million/day = ~4,600 per second.",
            "Post size of 500 bytes with its details: 300M * 500 bytes = 150GB/day = ~274TB over 5 years."
        ]
    },
    {
        id: "reddit",
        title: "Design Reddit (Communities and Voting)",
        difficulty: "Medium",
        description: "Design a discussion site like Reddit where people post in communities and votes decide what rises to the top. A popular post can gather tens of thousands of comments, with replies nested many levels deep.",
        functionalRequirements: [
            "Users can create and join communities, and post text, links or images in them.",
            "Users can comment on a post and reply to any comment, at any depth.",
            "Users can vote a post or comment up or down, once each, and change or remove their vote.",
            "Users can sort a community, or a home page of their joined communities, by hot, new, or top of a day, week or year.",
            "Moderators can remove posts and comments, lock a discussion, and ban users from their community."
        ],
        nonFunctionalRequirements: [
            "Low latency: A community page, or the first page of comments, should load within 300ms for 95% of requests.",
            "Correctness: One user never counts as more than one vote on the same item. Shown scores may be up to 10 seconds behind.",
            "Freshness: The hot order should follow new votes within 1 minute, and older posts should fall even without new votes.",
            "Sudden load: One very popular discussion must not slow down the rest of the site.",
            "Highly available: Reading should work 99.9% of the time, including for visitors who are not signed in."
        ],
        scaleEstimations: [
            "Assume 50 million daily active users who each open 20 pages: 1 billion page views/day = ~11,600 per second.",
            "500,000 new posts/day = ~6 per second, and 5 million new comments/day = ~58 per second.",
            "10 votes per user per day: 500 million votes/day = ~5,800 per second. A single live discussion can receive 1,000 votes per second.",
            "100,000 active communities; the largest has 40 million members.",
            "Text storage = (500,000 posts * 2KB) + (5M comments * 500 bytes) = 3.5GB/day = ~1.3TB per year.",
            "Vote record of 32 bytes: 500M * 32 bytes = 16GB/day = ~5.8TB per year."
        ]
    },
    {
        id: "netflix",
        title: "Design Netflix (Movie and Series Streaming)",
        difficulty: "Medium",
        description: "Design a subscription service like Netflix that streams a chosen catalogue of movies and series to TVs, phones and laptops. The catalogue is small, but most people watch in the same evening hours and expect a good picture that never stops.",
        functionalRequirements: [
            "Users can browse and search the titles that are available in their country.",
            "Users can play a title on any supported device, with subtitles and a choice of audio language.",
            "Users can stop on one device and resume from the same point on another.",
            "Each account can have several profiles, and each profile has its own home page of suggested titles.",
            "Each plan limits how many devices on an account can stream at the same moment."
        ],
        nonFunctionalRequirements: [
            "Low latency: Video should start within 2 seconds for 95% of plays.",
            "Smooth playback: When the network gets slower, the picture may become less sharp but should not stop. Under 0.5% of watch time may be spent waiting.",
            "Highly available: Playback should work 99.99% of the time, and continue if suggestions or search fail or a whole data centre goes down.",
            "Resume: At most 10 seconds of viewing position may be lost, even if a device switches off suddenly.",
            "Planned peaks: A big new series can bring 10 million viewers in its first hour."
        ],
        scaleEstimations: [
            "Assume 100 million accounts watch 2 hours each per day = 200 million hours/day.",
            "Streams at the same moment = 200M hours / 24 hours = ~8.3 million on average, or ~25 million at a 3x evening peak.",
            "Average of 5Mbps per stream: 25M * 5Mbps = 125Tbps at peak.",
            "Video sent per day = 200M hours * 2.25GB per hour at 5Mbps = 450PB/day.",
            "Catalogue of 40,000 hours with originals of 100GB per hour: 40,000 * 100GB = 4PB.",
            "Home page opened 3 times per account per day: 300 million/day = ~3,500 per second."
        ]
    },
    {
        id: "youtube",
        title: "Design YouTube (Video Upload and Sharing)",
        difficulty: "Medium",
        description: "Design a video sharing site like YouTube where anyone can upload a video and anyone can watch it soon after. New videos arrive every second in many formats and lengths, and most of them are rarely watched.",
        functionalRequirements: [
            "Users can upload videos of up to 12 hours, and an interrupted upload continues from where it stopped.",
            "An uploaded video becomes playable on phones, laptops and TVs, and its owner can follow the progress.",
            "Users can search for videos by title and description, and watch them.",
            "Users can subscribe to channels and see the newest videos from them.",
            "Everyone can see a video's view count, and users can like it and comment on it."
        ],
        nonFunctionalRequirements: [
            "Upload to watch time: A 10-minute video should be playable within 5 minutes of the upload finishing.",
            "Low latency: Popular videos should start within 1 second, and old, rarely watched ones within 3 seconds.",
            "Durable: An uploaded video must never be lost, however few views it has.",
            "View counts: Shown counts may be a few minutes behind, but must not include repeated or automated views in the end.",
            "Highly available: Watching should work 99.99% of the time, even when new uploads are delayed."
        ],
        scaleEstimations: [
            "Assume 500 hours of video are uploaded every minute: 500 * 60 * 24 = 720,000 hours/day.",
            "Average length of 10 minutes: 720,000 * 6 = 4.32 million new videos/day = 50 per second.",
            "Uploaded size of 3GB per hour: 720,000 * 3GB = 2.16PB/day = ~788PB per year for the originals alone.",
            "1 billion daily users watch 5 videos each: 5 billion views/day = ~58,000 per second.",
            "Views last 5 minutes on average, so viewers at the same moment = 5B * 300s / 86,400s = ~17.4 million.",
            "Average of 3Mbps per viewer: 17.4M * 3Mbps = ~52Tbps on average."
        ]
    },
    {
        id: "tiktok",
        title: "Design TikTok (Short Video Feed)",
        difficulty: "Medium",
        description: "Design a short video app like TikTok that opens straight into an endless feed picked for each person, mostly from creators they do not follow. The feed should learn from what the person watches or skips, and adjust while they are still scrolling.",
        functionalRequirements: [
            "Users can record or upload videos of up to 3 minutes, with a caption, hashtags and a sound.",
            "Users see an endless personal feed, and swipe to move to the next video.",
            "The feed adjusts to what the user watches, skips, likes and shares, and does not repeat videos they have seen.",
            "New videos get a fair chance to be seen, even when their creator has no followers yet.",
            "Videos are checked against the rules, and a harmful video can be removed for everyone."
        ],
        nonFunctionalRequirements: [
            "Low latency: The next video should start within 100ms of a swipe for 95% of swipes, on mobile networks too.",
            "Quick learning: What a user does should change their feed within 1 minute, in the same session.",
            "Freshness: A new video should reach its first viewers within 10 minutes of being uploaded.",
            "Safety: A removed video should stop appearing anywhere within 1 minute.",
            "Highly available: There should always be something to watch 99.99% of the time, even if personal picks are not working."
        ],
        scaleEstimations: [
            "Assume 300 million daily active users who each see 100 videos: 30 billion views/day = ~347,000 per second, or ~694,000 at a 2x peak.",
            "Views last 15 seconds on average: 100 * 15s = 25 minutes per user per day.",
            "15 seconds at 1.6Mbps = 3MB per view: 30B * 3MB = 90PB/day = ~8.3Tbps on average.",
            "20 million new videos/day = ~231 per second.",
            "Uploaded size of 10MB on average: 20M * 10MB = 200TB/day = ~73PB per year.",
            "3 user actions to learn from per view (such as watch time, a like or a skip): 90 billion/day = ~1 million per second."
        ]
    },
    {
        id: "zoom",
        title: "Design Zoom (Video Meetings)",
        difficulty: "Hard",
        description: "Design a video meeting service like Zoom where people join a live call from a link and can see and hear each other. Meetings range from two people to 1,000, spread over several continents and on connections of very different quality.",
        functionalRequirements: [
            "Users can start or schedule a meeting, and others join it from a link in a browser or an app.",
            "Everyone can send and receive live audio and video, and see up to 25 people on screen at once.",
            "One participant at a time can share their screen, with text that stays readable.",
            "The host can admit people from a waiting room, mute them, and remove them.",
            "The host can record the meeting, and the recording is ready to watch within 1 hour of it ending."
        ],
        nonFunctionalRequirements: [
            "Low delay: Speech should be heard within 200ms on the same continent and 400ms between continents.",
            "Weak networks: One person's bad connection must not affect others. When capacity is short, video gets worse first and speech stays clear with up to 10% of data lost.",
            "Quick recovery: If part of the system fails during a call, people should be back in the meeting within 5 seconds without joining again.",
            "Fast join: People should see and hear the meeting within 3 seconds of joining.",
            "Secure: Only admitted people can see or hear a meeting, and a removed person is cut off within 1 second."
        ],
        scaleEstimations: [
            "Assume 20 million meetings/day with 6 people for 40 minutes on average: 20M * 6 = 120 million joins/day.",
            "People in meetings at the same moment = 120M * 40 / 1,440 minutes = ~3.3 million on average, or ~10 million at a 3x peak.",
            "Each person sends 1.5Mbps and receives 3Mbps on average: at peak, 10M * 1.5Mbps = 15Tbps sent by people and 10M * 3Mbps = 30Tbps received by them.",
            "Many meetings begin on the hour: 5 million joins within 5 minutes = ~16,700 joins per second.",
            "5% of meetings are recorded at 1.5Mbps: 40 minutes = 450MB, so 1M * 450MB = 450TB/day."
        ]
    }
];
