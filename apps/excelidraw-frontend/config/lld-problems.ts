/**
 * Public briefs for low-level design interviews. Candidates can read everything in this file,
 * so it must not name classes, patterns, follow-ups or what an interviewer hopes to hear.
 * The interviewer's material lives in http-backend and is keyed by the same ids.
 */
export interface LldProblem {
    id: string;
    title: string;
    difficulty: "Easy" | "Medium" | "Hard";
    description: string;
    requirements: string[];
    constraints: string[];
}

export const LLD_PROBLEMS: LldProblem[] = [
    {
        id: "parking-lot",
        title: "Design a Parking Lot",
        difficulty: "Easy",
        description: "A busy car park needs software for its entrances and exits: let people in, tell them where to park and charge them when they leave.",
        requirements: [
            "The car park has several floors, and each floor has small, medium and large places.",
            "Motorcycles, cars and vans can all use it.",
            "On arrival, a driver gets a ticket and is told where to park. If nothing suitable is free, they are turned away.",
            "On leaving, a driver pays for the time they stayed and the place becomes free again.",
            "Staff can see how many places of each size are free on each floor.",
        ],
        constraints: [
            "Several entrances and exits can be in use at the same moment.",
            "Everything runs in one program and can be kept in memory.",
            "Leave out screens, gate hardware and real card payments.",
        ],
    },
    {
        id: "elevator",
        title: "Design an Elevator System",
        difficulty: "Medium",
        description: "An office building needs software to run its elevators: answer calls from every floor and take people where they want to go.",
        requirements: [
            "The building has several elevators, and each one can reach every floor.",
            "On a floor, people press up or down to call an elevator.",
            "Inside an elevator, people press the floor they want.",
            "The system decides which elevator answers each call from a floor.",
            "Building staff can see where each elevator is and which way it is going.",
        ],
        constraints: [
            "The number of floors and elevators is set when the system starts.",
            "Nobody should be left waiting forever, however busy the building is.",
            "Movement and doors can be simulated. Leave out motors, sensors and screens.",
        ],
    },
    {
        id: "splitwise",
        title: "Design Splitwise",
        difficulty: "Medium",
        description: "Friends who share trips, rent and meals want an app that remembers who paid for what and tells them who owes whom.",
        requirements: [
            "People can form groups and add shared expenses to them.",
            "The cost of an expense can be shared equally, by exact amounts or by percentages.",
            "Anyone can see how much they owe, how much they are owed, and by whom.",
            "When someone pays a friend back, they can record it.",
            "A group can look back at its past expenses and repayments.",
        ],
        constraints: [
            "Amounts can have two decimal places, and no money may appear or go missing.",
            "Everything runs in one program and can be kept in memory.",
            "Leave out sign-in, screens and moving real money.",
        ],
    },
    {
        id: "vending-machine",
        title: "Design a Vending Machine",
        difficulty: "Medium",
        description: "A snack company needs the software inside its vending machines: take money, hand over the right item and give back the right change.",
        requirements: [
            "The machine sells items from numbered slots. Each slot has a price and a limited stock.",
            "A customer puts in coins and notes, chooses a slot, and receives the item and any change.",
            "The machine tells the customer when an item has sold out or when they have not put in enough.",
            "A customer can cancel before the item is released and get their money back.",
            "Staff can restock slots, change prices and take out the cash.",
        ],
        constraints: [
            "One customer uses the machine at a time.",
            "The machine never keeps money it owes to a customer.",
            "The motor and coin hardware already exist and respond to simple commands. You do not need to design them.",
        ],
    },
    {
        id: "tic-tac-toe",
        title: "Design Tic-Tac-Toe",
        difficulty: "Easy",
        description: "Two people want to play tic-tac-toe on one computer. Write the game itself, ready for someone else to put a screen on top.",
        requirements: [
            "Two players take turns to place their mark on a square grid.",
            "The size of the grid is chosen when a game starts.",
            "A move that breaks the rules is refused, and the player is told why.",
            "The game announces a win or a draw as soon as it happens.",
            "The players can start another game when one ends.",
        ],
        constraints: [
            "Checking for a result should stay quick on a very large grid.",
            "The same code should work with a text console now and a graphical screen later.",
            "Everything runs in one program and can be kept in memory.",
        ],
    },
    {
        id: "library",
        title: "Design a Library System",
        difficulty: "Medium",
        description: "A town library wants to replace its paper records: help people find books, lend them out and keep track of what is late.",
        requirements: [
            "People can search for books by title, author or subject.",
            "The library often owns more than one of the same book.",
            "Members can borrow and return books, with a limit on how many they have and for how long.",
            "A member who returns a book late is charged a fine.",
            "When every one of a book is out, a member can ask for the next one that comes back.",
        ],
        constraints: [
            "Staff at more than one desk can be lending books at the same moment.",
            "Everything runs in one program and can be kept in memory.",
            "Leave out sign-in, screens and collecting the fine itself.",
        ],
    },
    {
        id: "movie-booking",
        title: "Design a Movie Ticket Booking System",
        difficulty: "Hard",
        description: "A cinema chain wants to sell tickets online: people find a film, pick their seats on a map and pay.",
        requirements: [
            "The chain has cinemas in several cities, and each cinema has one or more screens.",
            "Customers can find showings by city, film and date.",
            "For a showing, customers can see which seats are free and choose the ones they want.",
            "Chosen seats are kept for the customer while they pay. The booking is final once payment succeeds.",
            "Customers can cancel a booking.",
        ],
        constraints: [
            "Many people may go for the same seats at the same moment. A seat must never be sold twice for one showing.",
            "Payment is handled by an outside company, which can be slow or fail.",
            "Everything runs in one program and can be kept in memory. Leave out screens and sign-in.",
        ],
    },
    {
        id: "logger",
        title: "Design a Logging Library",
        difficulty: "Medium",
        description: "Teams across a company want one library for recording what their programs do, so that problems are easier to track down.",
        requirements: [
            "Developers can record a message with a severity: debug, info, warning, error or fatal.",
            "A minimum severity can be set. Anything below it is ignored.",
            "Messages can go to more than one place, such as the console and a file.",
            "Every line shows the time, the severity and which part of the program wrote it.",
            "Teams can choose how a line is laid out, such as plain text or JSON.",
        ],
        constraints: [
            "Many threads in one program can write messages at the same moment.",
            "An ignored message should cost almost nothing.",
            "Other teams will use this library, so it should be easy to pick up and hard to misuse.",
            "Leave out searching, dashboards and collecting logs from many machines.",
        ],
    },
];
