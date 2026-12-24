/** SERVER ONLY. Interviewer material: see ../lld-answers.ts before using any of it. */
import { alternatives, type LldAnswer } from './types.js';

export const EVERYDAY_SYSTEMS = {
    'stack-overflow': {
        alternativeDesigns: alternatives(
            'For example, votes can be a map from person to up or down inside each post, with no Vote class. Reputation can be stored and adjusted, or worked out from votes and accepted answers. A service can run voting and accepting in place of methods on the posts.',
        ),
        clarifications: [
            {
                question: 'How many points does each event give?',
                answer: 'The author gets 10 for an up vote and loses 2 for a down vote, on questions and answers alike. An accepted answer gives its author 15. Voting costs the voter nothing.',
            },
            {
                question: 'Can someone vote twice, change their vote or vote on their own post?',
                answer: 'One vote for each person on each post, and never on their own. They can switch it or take it back, which also undoes its points. Sending the same vote again changes nothing.',
            },
            {
                question: 'Can the asker change their mind about the accepted answer, or accept their own?',
                answer: 'Yes to both. Accepting your own answer gives no points. When the choice moves, the earlier author loses the 15 points if they got them.',
            },
            {
                question: 'Can reputation go below zero?',
                answer: 'Yes, for now. There is no lowest value.',
            },
            {
                question: 'Can people vote on comments or reply to them?',
                answer: 'No. A comment is a short text with an author and a time.',
            },
            {
                question: 'How should search behave when several things are given?',
                answer: 'A question must match all of them. Show the newest first. Matching whole words in the title and text is enough.',
            },
        ],
        entities: [
            { name: 'User', responsibility: 'A person with a name and a reputation, which changes only by adding or removing points.' },
            { name: 'Post', responsibility: 'What questions and answers share: author, text, time, comments and votes. Refuses a vote from its own author.' },
            { name: 'Question', responsibility: 'A post with a title, tags, answers and at most one accepted answer. Checks who accepts and that the answer is its own.' },
            { name: 'Answer', responsibility: 'A post that replies to exactly one question.' },
            { name: 'Comment', responsibility: 'A short text by one person on one post.' },
            { name: 'Vote', responsibility: 'Who voted on a post, and whether it was up or down.' },
            { name: 'ReputationRules', responsibility: 'Says how many points an up vote, a down vote and an accepted answer are worth. Nothing else knows the numbers.' },
            { name: 'QuestionCatalogue', responsibility: 'Keeps all questions and finds them by words, tag or author.' },
        ],
        relationships: [
            { from: 'Question', to: 'Post', kind: 'inheritance', note: 'A question can be voted and commented on like any post.' },
            { from: 'Answer', to: 'Post', kind: 'inheritance', note: 'An answer can be voted and commented on like any post.' },
            { from: 'Question', to: 'Answer', kind: 'composition', note: 'Zero or more answers. The question also points to at most one of them as accepted.' },
            { from: 'Post', to: 'Comment', kind: 'composition', note: 'Zero or more comments, in time order.' },
            { from: 'Post', to: 'Vote', kind: 'composition', note: 'Zero or more votes, and at most one from each person.' },
            { from: 'Post', to: 'User', kind: 'association', note: 'Exactly one author, who exists without the post. Each comment and vote refers to one person in the same way.' },
            { from: 'Post', to: 'ReputationRules', kind: 'dependency', note: 'Asks how many points a change of vote is worth. Accepting an answer uses it too.' },
            { from: 'QuestionCatalogue', to: 'Question', kind: 'aggregation', note: 'One catalogue lists many questions.' },
        ],
        followUps: [
            {
                prompt: 'New members should earn abilities over time: 50 points to comment and 125 points to vote down. How would you add that?',
                lookFor: 'One place maps each action to the points it needs, and the check happens when the action is tried, using the points at that moment. Old comments and votes stay if someone drops below the limit later. Watch for numbers written into Post and Comment, or an "experienced user" subclass that a person cannot move in and out of.',
            },
            {
                prompt: 'Other people may now fix mistakes in a post, and everyone can see what it said before. What changes?',
                lookFor: 'A post keeps a list of versions, each with its text, editor and time, and the newest is the one shown. The original author still gets the points and the votes stay. Because questions and answers share Post, it is written once. Titles and tags belong to a question only. If two people edit the same version, the second should be told and not silently win.',
            },
            {
                prompt: 'Someone whose question has no good answer wants to offer some of their own points as a prize for one week. How would you build it?',
                lookFor: 'The points leave the asker when the offer is made, so they cannot be promised twice or be more than the asker has. The offer is its own object with an amount, an end time and a state, and it can be paid out only once. Strong candidates ask what happens if nobody wins, and see that a list of point changes with reasons is now better than a single number.',
            },
            {
                prompt: 'One person double-clicks the up arrow while someone else votes on the same post at the same moment. What happens to the score and to the author\'s points?',
                lookFor: 'Finding the old vote, storing the new one and working out the difference is one protected step for each post, so the double click counts once and the other vote is not lost. The author\'s points need protection of their own, because people can vote on two different posts by the same author at once. Adding a difference safely is enough. Reading the points, changing them and writing them back is not.',
            },
        ],
        patterns: [
            { name: 'Strategy', why: 'Lets the points rules be replaced, for example on a second site. With one fixed set of numbers, a small class or table is enough.' },
            { name: 'Observer', why: 'Posts can announce votes and let reputation listen. A direct call is simpler here, and it keeps votes and points in step.' },
            { name: 'Specification', why: 'Small conditions for words, tag and author can be joined freely in a search. A few optional fields also do the job.' },
        ],
        commonMistakes: [
            'Keeping only a number for the score, so nobody can tell who voted, stop a second vote or take one back.',
            'Forgetting to undo the old vote when it is switched. Going from up to down costs the author 12 points, not 2.',
            'Writing voting and comments twice, once in Question and once in Answer.',
            'Putting an accepted flag on every answer, so two answers can be accepted at once.',
            'Letting anyone accept an answer, or accepting one that belongs to a different question.',
            'Moving the accepted mark without taking back the 15 points that the earlier author got, or taking them from an asker who accepted their own answer and got none.',
        ],
        rubric: {
            requirements: {
                weak: 'Lists pages of the site and never asks how points work or whether a vote can be changed.',
                strong: 'Asks for the points, the rules for voting and what happens when the accepted answer changes. Leaves removing posts out.',
            },
            classDesign: {
                weak: 'Question and Answer repeat the same code, or one service changes scores and points directly.',
                strong: 'Shared behaviour is written once. A post protects its votes, and a question protects its accepted answer.',
            },
            relationships: {
                weak: 'Answers are linked to people but not to a question, or votes have no voter.',
                strong: 'A question owns its answers, posts own comments and votes, and people exist on their own. At most one answer is accepted.',
            },
            solidPatterns: {
                weak: 'Checks the type of post in every method, or has the numbers 10, 2 and 15 in several places.',
                strong: 'Any code that votes works on both kinds of post. The points are in one place, and each interface has a reason.',
            },
            codeQuality: {
                weak: 'Voting twice counts twice, and switching a vote leaves the points wrong.',
                strong: 'Works out the difference between the old and new vote, applies it safely, and refuses votes on your own post.',
            },
            extensibility: {
                weak: 'Earned abilities add checks in every class, and editing a post overwrites the old text.',
                strong: 'Abilities are one table and one check. Versions fit into Post, and a prize is a new object that takes its points at the start.',
            },
            communication: {
                weak: 'Describes the website and cannot say which object changes when someone votes.',
                strong: 'Follows one question through two answers, a switched vote and an accepted answer, with the points after each step.',
            },
        },
    },

    'traffic-signal': {
        alternativeDesigns: alternatives(
            'For example, the whole cycle can be a simple list of steps, each with a colour for every light and a length. The stage can be an enum with a small table or a full State pattern. What matters is that one object controls all the lights.',
        ),
        clarifications: [
            {
                question: 'How long is each colour shown?',
                answer: 'Green starts at 30 seconds for each road, and staff can set it from 10 to 120. Yellow is always 3 seconds. Then every light is red for 2 seconds before the other road gets green.',
            },
            {
                question: 'When does a new green time start to apply?',
                answer: 'The next time that road turns green. A green that is already showing keeps the time it started with.',
            },
            {
                question: 'What happens when staff ask to hold everything at red?',
                answer: 'A green light still turns yellow first, and a yellow finishes. Then all lights stay red until staff start them again, and the road whose turn is next goes first.',
            },
            {
                question: 'What about cars that turn across the traffic coming towards them?',
                answer: 'They wait for a gap, as on any normal green. There are no arrows for turning for now.',
            },
            {
                question: 'What do the lights show when the system starts?',
                answer: 'All red for 2 seconds, and then north and south turn green.',
            },
            {
                question: 'Can a lamp fail?',
                answer: 'Not for now. Assume every light shows what it is told to show.',
            },
        ],
        entities: [
            { name: 'JunctionController', responsibility: 'Moves the whole crossroads from one stage to the next. It is the only object that changes a light.' },
            { name: 'SignalLight', responsibility: 'The light for one side of the crossroads and the colour it shows now.' },
            { name: 'Phase', responsibility: 'The lights that are green together, such as north and south.' },
            { name: 'SignalStage', responsibility: 'What is happening now: green, yellow, all red or held at red. Decides which stage may come next.' },
            { name: 'TimingPlan', responsibility: 'Green time for each phase, plus the yellow and all-red times. Refuses values outside the limits.' },
            { name: 'JunctionStatus', responsibility: 'A read-only picture of every light at one moment, for staff.' },
            { name: 'Clock', responsibility: 'Interface that gives the time, so that tests do not have to wait.' },
        ],
        relationships: [
            { from: 'JunctionController', to: 'SignalLight', kind: 'composition', note: 'One controller has four lights, one for each side.' },
            { from: 'JunctionController', to: 'Phase', kind: 'composition', note: 'Two phases in a fixed order. Only one is active at a time.' },
            { from: 'Phase', to: 'SignalLight', kind: 'aggregation', note: 'Two lights that face each other. The controller owns them, and the phase only groups them.' },
            { from: 'JunctionController', to: 'SignalStage', kind: 'association', note: 'Exactly one current stage for the whole crossroads.' },
            { from: 'JunctionController', to: 'TimingPlan', kind: 'association', note: 'One current plan, read when a green begins.' },
            { from: 'TimingPlan', to: 'Phase', kind: 'association', note: 'One green time for each phase.' },
            { from: 'JunctionController', to: 'JunctionStatus', kind: 'dependency', note: 'Creates one when staff ask, and does not keep it.' },
            { from: 'JunctionController', to: 'Clock', kind: 'association', note: 'Passed in, so tests can move time forward.' },
        ],
        followUps: [
            {
                prompt: 'An ambulance is coming from the north and needs a green light as soon as possible. How do you add that?',
                lookFor: 'The request changes which phase comes next, not how the lights change. The other road still goes through yellow and all red. If north is already green, it stays green for longer. Strong candidates ask when the priority ends and which road goes next, so that the road that was cut short is not left waiting.',
            },
            {
                prompt: 'People on foot can now press a button to cross a road. What has to change?',
                lookFor: 'A crossing light has its own colours and joins the phase in which the road being crossed is red. Walking time depends on the width of the road, so it can require a longer green for the other road. A press is remembered until it is served, and pressing again does nothing. Strong candidates ask about cars that turn into people who are crossing.',
            },
            {
                prompt: 'At night, cars often wait at red while the other road is empty. Sensors can now say whether cars are waiting. How would you use them?',
                lookFor: 'The choice of the next phase and the length of its green move behind an interface, with the fixed times as one version. Green keeps a shortest and a longest time, so nobody waits forever. If a sensor stops working, go back to fixed times. Yellow and all red never change.',
            },
            {
                prompt: 'Ambulances arrive from the north and from the east at the same moment, just as the green time runs out. What does your code do?',
                lookFor: 'Timer events and requests go through one place, either a queue or one lock, so only one change is made at a time. The first ambulance is served and the second is remembered and goes next. Each step looks at the stage as it is now, so a timer that belongs to an earlier stage is ignored and the lights do not move on twice.',
            },
        ],
        patterns: [
            { name: 'State', why: 'Each stage has its own length and its own next stage. With four stages, an enum and a small table are enough.' },
            { name: 'Strategy', why: 'Worth adding when sensors decide who goes next. Two roads in a fixed order do not need it.' },
            { name: 'Command', why: 'Staff requests can wait in a queue as small objects, so they are handled one at a time between changes of the lights.' },
        ],
        commonMistakes: [
            'Giving every light its own timer, so the lights can drift apart until both roads are green.',
            'Going straight from green to red, or giving the other road green with no moment when all lights are red.',
            'Keeping the roads apart by timing alone, with nothing in the code that refuses two greens.',
            'Using the new green time in the middle of a green, so the light can change at once without warning.',
            'Holding everything at red by jumping there directly and skipping yellow.',
            'Using sleep calls in the main loop, so tests take minutes and staff requests have to wait.',
        ],
        rubric: {
            requirements: {
                weak: 'Assumes the times and never asks when a changed green time applies or how the hold at red begins.',
                strong: 'Asks about times, limits, the start and the hold. Says early that two crossing greens must be impossible.',
            },
            classDesign: {
                weak: 'Four independent lights each decide when to change, or one long loop does everything.',
                strong: 'One controller moves the whole crossroads. Lights only show a colour, and times are kept apart from the rules for changing.',
            },
            relationships: {
                weak: 'Lights are linked to each other, so each has to know about the other three.',
                strong: 'One controller has four lights and two phases, and each phase groups two of them. There is one current stage.',
            },
            solidPatterns: {
                weak: 'The colour changes are if-checks spread over several methods, or each colour is a class that does nothing.',
                strong: 'The next stage comes from one small table or a set of states, and the candidate can say why that size fits.',
            },
            codeQuality: {
                weak: 'A request at the wrong moment skips yellow or leaves both roads red forever.',
                strong: 'Every change goes through one method that checks the stage. Limits are checked, and time is an input.',
            },
            extensibility: {
                weak: 'An ambulance forces a light to green directly, past the normal steps.',
                strong: 'Ambulances and sensors only affect which phase is next and for how long. The safe order of colours is not touched.',
            },
            communication: {
                weak: 'Describes colours in general and cannot say what each side shows at a given second.',
                strong: 'Writes out one full cycle with times for both roads, then shows what a hold request does in the middle of a green.',
            },
        },
    },

    'coffee-machine': {
        alternativeDesigns: alternatives(
            'For example, the recipe can be its own class or a map of amounts inside the drink. Extras can be a list on the order or wrappers around a drink. The state of the machine can be a small enum.',
        ),
        clarifications: [
            {
                question: 'What does the payment unit do for us?',
                answer: 'It collects the price we give it and handles coins, cards and change. It tells us whether the payment worked, and it can refund a payment in full.',
            },
            {
                question: 'In what order do paying and making happen?',
                answer: 'Check that the drink can be made, take the payment and then make it. If the payment fails or is cancelled, nothing is made and no supplies are used.',
            },
            {
                question: 'What if the machine fails while it is making a drink?',
                answer: 'Refund the full price and stop taking orders until staff have checked the machine. The supplies for that drink count as used, and staff can correct the amounts.',
            },
            {
                question: 'What are the rules for extras?',
                answer: 'Each extra has a fixed price and uses a fixed amount of supplies. A customer can add up to two of each.',
            },
            {
                question: 'When are staff warned about a supply?',
                answer: 'Each supply has a warning level. Staff are told once when it falls to that level, and not again until it has been refilled above it.',
            },
            {
                question: 'What about cups, and can staff work on the machine during an order?',
                answer: 'Count cups like any other supply. Staff refill and change drinks only between orders.',
            },
        ],
        entities: [
            { name: 'CoffeeMachine', responsibility: 'Runs one order from choice to finished drink, and refuses actions that do not fit what it is doing now.' },
            { name: 'Menu', responsibility: 'The drinks and extras on offer. Staff add and change them here.' },
            { name: 'Drink', responsibility: 'A name, a price and a recipe, which is the amount of each supply. It is data, not a subclass for each drink.' },
            { name: 'Extra', responsibility: 'An addition with its own price and the supplies it uses.' },
            { name: 'Order', responsibility: 'One drink with its extras. Works out the total price and the total supplies needed.' },
            { name: 'IngredientStore', responsibility: 'Knows how much of each supply is left. Takes everything for an order or nothing, and reports what is low.' },
            { name: 'PaymentUnit', responsibility: 'Interface to the existing payment unit: collect a price and refund it.' },
            { name: 'Brewer', responsibility: 'Interface to the parts that make a drink. Reports success or failure.' },
        ],
        relationships: [
            { from: 'CoffeeMachine', to: 'Menu', kind: 'composition', note: 'One machine has one menu.' },
            { from: 'Menu', to: 'Drink', kind: 'composition', note: 'One menu has one or more drinks. Extras are listed in the same way.' },
            { from: 'CoffeeMachine', to: 'IngredientStore', kind: 'composition', note: 'One store, shared by all drinks.' },
            { from: 'CoffeeMachine', to: 'Order', kind: 'association', note: 'Zero or one current order.' },
            { from: 'Order', to: 'Drink', kind: 'association', note: 'Exactly one drink.' },
            { from: 'Order', to: 'Extra', kind: 'association', note: 'Zero or more extras, with at most two of each.' },
            { from: 'CoffeeMachine', to: 'PaymentUnit', kind: 'association', note: 'Passed in, so tests can make a payment fail.' },
            { from: 'CoffeeMachine', to: 'Brewer', kind: 'association', note: 'Passed in, so tests need no hardware.' },
        ],
        followUps: [
            {
                prompt: 'Customers want to swap normal milk for oat milk in any drink that has milk. How would you add it?',
                lookFor: 'A swap replaces a supply with the same amount of another, while an extra only adds. It is applied when the order works out its supplies, including milk that comes from extras. The check before payment then looks at oat milk. It is refused for a drink with no milk. Watch for a new "oat latte" on the menu for every drink.',
            },
            {
                prompt: 'The machine must now rinse its milk pipe after every 20 drinks with milk, and after two hours without use. Where does that go?',
                lookFor: 'Rinsing is a new thing the machine can be doing, and it starts only between orders. The machine counts milk drinks and gets the time from a clock that is passed in. Rinsing uses water, so the store must be asked for it. Strong candidates say what a customer sees meanwhile and what happens when there is too little water.',
            },
            {
                prompt: 'A new model can make two drinks at once for two customers. Both choose a latte at the same moment, and there is milk for only one. What happens?',
                lookFor: 'Checking and setting aside all supplies for an order becomes one protected step on the store, and it happens before payment. The second customer is told before paying. If a payment fails or is cancelled, the supplies go back. The lock is not kept while someone pays or a drink is made. Each side of the machine now needs its own current order and state.',
            },
        ],
        patterns: [
            { name: 'State', why: 'Choosing, waiting for payment, making and out of order allow different actions. An enum with checks is enough for this size.' },
            { name: 'Decorator', why: 'The well-known answer for extras, by wrapping a drink. A list of extras on the order is simpler, and makes it easy to add up supplies and limit each extra to two.' },
            { name: 'Observer', why: 'The store can announce that a supply is low without knowing how staff are told.' },
            { name: 'Adapter', why: 'Hides the payment unit and the hardware behind small interfaces, so failures are easy to test.' },
        ],
        commonMistakes: [
            'Making a class for each drink, so staff cannot add a drink without new code.',
            'Taking supplies one after another, then finding out halfway that there is no milk.',
            'Taking the payment before checking that the drink can be made.',
            'Checking supplies for the drink but not for its extras, such as the coffee for another shot.',
            'Giving no refund when the machine fails halfway, or going back to normal as if nothing had happened.',
            'Sending a warning for every drink once a supply is low.',
        ],
        rubric: {
            requirements: {
                weak: 'Spends the time on coins and change, which the payment unit already handles.',
                strong: 'Asks about the order of paying and making, a failure halfway and the rules for extras. Covers staff work too.',
            },
            classDesign: {
                weak: 'One class holds recipes, supplies and payment, or there is a subclass for every drink.',
                strong: 'Drinks are data. The order adds up what it needs, and the store alone changes the amounts.',
            },
            relationships: {
                weak: 'Each drink owns its own milk and water, so the supplies are not shared.',
                strong: 'One store serves all drinks. An order refers to one drink and some extras, with correct counts.',
            },
            solidPatterns: {
                weak: 'Has a switch on the name of the drink, or uses Decorator for extras only because it is the famous example.',
                strong: 'A new drink needs no new code. Can compare wrapping a drink with a simple list of extras, and picks one for a reason.',
            },
            codeQuality: {
                weak: 'A refused order still uses supplies, or a failed drink keeps the customer\'s money.',
                strong: 'Checks everything first and takes it all at once. Uses whole units for money and amounts, and handles both kinds of failure.',
            },
            extensibility: {
                weak: 'Oat milk doubles the number of drinks. Two drinks at once can use the same milk twice.',
                strong: 'A swap is one step inside the order. For two drinks at once, moves setting supplies aside to before payment.',
            },
            communication: {
                weak: 'Names the classes but cannot say when supplies are taken or when money is safe.',
                strong: 'Walks through a latte with an extra shot, then the same order with too little milk and with a failure halfway.',
            },
        },
    },

    'task-management': {
        alternativeDesigns: alternatives(
            'For example, reminders can be found by checking all open tasks every minute, or by one timer for each task that moves when the task changes. History can be kept on the task or in one shared list. Lost changes can be prevented with a version number, or by changing only the edited field and refusing if it has changed since the person saw it.',
        ),
        clarifications: [
            {
                question: 'Which moves between "to do", "in progress" and "done" are allowed?',
                answer: '"To do" goes to "in progress", and "in progress" goes to "done" or back to "to do". Opening a finished task again puts it in progress. Refuse anything else.',
            },
            {
                question: 'When is a reminder sent, and how often?',
                answer: '24 hours before the due date, to whoever has the task then. Each person gets at most one for each due date. Someone who is given a task inside the last 24 hours gets theirs at once.',
            },
            {
                question: 'What if the due date changes, or the task is finished early?',
                answer: 'A new due date gets its own reminder, even if one was sent for the old date. A finished task gets none.',
            },
            {
                question: 'Must a task have a person and a due date?',
                answer: 'No. Both can be left empty, and then there is no reminder. A new due date must be in the future.',
            },
            {
                question: 'Who may change a task, and can tasks be deleted?',
                answer: 'Anyone in the company may change any task. Tasks are not deleted for now.',
            },
            {
                question: 'How should search work with several filters?',
                answer: 'A task must match all of them. Show the ones due soonest first, and tasks without a due date last.',
            },
        ],
        entities: [
            { name: 'User', responsibility: 'A person in the company who can have tasks and change them.' },
            { name: 'Task', responsibility: 'Title, description, priority, due date, person and progress. Checks every change, records it and knows who has been reminded of its due date.' },
            { name: 'TaskStatus', responsibility: 'To do, in progress or done, and which moves between them are allowed.' },
            { name: 'TaskChange', responsibility: 'One line of history: who changed what, when, and the old and new value. It never changes once made.' },
            { name: 'TaskBoard', responsibility: 'Keeps every task. Creates them, passes on changes and finds them.' },
            { name: 'TaskFilter', responsibility: 'A set of optional conditions: person, progress, priority and due date.' },
            { name: 'ReminderScheduler', responsibility: 'Looks regularly for tasks that need a reminder now, and makes sure nobody gets two for the same due date.' },
            { name: 'ReminderSender', responsibility: 'Interface that passes a reminder on to a person.' },
        ],
        relationships: [
            { from: 'TaskBoard', to: 'Task', kind: 'composition', note: 'One board has many tasks.' },
            { from: 'Task', to: 'User', kind: 'association', note: 'Zero or one person at a time. A person can have many tasks.' },
            { from: 'Task', to: 'TaskStatus', kind: 'association', note: 'Exactly one current status.' },
            { from: 'Task', to: 'TaskChange', kind: 'composition', note: 'One or more, oldest first. The first says who created the task.' },
            { from: 'TaskChange', to: 'User', kind: 'association', note: 'Exactly one person who made the change.' },
            { from: 'TaskBoard', to: 'TaskFilter', kind: 'dependency', note: 'Uses it for one search and does not keep it.' },
            { from: 'ReminderScheduler', to: 'TaskBoard', kind: 'association', note: 'Asks for open tasks due within 24 hours whose person has not been reminded of that date yet.' },
            { from: 'ReminderScheduler', to: 'ReminderSender', kind: 'association', note: 'Passed in, so tests can see what was sent.' },
        ],
        followUps: [
            {
                prompt: 'Large tasks should be split into smaller ones, each with its own person and due date. What changes?',
                lookFor: 'A task can have a parent, and the smaller ones are ordinary tasks, so search, history and reminders still work. The rule that a parent is done only when all its parts are done sits with the other rules for moving a task. Strong candidates ask how deep it can go and what happens to a finished parent when a part is opened again or added.',
            },
            {
                prompt: 'Some work repeats, such as checking the backups every Monday. How would you support it?',
                lookFor: 'A separate repeating rule creates an ordinary task each time, so each one has its own person, history and result. Setting the same task back to "to do" would lose that. Ask whether the next one appears on a date or when the last is finished. Each date must create exactly one task, and "the 31st of every month" needs a decision.',
            },
            {
                prompt: 'Some tasks cannot start until others are finished. How do you add that?',
                lookFor: 'Links between tasks, with a check when a task moves to in progress. Adding a link must refuse a circle, including a long one through several tasks, by following the links. Strong candidates ask what should happen when a finished task that others waited for is opened again.',
            },
            {
                prompt: 'Two people have the same task open. One moves the due date and the other marks it as done, at the same moment. What is saved, and what do they see?',
                lookFor: 'Saving a full copy of the task would silently undo the first change. Either each save carries the version it was based on and an old version is refused with the new one shown, or only the edited field is changed, and refused if someone else has changed that field since. Checking and saving is one protected step for each task. History shows what was really saved, and a reminder is not sent for a task that has just been finished.',
            },
        ],
        patterns: [
            { name: 'State', why: 'Only some moves are allowed. With three stages and four moves, an enum and a small table are better than a class for each.' },
            { name: 'Observer', why: 'Useful later if other parts must react to a change. History should not depend on a listener, because a change without a record must be impossible.' },
            { name: 'Specification', why: 'Conditions can be joined freely in a search. One filter object with optional fields is enough for four of them.' },
            { name: 'Composite', why: 'Only worth thinking about once tasks have smaller tasks inside them. Even then, a link to a parent may be enough.' },
        ],
        commonMistakes: [
            'Offering a plain setter for progress, so a task can jump from "to do" straight to "done".',
            'Starting a reminder timer when the task is created, and never moving or stopping it when the task changes.',
            'Saving the whole task over a newer version, so another person\'s change disappears.',
            'Leaving it to callers to write the history, so some changes are never recorded.',
            'Keeping a list of tasks on each person as well as a person on each task, and updating only one when a task is handed over.',
            'Writing a new search method for every mix of filters.',
        ],
        rubric: {
            requirements: {
                weak: 'Lists the fields of a task and stops. Never asks about reminders or allowed moves.',
                strong: 'Asks when reminders go out, what a changed due date does and which moves are allowed. Notices that two people may edit at once.',
            },
            classDesign: {
                weak: 'Task is a bag of fields, and one large manager checks, saves, searches and reminds.',
                strong: 'A task guards its own changes and history. Finding tasks and sending reminders are separate jobs.',
            },
            relationships: {
                weak: 'Person and task refer to each other for no reason, or history belongs to nothing.',
                strong: 'A task has at most one person and owns its history. Each line of history names who made the change.',
            },
            solidPatterns: {
                weak: 'Adds a class for each stage and an event for everything, or repeats the same move checks in several places.',
                strong: 'Allowed moves are in one table. Keeps the design small, and can say when a listener or a tree of tasks would be worth it.',
            },
            codeQuality: {
                weak: 'Refused changes still appear in the history, or a person gets two reminders for the same due date.',
                strong: 'Checks first, then changes the task and records it in one step. Refuses an old version, and takes the time as an input.',
            },
            extensibility: {
                weak: 'Repeating work resets the same task and loses its history. Tasks that wait for each other can form a circle.',
                strong: 'Smaller and repeating tasks are still ordinary tasks. New limits on starting or finishing go beside the existing move rules.',
            },
            communication: {
                weak: 'Talks about screens and boards, and cannot say what happens inside when a task is handed over.',
                strong: 'Follows one task from creation through a new due date, a hand-over and done, naming the history and reminder each time.',
            },
        },
    },

    atm: {
        alternativeDesigns: alternatives(
            'For example, each kind of transaction can be its own class or a method on the session. The bank can hold the money first and take it later, or take it at once and give it back if the cash does not come out. Both are safe if every step can be repeated or undone.',
        ),
        clarifications: [
            {
                question: 'How many wrong PINs are allowed, and who counts them?',
                answer: 'Three in a row block the card. The bank checks the PIN and keeps the count, so it is the same at every machine. A correct PIN clears it.',
            },
            {
                question: 'Which amounts can a customer take out?',
                answer: 'The notes are 100, 200 and 500. The amount must be a multiple of 100 and at most 10,000. The bank also has a limit for each account of 20,000 a day.',
            },
            {
                question: 'Which notes should the machine choose?',
                answer: 'The fewest notes that make the exact amount from what is left. If no mix works, refuse and let the customer choose another amount.',
            },
            {
                question: 'How does paying in work?',
                answer: 'The machine counts the notes and shows the total. When the customer confirms, the bank adds it to the account. If they cancel or the bank refuses, the notes are handed back. These notes are kept apart and not paid out again.',
            },
            {
                question: 'What if the bank does not answer?',
                answer: 'Before any cash comes out, pay out nothing and keep telling the bank to cancel until it confirms. If the cash is already out, never cancel: keep sending the final charge with the same id until the bank confirms. For cash paid in, keep the notes and send the same request again. In every case, tell the customer and end the visit.',
            },
            {
                question: 'What if some or all of the notes do not come out?',
                answer: 'The hardware reports exactly which notes came out. The customer is charged for those only.',
            },
        ],
        entities: [
            { name: 'Atm', responsibility: 'Starts a session when a card goes in, serves staff, and keeps sending requests that the bank has not confirmed yet.' },
            { name: 'Session', responsibility: 'One visit, from card in to card out. Allows money actions only after a correct PIN, and runs their steps in order.' },
            { name: 'Transaction', responsibility: 'One balance check, withdrawal or deposit, with a unique id, an amount and its progress: started, approved, completed or cancelled.' },
            { name: 'CashStore', responsibility: 'Counts each kind of note. Sets notes aside for a withdrawal, and puts back what was not paid out.' },
            { name: 'NotePicker', responsibility: 'Interface that finds notes for an amount from what is left, or says that there is no way.' },
            { name: 'BankGateway', responsibility: 'Interface to the bank: check a PIN, read a balance, hold money, take all or part of a hold, cancel a hold, and add a deposit.' },
            { name: 'CashDevice', responsibility: 'Interface to the note hardware. Counts notes put in, pays notes out and reports what really came out.' },
            { name: 'ReceiptPrinter', responsibility: 'Interface that prints the details of a finished transaction.' },
        ],
        relationships: [
            { from: 'Atm', to: 'CashStore', kind: 'composition', note: 'One machine has one store of notes.' },
            { from: 'Atm', to: 'Session', kind: 'association', note: 'Zero or one current session.' },
            { from: 'Session', to: 'Transaction', kind: 'association', note: 'Zero or more. An unconfirmed one must live on after the visit, so the session does not own it and the Atm keeps it until the bank confirms.' },
            { from: 'Session', to: 'CashStore', kind: 'association', note: 'Uses the store of the machine to set notes aside.' },
            { from: 'CashStore', to: 'NotePicker', kind: 'association', note: 'Passed in, so the rule can be tested alone.' },
            { from: 'Session', to: 'BankGateway', kind: 'association', note: 'Passed in. The bank decides on PIN, balance and daily limit.' },
            { from: 'Session', to: 'CashDevice', kind: 'association', note: 'Passed in, so tests can make it fail halfway.' },
            { from: 'Session', to: 'ReceiptPrinter', kind: 'dependency', note: 'Used only when the customer asks. A printing problem never changes a transaction.' },
        ],
        followUps: [
            {
                prompt: 'Sometimes a customer walks away and leaves the notes in the slot. The machine can now pull them back in. What should happen?',
                lookFor: 'After a set time the notes are pulled back, counted and kept apart from the notes that can be paid out. The customer may have taken some, so only the counted amount goes back to the account. If the count is unclear, staff must check. The withdrawal is now final only when the notes are taken or counted, so the last step moves later.',
            },
            {
                prompt: 'Customers want to take out cash with a code from the bank\'s phone app, without a card. What changes?',
                lookFor: 'Proving who you are becomes a separate step with two versions, card with PIN and code. The bank checks that the code is correct, not used before and not too old. The withdrawal steps stay the same. There is no card to give back or block, so wrong codes need a limit of their own.',
            },
            {
                prompt: 'The power fails just after the notes start to come out. What should the machine do when it starts again?',
                lookFor: 'The progress of each transaction must be written to storage before each risky step, not only kept in memory. After a restart, a payout that was under way must not be confirmed or cancelled by guessing. Use the count from the hardware if there is one. Otherwise the money stays on hold until staff count the notes. Using the same id makes it safe to send the final message again.',
            },
            {
                prompt: 'Two people use the same account at two machines at the same moment, and there is enough money for only one of them. Walk me through it.',
                lookFor: 'A lock inside one machine cannot help. The bank checks the balance and daily limit and holds the money as one all-or-nothing step, so only one request succeeds. The other machine puts its notes back and gives the reason. A balance shown on the screen a moment ago is never used to decide.',
            },
        ],
        patterns: [
            { name: 'State', why: 'Waiting for a PIN, choosing and paying out allow different actions. An enum with checks is also fine.' },
            { name: 'Strategy', why: 'The rule for choosing notes can start simple and be replaced. Ways of signing in vary in the same manner once codes are added.' },
            { name: 'Adapter', why: 'Keeps the details of the bank and the hardware out of the session, so slow answers and failures can be tested.' },
            { name: 'Chain of Responsibility', why: 'Often shown for notes, with one handler for each value. A simple chain always takes the largest note first, which can fail, so one method that tries other mixes is better.' },
        ],
        commonMistakes: [
            'Reading the balance and then taking the money as two steps, so two machines can both succeed.',
            'Asking the bank for the money before checking that the machine can make the amount.',
            'Always taking the largest note first. With one 500 and three 200s, this fails to make 600, although three 200s work.',
            'Treating no answer from the bank as a refusal, or trying again with a new id. The money may already be on hold.',
            'Counting wrong PINs inside the machine, so a thief gets three more tries at the next one.',
            'Charging for the amount that was asked for and not for the notes that really came out.',
        ],
        rubric: {
            requirements: {
                weak: 'Assumes everything works. Never asks what happens when the bank does not answer or notes do not come out.',
                strong: 'Asks who counts wrong PINs, which notes exist and what happens after each failure. Covers paying in and staff work too.',
            },
            classDesign: {
                weak: 'One Atm class talks to the bank, counts notes and prints, or account balances are kept in the machine.',
                strong: 'The visit, the notes and the bank are separate. Each transaction has an id and clear progress.',
            },
            relationships: {
                weak: 'The machine owns accounts and customers, or transactions hang from nothing.',
                strong: 'The machine has one store of notes and at most one session. The bank is reached only through an interface.',
            },
            solidPatterns: {
                weak: 'Hardware commands and bank messages are mixed into every action, or a chain for notes is used without seeing where it fails.',
                strong: 'Small interfaces hide the bank and the hardware. Can say why each pattern is there and where the usual one falls short.',
            },
            codeQuality: {
                weak: 'A failure between the bank and the notes loses money for the customer or the bank.',
                strong: 'Sets notes aside, holds the money, pays out and then confirms what came out. Every failure has a way back that is safe to repeat.',
            },
            extensibility: {
                weak: 'Codes from the app add checks to every action. Notes left in the slot cannot be handled without a rewrite.',
                strong: 'A code is a second way to sign in. Moves the final step to when the notes are taken, and says what must survive a power cut.',
            },
            communication: {
                weak: 'Says "then we update the balance" but not who does it or what happens if that step fails.',
                strong: 'Lists the steps of a withdrawal in order, stops after each one and says who has the money if it fails there.',
            },
        },
    },
} satisfies Record<string, LldAnswer>;
