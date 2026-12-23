/**
 * SERVER ONLY. Interviewer material for low-level design problems.
 *
 * Never send a whole answer to a candidate. The only part a candidate may ever see is the
 * `prompt` of a follow-up, once it has been revealed. The public briefs are in
 * apps/excelidraw-frontend/config/lld-problems.ts and use the same ids.
 */

export const LLD_PROBLEM_IDS = [
    'parking-lot',
    'elevator',
    'splitwise',
    'vending-machine',
    'tic-tac-toe',
    'library',
    'movie-booking',
    'logger',
] as const;
export type LldProblemId = (typeof LLD_PROBLEM_IDS)[number];

export const RUBRIC_ITEMS = [
    'requirements',
    'classDesign',
    'relationships',
    'solidPatterns',
    'codeQuality',
    'extensibility',
    'communication',
] as const;
export type RubricItem = (typeof RUBRIC_ITEMS)[number];

/** Each item is scored from 1 (weak) to 4 (strong). */
export interface RubricGuide {
    weak: string;
    strong: string;
}

/** AI reviews work from the diagram and code, so only a person may score these. */
export const HUMAN_ONLY_RUBRIC_ITEMS: readonly RubricItem[] = ['communication'];

export interface Clarification {
    question: string;
    answer: string;
}

export interface Entity {
    name: string;
    responsibility: string;
}

/** The same relation names as the class diagram connectors in docs/lld/DESIGN.md. */
export type RelationKind =
    | 'association'
    | 'aggregation'
    | 'composition'
    | 'inheritance'
    | 'implementation'
    | 'dependency';

/** Reads as "from, kind, to". For aggregation and composition, `from` is the whole. */
export interface Relationship {
    from: string;
    to: string;
    kind: RelationKind;
    note: string;
}

export interface FollowUp {
    /** Written to the candidate. Safe to show once revealed. */
    prompt: string;
    /** For the interviewer or AI only. */
    lookFor: string;
}

export interface UsefulPattern {
    name: string;
    why: string;
}

export interface LldAnswer {
    /** Always give this to whoever is judging, along with the rest of the answer. */
    alternativeDesigns: string;
    clarifications: Clarification[];
    entities: Entity[];
    relationships: Relationship[];
    /** In the order they should be revealed. */
    followUps: FollowUp[];
    patterns: UsefulPattern[];
    commonMistakes: string[];
    rubric: Record<RubricItem, RubricGuide>;
}

export const ALTERNATIVE_DESIGNS_ARE_VALID =
    'This is one good design, not the only one. Different names, fewer classes or other patterns are just as valid if the design meets the requirements and the candidate can explain it. Do not mark someone down for differing from this answer.';

const alternatives = (example: string) => `${ALTERNATIVE_DESIGNS_ARE_VALID} ${example}`;

const LLD_ANSWERS: Record<LldProblemId, LldAnswer> = {
    'parking-lot': {
        alternativeDesigns: alternatives(
            'For example, a single Vehicle class with a type field is a fair choice here, because motorcycles, cars and vans differ only in the size they need. Floors can hold their own spots, or one object can index all free spots by size.',
        ),
        clarifications: [
            {
                question: 'Can a small vehicle use a bigger place?',
                answer: 'Yes, but only when no place of its own size is free. A motorcycle needs small or larger, a car needs medium or larger, and a van needs large.',
            },
            {
                question: 'Which free place should a driver be given?',
                answer: 'The smallest size that fits, on the lowest floor that has one.',
            },
            {
                question: 'How is the price worked out?',
                answer: 'An hourly rate that depends on the type of vehicle. Any part of an hour counts as a full hour.',
            },
            {
                question: 'What if the payment fails or the driver has lost the ticket?',
                answer: 'If payment fails, the ticket stays open and the place stays taken. For a lost ticket, staff look it up by number plate.',
            },
            {
                question: 'What if a driver parks somewhere other than where they were told?',
                answer: 'Assume they park where they were told.',
            },
        ],
        entities: [
            { name: 'ParkingLot', responsibility: 'Entry point for the two main flows: enter and exit.' },
            { name: 'Floor', responsibility: 'Holds its spots and reports how many of each size are free.' },
            { name: 'ParkingSpot', responsibility: 'Knows its size and whether it is taken. Refuses a second vehicle.' },
            { name: 'Vehicle', responsibility: 'Number plate and type, which decides the smallest spot it fits.' },
            { name: 'Ticket', responsibility: 'Links one vehicle to one spot, with entry time, exit time and paid status.' },
            { name: 'SpotFinder', responsibility: 'Interface that chooses a free spot for a vehicle.' },
            { name: 'PricingPolicy', responsibility: 'Interface that turns a ticket and an exit time into an amount.' },
        ],
        relationships: [
            { from: 'ParkingLot', to: 'Floor', kind: 'composition', note: 'One lot has one or more floors, which do not exist without it.' },
            { from: 'Floor', to: 'ParkingSpot', kind: 'composition', note: 'One floor has many spots.' },
            { from: 'Ticket', to: 'Vehicle', kind: 'association', note: 'One vehicle per ticket. A vehicle has at most one open ticket.' },
            { from: 'Ticket', to: 'ParkingSpot', kind: 'association', note: 'One spot per ticket. The spot outlives the ticket, so this is not ownership.' },
            { from: 'ParkingLot', to: 'SpotFinder', kind: 'association', note: 'Passed in, so the rule can be replaced.' },
            { from: 'ParkingLot', to: 'PricingPolicy', kind: 'association', note: 'Passed in, so the price rule can be replaced.' },
        ],
        followUps: [
            {
                prompt: 'The owner wants the first 15 minutes to be free, and a different hourly rate at weekends. What changes?',
                lookFor: 'Only pricing changes: a new or combined PricingPolicy. A strong answer asks how to charge a stay that runs from Friday into Saturday, and does not touch spots or the exit flow.',
            },
            {
                prompt: 'Coaches can now use the car park. A coach needs three large places next to each other. What changes?',
                lookFor: 'A ticket must now refer to several spots, spots need an order or position, and all three must be taken together or not at all. Strong candidates notice that "one ticket, one spot" was an assumption and say what it costs to change.',
            },
            {
                prompt: 'Local offices want to pay monthly for places that are kept for their staff. How would you add that?',
                lookFor: 'Reserved spots are left out when finding a place for the public, and pass holders have their own way to find a spot and are not charged on exit. Watch for "if monthly" checks spread over several classes.',
            },
            {
                prompt: 'Two cars arrive at different entrances at the same moment, and one suitable place is left. Walk me through what happens in your code.',
                lookFor: 'Finding a place and taking it must be one step that only one entrance can do at a time. A lock around the whole search is simple and fine here. Taking the place with a check that can fail, then searching again, also works. The driver who loses is turned away or gets another size, and never a ticket for a taken place.',
            },
        ],
        patterns: [
            { name: 'Strategy', why: 'Choosing a spot and working out a price are both rules the owner will change without changing the rest.' },
            { name: 'Factory', why: 'Only worth it if vehicle types gain different behaviour. A plain constructor is enough for this brief.' },
            { name: 'Facade', why: 'ParkingLot gives entrance and exit code two simple calls and hides floors, spots and tickets.' },
        ],
        commonMistakes: [
            'Checking that a spot is free and then taking it as two separate steps, so two entrances can give out the same spot.',
            'Creating Car, Motorcycle and Van subclasses that contain nothing different.',
            'Putting price rules inside Ticket, Vehicle or ParkingSpot.',
            'Making ParkingLot do everything while the other classes only hold data.',
            'Freeing the spot before the payment has succeeded.',
            'Keeping a separate count of free spots that can drift away from the real state of the spots.',
        ],
        rubric: {
            requirements: {
                weak: 'Starts drawing at once. Never asks how prices work or whether a motorcycle can use a car place.',
                strong: 'Asks about size rules, pricing and failed payments, then states what is left out. Remembers that several entrances work at once.',
            },
            classDesign: {
                weak: 'One large ParkingLot class, or spots and tickets that are only bags of fields changed from outside.',
                strong: 'Each class has one clear job. A spot protects its own state, and a ticket records the stay.',
            },
            relationships: {
                weak: 'Lines without meaning or counts, or a spot shown as owning the vehicle.',
                strong: 'The lot owns floors and floors own spots. Tickets refer to a vehicle and a spot, with correct counts.',
            },
            solidPatterns: {
                weak: 'Branches on vehicle type inside several methods, or names patterns without a reason.',
                strong: 'Separates choosing a spot and pricing because they change for different reasons. Avoids empty subclasses.',
            },
            codeQuality: {
                weak: 'Entry works only when a spot is free. Money is a floating-point number and parking twice is possible.',
                strong: 'Finding and taking a spot is one protected step. A full car park and a failed payment are handled, and part hours round up correctly.',
            },
            extensibility: {
                weak: 'The weekend rate needs changes to ParkingLot, Ticket and the exit flow.',
                strong: 'The weekend rate is one new class. For coaches, names the exact places where one ticket meant one spot.',
            },
            communication: {
                weak: 'Works in silence, or cannot say why a class exists.',
                strong: 'Walks through one car entering and leaving using the diagram, and says what they would improve with more time.',
            },
        },
    },

    elevator: {
        alternativeDesigns: alternatives(
            'For example, each car can plan its own stops, or a central controller can plan for all of them. A car can be moved by a step() call or by timed events. A State pattern for the car is fine but not required.',
        ),
        clarifications: [
            {
                question: 'What should the system aim for when it picks an elevator?',
                answer: 'Keep waiting times short. A simple rule that you can explain is fine.',
            },
            {
                question: 'In what order does an elevator make its stops?',
                answer: 'That is for you to decide. Nobody should wait forever, and people inside should not be carried back and forth for no reason.',
            },
            {
                question: 'Can a call be given to a different elevator later?',
                answer: 'No. Once a call has been given to an elevator, it stays there for now.',
            },
            {
                question: 'Do we need to handle weight limits or full elevators?',
                answer: 'Not for now. Assume everyone fits.',
            },
            {
                question: 'What if someone presses the same button again, or presses the floor they are on?',
                answer: 'A repeated press does nothing extra. If the elevator is standing at that floor, it just opens its doors.',
            },
            {
                question: 'How does time pass in the simulation?',
                answer: 'Your choice. Moving one floor each time a step method is called is enough.',
            },
        ],
        entities: [
            { name: 'ElevatorSystem', responsibility: 'Takes calls from floors, passes each to a car, and reports the state of every car.' },
            { name: 'ElevatorCar', responsibility: 'Knows its floor, direction and doors. Moves one step at a time and stops where needed.' },
            { name: 'StopPlan', responsibility: 'Keeps one car\'s pending stops and decides which comes next. A good simple rule is to keep going one way until no stops are left there, then turn round.' },
            { name: 'HallCall', responsibility: 'A floor and a wanted direction, pressed outside a car.' },
            { name: 'CabinRequest', responsibility: 'A destination floor pressed inside one particular car.' },
            { name: 'DispatchStrategy', responsibility: 'Interface that picks the car for a hall call. A good first rule is the nearest car that is idle or already coming the right way.' },
        ],
        relationships: [
            { from: 'ElevatorSystem', to: 'ElevatorCar', kind: 'composition', note: 'One system has one or more cars.' },
            { from: 'ElevatorCar', to: 'StopPlan', kind: 'composition', note: 'Each car has exactly one plan of its own.' },
            { from: 'ElevatorSystem', to: 'DispatchStrategy', kind: 'association', note: 'Passed in, so the rule can be replaced.' },
            { from: 'DispatchStrategy', to: 'HallCall', kind: 'dependency', note: 'Reads the call and the state of the cars, and keeps neither.' },
            { from: 'StopPlan', to: 'HallCall', kind: 'aggregation', note: 'Zero or more calls given to this car. The direction matters.' },
            { from: 'StopPlan', to: 'CabinRequest', kind: 'aggregation', note: 'Zero or more floors chosen inside this car.' },
        ],
        followUps: [
            {
                prompt: 'An elevator has to be taken out of service while the building is busy. What happens to the people waiting for it and the people inside?',
                lookFor: 'Its hall calls go back to the system and are given to other cars. Cabin requests cannot move, so the car finishes them or stops at the next floor and opens. The dispatcher must skip cars that are out of service, and the case where no car is left is handled.',
            },
            {
                prompt: 'On weekday mornings almost everyone travels up from the ground floor. The building wants different behaviour at that time. How would you add it?',
                lookFor: 'A second DispatchStrategy, chosen by the time of day outside the cars. Idle cars may also return to the ground floor, which is a separate decision from answering calls. ElevatorCar should not learn about mornings.',
            },
            {
                prompt: 'The top floor is now private, and only people with a badge can go there. Where does that check belong?',
                lookFor: 'The check happens when a cabin request is made, before it reaches the stop plan. Movement and dispatch do not change. Strong candidates ask whether someone already on the top floor can call an elevator without a badge.',
            },
            {
                prompt: 'Buttons are pressed on many floors while the elevators are moving. What could go wrong when these happen at the same moment, and how do you prevent it?',
                lookFor: 'The stop list of a car is changed by button presses and read by the movement loop. Either one lock protects each car, or presses go into a queue that only the movement loop reads. A call must be given to one car, not two, and must not be lost when it arrives just as the doors close.',
            },
        ],
        patterns: [
            { name: 'Strategy', why: 'The rule for choosing a car is the part most likely to change, and it can be tested without moving any cars.' },
            { name: 'State', why: 'Helps if idle, moving and doors-open behave very differently. An enum with clear transitions is enough for a small design.' },
            { name: 'Observer', why: 'Lets a staff display follow the position of the cars without the cars knowing about displays.' },
        ],
        commonMistakes: [
            'Treating a call from a floor and a button inside a car as the same thing, which loses the direction or lets another car take a passenger\'s destination.',
            'Mixing up the two decisions: which car answers a call, and in what order one car makes its stops.',
            'Serving stops in the order they were pressed, so the car keeps changing direction.',
            'Always going to the nearest request, which can leave a far floor waiting forever.',
            'Stopping for a person who wants to go up while the car is passing on its way down with more stops below.',
            'Moving with the doors open, or changing direction without checking for remaining stops.',
        ],
        rubric: {
            requirements: {
                weak: 'Assumes one elevator, or never asks what a good choice of car means.',
                strong: 'Asks about the goal for waiting time, stop order and repeated presses. Agrees to leave out weight limits.',
            },
            classDesign: {
                weak: 'One controller loops over arrays of floors and directions and does everything.',
                strong: 'Choosing a car, planning stops and moving are separate. A car controls its own movement.',
            },
            relationships: {
                weak: 'Does not show how a call reaches a car, or links every floor to every car without a reason.',
                strong: 'The system owns cars, and each car owns its plan. Hall calls and cabin requests are clearly different.',
            },
            solidPatterns: {
                weak: 'The rule for picking a car sits in a long if-chain inside the controller.',
                strong: 'The rule is behind an interface with a stated reason. Uses State only if it makes the transitions simpler.',
            },
            codeQuality: {
                weak: 'The next stop is wrong when requests exist on both sides, or duplicates cause double stops.',
                strong: 'The step method is short and correct at the top, the bottom, when idle and when turning. Repeated presses do nothing.',
            },
            extensibility: {
                weak: 'Taking a car out of service loses its waiting passengers or needs a rewrite.',
                strong: 'Hall calls can be handed back and given out again, and morning rules are a new strategy with no change to the cars.',
            },
            communication: {
                weak: 'Describes the rule as "it finds the best one" and cannot trace an example.',
                strong: 'Traces two cars and three calls step by step, and names the cases where the simple rule is poor.',
            },
        },
    },

    splitwise: {
        alternativeDesigns: alternatives(
            'For example, balances can be worked out from the history each time or stored and updated with each entry. Repayments can be their own class or a special kind of expense. Ways of sharing can be classes or plain functions.',
        ),
        clarifications: [
            {
                question: 'Can more than one person pay for an expense?',
                answer: 'No. One person pays for each expense for now.',
            },
            {
                question: 'Does the person who paid always have a share?',
                answer: 'Usually, but not always. Someone can pay for a gift that only the others share.',
            },
            {
                question: 'What happens when an amount does not divide evenly, such as 100.00 between three people?',
                answer: 'The shares must add up to the total. Any rule is fine if it always gives the same result, such as giving the extra cents to the first people in the list.',
            },
            {
                question: 'What if exact amounts or percentages do not add up?',
                answer: 'Refuse the expense and say why. Exact amounts must equal the total and percentages must equal 100.',
            },
            {
                question: 'Do we need more than one currency, or expenses outside a group?',
                answer: 'No to both for now. One currency, and every expense belongs to a group.',
            },
            {
                question: 'If Asha owes Ben and Ben owes Chitra, should we simplify that?',
                answer: 'Not for now. Show what each pair owes. If two people owe each other, show only the difference.',
            },
        ],
        entities: [
            { name: 'User', responsibility: 'A person who can belong to many groups.' },
            { name: 'Group', responsibility: 'Its members and their history of expenses and repayments.' },
            { name: 'Expense', responsibility: 'Who paid, the total and the shares. Never exists with shares that do not add up.' },
            { name: 'Share', responsibility: 'How much of one expense one person is responsible for.' },
            { name: 'SplitStrategy', responsibility: 'Interface that checks the input and turns a total into shares.' },
            { name: 'EqualSplit', responsibility: 'Divides the total evenly and hands out the leftover cents.' },
            { name: 'ExactSplit', responsibility: 'Checks that the given amounts equal the total.' },
            { name: 'PercentSplit', responsibility: 'Checks that percentages equal 100, then rounds without losing cents.' },
            { name: 'Repayment', responsibility: 'Records that one person paid another back.' },
            { name: 'BalanceSheet', responsibility: 'Works out what each pair owes from expenses and repayments.' },
        ],
        relationships: [
            { from: 'Group', to: 'User', kind: 'aggregation', note: 'Many to many. People exist without the group.' },
            { from: 'Group', to: 'Expense', kind: 'composition', note: 'One group has many expenses.' },
            { from: 'Group', to: 'Repayment', kind: 'composition', note: 'One group has many repayments.' },
            { from: 'Expense', to: 'Share', kind: 'composition', note: 'One or more shares, which mean nothing without the expense.' },
            { from: 'Expense', to: 'User', kind: 'association', note: 'Exactly one payer.' },
            { from: 'Share', to: 'User', kind: 'association', note: 'Exactly one person per share.' },
            { from: 'EqualSplit', to: 'SplitStrategy', kind: 'implementation', note: 'One way to share a cost.' },
            { from: 'ExactSplit', to: 'SplitStrategy', kind: 'implementation', note: 'One way to share a cost.' },
            { from: 'PercentSplit', to: 'SplitStrategy', kind: 'implementation', note: 'One way to share a cost.' },
            { from: 'SplitStrategy', to: 'Share', kind: 'dependency', note: 'Creates the shares for an expense.' },
            { from: 'BalanceSheet', to: 'Expense', kind: 'dependency', note: 'Reads expenses to work out balances. Repayments are read the same way.' },
        ],
        followUps: [
            {
                prompt: 'Some costs should be shared by weight. For example, a couple counts as two and everyone else counts as one. How do you add this?',
                lookFor: 'One new SplitStrategy that reuses the same rule for leftover cents. Expense and BalanceSheet stay as they are. Weights must be positive.',
            },
            {
                prompt: 'Someone entered the wrong amount last week, and people have already paid each other back since then. How do you let them correct the expense?',
                lookFor: 'If balances come from history, change the expense and work them out again. If balances are stored, undo the old effect and apply the new one as a single step. Repayments stay, so the direction of a debt may flip. Strong candidates keep a record of the change.',
            },
            {
                prompt: 'At the end of a trip, the group wants to settle up with as few payments as they can. How would you work that out?',
                lookFor: 'Work out one net amount per person, then match people who owe with people who are owed. Each payment clears at least one person, so n people need at most n - 1 payments. This does not always give the fewest possible payments, and finding the true minimum is a hard problem (NP-hard). Saying so is a strong sign.',
            },
            {
                prompt: 'Two people in the same group add an expense at the same moment. How do you make sure the balances stay right?',
                lookFor: 'Reading a balance, adding to it and writing it back must not overlap with another expense in that group. One lock for each group is enough, and groups do not wait for each other. If balances are worked out from the list of expenses, only adding to the list needs protection. A double click should not save the same expense twice.',
            },
        ],
        patterns: [
            { name: 'Strategy', why: 'Each way of sharing has its own input checks and maths but gives the same kind of result.' },
            { name: 'Factory', why: 'Can pick the right way of sharing from the user\'s choice in one place, instead of many if-checks.' },
            { name: 'Observer', why: 'Only useful if other parts, such as notifications, must react to a new expense. It is not needed for this brief.' },
        ],
        commonMistakes: [
            'Using floating-point numbers for money, or rounding each share alone so that cents go missing.',
            'Storing the balance in both directions and updating only one of them.',
            'Checking that shares add up in the screen or service, so an invalid Expense can still be created.',
            'Changing the balances when an expense is added but not when a repayment is recorded.',
            'Making the payer owe themselves.',
            'Claiming that matching the largest amounts always gives the fewest payments.',
        ],
        rubric: {
            requirements: {
                weak: 'Never asks about uneven amounts, or tries to build simplified debts and currencies at once.',
                strong: 'Asks about rounding, invalid totals and the payer\'s share. Keeps currency and simplification out of scope.',
            },
            classDesign: {
                weak: 'One Expense class holds the maths for every kind of split, or balances live on User and change from anywhere.',
                strong: 'An expense always has valid shares. Splitting and working out balances are separate jobs.',
            },
            relationships: {
                weak: 'Links groups, users and expenses without counts, or leaves out who owes a share.',
                strong: 'Shows one payer, many shares, and people who exist outside the group. Can explain why shares belong to the expense.',
            },
            solidPatterns: {
                weak: 'A switch on split type appears in both the checks and the calculation.',
                strong: 'Each split type checks and calculates behind one interface, and any of them can be used where the interface is expected.',
            },
            codeQuality: {
                weak: '100.00 between three people becomes 99.99, or invalid percentages are accepted.',
                strong: 'Uses whole cents, hands out leftovers in a fixed way, and refuses bad input before anything changes.',
            },
            extensibility: {
                weak: 'Sharing by weight changes Expense and the balance code. A correction leaves balances wrong.',
                strong: 'Sharing by weight is one new class. Has a clear way to correct an old expense without damaging balances.',
            },
            communication: {
                weak: 'Gives formulas without an example, and the sign of a balance is unclear.',
                strong: 'Uses three named people and real amounts, says which direction a debt runs, and checks that the total is zero.',
            },
        },
    },

    'vending-machine': {
        alternativeDesigns: alternatives(
            'For example, a small enum with checked transitions is as good as a full State pattern for this many states. Cash can be one class, or split into stored cash and the customer\'s money.',
        ),
        clarifications: [
            {
                question: 'Does the customer pay first or choose first?',
                answer: 'They put money in first and then choose. If they have not put in enough, they can add more or cancel.',
            },
            {
                question: 'What if the machine cannot give the right change?',
                answer: 'Refuse the sale before releasing the item. Keep the money in the machine as credit, so the customer can choose another item or cancel.',
            },
            {
                question: 'Can the coins the customer just put in be used as change?',
                answer: 'Yes. They count as available once they are in the machine.',
            },
            {
                question: 'Which coins and notes are accepted?',
                answer: 'A fixed list set when the machine starts. Anything else is handed straight back.',
            },
            {
                question: 'Can a customer buy more than one item at a time?',
                answer: 'One item per purchase for now. After that, the machine gives change and is ready for the next customer.',
            },
            {
                question: 'What if the customer walks away, or the item gets stuck?',
                answer: 'Leave both out for now. Assume the customer finishes and the item always drops.',
            },
        ],
        entities: [
            { name: 'VendingMachine', responsibility: 'Runs a purchase from first coin to change, and allows only actions that make sense at that moment.' },
            { name: 'MachineState', responsibility: 'What the machine is doing now: idle, has money or releasing an item. Decides which actions are allowed.' },
            { name: 'Inventory', responsibility: 'Finds slots by number and handles restocking.' },
            { name: 'Slot', responsibility: 'One product, its price and how many are left.' },
            { name: 'CashBox', responsibility: 'Counts each coin and note, and works out whether exact change is possible.' },
            { name: 'ChangeStrategy', responsibility: 'Interface that finds a set of coins for an amount, or says there is none.' },
            { name: 'Dispenser', responsibility: 'Interface to the motor that releases an item.' },
        ],
        relationships: [
            { from: 'VendingMachine', to: 'Inventory', kind: 'composition', note: 'One machine has one inventory.' },
            { from: 'Inventory', to: 'Slot', kind: 'composition', note: 'One inventory has many numbered slots.' },
            { from: 'VendingMachine', to: 'CashBox', kind: 'composition', note: 'One machine has one cash box.' },
            { from: 'VendingMachine', to: 'MachineState', kind: 'association', note: 'Exactly one current state at any time.' },
            { from: 'CashBox', to: 'ChangeStrategy', kind: 'association', note: 'Passed in, so it can be tested alone.' },
            { from: 'VendingMachine', to: 'Dispenser', kind: 'association', note: 'Passed in, so tests need no hardware.' },
        ],
        followUps: [
            {
                prompt: 'Sometimes an item gets stuck and does not fall. A sensor can now tell you. What should the machine do?',
                lookFor: 'The dispenser reports success or failure. On failure the customer gets a refund or can choose again, and the slot is marked as blocked. The sale is final and change is given only after the item drops, so the order of steps matters.',
            },
            {
                prompt: 'The machine must also accept cards. How does your design change?',
                lookFor: 'A shared way to pay that covers asking for the money, completing and cancelling. For a card, reserve the price first, take it after the item drops and release it if the sale fails. Cards need no change. The item must be chosen before the price can be reserved, so "money first, then choose" no longer holds for cards. Watch for a payment interface that only makes sense for coins.',
            },
            {
                prompt: 'Customers want to buy several items before taking their change. What has to be different?',
                lookFor: 'After an item drops, the machine keeps the remaining credit instead of always giving change and going idle. Ending the purchase becomes its own action. If states are clear, only a few transitions change.',
            },
        ],
        patterns: [
            { name: 'State', why: 'The same button means different things when the machine is idle, holding money or releasing an item.' },
            { name: 'Strategy', why: 'Finding change can start simple and be replaced when it fails for some sets of coins. Payment methods can also vary this way.' },
            { name: 'Adapter', why: 'Hides the existing motor and coin hardware behind small interfaces, so the logic can be tested without them.' },
        ],
        commonMistakes: [
            'Releasing the item first and only then finding out that change cannot be given.',
            'Always taking the largest coin first. With one 50 and three 20s, this fails to make 60, although three 20s work.',
            'Tracking only the total cash and not how many of each coin and note there are.',
            'Using several true or false flags for the state, which allows combinations that make no sense.',
            'Reducing the stock or keeping the money when the sale was refused.',
            'Letting staff take out cash or change a price in the middle of a purchase.',
        ],
        rubric: {
            requirements: {
                weak: 'Never asks what happens when there is no change, or assumes endless coins.',
                strong: 'Asks about change, order of steps and accepted coins. Covers staff tasks as well as buying.',
            },
            classDesign: {
                weak: 'One class holds stock, cash and hardware, controlled by a set of flags.',
                strong: 'Stock, cash and the purchase flow are separate, and actions that are not allowed now are refused in one place.',
            },
            relationships: {
                weak: 'States, slots and cash float with no link to the machine, or price belongs to nothing clear.',
                strong: 'Shows one current state, many slots and one cash box, with hardware behind an interface.',
            },
            solidPatterns: {
                weak: 'Every method repeats the same checks on flags, or uses many state classes that do nothing.',
                strong: 'Handles states with a pattern or a small transition table, and can say why that size of solution fits.',
            },
            codeQuality: {
                weak: 'A failed purchase loses money or stock. Change is worked out only from the total.',
                strong: 'Checks stock, money and change before anything moves. Counts each coin, and cancelling always returns the full amount.',
            },
            extensibility: {
                weak: 'Adding cards puts card checks beside every coin check.',
                strong: 'Finds a payment idea that fits both cash and cards, and moves the final step until after the item drops.',
            },
            communication: {
                weak: 'Lists states but cannot say what moves the machine from one to the next.',
                strong: 'Walks through a normal sale, a cancelled one and one without change, pointing at the state each time.',
            },
        },
    },

    'tic-tac-toe': {
        alternativeDesigns: alternatives(
            'For example, one Game class with a Board and an enum for marks can be a complete answer. The winner can be found with running counts or by looking outward from the last move. This is a small problem, so a small design is a good sign.',
        ),
        clarifications: [
            {
                question: 'On a bigger grid, how many in a row wins?',
                answer: 'A full row, column or diagonal for now. On a 5 by 5 grid, that means five.',
            },
            {
                question: 'What is the smallest grid?',
                answer: '3 by 3. Refuse anything smaller.',
            },
            {
                question: 'Who goes first?',
                answer: 'X goes first in every game.',
            },
            {
                question: 'Is it a draw as soon as nobody can win, or only when the grid is full?',
                answer: 'Only when the grid is full and nobody has won.',
            },
            {
                question: 'Are both players people? Do we keep score over several games?',
                answer: 'Both are people. There is no need to keep score.',
            },
        ],
        entities: [
            { name: 'Game', responsibility: 'Whose turn it is and whether the game is still going. The only way to make a move.' },
            { name: 'Board', responsibility: 'The grid. Knows its size, what is in each cell and whether it is full.' },
            { name: 'Player', responsibility: 'A name and a mark.' },
            { name: 'Move', responsibility: 'Which player placed a mark, and in which row and column.' },
            { name: 'WinRule', responsibility: 'Decides whether the last move won the game.' },
            { name: 'GameStatus', responsibility: 'In progress, won or drawn.' },
        ],
        relationships: [
            { from: 'Game', to: 'Board', kind: 'composition', note: 'One board per game.' },
            { from: 'Game', to: 'Player', kind: 'aggregation', note: 'Exactly two players, who can go on to another game.' },
            { from: 'Game', to: 'WinRule', kind: 'association', note: 'One rule per game. It can also be a method on Board for this brief.' },
            { from: 'Game', to: 'GameStatus', kind: 'association', note: 'One current status.' },
            { from: 'Game', to: 'Move', kind: 'dependency', note: 'Checks and applies one move at a time.' },
        ],
        followUps: [
            {
                prompt: 'On large grids, players now want five in a row to win, whatever the size of the grid. What changes?',
                lookFor: 'Only the win rule. Simple counts for each row and column no longer work, because the marks must be next to each other. Look outward from the last move in four directions, which costs about the winning length and not the size of the grid.',
            },
            {
                prompt: 'Let players take back their last move, as many times as they like. How would you do it?',
                lookFor: 'Keep a list of moves. Undo clears the cell, gives the turn back and reopens a finished game. If running counts are used, they must be reduced too. Storing full copies of the board works but uses more memory.',
            },
            {
                prompt: 'Now one of the players can be the computer. Where does that fit?',
                lookFor: 'Something that chooses a move from the current board, with a person and a computer as two versions. Game checks both in the same way. A person\'s move arrives later from the screen, so a blocking chooseMove() call suits a console but not a graphical screen.',
            },
        ],
        patterns: [
            { name: 'Strategy', why: 'Useful once the win rule changes or a computer player is added. Before that, a method is enough.' },
            { name: 'Command', why: 'Keeping moves as objects makes undo simple.' },
            { name: 'Observer', why: 'A screen can listen for changes without Game knowing about it. Returning a result from each move is also fine.' },
        ],
        commonMistakes: [
            'Checking the whole grid after every move, although only lines through the last move can have changed.',
            'Printing to the console from inside Game or Board, so a graphical screen cannot reuse them.',
            'Changing the turn after a move that was refused.',
            'Checking for a full grid before checking for a win, so a win with the last cell is called a draw.',
            'Forgetting one of the two diagonals, or accepting moves after the game has ended.',
            'Adding factories, managers and many interfaces that this small problem does not need.',
        ],
        rubric: {
            requirements: {
                weak: 'Assumes a 3 by 3 grid although the brief says the size can change.',
                strong: 'Asks what wins on a larger grid and when a draw is declared, then moves on quickly.',
            },
            classDesign: {
                weak: 'All the rules sit in one main loop, or a simple game is spread over a dozen classes.',
                strong: 'Game handles turns and status, and Board handles cells. There are only as many classes as needed.',
            },
            relationships: {
                weak: 'Board, Player and Game all refer to each other without a reason.',
                strong: 'Links mostly run one way from Game. It has one board and exactly two players.',
            },
            solidPatterns: {
                weak: 'Mixes screen output with rules, or adds patterns that nothing uses.',
                strong: 'Keeps input and output outside the rules, and adds an interface only when a real change asks for one.',
            },
            codeQuality: {
                weak: 'Has eight written-out lines for 3 by 3, misses a diagonal, or accepts moves off the grid.',
                strong: 'Checks a win without scanning the grid. Refused moves change nothing, and the last-cell win is correct.',
            },
            extensibility: {
                weak: 'Five in a row means rewriting the game loop. Undo leaves counts or status wrong.',
                strong: 'Changes only the win rule, explains why simple counts stop working, and undoes every part of a move.',
            },
            communication: {
                weak: 'Jumps into code and does not explain how a win is found.',
                strong: 'Explains the cost of checking for a win, tests a few moves aloud, and says what was kept simple on purpose.',
            },
        },
    },

    library: {
        alternativeDesigns: alternatives(
            'For example, one Loan class can cover both active and finished loans, or finished ones can move to a history. Lending rules can sit in a service or on the member. What matters is that a title and a physical copy are different things.',
        ),
        clarifications: [
            {
                question: 'How many books can a member have, and for how long?',
                answer: 'Up to five books, for 14 days each. These numbers are the same for everyone for now.',
            },
            {
                question: 'How is a fine worked out, and does it stop someone from borrowing?',
                answer: 'A fixed amount for each day late, worked out when the book comes back. A member with unpaid fines or a late book cannot borrow. Staff can mark a fine as paid.',
            },
            {
                question: 'What happens when a book that someone is waiting for comes back?',
                answer: 'It is put aside for the first person in the queue for three days. After that, it goes to the next person or back on the shelf.',
            },
            {
                question: 'Is a member waiting for a particular copy or any copy?',
                answer: 'Any copy of that book.',
            },
            {
                question: 'Can members renew a book?',
                answer: 'Yes, once, for another 14 days, unless someone is waiting for it.',
            },
            {
                question: 'Is there more than one branch? What about lost books?',
                answer: 'There is one branch. Staff can mark a copy as lost so it is no longer lent out. Leave out charging for it.',
            },
        ],
        entities: [
            { name: 'Book', responsibility: 'The title: name, authors, subjects and ISBN. This is what people search for.' },
            { name: 'BookCopy', responsibility: 'One physical book with its own barcode. It is available, on loan, put aside or lost.' },
            { name: 'Member', responsibility: 'A person who borrows, with their current loans and unpaid fines.' },
            { name: 'Loan', responsibility: 'One copy lent to one member, with the date taken, the due date and the date returned.' },
            { name: 'Hold', responsibility: 'A member\'s place in the queue for a book, and the copy put aside when it is their turn.' },
            { name: 'Catalogue', responsibility: 'Finds books by title, author or subject.' },
            { name: 'LendingService', responsibility: 'Runs borrow, return, renew and hold, and applies the rules in one place.' },
            { name: 'FinePolicy', responsibility: 'Works out the fine from a due date and a return date.' },
        ],
        relationships: [
            { from: 'Catalogue', to: 'Book', kind: 'aggregation', note: 'One catalogue lists many books.' },
            { from: 'Book', to: 'BookCopy', kind: 'composition', note: 'One book has zero or more copies.' },
            { from: 'Loan', to: 'BookCopy', kind: 'association', note: 'Exactly one copy. A copy has at most one open loan.' },
            { from: 'Loan', to: 'Member', kind: 'association', note: 'Exactly one member. A member has zero to five open loans.' },
            { from: 'Hold', to: 'Book', kind: 'association', note: 'Waits for the book, not a copy. Holds for a book form a queue.' },
            { from: 'Hold', to: 'BookCopy', kind: 'association', note: 'Zero or one copy, set only when one has been put aside.' },
            { from: 'Hold', to: 'Member', kind: 'association', note: 'Exactly one member.' },
            { from: 'LendingService', to: 'FinePolicy', kind: 'association', note: 'Passed in, so the rule can be replaced.' },
        ],
        followUps: [
            {
                prompt: 'The library is adding student and senior members. Each kind has its own book limit, loan length and fine. How do you add them?',
                lookFor: 'Rules or plain settings that belong to the type of membership and are used by the lending code. Subclasses of Member are weaker because a student can later become a standard member. Existing loans should keep the due date they were given.',
            },
            {
                prompt: 'Members should be told when a book they are waiting for is ready. Some want email and some want a text message. What do you change?',
                lookFor: 'The return flow announces that a hold is ready, and separate senders act on it. A failed message must not undo the return. Return code should not call an email service directly.',
            },
            {
                prompt: 'The library now lends e-books too. It buys a set number of licences, and a loan ends by itself on the due date. What fits and what does not?',
                lookFor: 'Title, loan and hold still fit. A licence takes the place of a physical copy, but has no barcode, cannot be lost and is never late. Look for a shared idea of "something that can be lent", not empty methods on an EbookCopy class. A loan that ends by itself must still move the queue on.',
            },
            {
                prompt: 'Two desks lend the last copy of a book at the same moment, while someone else is waiting for it. What does your code do?',
                lookFor: 'Checking the queue, checking the copy and creating the loan are one protected step. The waiting member comes first, so a desk cannot lend that copy to anyone else. The second desk gets a clear answer and not an error. Watch for the member\'s own limit too: two desks could each see one book left.',
            },
        ],
        patterns: [
            { name: 'Strategy', why: 'Fines and lending limits are rules that differ by member and change over time.' },
            { name: 'Observer', why: 'Returning a book can start other work, such as telling the next person, without the return code knowing about it.' },
            { name: 'Repository', why: 'Keeps lending rules apart from how loans and copies are stored. In memory, a few maps are enough.' },
        ],
        commonMistakes: [
            'Using one class for both the title and the physical copy, then trying to manage with a count.',
            'Putting the due date or the borrower on Book, which loses history and fails with several copies.',
            'Making a returned book free for anyone when a member is waiting for it.',
            'Checking that a copy is free and then lending it as two steps, so two desks can lend the same copy.',
            'Calling today\'s date deep inside the code, so late returns cannot be tested without waiting.',
            'Letting a copy\'s status and its loan disagree because they are changed in different places.',
        ],
        rubric: {
            requirements: {
                weak: 'Designs search in detail and never asks about limits, fines or how waiting works.',
                strong: 'Asks for the limits, what a fine blocks and what happens to a held book. Puts lending ahead of search.',
            },
            classDesign: {
                weak: 'A single Book class holds title, count and borrower.',
                strong: 'Separates the title, the copy and the loan. The rules for borrowing are in one place.',
            },
            relationships: {
                weak: 'A member links straight to a book, so there is nowhere to put the dates.',
                strong: 'A loan joins one member and one copy, and a hold joins one member and one title. Counts are correct.',
            },
            solidPatterns: {
                weak: 'Limits and fines are fixed numbers in several methods, or Library is one class with every job.',
                strong: 'Rules that change are kept apart from the records they apply to, with a reason for each interface.',
            },
            codeQuality: {
                weak: 'Borrowing skips the limit or unpaid fines. Returning ignores the queue.',
                strong: 'Checks every rule before changing anything, lends a copy in one protected step, and takes the date as an input.',
            },
            extensibility: {
                weak: 'New kinds of member add checks throughout borrow, renew and return.',
                strong: 'New kinds of member are mostly settings, and can say honestly which parts do not fit e-books.',
            },
            communication: {
                weak: 'Uses "book" for both a title and a copy, so the listener gets lost.',
                strong: 'Fixes the words early, then follows one copy through borrow, late return and hold.',
            },
        },
    },

    'movie-booking': {
        alternativeDesigns: alternatives(
            'For example, seat status can be its own object for each showing, or a map from seat to status inside the showing. A lock for each showing, or a version check when saving, both prevent double booking if used correctly.',
        ),
        clarifications: [
            {
                question: 'How long are seats kept while someone pays?',
                answer: 'Ten minutes. After that, anyone can choose them again.',
            },
            {
                question: 'If one of the chosen seats has just been taken, does the customer get the others?',
                answer: 'No. They get all the seats they chose or none, and are asked to choose again.',
            },
            {
                question: 'What if the payment succeeds after the ten minutes are over?',
                answer: 'If the seats are still free, the booking can go through. If not, refund the payment and tell the customer.',
            },
            {
                question: 'Do all seats cost the same?',
                answer: 'Each showing has one price for every seat for now.',
            },
            {
                question: 'What are the rules for cancelling?',
                answer: 'A customer can cancel the whole booking up to two hours before the film starts, for a full refund.',
            },
            {
                question: 'Is there a limit on seats, and can staff change a showing after tickets are sold?',
                answer: 'Up to ten seats per booking. Leave out changing a showing.',
            },
        ],
        entities: [
            { name: 'Cinema', responsibility: 'A building in one city, with its screens.' },
            { name: 'Screen', responsibility: 'One room with a fixed layout of seats.' },
            { name: 'Seat', responsibility: 'A physical seat with a row and number. It has no booked or free status.' },
            { name: 'Movie', responsibility: 'Title, length and language.' },
            { name: 'Show', responsibility: 'One film on one screen at one time. Protects the status of its seats.' },
            { name: 'ShowSeat', responsibility: 'The status of one seat for one showing: free, held until a time, or booked.' },
            { name: 'Booking', responsibility: 'A customer\'s seats for one showing, the amount, and whether it is pending, confirmed, expired or cancelled.' },
            { name: 'PaymentGateway', responsibility: 'Interface to the outside payment company: charge and refund.' },
            { name: 'ShowCatalogue', responsibility: 'Finds showings by city, film and date.' },
            { name: 'BookingService', responsibility: 'Runs hold, pay, confirm and cancel in the right order.' },
        ],
        relationships: [
            { from: 'Cinema', to: 'Screen', kind: 'composition', note: 'One cinema has one or more screens.' },
            { from: 'Screen', to: 'Seat', kind: 'composition', note: 'One screen has many seats.' },
            { from: 'Show', to: 'Movie', kind: 'association', note: 'Exactly one film. A film has many showings.' },
            { from: 'Show', to: 'Screen', kind: 'association', note: 'Exactly one screen. Showings on a screen must not overlap.' },
            { from: 'Show', to: 'ShowSeat', kind: 'composition', note: 'One for each seat on the screen.' },
            { from: 'ShowSeat', to: 'Seat', kind: 'association', note: 'Exactly one physical seat, shared by many showings.' },
            { from: 'ShowCatalogue', to: 'Show', kind: 'aggregation', note: 'One catalogue lists many showings.' },
            { from: 'Booking', to: 'Show', kind: 'association', note: 'Exactly one showing.' },
            { from: 'Booking', to: 'ShowSeat', kind: 'association', note: 'One to ten seats, all from the same showing.' },
            { from: 'BookingService', to: 'PaymentGateway', kind: 'association', note: 'Passed in, so tests can use a fake one.' },
        ],
        followUps: [
            {
                prompt: 'Prices should now depend on the seat, the day and the time, and there will be special offers. What changes?',
                lookFor: 'Pricing moves behind its own interface, and several rules can be combined in a clear order. The final price is saved on the booking when seats are held, so a later price change or refund uses the right amount.',
            },
            {
                prompt: 'A customer wants to cancel two of their five seats. Can your design do it?',
                lookFor: 'The booking must know what was paid for each seat, not only a total. Releasing seats and recording the refund must not disagree if the payment company fails. A refund can be marked as waiting and tried again safely.',
            },
            {
                prompt: 'Sales are growing, and the program will run on several servers with a shared database. Which parts of your design must change?',
                lookFor: 'A lock in memory no longer protects seats. The hold must become one all-or-nothing database change that succeeds only if every seat is free or its hold has run out. Domain classes stay mostly the same if storage was kept apart. This should stay about the code, not turn into a full system design.',
            },
        ],
        patterns: [
            { name: 'Strategy', why: 'Price rules vary by seat, time and offer, and change far more often than booking does.' },
            { name: 'State', why: 'A booking moves through pending, confirmed, expired and cancelled, and only some moves are allowed. An enum with checks also works.' },
            { name: 'Adapter', why: 'Keeps the payment company\'s details away from booking, so it can be replaced or faked in tests.' },
        ],
        commonMistakes: [
            'Putting a booked flag on Seat, so booking it for one showing books it for all of them.',
            'Checking seats and then holding them as two steps, so two customers can both succeed.',
            'Holding some of the seats and leaving them held when the next one is taken.',
            'Keeping a lock while waiting for the payment company, which blocks everyone else for that showing.',
            'Relying only on a timer to free seats. The hold time should also be checked when someone tries to take or confirm a seat.',
            'Ignoring a payment that arrives late or is reported twice.',
        ],
        rubric: {
            requirements: {
                weak: 'Spends the time on film search and never asks how long seats are kept or what happens when payment fails.',
                strong: 'Goes to the seat hold early. Asks about time limits, partial success, late payment and cancelling.',
            },
            classDesign: {
                weak: 'Seat status is on the physical seat, or one service changes every field directly.',
                strong: 'A showing protects its own seats. A booking has clear stages, and payment is separate.',
            },
            relationships: {
                weak: 'Mixes up film, screen and showing, or links a booking to seats with no showing.',
                strong: 'Showing joins film and screen, with a seat status for each showing. Counts are correct.',
            },
            solidPatterns: {
                weak: 'Booking code calls a named payment company directly and has prices written into it.',
                strong: 'Payment sits behind a small interface, and each pattern used solves a problem in this brief.',
            },
            codeQuality: {
                weak: 'The hold works for one customer only. Expired holds or failed payments leave seats stuck.',
                strong: 'Holds all seats in one protected step, checks the time limit when it matters, and handles late or repeated payment results.',
            },
            extensibility: {
                weak: 'New prices change Show, Booking and the service. Assumes a memory lock works on several servers.',
                strong: 'New prices are new rules. Points to the exact step that needs database protection when there are more servers.',
            },
            communication: {
                weak: 'Says "we lock the seat" but not what is locked, or for how long.',
                strong: 'Tells the story of two customers choosing the same seat, step by step, and explains who wins and why.',
            },
        },
    },

    logger: {
        alternativeDesigns: alternatives(
            'For example, one shared logger, a logger for each part of the program, or passing a logger in are all reasonable. Destinations can own their layout, or the logger can apply one for all. A Singleton is not required.',
        ),
        clarifications: [
            {
                question: 'Can each destination have its own minimum severity or layout?',
                answer: 'Not for now. One minimum severity and one layout for the whole program.',
            },
            {
                question: 'Does the program wait until the message has been written?',
                answer: 'Yes, that is fine for now. Writing happens on the thread that logs.',
            },
            {
                question: 'What if a destination fails, such as a full disk?',
                answer: 'The program must keep running and the other destinations must still get the message. Report the problem to standard error if you can.',
            },
            {
                question: 'Must messages stay in order?',
                answer: 'Messages from one thread must stay in order. Between threads any order is fine, but two lines must never be mixed together.',
            },
            {
                question: 'Can the settings change while the program is running?',
                answer: 'The minimum severity can change, for example to debug during a problem. Destinations and layout are set at startup.',
            },
            {
                question: 'Do we need to start new files when one gets too big?',
                answer: 'No. One file that keeps growing is fine for now.',
            },
        ],
        entities: [
            { name: 'Logger', responsibility: 'What developers call. Checks the severity first, then builds a record and passes it on.' },
            { name: 'LogLevel', responsibility: 'The ordered list of severities.' },
            { name: 'LogRecord', responsibility: 'One message with its time, severity, source and any error. It does not change once made.' },
            { name: 'Formatter', responsibility: 'Interface that turns a record into text, such as plain text or JSON.' },
            { name: 'Destination', responsibility: 'Interface for somewhere a finished line can be written.' },
            { name: 'ConsoleDestination', responsibility: 'Writes lines to the console.' },
            { name: 'FileDestination', responsibility: 'Owns the open file, writes whole lines one at a time, and closes it at the end.' },
            { name: 'LoggerConfig', responsibility: 'Minimum severity, layout and destinations, checked at startup.' },
        ],
        relationships: [
            { from: 'Logger', to: 'LoggerConfig', kind: 'association', note: 'Many loggers can share one set of settings.' },
            { from: 'LoggerConfig', to: 'LogLevel', kind: 'association', note: 'One minimum severity.' },
            { from: 'LoggerConfig', to: 'Destination', kind: 'aggregation', note: 'One or more destinations.' },
            { from: 'LoggerConfig', to: 'Formatter', kind: 'association', note: 'One layout for now.' },
            { from: 'Logger', to: 'LogRecord', kind: 'dependency', note: 'Creates a record only when the severity is high enough.' },
            { from: 'ConsoleDestination', to: 'Destination', kind: 'implementation', note: 'One kind of destination.' },
            { from: 'FileDestination', to: 'Destination', kind: 'implementation', note: 'One kind of destination.' },
        ],
        followUps: [
            {
                prompt: 'A team wants plain text for everything on the console, but only errors and above in the file, as JSON. What changes?',
                lookFor: 'Severity and layout move to each destination, or a small wrapper adds them. Destinations now need the record and not a finished line. The quick check at the start must use the lowest severity that any destination wants.',
            },
            {
                prompt: 'Writing to the file is slowing down the program. How do you stop logging from holding it up?',
                lookFor: 'A wrapper around a destination with a queue and a background worker. The queue needs a size limit and a choice when full: wait, drop the oldest, or drop low severities and count them. Waiting messages must be written at shutdown, and some can still be lost in a crash. Order from each thread is kept.',
            },
            {
                prompt: 'Someone found passwords and card numbers in the logs. How would you make sure they are never written?',
                lookFor: 'One step that every record passes through before any destination or queue, so nothing can skip it. Hiding named fields is more reliable than searching free text, and strong candidates say that text matching will miss some cases. If this step fails, do not write the original message.',
            },
        ],
        patterns: [
            { name: 'Strategy', why: 'Layouts and destinations can be swapped without changing Logger.' },
            { name: 'Decorator', why: 'Adds a queue, a severity filter or hiding of secrets around any destination, without changing it.' },
            { name: 'Chain of Responsibility', why: 'Fits a series of steps that can each change or drop a record. It is not needed only to compare severities.' },
            { name: 'Singleton', why: 'Often suggested because it is easy to reach from anywhere, but it makes tests share settings. Shared settings with ordinary loggers do the same job.' },
        ],
        commonMistakes: [
            'Building or formatting the message before checking the severity, so ignored messages still cost time.',
            'Letting an error in one destination stop the program or the other destinations.',
            'Comparing severities by name, so that "error" and "warning" sort in alphabetical order.',
            'Writing one line in several parts without protection, so that lines from two threads mix.',
            'Making a subclass for each mix of layout and destination, such as JsonFileLogger.',
            'Never closing the file or writing out what is left when the program ends.',
        ],
        rubric: {
            requirements: {
                weak: 'Lists severities and never asks about failures, threads or whether logging may block.',
                strong: 'Asks what happens when a destination fails, what order is promised and what can change while running.',
            },
            classDesign: {
                weak: 'One Logger class filters, formats and writes, with an if for each destination.',
                strong: 'Record, layout and destination are separate, and what developers call stays small.',
            },
            relationships: {
                weak: 'Logger inherits from a file or console class, or links directly to each kind of destination.',
                strong: 'Logger reaches many destinations through one interface, and it is clear who opens and closes the file.',
            },
            solidPatterns: {
                weak: 'Uses Singleton without weighing it up, or creates a class for every mix of layout and destination.',
                strong: 'Combines small parts instead of inheriting, and can say what a global logger makes harder.',
            },
            codeQuality: {
                weak: 'Formats ignored messages, mixes lines from different threads or lets a full disk crash the program.',
                strong: 'Checks severity first, writes whole lines safely, contains each failure and closes the file.',
            },
            extensibility: {
                weak: 'Settings for each destination or background writing need changes to every destination.',
                strong: 'Wraps any destination to add a queue, limits its size, and explains what is lost when it fills.',
            },
            communication: {
                weak: 'Talks only about the inside and never shows how another developer would use it.',
                strong: 'Starts with a short example of a developer logging a message, then follows that message to the file.',
            },
        },
    },
};

export function isLldProblemId(id: string): id is LldProblemId {
    return Object.hasOwn(LLD_ANSWERS, id);
}

/** Problem ids come from links and the database, so an unknown one gives undefined. */
export function getLldAnswer(id: string): LldAnswer | undefined {
    return isLldProblemId(id) ? LLD_ANSWERS[id] : undefined;
}

/** The answer as text for the AI reviewer. Private: never send it to a browser. */
export function answerNotesFor(id: string): string | undefined {
    const answer = getLldAnswer(id);
    if (!answer) return undefined;
    const list = (title: string, lines: string[]) => `${title}:\n${lines.map((l) => `- ${l}`).join('\n')}`;
    const judged = RUBRIC_ITEMS.filter((item) => !HUMAN_ONLY_RUBRIC_ITEMS.includes(item));
    return [
        answer.alternativeDesigns,
        list('Scope answers', answer.clarifications.map((c) => `${c.question} ${c.answer}`)),
        list('Expected classes', answer.entities.map((e) => `${e.name}: ${e.responsibility}`)),
        list('Expected relationships', answer.relationships.map((r) => `${r.from} ${r.kind} ${r.to}: ${r.note}`)),
        list('Useful patterns', answer.patterns.map((p) => `${p.name}: ${p.why}`)),
        list('Common mistakes', answer.commonMistakes),
        list('Scoring', judged.map((i) => `${i}. Weak: ${answer.rubric[i].weak} Strong: ${answer.rubric[i].strong}`)),
    ].join('\n\n');
}
