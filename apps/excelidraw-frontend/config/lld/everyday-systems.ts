import type { LldProblem } from "./types";

export const EVERYDAY_SYSTEMS: LldProblem[] = [
    {
        id: "stack-overflow",
        title: "Design Stack Overflow",
        difficulty: "Easy",
        description: "Programmers who are stuck want a site where they can ask a question, get answers from other people and see which answer worked.",
        requirements: [
            "People can ask questions with one or more tags, answer questions, and comment on both.",
            "People can vote questions and answers up or down.",
            "The person who asked can mark one answer as the one that solved the problem.",
            "People gain or lose reputation points when others vote on what they wrote, and gain points when their answer is accepted.",
            "Anyone can search for questions by words, by tag or by the person who asked.",
        ],
        constraints: [
            "Many people can vote at the same moment, and scores and points must stay correct.",
            "Everything runs in one program and can be kept in memory.",
            "Leave out sign-in, screens and removing bad posts.",
        ],
    },
    {
        id: "traffic-signal",
        title: "Design a Traffic Signal Control System",
        difficulty: "Easy",
        description: "A city needs software for the lights at a busy crossroads, so that traffic from each road takes its turn safely.",
        requirements: [
            "Traffic arrives from the north, south, east and west, and each side has a red, yellow and green light.",
            "North and south change together, and so do east and west. The two roads must never be let through at the same time.",
            "A green light turns yellow and then red before the other road gets its green.",
            "Each road has its own green time, and staff can change it while the lights are running.",
            "Staff can see what every light is showing. They can also hold the whole crossroads at red, and start it again later.",
        ],
        constraints: [
            "Staff can send a request at any moment, even while the lights are changing.",
            "Everything runs in one program, and the passing of time can be simulated.",
            "Leave out the lamps themselves, screens and other crossroads nearby.",
        ],
    },
    {
        id: "coffee-machine",
        title: "Design a Coffee Vending Machine",
        difficulty: "Easy",
        description: "An office wants a machine that makes hot drinks on demand: people choose a drink, pay for it and wait while it is made.",
        requirements: [
            "The machine offers several drinks, such as espresso, latte and hot chocolate. Each has its own price and recipe.",
            "All drinks share the same supplies, such as water, milk, coffee and sugar, and there is a limited amount of each.",
            "A customer can ask for extras, such as another shot of coffee or more milk, for a small additional price.",
            "The customer pays and gets the drink. If it cannot be made, they are told before they pay.",
            "Staff can refill supplies, are warned when one is running low, and can add drinks or change recipes and prices.",
        ],
        constraints: [
            "The machine serves one customer and makes one drink at a time.",
            "Nobody pays for a drink they do not get.",
            "The payment unit and the parts that grind, heat and pour already exist and respond to simple commands. You do not need to design them.",
        ],
    },
    {
        id: "task-management",
        title: "Design a Task Management System",
        difficulty: "Easy",
        description: "A small company wants one shared place to keep track of its work: who is doing what, when it is due and what is finished.",
        requirements: [
            "People can create tasks with a title, description, priority and due date, and change them later.",
            "A task can be given to one person, and later handed to someone else.",
            "Each task is to do, in progress or done. A finished task can be opened again.",
            "The person who has a task is reminded before it is due.",
            "People can find tasks by person, progress, priority or due date, and can see who changed a task, what they changed and when.",
        ],
        constraints: [
            "Several people can change the same task at the same moment. Nobody's change may disappear without them knowing.",
            "Everything runs in one program and can be kept in memory.",
            "Leave out sign-in, screens and how a reminder reaches the person.",
        ],
    },
    {
        id: "atm",
        title: "Design an ATM",
        difficulty: "Medium",
        description: "A bank needs the software inside its cash machines: check who the customer is, then let them take out cash, pay it in and see their balance.",
        requirements: [
            "A customer puts in a card and types a PIN. After too many wrong tries, the card is blocked.",
            "A customer can see their balance, take out cash and pay in cash.",
            "Cash is paid out in the notes that the machine holds. If a request cannot be met, the customer is told why.",
            "After each action, the customer can ask for a receipt, do something else or take their card back.",
            "Staff can refill the machine and see how many of each note are left.",
        ],
        constraints: [
            "One customer uses the machine at a time, but the same account can be used somewhere else at the same moment.",
            "A customer is charged for exactly the cash they receive, although the bank's system can be slow or fail to answer.",
            "The bank's system, card reader, printer and note hardware already exist and respond to simple commands. You do not need to design them.",
        ],
    },
];
