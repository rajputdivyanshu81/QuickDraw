import type { LldProblem } from "./types";

export const BOOKINGS: LldProblem[] = [
    {
        id: "car-rental",
        title: "Design a Car Rental System",
        difficulty: "Medium",
        description: "A car rental company needs software for its website and its desks: take bookings for future dates, hand over cars and charge customers when they bring them back.",
        requirements: [
            "The company has several branches. Each one has its own cars, which are sorted into groups such as small, family and van.",
            "A customer picks a branch, a pick-up time and a return time, and sees which groups are free and what they cost.",
            "A customer can book one of those groups, and can cancel before pick-up.",
            "Staff hand over a car at pick-up. When it comes back, they record the time and any damage, and the customer is charged.",
            "Staff can take a car out of use for repairs and put it back later.",
        ],
        constraints: [
            "The website and several desks can take bookings for the same branch at the same moment. A booking must never be accepted if there will be no car for it.",
            "A car always comes back to the branch it was collected from.",
            "Everything runs in one program and can be kept in memory. Leave out sign-in, screens and real card payments.",
        ],
    },
    {
        id: "hotel-management",
        title: "Design a Hotel Management System",
        difficulty: "Medium",
        description: "A hotel with 200 rooms wants to replace its paper diary: take bookings, look after guests during their stay and send them home with the right bill.",
        requirements: [
            "The hotel has several types of room, such as single, double and suite, each with its own price per night.",
            "A guest can book a type of room for one or more nights if there is space, and can cancel.",
            "The front desk checks guests in, gives them a room, and checks them out when they leave.",
            "Meals, laundry and other extras can be added to a guest's bill during the stay. The whole bill is paid at the end.",
            "Housekeeping can see which rooms need cleaning and mark them as clean.",
        ],
        constraints: [
            "The website and the front desk can take bookings at the same moment. The hotel must never promise more rooms than it has.",
            "There is one hotel. Everything runs in one program and can be kept in memory.",
            "Leave out sign-in, screens, staff shifts and real card payments.",
        ],
    },
    {
        id: "airline-management",
        title: "Design an Airline Management System",
        difficulty: "Medium",
        description: "A small airline that flies between several countries wants one system to plan its flights, put planes and crew on them, and fill the seats.",
        requirements: [
            "Staff can add a flight between two airports, with a departure time and an arrival time.",
            "Staff put a plane, two pilots and a cabin crew on each flight.",
            "Passengers can search for flights by airports and date.",
            "Passengers can book seats in the economy or business cabin of a flight, and can cancel.",
            "Staff can mark a flight as boarding, departed, landed or cancelled, and everyone can see its status.",
        ],
        constraints: [
            "Several planners can change the schedule, and many passengers can book, at the same moment. A seat must never be sold twice for one flight.",
            "A booking is for one flight. Leave out connections, baggage and check-in.",
            "Everything runs in one program and can be kept in memory. Leave out sign-in, screens and payment.",
        ],
    },
    {
        id: "concert-booking",
        title: "Design a Concert Ticket Booking System",
        difficulty: "Medium",
        description: "A ticket company sells tickets for concerts that can sell out in minutes: fans buy them online and show them at the door on the night.",
        requirements: [
            "An organiser can set up a concert with a date, a time when sales open, and several areas. Each area has its own price and is either numbered seats or standing only.",
            "Fans can see what is left in each area. They pick exact seats, or say how many standing places they want.",
            "The places are kept for the fan while they pay. After payment, there is one ticket for each person.",
            "The organiser sets how many tickets one fan can have for a concert.",
            "Door staff scan a ticket and are told whether to let that person in.",
        ],
        constraints: [
            "Thousands of fans try to buy at the same moment when sales open, and several doors are in use on the night. No area may be oversold.",
            "Payment is handled by an outside company, which can be slow or fail.",
            "Everything runs in one program and can be kept in memory. Leave out screens, sign-in and scanning hardware.",
        ],
    },
    {
        id: "restaurant-management",
        title: "Design a Restaurant Management System",
        difficulty: "Medium",
        description: "A busy restaurant wants to replace its paper notes: take reservations, seat guests, pass orders to the kitchen and get every bill right.",
        requirements: [
            "The restaurant has tables of different sizes. Guests can reserve one for a date and time, or walk in without a reservation.",
            "Hosts can see which tables are free and seat each party at one that is big enough.",
            "Waiters take orders from the menu and can add to them during the meal. The manager can change dishes and prices at any time.",
            "The kitchen can see what to cook, and waiters can see what is ready to serve.",
            "At the end, the party gets one bill with tax. When it is paid, the table is free again.",
        ],
        constraints: [
            "Several hosts, waiters and cooks use the system at the same moment, each on their own device.",
            "There is one restaurant. Everything runs in one program and can be kept in memory.",
            "Leave out sign-in, screens, ingredient stock, staff shifts and real card payments.",
        ],
    },
];
