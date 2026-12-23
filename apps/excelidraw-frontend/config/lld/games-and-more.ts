import type { LldProblem } from "./types";

export const GAMES_AND_MORE: LldProblem[] = [
    {
        id: "cricinfo",
        title: "Design CricInfo",
        difficulty: "Hard",
        description: "Cricket fans who cannot watch a match want to follow it live: the score, who is batting and bowling, and what happened on every ball.",
        requirements: [
            "Fans can browse matches that are coming up, being played or finished, and see the players in each team.",
            "During a match, a scorer at the ground records what happens on each ball.",
            "Anyone can see the score, the overs bowled, the figures for each batter and bowler, and a list of every ball so far.",
            "Fans who follow a match are told about each ball and about the result as soon as they are recorded.",
            "If a ball was recorded wrongly, the scorer can correct it and every score is put right.",
        ],
        constraints: [
            "Cover only matches with a set number of overs for each side, such as 20 or 50. Leave out rain rules and tie-breakers.",
            "Several matches can be live at once, and thousands of fans can be reading a score at the moment it changes.",
            "Everything runs in one program and can be kept in memory. Leave out sign-in, screens and video.",
        ],
    },
    {
        id: "chess",
        title: "Design a Chess Game",
        difficulty: "Hard",
        description: "Two people want to play chess on one computer, and they want the program to know the rules so that nobody argues about a move.",
        requirements: [
            "Two players, white and black, take turns on a normal 8 by 8 board. White goes first.",
            "Every piece moves and captures by the standard rules of chess.",
            "A move that breaks the rules is refused, and the player is told why.",
            "The game says when a king is in check, and announces the result as soon as the game is over.",
            "A player can resign, both can agree to a draw, and anyone can look back at the moves so far.",
        ],
        constraints: [
            "The same rules should work with a text console now and a graphical screen later.",
            "The players share one computer, so only one move is made at a time.",
            "Everything runs in one program and can be kept in memory. Leave out screens, sign-in and a computer opponent.",
        ],
    },
    {
        id: "snake-and-ladder",
        title: "Design a Snake and Ladder Game",
        difficulty: "Hard",
        description: "A family wants to play snakes and ladders on one tablet, without lost dice or arguments about whose turn it is.",
        requirements: [
            "Two or more players take turns to roll and move along a board of numbered squares.",
            "The size of the board and the places of the snakes and ladders are chosen when a game starts. A board that breaks the rules is refused.",
            "A player who lands on the head of a snake goes down to its tail. A player who lands at the foot of a ladder climbs to its top.",
            "After every turn, the game says what was rolled, where the player ended up and who goes next.",
            "The game announces the winner as soon as someone reaches the last square, and the same players can start another game.",
        ],
        constraints: [
            "The players share one device, so only one turn is played at a time.",
            "The rules should work with any screen that is put on top later.",
            "Everything runs in one program and can be kept in memory. Leave out sound, moving pictures and computer players.",
        ],
    },
    {
        id: "ride-sharing",
        title: "Design a Ride-Sharing Service like Uber",
        difficulty: "Hard",
        description: "People in a city want to get a ride from their phone, and drivers with a car want to earn money by giving them one.",
        requirements: [
            "Drivers can go online and offline, and the system knows where each online driver is.",
            "A rider gives a pick-up and a drop-off point, chooses a type of car and sees the price before asking for the ride.",
            "The system offers the ride to a nearby driver with the right type of car, who can accept or decline.",
            "The rider and the driver can follow the ride from request to drop-off, and either of them can cancel before it starts.",
            "When the ride ends, the rider is charged, and the rider and driver can rate each other.",
        ],
        constraints: [
            "Many riders can ask for a car at the same moment. A driver must never be given two rides at once.",
            "Maps and payments are handled by outside companies. Either can be slow, and a payment can fail.",
            "Everything runs in one program and can be kept in memory. Leave out sign-in, screens and chat.",
        ],
    },
    {
        id: "course-registration",
        title: "Design a Course Registration System",
        difficulty: "Hard",
        description: "At the start of each term, a university opens registration and thousands of students try to get into the courses they need.",
        requirements: [
            "A course can be taught to more than one group in a term. Each group has its own teacher, weekly times and number of places.",
            "Students can search for courses by name, subject or teacher, and see how many places are left in each group.",
            "Students can register for a group if they are allowed to take the course, and can drop it later.",
            "When a group is full, a student can wait in line for a place.",
            "Students can see their timetable, and teachers can see who is in their groups.",
        ],
        constraints: [
            "Many students register at the same moment when registration opens. A group must never have more students than places.",
            "Everything runs in one program and can be kept in memory.",
            "Leave out sign-in, screens, fees and giving grades. The courses each student has already passed are known.",
        ],
    },
];
