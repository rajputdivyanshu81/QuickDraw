/** SERVER ONLY. Interviewer material: see ../lld-answers.ts before using any of it. */
import { alternatives, type LldAnswer } from './types.js';

export const PLATFORMS = {
    linkedin: {
        alternativeDesigns: alternatives(
            'For example, a profile can be its own class or part of Member, and its sections can be small classes or plain records. A connection can be an object with a date or only a pair of ids. Invitations can live with the connections or in a service of their own.',
        ),
        clarifications: [
            {
                question: 'What happens after an invitation is declined or withdrawn?',
                answer: 'No connection is made. Either way, the sender cannot invite that person again for three weeks. They are not told about a decline. A sender can withdraw an invitation until it is answered.',
            },
            {
                question: 'What if I invite someone who has already invited me?',
                answer: 'Treat it as accepting their invitation. Inviting yourself or someone you are already connected to is refused.',
            },
            {
                question: 'Which stages does an application go through?',
                answer: 'Sent, in review, interview, then hired. It can be turned down at any stage before hired. It never moves backwards, and hired and turned down are final.',
            },
            {
                question: 'Can someone apply twice for the same job, or after it has closed?',
                answer: 'No to both. When a company closes a job, applications already sent carry on as normal.',
            },
            {
                question: 'Who can act for a company?',
                answer: 'Each company has a list of members who can post its jobs and move its applications. They are ordinary members and can apply for jobs elsewhere.',
            },
            {
                question: 'How exact is search?',
                answer: 'Ignore upper and lower case, and match part of a name or title. If several filters are given, a result must match all of them. Company means where the person works now.',
            },
        ],
        entities: [
            { name: 'Member', responsibility: 'One person and their profile: jobs, education and skills. Checks changes to it, such as an end date before a start date.' },
            { name: 'ConnectionBook', responsibility: 'Holds who is connected to whom and all invitations, including answered ones, so it can apply the three-week wait. The only place where either can change.' },
            { name: 'Invitation', responsibility: 'Who asked whom, whether it is waiting, accepted, declined or withdrawn, and when it was sent and ended.' },
            { name: 'Company', responsibility: 'Its name, its jobs and the members who can act for it.' },
            { name: 'JobPost', responsibility: 'Title, place and whether it is open. Refuses a second application from one member, and any after it closes.' },
            { name: 'Application', responsibility: 'One member\'s try for one job. Knows its stage and which moves are allowed.' },
            { name: 'SearchCatalogue', responsibility: 'Finds members by name, skill or company, and open jobs by title or place.' },
            { name: 'Notifier', responsibility: 'Interface that tells a member about news. Called after a change has been made.' },
        ],
        relationships: [
            { from: 'ConnectionBook', to: 'Member', kind: 'association', note: 'Many to many. Each connection is one pair of members, with no first or second.' },
            { from: 'ConnectionBook', to: 'Invitation', kind: 'composition', note: 'Zero or more invitations, and at most one waiting for any pair of members.' },
            { from: 'Invitation', to: 'Member', kind: 'association', note: 'Exactly two different members: a sender and a receiver.' },
            { from: 'Company', to: 'JobPost', kind: 'composition', note: 'One company has zero or more jobs. It also refers to the members who can act for it.' },
            { from: 'JobPost', to: 'Application', kind: 'composition', note: 'Zero or more, and at most one for each member.' },
            { from: 'Application', to: 'Member', kind: 'association', note: 'Exactly one applicant, who exists without it.' },
            { from: 'SearchCatalogue', to: 'Member', kind: 'aggregation', note: 'Lists many members. Jobs are listed the same way.' },
            { from: 'ConnectionBook', to: 'Notifier', kind: 'association', note: 'Passed in. The code that moves applications uses it the same way.' },
        ],
        followUps: [
            {
                prompt: 'A company complains that applicants change their profile after applying. It wants to keep seeing the profile as it was on the day. What changes?',
                lookFor: 'The application keeps a copy of the profile that never changes, made when the member applies. If profile sections are replaced and not edited in place, the copy is cheap. Strong candidates ask which details, such as a phone number, should still be up to date. JobPost and ConnectionBook do not change.',
            },
            {
                prompt: 'When someone opens a stranger\'s profile, show how they are linked: a direct connection, a connection of a connection, or three steps away. How would you work that out?',
                lookFor: 'A breadth-first search that stops after three steps and remembers who it has seen. Searching from both ends visits far fewer people. The answer depends on who is looking, so it is not stored on Member. ConnectionBook needs a quick way to list one person\'s connections.',
            },
            {
                prompt: 'A member can now block another member. Which parts of your design must know about it?',
                lookFor: 'Blocking ends the connection and any waiting invitation, stops new ones and hides each from the other in search. Search therefore needs to know who is asking, which it may not today. One place should answer "can these two see each other?". Unblocking does not bring the connection back.',
            },
            {
                prompt: 'Two members invite each other at the same moment. What is stored at the end? Then tell me what happens if one person withdraws an invitation just as the other accepts it.',
                lookFor: 'Checking and changing a pair must be one protected step, with the same key whichever member comes first, such as the two ids in sorted order. The second invitation finds the first and becomes an acceptance, so there is one connection and nothing left waiting. For withdraw and accept, the first one wins and the other is told it is too late. One lock on the ConnectionBook is fine. Members are told after the lock is released.',
            },
        ],
        patterns: [
            { name: 'Observer', why: 'News about invitations and applications can go to a notifier now and to email later, without either flow knowing about it.' },
            { name: 'State', why: 'An application has clear stages and rules for moving. An enum with a small table of allowed moves is enough, because each stage does so little.' },
            { name: 'Specification', why: 'Lets search filters such as skill and company be combined. For so few filters, a plain list of conditions does the same job.' },
        ],
        commonMistakes: [
            'Keeping a separate list of connections on each member and updating only one of them when a connection ends.',
            'Letting two crossed invitations leave a duplicate connection, or one invitation that waits forever.',
            'Making Recruiter and JobSeeker subclasses of Member, although one person can be both.',
            'Putting the application stage on the job or the member, so it cannot differ for each application.',
            'Allowing any stage to be set, so that someone who was turned down becomes hired.',
            'Checking that a job is open and then adding the application as two steps, so one slips in after the job closes.',
        ],
        rubric: {
            requirements: {
                weak: 'Starts on a news feed or chat, which are out of scope. Never asks what happens after a decline.',
                strong: 'Asks about declined and crossed invitations, application stages and who acts for a company. Keeps search simple.',
            },
            classDesign: {
                weak: 'One Member class holds connections, invitations and applications, and changes other members directly.',
                strong: 'One place protects connections, and applications guard their own stage. A profile is separate from the network around it.',
            },
            relationships: {
                weak: 'A connection runs one way only, or a member is linked to a job with no application between them.',
                strong: 'Shows a connection as one pair, an invitation with a sender and a receiver, and an application that joins one member to one job.',
            },
            solidPatterns: {
                weak: 'Sends email from inside the accept method, or uses inheritance for the roles people play.',
                strong: 'Keeps notifications behind a small interface, and says why an enum is enough for the stages.',
            },
            codeQuality: {
                weak: 'Accepting twice makes two connections. A member can invite themselves or apply twice.',
                strong: 'Each pair has one key whatever the order. Repeated, late and forbidden actions are refused with a clear reason.',
            },
            extensibility: {
                weak: 'Blocking needs checks copied into search, invitations and profiles.',
                strong: 'Blocking is one question asked from a few known places. The saved profile only touches how an application is made.',
            },
            communication: {
                weak: 'Lists features one by one and never follows an invitation or an application from start to end.',
                strong: 'Follows one invitation and one application through the diagram with named people, and says who may do each step.',
            },
        },
    },

    'social-network': {
        alternativeDesigns: alternatives(
            'For example, a like can be its own class with a date, or an entry in a set of people on the post. The home page can be put together when someone opens it, or a list can be prepared for each person when a friend posts. Putting it together on opening is simpler and is enough here.',
        ),
        clarifications: [
            {
                question: 'What happens to old posts when two people stop being friends, or when a post is changed to friends only?',
                answer: 'The new situation counts at once, for old posts too. Likes and comments already made stay on the post.',
            },
            {
                question: 'Can someone like a post more than once?',
                answer: 'No. One like for each person, which they can take back. Liking again changes nothing.',
            },
            {
                question: 'Who can see the comments, and who can remove them?',
                answer: 'Anyone who can see the post can see all of its comments. A comment can be deleted by its writer or by the writer of the post. Deleting a post deletes its comments and likes.',
            },
            {
                question: 'What if new posts arrive while someone is scrolling?',
                answer: 'The next page must not repeat or miss older posts. New ones show up when the home page is opened again.',
            },
            {
                question: 'Does the home page include my own posts, or posts by strangers that everyone can see?',
                answer: 'No, only posts by friends. Other posts are seen by visiting the writer\'s own page.',
            },
            {
                question: 'Does editing a post move it to the top, and can people reply to a comment?',
                answer: 'No to both. A post keeps its first time and shows that it was edited. Comments are one plain list, oldest first.',
            },
        ],
        entities: [
            { name: 'User', responsibility: 'A person with a name and picture.' },
            { name: 'FriendGraph', responsibility: 'Knows who is friends with whom and which requests are waiting. The only place where friendships change.' },
            { name: 'FriendRequest', responsibility: 'Who asked whom, until it is accepted, declined or taken back.' },
            { name: 'Post', responsibility: 'Text, picture links, time, chosen audience, and the people who like it. Protects its own likes and comments.' },
            { name: 'Comment', responsibility: 'One person\'s words under one post, with a time.' },
            { name: 'PostStore', responsibility: 'Finds a post by id and lists one person\'s posts, newest first. This also feeds their own page.' },
            { name: 'VisibilityRule', responsibility: 'Answers one question: can this person see this post now? The writer always can. Direct links, personal pages, likes and new comments all ask it.' },
            { name: 'HomeFeed', responsibility: 'Merges the posts of a person\'s friends, as they are now, into one page at a time.' },
        ],
        relationships: [
            { from: 'FriendGraph', to: 'User', kind: 'association', note: 'Many to many. Each friendship is one pair, true in both directions.' },
            { from: 'FriendGraph', to: 'FriendRequest', kind: 'composition', note: 'Zero or more waiting requests, and at most one for each pair.' },
            { from: 'Post', to: 'User', kind: 'association', note: 'Exactly one writer, and zero or more people who like it, each at most once.' },
            { from: 'Post', to: 'Comment', kind: 'composition', note: 'Zero or more comments, which go when the post goes. Each has one writer.' },
            { from: 'PostStore', to: 'Post', kind: 'composition', note: 'One store holds every post.' },
            { from: 'VisibilityRule', to: 'FriendGraph', kind: 'association', note: 'Asks whether two people are friends now. It keeps no copy.' },
            { from: 'HomeFeed', to: 'PostStore', kind: 'association', note: 'Reads the posts of each friend in time order.' },
            { from: 'HomeFeed', to: 'VisibilityRule', kind: 'association', note: 'Asks the same rule as everywhere else. Friends can see both kinds of post today, so nothing is left out yet. Leaving this line out is fine.' },
        ],
        followUps: [
            {
                prompt: 'People want to share a post with a few chosen friends, or with all friends except one or two. What changes?',
                lookFor: 'The audience on a post grows from two choices into something that holds a list of people. Only VisibilityRule reads it, so likes and comments stay the same. The home page can now meet posts that a friend may not see, and must leave them out before cutting the page, or pages come back short. Strong candidates ask what happens when a chosen friend is no longer a friend, and make sure the writer can always see their own post.',
            },
            {
                prompt: 'People can now pass on someone else\'s post with a note of their own. What should readers see if the first post is deleted, or was meant for friends only?',
                lookFor: 'The new post points to the first one and does not copy it, so edits and deletes show through. Two checks are needed: can the reader see the new post, and can they see the first one? If not, show the note with a "not available" message. Passing on a shared post should point to the first post, not build a chain.',
            },
            {
                prompt: 'The home page should put close friends and lively posts first, but people can switch back to newest first. How do you add that?',
                lookFor: 'The order becomes a rule that can be swapped, separate from collecting and checking posts. Scores change while someone scrolls, so "older than the last one shown" no longer works for paging. One fix is to keep the ordered list of ids for that visit. Visibility must still be checked when each page is shown.',
            },
            {
                prompt: 'Hundreds of people like one post at the same moment, and its writer deletes it while someone is adding a comment. What could go wrong in your code?',
                lookFor: 'A plain counter loses likes and counts double clicks. A protected set of people is right, and the count is its size. Adding a comment and deleting the post must use the same lock, with a check inside it that the post still exists, so the comment is saved before the delete or refused after it. A lock for each post is enough, and other posts do not wait.',
            },
        ],
        patterns: [
            { name: 'Strategy', why: 'Useful once there is a second way to order the home page or a richer choice of audience. With newest first and two audiences, one plain class for each job is enough.' },
            { name: 'Iterator', why: 'Fits the merge of many friends\' posts: take the next newest until the page is full, without loading everything.' },
            { name: 'Observer', why: 'Helps if a new post must fill lists prepared for each friend, or send notifications. This brief asks for neither.' },
        ],
        commonMistakes: [
            'Storing likes as a number, so one person can like twice and nobody can take a like back safely.',
            'Checking who can see a post only on the home page, so a direct link, a like or a comment gets round it.',
            'Saving the list of allowed people when a post is written, so a former friend can still see it.',
            'Using page numbers for a list that grows at the top, so posts repeat on the next page.',
            'Sorting by time alone, so two posts with the same time can swap places or go missing between pages.',
            'Checking that a post exists and then adding a comment as two steps, so the comment lands on a post that was just deleted.',
        ],
        rubric: {
            requirements: {
                weak: 'Tries to add groups, chat and adverts. Never asks what ending a friendship does to old posts.',
                strong: 'Asks about old posts, repeated likes, comment rights and scrolling. Repeats back what is left out.',
            },
            classDesign: {
                weak: 'User holds friends, posts, likes and the home page, and everything else calls it.',
                strong: 'Friendship, posts, who can see what and the home page are separate jobs. A post protects its own likes.',
            },
            relationships: {
                weak: 'Friendship runs one way, or comments are linked to people with no post.',
                strong: 'Friendship is one pair, a post owns its comments, and writers exist without their posts. Counts are correct.',
            },
            solidPatterns: {
                weak: 'Repeats "is public or is friend" in several methods, or plans observers for features nobody asked for.',
                strong: 'Has one rule for who can see a post, and can say which patterns are not needed yet.',
            },
            codeQuality: {
                weak: 'Sorts every friend\'s posts for each page, and pages repeat posts when new ones arrive.',
                strong: 'Merges sorted lists and stops when the page is full. Continues from the time and id of the last post. Direct links, likes and comments are checked too.',
            },
            extensibility: {
                weak: 'A new audience changes the home page, likes and comments.',
                strong: 'A new audience changes one rule. Sees that a different order also changes how paging works.',
            },
            communication: {
                weak: 'Names classes but cannot say how one post reaches a friend\'s home page.',
                strong: 'Follows one friends-only post from writing to a friend\'s screen, and then shows it vanish when the friendship ends.',
            },
        },
    },

    'pub-sub': {
        alternativeDesigns: alternatives(
            'For example, each subscription can have its own queue, or a topic can keep one list of messages and each subscription a position in it. Each subscription can have its own thread, or a pool of workers can share them. With a pool, a slow receiver or a wait between tries must not use up all the workers. Receivers can be called, as here, or can ask for their next message.',
        ),
        clarifications: [
            {
                question: 'Does a new subscriber get messages that were published earlier?',
                answer: 'No. It gets only what is published after it subscribes. Subscribing twice to the same topic changes nothing.',
            },
            {
                question: 'What order must messages arrive in?',
                answer: 'Each receiver handles the messages of one topic one at a time, in the order the topic accepted them. While a message is being tried again, later ones for that receiver and topic wait. There is no promised order between topics.',
            },
            {
                question: 'How many tries are there, and what counts as a failure?',
                answer: 'Three tries in all, with a short wait between them. An error from the receiver is a failure. Assume every receiver returns in the end.',
            },
            {
                question: 'Can a receiver get the same message twice?',
                answer: 'Yes. It may have done part of the work before it failed. Every message has an id, so receivers can spot repeats.',
            },
            {
                question: 'What if a receiver is so slow that messages pile up?',
                answer: 'Up to 10,000 can wait for each receiver and topic. When that is full, the oldest waiting message is set aside to make room, and the publisher never waits. Assume staff clear the messages that were set aside.',
            },
            {
                question: 'What happens to waiting messages when a receiver stops its subscription?',
                answer: 'A message being handled is allowed to finish, but it is not tried again. Those waiting or set aside for that subscription are thrown away.',
            },
        ],
        entities: [
            { name: 'MessageBroker', responsibility: 'What the rest of the program calls: create a topic, publish, subscribe, stop, and see how many messages are waiting or set aside. Finds topics by name.' },
            { name: 'Topic', responsibility: 'Knows its subscriptions. Adds each message to all of them in one agreed order.' },
            { name: 'Message', responsibility: 'Id, time and content. It never changes, so every receiver can share it.' },
            { name: 'Subscription', responsibility: 'One receiver on one topic. Keeps the waiting messages, their limit, the try count and whether it is still active.' },
            { name: 'Subscriber', responsibility: 'Interface with one method that handles a message.' },
            { name: 'DeliveryWorker', responsibility: 'Takes the next message from a subscription, calls the receiver, and tries again or sets the message aside.' },
            { name: 'RetryPolicy', responsibility: 'How many tries, and how long to wait before the next one.' },
            { name: 'DeadLetterList', responsibility: 'Messages that were set aside for one subscription, each with the reason.' },
        ],
        relationships: [
            { from: 'MessageBroker', to: 'Topic', kind: 'composition', note: 'One broker has many topics, each with its own name.' },
            { from: 'Topic', to: 'Subscription', kind: 'composition', note: 'Zero or more, and at most one for each receiver.' },
            { from: 'Subscription', to: 'Subscriber', kind: 'association', note: 'Exactly one receiver. A receiver can have many subscriptions and outlives them.' },
            { from: 'Subscription', to: 'Message', kind: 'aggregation', note: 'Zero to 10,000 waiting, in order. The same message can wait in many subscriptions.' },
            { from: 'Subscription', to: 'DeadLetterList', kind: 'composition', note: 'Exactly one, so problems of one receiver stay apart from the rest.' },
            { from: 'DeadLetterList', to: 'Message', kind: 'aggregation', note: 'Zero or more messages.' },
            { from: 'DeliveryWorker', to: 'Subscription', kind: 'association', note: 'At most one worker serves a subscription at a time, which keeps the order.' },
            { from: 'DeliveryWorker', to: 'RetryPolicy', kind: 'association', note: 'Passed in, so tests need not wait.' },
        ],
        followUps: [
            {
                prompt: 'The email team only wants messages about orders over 100 euros, and does not want to receive the rest. Where does that choice go?',
                lookFor: 'A condition kept on the subscription and checked before the message is added to its queue, so unwanted messages take no space. The condition reads named fields and is not free code, because outside code run while publishing could be slow or fail and hold up everyone. Topic and publishers do not learn about emails or prices.',
            },
            {
                prompt: 'A new receiver should be able to catch up on the last hour of messages before it gets new ones. What has to change?',
                lookFor: 'The topic must keep messages for an hour, whether or not anyone is subscribed. It is then natural for each subscription to hold a position in that list and not a queue of its own. The step from old to new must have no gap and no repeat, so the starting position is fixed under the topic lock. Memory use now needs a limit.',
            },
            {
                prompt: 'The stock receiver cannot keep up. You want four copies of it to share the work, but messages about one order must still be handled in order. How?',
                lookFor: 'The four copies share one subscription, so each message goes to one of them. Messages carry a key, such as the order id, and all messages with one key go to the same copy. This replaces the rule of one worker for each subscription, so order is now promised for each key only. Different keys can run side by side. Strong candidates say what happens when a copy is added: finish the waiting work for a key before moving it.',
            },
            {
                prompt: 'Two threads publish to one topic at the same moment, while another receiver is just stopping its subscription. Walk me through it.',
                lookFor: 'One short lock on the topic covers adding a message to every queue and changing the list of subscriptions. Both messages then have the same order for everyone, and the receiver is clearly in or out for each. Receivers are never called while that lock is held. Workers check that the subscription is still active before each try. Copying the list without a lock is safe to loop over, but two publishers can then fill the queues in different orders.',
            },
        ],
        patterns: [
            { name: 'Observer', why: 'This is the basic idea: publishers do not know who listens. The simple version calls each listener directly, which breaks the rule about slow receivers, so a queue is needed in between.' },
            { name: 'Producer-Consumer', why: 'A queue for each subscription lets publishing finish at once while workers deliver at the speed of each receiver.' },
            { name: 'Strategy', why: 'Different ways to wait between tries could be swapped. A small settings object with a count and a delay is enough until someone needs a second rule.' },
        ],
        commonMistakes: [
            'Calling receivers on the publishing thread, so one slow receiver stops everyone.',
            'Using one queue for the whole topic, so a message taken by one receiver never reaches the others.',
            'Keeping the try count on the message, which is shared, so failures of one receiver count against another.',
            'Putting a failed message at the back of the queue, which breaks the promised order.',
            'Letting two workers take from one subscription, so a later message can finish first.',
            'Letting queues grow without a limit, or losing messages without telling anyone.',
        ],
        rubric: {
            requirements: {
                weak: 'Assumes messages always arrive once and in order. Never asks about slow receivers.',
                strong: 'Settles order, repeats, late subscribers and full queues before drawing, and sees that order and retries affect each other.',
            },
            classDesign: {
                weak: 'Topic holds a list of receivers and calls them in a loop. There is nowhere to keep what each one still has to handle.',
                strong: 'A subscription holds the progress of one receiver on one topic. Accepting messages and delivering them are separate jobs.',
            },
            relationships: {
                weak: 'Receivers belong to one topic, or messages are copied for each receiver without a reason.',
                strong: 'Subscription joins topic and receiver, with correct counts. Shows one unchanging message shared by many queues.',
            },
            solidPatterns: {
                weak: 'Says "Observer" and stops there, although direct calls break the brief.',
                strong: 'Explains what the queue adds to Observer. Receivers implement one small method and know nothing about the broker.',
            },
            codeQuality: {
                weak: 'Changes the list of subscriptions while looping over it, or an error in a receiver kills its worker.',
                strong: 'Holds locks briefly and never while calling a receiver. Contains errors, sleeps when idle and stops cleanly.',
            },
            extensibility: {
                weak: 'Filters are written into publishers. Catching up on old messages needs a second system.',
                strong: 'Filters sit on the subscription. Sees that catching up means keeping messages on the topic and a position for each receiver.',
            },
            communication: {
                weak: 'Says "it is asynchronous" without saying which thread does what.',
                strong: 'Follows one message to a healthy receiver and to a failing one, and names the thread and the lock at each step.',
            },
        },
    },

    'lru-cache': {
        alternativeDesigns: alternatives(
            'For example, a language\'s own ordered map can replace the index and the list if it can move an entry to the end quickly, as long as the candidate can explain how that works. Links can be handled in the cache itself or in a small list class. Counting reads needs only two fields.',
        ),
        clarifications: [
            {
                question: 'What counts as using an item?',
                answer: 'Reading it or storing it, even when storing replaces an old value.',
            },
            {
                question: 'What happens when a key is stored again while the cache is full?',
                answer: 'The value is replaced and nothing is pushed out, because the number of items stays the same.',
            },
            {
                question: 'What does reading a missing key give back?',
                answer: 'A clear "not found" that cannot be mixed up with a stored empty value. It counts as a miss and does not change the order.',
            },
            {
                question: 'What sizes are allowed?',
                answer: 'One item or more. Creating it with zero or less is refused.',
            },
            {
                question: 'When exactly is the program told about an item?',
                answer: 'Only when an item is pushed out to make room, after it has gone. Removing, replacing or emptying does not count. An error in the program\'s own code must not damage the cache.',
            },
        ],
        entities: [
            { name: 'LruCache', responsibility: 'What callers use: read, store, remove and empty. Keeps the index and the order in step under one lock.' },
            { name: 'KeyIndex', responsibility: 'Goes straight from a key to its entry. The hash map of the language is enough.' },
            { name: 'RecencyList', responsibility: 'Keeps entries from most to least recently used. Moves one to the front, removes one or takes the last without searching.' },
            { name: 'CacheEntry', responsibility: 'One key and value, with links to the entries before and after it.' },
            { name: 'EvictionListener', responsibility: 'Interface that is told the key and value of an item that was pushed out.' },
            { name: 'CacheStats', responsibility: 'Counts reads that found a value and reads that did not.' },
        ],
        relationships: [
            { from: 'LruCache', to: 'KeyIndex', kind: 'composition', note: 'Exactly one, never given out to callers.' },
            { from: 'LruCache', to: 'RecencyList', kind: 'composition', note: 'Exactly one, always with the same entries as the index.' },
            { from: 'RecencyList', to: 'CacheEntry', kind: 'composition', note: 'Zero entries up to the size limit, in order of use.' },
            { from: 'KeyIndex', to: 'CacheEntry', kind: 'association', note: 'One entry for each key. It points to the same objects as the list.' },
            { from: 'CacheEntry', to: 'CacheEntry', kind: 'association', note: 'Zero or one before and zero or one after.' },
            { from: 'LruCache', to: 'EvictionListener', kind: 'association', note: 'Zero or one, passed in when the cache is created.' },
            { from: 'LruCache', to: 'CacheStats', kind: 'composition', note: 'Exactly one. Callers get a copy of the numbers.' },
        ],
        followUps: [
            {
                prompt: 'Some items go out of date. A caller should be able to say that an item may only be used for five minutes after it was stored. How do you add that?',
                lookFor: 'The entry keeps the time when it runs out, and a read checks it, removes an old item and counts a miss. Old items that nobody reads still take up space, so a regular clean-up or a second order by end time may be needed. The order of use does not tell you what runs out first. The clock is passed in so that tests do not wait.',
            },
            {
                prompt: 'Items vary from a few bytes to several megabytes, so the limit should be total size and not the number of items. What changes?',
                lookFor: 'Each entry records its size when stored, and the cache keeps a running total that every store, replace and remove updates. One new item can push out several, so the check becomes a loop. An item larger than the whole limit is refused before anything is pushed out. Replacing a value can now push others out too.',
            },
            {
                prompt: 'Every night a report reads a huge number of items once each, and in the morning all the popular items are gone. What would you do?',
                lookFor: 'Explains that one read makes an item look as good as one that is read all day. A different rule is needed, such as counting uses, or two lists where an item moves to the main one on its second use. The rule for choosing what goes now deserves its own interface, and the index and callers stay the same. Strong candidates say how it stays quick, and that old counts must fade.',
            },
            {
                prompt: 'Many threads are reading at the same moment, and most of their time goes on waiting for each other. Someone suggests a lock that lets all readers in together. Would that work, and what else could you do?',
                lookFor: 'No, not as it stands: a read moves an entry to the front, so it changes the links, and two reads at once can break the list. One lock for each action is the right start. To go faster, split keys over several smaller caches with a lock each, or note reads down and apply them in batches. Both mean that the item pushed out is not always the least recently used one in the whole cache.',
            },
        ],
        patterns: [
            { name: 'Strategy', why: 'A swappable rule for what goes first is overkill while there is only one rule. It earns its place when a second one is really needed.' },
            { name: 'Observer', why: 'A single listener tells the program what was pushed out, without the cache knowing what is done with it.' },
            { name: 'Decorator', why: 'Could add locking around a plain cache. The listener would then be called while the lock is held, so one class that does both is safer here.' },
        ],
        commonMistakes: [
            'Keeping a last-used time on each item and looking through all of them to find the oldest.',
            'Using a list with links in one direction, so removing an entry from the middle needs a search.',
            'Leaving the key out of the list entry, so the item that is pushed out cannot be removed from the index.',
            'Pushing out another item when an existing key is stored again, or forgetting to move that key to the front.',
            'Letting reads share a lock although every read changes the order.',
            'Calling the program\'s own listener while holding the lock, so it can block every thread.',
        ],
        rubric: {
            requirements: {
                weak: 'Starts coding at once. Never asks whether reading counts as use or what a missing key returns.',
                strong: 'Asks what counts as use, what storing a key again does, and about empty values and size limits. Notes that several threads use it.',
            },
            classDesign: {
                weak: 'Links, index and counting are mixed in one long method, or callers can reach the entries.',
                strong: 'The list knows only about order and the index only about keys. The cache alone keeps them in step.',
            },
            relationships: {
                weak: 'The index and the list hold separate copies of the value, or it is not clear how they meet.',
                strong: 'Shows both pointing at the same entry, the links between entries, and a listener that is optional.',
            },
            solidPatterns: {
                weak: 'Builds a family of rules for pushing items out that nobody asked for, or exposes the inner list.',
                strong: 'Keeps one simple rule and can say when a second one would justify an interface.',
            },
            codeQuality: {
                weak: 'Breaks when the cache holds one item or when the last entry is moved. A stored empty value looks like a miss.',
                strong: 'Every action takes the same few steps at any size. End markers in the list remove special cases, and one lock covers index and list together.',
            },
            extensibility: {
                weak: 'A limit by total size still pushes out only one item. Items that run out are never cleaned up.',
                strong: 'Names the exact step that changes for each new need, and says what each one costs in speed or accuracy.',
            },
            communication: {
                weak: 'Says "a hash map and a linked list" from memory and cannot say why both are needed.',
                strong: 'Draws a cache of three items, stores, reads and pushes one out, and shows the links after each step.',
            },
        },
    },

    'music-streaming': {
        alternativeDesigns: alternatives(
            'For example, a Listener class for the account is natural. Here, playlists and playback only refer to a listener by id. Album and Artist can be full classes or details on Song. The order of songs can live in the playback session or in a class of its own, and plan rules can be classes or a small table of limits.',
        ),
        clarifications: [
            {
                question: 'What happens when someone presses play on a second device?',
                answer: 'The first device stops. If they chose something new, that starts on the second device. If not, the same song carries on from the same point, with the same songs to come.',
            },
            {
                question: 'What exactly are the limits for free listeners?',
                answer: 'An advert plays after every three songs, and skipped songs count. They can skip six times in any 60 minutes. A seventh skip is refused, and the song carries on. Adverts cannot be skipped, and going back is not limited.',
            },
            {
                question: 'How should shuffle work?',
                answer: 'The current song carries on. All the others from the album or playlist are put in one random order after it, and each comes up once. Turning shuffle off carries on in the normal order from the current song, or from the last song of that list if a lined-up song is playing. Songs lined up by hand are not shuffled.',
            },
            {
                question: 'What do back and repeat do?',
                answer: 'Back restarts the song if more than three seconds have played. If not, it goes to the song heard before it, or restarts if there is none. Repeat can be off, all or one song. With one song, it plays again when it ends, but skip still moves on.',
            },
            {
                question: 'What if a playlist is changed while someone is listening to it?',
                answer: 'They keep hearing the version they started. The change counts the next time it is played.',
            },
            {
                question: 'Can a song be in a playlist twice, and who can change a playlist?',
                answer: 'Yes, and removing one leaves the other. Only the person who made a playlist can change it. Others can only listen.',
            },
        ],
        entities: [
            { name: 'Catalogue', responsibility: 'Holds the songs, finds songs, albums and artists, and gives the songs of an album in order.' },
            { name: 'Song', responsibility: 'Title, artist, album and length. The same for everyone, with nothing about who is playing it.' },
            { name: 'Playlist', responsibility: 'Name, owner, whether it is shared, and its songs in order. Checks who may listen and who may change it.' },
            { name: 'PlaylistEntry', responsibility: 'One place in one playlist, with its own id, so the same song can appear twice.' },
            { name: 'PlaybackSession', responsibility: 'One for each listener. Knows what is playing, how far it is and on which device. Handles every button press and applies the plan.' },
            { name: 'PlayQueue', responsibility: 'Decides which song is next or previous, using songs lined up by hand, the album or playlist, shuffle, repeat and what was heard. Remembers the place of each song in the normal order, so the same song can appear twice.' },
            { name: 'PlanRules', responsibility: 'Interface that says whether a skip is allowed and whether an advert is due. Free and paid plans each give their own answers.' },
            { name: 'DevicePlayer', responsibility: 'Interface to the player on a device: play, pause and stop. Reports when a song or an advert ends.' },
        ],
        relationships: [
            { from: 'Catalogue', to: 'Song', kind: 'composition', note: 'One catalogue has many songs.' },
            { from: 'Playlist', to: 'PlaylistEntry', kind: 'composition', note: 'Zero or more, in order. An entry means nothing outside its playlist.' },
            { from: 'PlaylistEntry', to: 'Song', kind: 'association', note: 'Exactly one song, which can be in many playlists.' },
            { from: 'PlaybackSession', to: 'PlayQueue', kind: 'composition', note: 'Exactly one, which stays the same when the listener changes device.' },
            { from: 'PlayQueue', to: 'Song', kind: 'aggregation', note: 'Songs to come and songs already heard, with their place in the list. None of them are owned.' },
            { from: 'PlayQueue', to: 'Playlist', kind: 'dependency', note: 'Copies the songs once when playing starts, so later edits have no effect. An album is read the same way.' },
            { from: 'PlaybackSession', to: 'PlanRules', kind: 'association', note: 'The current plan, looked up for each decision. The skip times and song count are kept in the session.' },
            { from: 'PlaybackSession', to: 'DevicePlayer', kind: 'association', note: 'Zero or more connected devices, and at most one of them playing.' },
        ],
        followUps: [
            {
                prompt: 'A record company allows some songs in certain countries only, and can withdraw a song at any time. What happens to playlists and to someone who is listening?',
                lookFor: 'One check, asked just before a song starts, for this listener, place and time. Playlists keep the entry and show it as not available, because it may return. Moving past such a song is not a skip by the listener. If nothing in the list can be played, playback stops and does not go round forever with repeat on.',
            },
            {
                prompt: 'Artists are paid for each time their song is heard for at least 30 seconds. How would you record that so that the numbers can be trusted?',
                lookFor: 'Counts time really listened, not the position in the song, so jumping ahead or pausing does not count. One play is recorded at most once, with its own id, even if it moves to another device or a report is sent twice. Adverts do not count. The session announces plays, and another class records them, so playback does not learn about payment.',
            },
            {
                prompt: 'Friends want to build one playlist together. Two of them are moving and removing songs at the same time. How does your design cope?',
                lookFor: 'A list of people who may edit, checked by the playlist. Moves should name an entry by its id and the entry it goes after, because position 5 may be another song by then. Each change is one protected step. If the named entry has gone, the change is refused or falls back to a clear rule. People listening are not affected, since they have a copy.',
            },
            {
                prompt: 'Someone presses play on their phone and their laptop at the same moment. How do you make sure only one of them ends up playing?',
                lookFor: 'Both presses go to the one session of that listener, which handles them one at a time, so the later one wins. Each start gets a new number. The other device is told to stop, and the code around each device ignores commands with an older number. Reports from the old device, such as "song ended", are ignored too, or they would skip a song on the new one. The session should not hold its lock while it waits for a slow device.',
            },
        ],
        patterns: [
            { name: 'Strategy', why: 'Free and paid plans answer the same few questions differently, and new plans will come. It keeps "if free" checks out of the playback code.' },
            { name: 'State', why: 'Playing, paused, advert and stopped allow different buttons. An enum with checks is enough, unless each state gains much more behaviour.' },
            { name: 'Adapter', why: 'Phones, laptops and speakers have different players. Each is wrapped so the session sees the same few commands.' },
            { name: 'Observer', why: 'Lets the session react when a song ends, and lets other parts follow what is played, without the player knowing them.' },
        ],
        commonMistakes: [
            'Picking a random song each time for shuffle, so some songs repeat and others never play.',
            'Shuffling the playlist itself, so its real order is lost for everyone who listens to it.',
            'Using the song id to find a place in a playlist, so removing one copy of a song removes both.',
            'Keeping what is playing on each device, so two devices play at once and moving between them loses the place.',
            'Losing the place in the playlist while songs that were lined up by hand are playing.',
            'Counting skips on the device or for each playlist, so changing either one gives free listeners more skips.',
        ],
        rubric: {
            requirements: {
                weak: 'Spends the time on sound files and servers, or treats shuffle, repeat and back as obvious.',
                strong: 'Asks what happens with a second device, what shuffle and back really do, and how the free limits are counted.',
            },
            classDesign: {
                weak: 'One MusicPlayer class handles search, playlists, plans and playing, or a song knows that it is playing.',
                strong: 'Songs and playlists are stored facts. Playing is a separate session, and choosing the next song is a job of its own.',
            },
            relationships: {
                weak: 'A playlist owns its songs, or a session belongs to a device.',
                strong: 'Playlists own entries that point to shared songs. One session for each listener has many devices, with at most one playing.',
            },
            solidPatterns: {
                weak: '"If premium" appears in skip, next and play, or subclasses such as PremiumUser hold playback code.',
                strong: 'Plan rules and devices sit behind small interfaces, so playback can be tested with a fake device and either plan.',
            },
            codeQuality: {
                weak: 'Next works only in normal order. It fails at the end of the list, with repeat, or when a lined-up song finishes.',
                strong: 'Next and back are correct for lined-up songs, shuffle on and off, each repeat mode and an empty list. A refused skip changes nothing.',
            },
            extensibility: {
                weak: 'Songs that are not available need checks in playlists, search and playback. Paying artists changes the play button code.',
                strong: 'Has one clear moment before a song starts and one after it is heard, where new rules fit without changing the rest.',
            },
            communication: {
                weak: 'Lists the buttons but cannot say which song comes next in a mixed case.',
                strong: 'Uses a playlist of four songs and one lined-up song to show what plays next, then moves the music to another device.',
            },
        },
    },
} satisfies Record<string, LldAnswer>;
