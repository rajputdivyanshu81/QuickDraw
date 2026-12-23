import type { LldProblem } from "./types";

export const PLATFORMS: LldProblem[] = [
    {
        id: "linkedin",
        title: "Design LinkedIn",
        difficulty: "Medium",
        description: "People want one place to show their working life, stay in touch with colleagues and find their next job.",
        requirements: [
            "Members keep a profile with their jobs, education and skills.",
            "A member can invite another to connect. The other accepts or declines, and either of them can end the connection later.",
            "People can be found by name, skill or company, and open jobs by title or place.",
            "Companies can post jobs. Members apply, and the company moves each application along until someone is hired or turned down.",
            "Members are told when they get an invitation, when one is accepted and when their application moves on.",
        ],
        constraints: [
            "Many members can use it at the same moment.",
            "Everything runs in one program and can be kept in memory.",
            "Leave out sign-in, screens, the news feed and private messages.",
        ],
    },
    {
        id: "social-network",
        title: "Design a Social Network like Facebook",
        difficulty: "Medium",
        description: "Friends who live far apart want a place to share news and pictures, and to talk about what the others have shared.",
        requirements: [
            "One person asks another to be friends, and they become friends if the other agrees. Either can end it later.",
            "People can write posts with text and pictures, and choose whether everyone or only friends can see each one.",
            "Anyone who can see a post can like it and comment on it.",
            "The home page shows posts from friends, newest first, one page at a time. Each person also has a page with only their own posts.",
            "People can edit or delete their own posts, and delete their own comments.",
        ],
        constraints: [
            "Many people can be reading, posting and liking at the same moment.",
            "Everything runs in one program and can be kept in memory. Pictures are stored elsewhere, and a post only needs their links.",
            "Leave out sign-in, screens, groups, adverts and private messages.",
        ],
    },
    {
        id: "pub-sub",
        title: "Design a Pub Sub System",
        difficulty: "Medium",
        description: "Parts of a large shop program, such as email, stock and accounts, need to hear news like \"this order was paid\" without the sender knowing who is listening.",
        requirements: [
            "Topics can be created by name, and any part of the program can publish messages to them.",
            "A receiver can subscribe to one or more topics, and can stop at any time.",
            "Each message goes to every receiver that is subscribed to its topic when it is published.",
            "If a receiver fails to handle a message, it is tried again a few times. After that, the message is set aside for staff to look at.",
            "Staff can see how many messages are waiting and how many are set aside, for each receiver and topic.",
        ],
        constraints: [
            "Many threads can publish and receive at the same moment.",
            "A slow or failing receiver must not hold up publishers or other receivers.",
            "Everything runs in one program and is kept in memory. Leave out networks, sign-in and saving messages after the program ends.",
        ],
    },
    {
        id: "lru-cache",
        title: "Design an LRU Cache",
        difficulty: "Medium",
        description: "A program keeps asking a slow database for the same things, so it needs a small, fast store in memory that keeps what was used lately and lets go of the rest.",
        requirements: [
            "The program can store a value under a key and read it back later.",
            "The most items it can hold is set when it is created.",
            "When it is full and a new item arrives, the item that has gone unused for longest is pushed out.",
            "Single items can be removed by key, and the whole store can be emptied.",
            "The program can ask to be told when an item is pushed out, and can see how many reads found a value and how many did not.",
        ],
        constraints: [
            "Reading and storing must stay just as quick when it holds a million items as when it holds ten.",
            "Several threads can use it at the same moment.",
            "Everything is kept in memory in one program. Leave out saving to disk and fetching from the database, which the caller does.",
        ],
    },
    {
        id: "music-streaming",
        title: "Design a Music Streaming Service like Spotify",
        difficulty: "Hard",
        description: "A music company wants an app where people find songs, build playlists and listen on their phone, laptop or speaker.",
        requirements: [
            "People can search for songs, albums and artists.",
            "People can make playlists, arrange the songs in any order, and share a playlist for others to listen to.",
            "People can play a song, an album or a playlist, with pause, skip, back, shuffle and repeat.",
            "While listening, people can line up extra songs to play next, before the album or playlist carries on.",
            "Free listeners hear adverts between songs and can only skip a few times an hour. Paying listeners have no adverts and can skip freely.",
        ],
        constraints: [
            "A person can have the app open on several devices at the same moment, but their music plays on only one of them.",
            "Each device already has a player that responds to simple commands and says when a song ends. You do not need to design it or the delivery of sound.",
            "Everything runs in one program and can be kept in memory. Leave out sign-in, screens, real payments and suggested songs.",
        ],
    },
];
