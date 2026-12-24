/** SERVER ONLY. Interviewer material: see ../lld-answers.ts before using any of it. */
import { alternatives, type LldAnswer } from './types.js';

export const BOOKINGS = {
    'car-rental': {
        alternativeDesigns: alternatives(
            'For example, one class can cover both the booking and the rental if its stages are clear. Counting free cars can sit on the branch or in its own class. Giving each booking a particular car straight away also works if staff can swap it and the design still finds room for every booking that would fit.',
        ),
        clarifications: [
            {
                question: 'Does a booking name a particular car?',
                answer: 'No. It is for a group. Staff choose any ready car of that group at pick-up.',
            },
            {
                question: 'How is the price worked out, and what if the car comes back early or late?',
                answer: 'Each group has a price per day. A day is 24 hours, counted from the booked pick-up time, and any part of a day counts as a full day. So 50 hours is three days. An early return still pays for all the booked days. A late return pays for the days up to the real return time. The price per day is fixed when the booking is made.',
            },
            {
                question: 'Does a car need time between two customers?',
                answer: 'Yes, two hours for cleaning and checks. Take this into account when deciding whether a group is free.',
            },
            {
                question: 'What if no car of the group is ready at pick-up, because one is late or in repair?',
                answer: 'Staff can give a car from another group at the same price, but only if that group can spare one for the whole time. A car in repair does not count as available until staff put it back in use.',
            },
            {
                question: 'What if the customer cancels or never comes?',
                answer: 'Cancelling before pick-up is free. If nobody comes within four hours of the pick-up time, the booking ends at no charge and the car can go to someone else.',
            },
            {
                question: 'How is damage charged, and what if the payment fails?',
                answer: 'Staff type in a note and an amount, which is added to the bill. If payment fails, the car has still come back, so the return is recorded and the bill is marked as unpaid.',
            },
        ],
        entities: [
            { name: 'Branch', responsibility: 'One location. Knows its cars, bookings and open rentals, works out whether a group is free for a period, and accepts a booking in one protected step.' },
            { name: 'CarGroup', responsibility: 'A name such as small or van, and the current price per day.' },
            { name: 'Car', responsibility: 'One real car with a number plate and a group. It is ready, rented, being cleaned or in repair, and refuses changes that make no sense.' },
            { name: 'Customer', responsibility: 'The person who books and pays, with contact and licence details.' },
            { name: 'Booking', responsibility: 'A promise of one group for a period, with the price per day that was agreed. It is booked, collected, cancelled or expired.' },
            { name: 'Rental', responsibility: 'What really happened: which car, when it left, when it came back, any damage and the final bill.' },
            { name: 'PricingPolicy', responsibility: 'Turns a period and a price per day into an amount. Used for both the quote and the final bill.' },
            { name: 'RentalService', responsibility: 'Runs search, book, cancel, pick-up and return in the right order.' },
        ],
        relationships: [
            { from: 'Branch', to: 'Car', kind: 'aggregation', note: 'One branch has many cars. They would move to another branch if this one closed.' },
            { from: 'Car', to: 'CarGroup', kind: 'association', note: 'Exactly one group. A group has many cars.' },
            { from: 'Booking', to: 'Branch', kind: 'association', note: 'Exactly one branch, for both pick-up and return.' },
            { from: 'Booking', to: 'CarGroup', kind: 'association', note: 'Exactly one group. There is no car on a booking.' },
            { from: 'Booking', to: 'Customer', kind: 'association', note: 'Exactly one customer. A customer can have many bookings.' },
            { from: 'Rental', to: 'Booking', kind: 'association', note: 'Exactly one booking. A booking has zero or one rental.' },
            { from: 'Rental', to: 'Car', kind: 'association', note: 'Exactly one car. A car has at most one open rental.' },
            { from: 'RentalService', to: 'PricingPolicy', kind: 'association', note: 'Passed in, so the price rule can be replaced.' },
        ],
        followUps: [
            {
                prompt: 'Customers can now add a child seat, a roof box or a second driver to a booking. Each branch owns only a few seats and roof boxes. How do you add these?',
                lookFor: 'A list of extras on the booking, each with its agreed price. Seats and roof boxes run out just like cars, so the same check for a period should be reused and not copied. The car and its extras are taken together or not at all. A second driver has a price but no stock. Subclasses such as BookingWithChildSeat are a warning sign.',
            },
            {
                prompt: 'A customer who already has a car phones to keep it for two more days. How does your design handle that?',
                lookFor: 'The longer period needs the same availability check as a new booking, in one protected step, without counting this customer\'s own car against them. The count uses the group of the car they really have, which may not be the group they booked. If there is no room, the first return time stays. Cancelling and booking again is weak: someone else can take the car in between, and the days may be charged wrongly.',
            },
            {
                prompt: 'The company now lets people collect a car at one branch and return it to another. What has to change?',
                lookFor: 'A booking needs two branches, and a car changes branch when it arrives. The number of cars at a branch is no longer fixed: it goes down with each one that leaves for good and up with each one due in. The check must look at every moment from pick-up onwards, because sending a car away also affects later bookings. Strong candidates say this is a big change and name where "same branch" was assumed.',
            },
            {
                prompt: 'One small car is left at a branch. Two customers book it at the same moment, for periods that overlap by one day. Walk me through your code.',
                lookFor: 'Counting and saving are one step that only one request can do at a time, for example with a lock for the branch. A lock on a car does not help, because no car has been chosen yet. The second customer sees that the group is full for that period. Also ask what happens if the periods do not overlap: both should succeed if there are at least two hours between them.',
            },
        ],
        patterns: [
            { name: 'Strategy', why: 'Prices by season, length or customer are likely later. With one simple rule today, a plain function is enough, as long as price sums stay in one place.' },
            { name: 'State', why: 'A car and a booking only allow some moves, such as no repair while a customer has the car. An enum with checks is enough for this brief.' },
            { name: 'Facade', why: 'RentalService gives the website and the desks a few simple calls, so both follow the same rules.' },
        ],
        commonMistakes: [
            'Keeping one "available" flag on a car, which says nothing about next week.',
            'Counting every booking that touches the period. Two bookings one after the other can share a car, so what matters is the busiest moment.',
            'Using the two hours for cleaning in one check but not in another.',
            'Giving a customer a car from another group without checking that group\'s own bookings.',
            'Treating an overdue car as free because its booked return time has passed.',
            'Working out the final bill from today\'s price and not the price that was agreed.',
        ],
        rubric: {
            requirements: {
                weak: 'Draws cars and customers without asking whether people book a car or a group, or what happens when a car is late.',
                strong: 'Asks what a booking promises, how days are counted, about late returns and time between customers. States what is left out.',
            },
            classDesign: {
                weak: 'One Rental class holds the plan and the facts, so the booked times are lost when the real ones are saved.',
                strong: 'The promise and the real rental are kept apart. The question "is there a car for this period?" is answered in one place.',
            },
            relationships: {
                weak: 'A booking points to a fixed car, or a car holds a single customer and a return date.',
                strong: 'A booking points to a group and a rental points to a car. Counts are right, and a car keeps no list of future customers.',
            },
            solidPatterns: {
                weak: 'A subclass for each group with nothing different inside, or price sums repeated in search, booking and return.',
                strong: 'Groups are data. One price rule serves both the quote and the bill, and each extra layer has a reason.',
            },
            codeQuality: {
                weak: 'Compares dates by hand in several places and gets the edges wrong. Counting and saving are two steps.',
                strong: 'Has one tested overlap check with clear edges, books in one protected step, rounds days up correctly and takes the current time as an input.',
            },
            extensibility: {
                weak: 'Extras need new kinds of booking. Says one-way trips are only a new field.',
                strong: 'Reuses the period check for extras and longer rentals, and explains honestly why one-way trips change the count of cars.',
            },
            communication: {
                weak: 'Says "the car is booked" for both a promise and a real handover, so it is hard to follow.',
                strong: 'Draws a small timeline of bookings to explain the count, then follows one customer from search to final bill.',
            },
        },
    },

    'hotel-management': {
        alternativeDesigns: alternatives(
            'For example, free rooms can be counted from the reservations each time instead of being kept for each night. With 200 rooms, that is quick enough. Cleaning can have its own class, and a stay can be a later stage of the reservation if room, dates and bill are still easy to follow.',
        ),
        clarifications: [
            {
                question: 'Does a guest choose a room number when they book?',
                answer: 'No. They book one room of a type. The front desk gives out a clean, empty room at check-in. People who arrive without a booking get one made at the desk.',
            },
            {
                question: 'Can a room be used by one guest leaving and another arriving on the same day?',
                answer: 'Yes. Guests leave by 11:00 and arrive from 15:00. The day of leaving is not a night, so a stay from Monday to Thursday is three nights.',
            },
            {
                question: 'What does it cost to cancel, or not to turn up?',
                answer: 'Cancelling is free until midday on the day before arrival. After that, the first night is charged. A guest who never arrives is also charged for the first night, and the other nights are given up the next morning.',
            },
            {
                question: 'What if no room of the right type is ready at check-in?',
                answer: 'The guest can wait, or get a better type at the same price. The better type must have space on every night of the stay.',
            },
            {
                question: 'What if a guest leaves early, or the payment fails at check-out?',
                answer: 'A guest who leaves early pays for the nights they stayed plus their extras, and the other nights can be sold again. If payment fails, the guest stays checked in until the desk has sorted it out. A bill is paid in one go by one person.',
            },
            {
                question: 'When does a room need cleaning?',
                answer: 'After check-out, and every morning while someone is staying in it. A new guest is never given a room that needs cleaning.',
            },
        ],
        entities: [
            { name: 'RoomType', responsibility: 'Single, double or suite, with its current price per night.' },
            { name: 'Room', responsibility: 'One real room with a number. Whether it is clean and whether it is occupied are two separate facts.' },
            { name: 'RoomCalendar', responsibility: 'Knows how many rooms of each type are promised on each night. Takes or gives back all the nights of a booking together.' },
            { name: 'Guest', responsibility: 'Name and contact details of a person who books and stays.' },
            { name: 'Reservation', responsibility: 'A promise of one room type from an arrival date to a leaving date, with the agreed price and any fee for cancelling. It is booked, checked in, cancelled or missed.' },
            { name: 'Stay', responsibility: 'A guest in a real room, from check-in to check-out.' },
            { name: 'Bill', responsibility: 'The list of charges for one stay, each with its text, amount and time. Adds them up, and refuses new ones once it is paid.' },
            { name: 'HotelService', responsibility: 'Runs book, cancel, check-in, add an extra and check-out in the right order, and lists the rooms that need cleaning.' },
        ],
        relationships: [
            { from: 'Room', to: 'RoomType', kind: 'association', note: 'Exactly one type. A type has many rooms.' },
            { from: 'RoomCalendar', to: 'RoomType', kind: 'association', note: 'One count for each type on each night. It never goes above the number of rooms of that type.' },
            { from: 'Reservation', to: 'RoomType', kind: 'association', note: 'Exactly one type. There is no room number yet.' },
            { from: 'Reservation', to: 'Guest', kind: 'association', note: 'Exactly one guest who booked. A guest can have many reservations.' },
            { from: 'Stay', to: 'Reservation', kind: 'association', note: 'Exactly one reservation. A reservation has zero or one stay.' },
            { from: 'Stay', to: 'Room', kind: 'association', note: 'Exactly one room. A room has at most one open stay.' },
            { from: 'Stay', to: 'Bill', kind: 'composition', note: 'Exactly one bill, which means nothing without the stay.' },
            { from: 'HotelService', to: 'RoomCalendar', kind: 'association', note: 'Every booking, cancellation, upgrade and early check-out goes through it.' },
        ],
        followUps: [
            {
                prompt: 'The hotel wants to charge more on Friday and Saturday nights, and during a festival each summer. What changes?',
                lookFor: 'A price for each night and not for each stay, worked out in one place. The price of every night is saved on the reservation, so the bill, the fee for the first night and an early check-out all use the right numbers. Multiplying one price by the number of nights has to go. Asks which rule wins when the festival falls on a weekend.',
            },
            {
                prompt: 'The air conditioning breaks on the second of five nights, and the guest moves to another room. What does your design do?',
                lookFor: '"One stay, one room" was an assumption. A stay now has a list of rooms with dates. The bill carries on, so checking the guest out and in again is weak. The old room needs cleaning and cannot be used until it is repaired, which lowers the count for its type. If the new room is another type, the nights that are left move in the calendar.',
            },
            {
                prompt: 'A company books 20 double rooms for a conference. It pays for the rooms, but each guest pays for their own extras. How do you add that?',
                lookFor: 'A group booking that holds many reservations, and gets all 20 rooms or none. Someone must decide which bill each charge goes to, so a stay no longer has exactly one bill with one payer. Guests can still check in and out one by one.',
            },
            {
                prompt: 'One double room is left. At the same moment, the website books it from Monday to Thursday and the front desk books it from Wednesday to Saturday. Walk me through it.',
                lookFor: 'The only night they both need is Wednesday. Every night is checked and taken in one protected step, so one booking gets all its nights and the other gets none. Watch for a loop that takes Monday and Tuesday before it fails on Wednesday, or gives them back in a second step. A good answer adds that two desks giving out the same room number at check-in need the same care.',
            },
        ],
        patterns: [
            { name: 'Strategy', why: 'Useful once the price depends on the night. With one price for each type, it would be an extra layer with nothing in it.' },
            { name: 'State', why: 'A reservation moves from booked to checked in, cancelled or missed, and cannot move back. An enum with checks does the job.' },
            { name: 'Observer', why: 'Check-out could announce that a room is empty so that housekeeping hears about it. For this brief, marking the room as not clean is enough.' },
        ],
        commonMistakes: [
            'Putting one status on a room, such as free, occupied or dirty. A room can be occupied and need cleaning at once.',
            'Counting the day of leaving as a night, so the hotel looks full when it is not.',
            'Asking "is a room free now?" when someone books for next month.',
            'Tying a room number to a booking months ahead, so small gaps between stays cannot be sold.',
            'Checking only the first night, or taking nights one by one and leaving some taken when a later one is full.',
            'Working out extras from today\'s price list at check-out and not saving the amount when they were added.',
        ],
        rubric: {
            requirements: {
                weak: 'Assumes guests pick a room number. Never asks about cancelling, early leaving or when rooms are cleaned.',
                strong: 'Asks what is promised at booking, what counts as a night, and what happens when a guest cancels, is missing or leaves early.',
            },
            classDesign: {
                weak: 'A Room class holds the guest, the dates and the bill.',
                strong: 'The booking, the stay and the bill are separate, and one class answers for how many rooms are promised each night.',
            },
            relationships: {
                weak: 'A reservation owns a room, or extras hang on the guest with no link to a stay.',
                strong: 'A reservation points to a type, a stay points to a room and owns its bill. Counts are correct.',
            },
            solidPatterns: {
                weak: 'SingleRoom, DoubleRoom and Suite subclasses with only a different price inside.',
                strong: 'Room types are data. Says which patterns are not needed yet, and why.',
            },
            codeQuality: {
                weak: 'A booking can take half its nights and then fail. Money is a floating-point number.',
                strong: 'Takes all nights in one protected step, gives them back once only, works with dates and not times for nights, and keeps money in whole cents.',
            },
            extensibility: {
                weak: 'Weekend prices need changes to booking, cancelling and check-out. Moving rooms means starting a new stay.',
                strong: 'Weekend prices change one place. Names "one room for each stay" and "one bill for each stay" as the assumptions that break.',
            },
            communication: {
                weak: 'Mixes up booking, room and stay, and cannot say when a room number is chosen.',
                strong: 'Uses an example week to show which nights clash, then follows one guest from booking to paid bill.',
            },
        },
    },

    'airline-management': {
        alternativeDesigns: alternatives(
            'For example, each plane and crew member can keep their own list of flights in place of one roster. Free seats can be a map inside the flight. A weekly timetable that creates dated flights is a good idea, but it is not required.',
        ),
        clarifications: [
            {
                question: 'What are the rules for putting a plane on a flight?',
                answer: 'It must be at the departure airport at that time, with at least 60 minutes on the ground between landing and leaving again. A plane with no earlier flights starts at its base.',
            },
            {
                question: 'What are the rules for crew?',
                answer: 'A flight needs two pilots trained on that type of plane, and at least four cabin crew. Everyone must be at the departure airport and have had ten hours of rest since their last flight. Like planes, they start at their base. Real rules are more detailed, so keep them easy to change.',
            },
            {
                question: 'Are the times local?',
                answer: 'Staff and passengers see the local time at each airport. A flight can land at an earlier local time than it left.',
            },
            {
                question: 'How do passengers choose and pay for seats?',
                answer: 'They pick exact seats from a map, up to nine in one booking, and get all of them or none. Each cabin has one price for each flight. Another system takes the payment and gives refunds, so a booking is confirmed as soon as the seats are taken.',
            },
            {
                question: 'When do seats go on sale? Can the plane be changed later?',
                answer: 'Seats go on sale once the flight has a plane. For now, the plane does not change after that. Crew can be added or changed until boarding, and a flight cannot start boarding without a full crew.',
            },
            {
                question: 'What happens when someone cancels?',
                answer: 'Passengers can cancel a whole booking until boarding starts, and the seats go back on sale. If staff cancel a flight, its bookings are cancelled too. Planners are shown any later flights that now have no plane or crew in the right place.',
            },
        ],
        entities: [
            { name: 'Flight', responsibility: 'One flight on one date: number, airports, exact times, status and a price for each cabin. Sells its seats in one protected step and allows only sensible status changes.' },
            { name: 'Airport', responsibility: 'Code, city and time zone, used to show local times.' },
            { name: 'Aircraft', responsibility: 'One real plane: registration, type, base and seat layout.' },
            { name: 'CrewMember', responsibility: 'A pilot or cabin crew member, with a base and the types of plane they are trained on.' },
            { name: 'FlightSeat', responsibility: 'One seat on one flight, with its number and cabin, and whether it is free or booked.' },
            { name: 'Booking', responsibility: 'The passengers, the seat each one has, the price paid, and whether it is confirmed or cancelled.' },
            { name: 'Roster', responsibility: 'Keeps the flights of every plane and crew member in time order. Checks the rules and makes an assignment as one step.' },
            { name: 'FlightCatalogue', responsibility: 'Finds flights by airports and local date of departure.' },
        ],
        relationships: [
            { from: 'Flight', to: 'Airport', kind: 'association', note: 'Exactly two, in different roles: departure and arrival.' },
            { from: 'Flight', to: 'Aircraft', kind: 'association', note: 'Zero or one while planning, exactly one once seats are on sale. A plane has many flights that never overlap.' },
            { from: 'Flight', to: 'CrewMember', kind: 'association', note: 'Two pilots and at least four cabin crew before boarding. A person has many flights over time.' },
            { from: 'Flight', to: 'FlightSeat', kind: 'composition', note: 'One for each seat in the layout of the plane, made when seats go on sale.' },
            { from: 'Booking', to: 'Flight', kind: 'association', note: 'Exactly one flight. A flight has many bookings.' },
            { from: 'Booking', to: 'FlightSeat', kind: 'association', note: 'One to nine seats, all on the same flight. A seat has at most one confirmed booking.' },
            { from: 'Roster', to: 'Flight', kind: 'aggregation', note: 'Puts many flights in order for each plane and each person.' },
            { from: 'FlightCatalogue', to: 'Flight', kind: 'aggregation', note: 'One catalogue lists many flights.' },
        ],
        followUps: [
            {
                prompt: 'The plane for tomorrow has a fault, and the only spare one is smaller. The flight has sold 150 seats and the spare has 120. What does your design do?',
                lookFor: 'The new plane goes through the same Roster checks, and the pilots must be trained on it. Seats are made from the new layout and passengers are moved, keeping each cabin and each booking together where possible. The 30 people without a seat go on a list for staff and are not lost. New bookings stop until it is done. A design that ties a booking to a seat of the plane itself will struggle here.',
            },
            {
                prompt: 'A flight will leave four hours late. How does your system find everything else that is now in trouble?',
                lookFor: 'Keeps both the planned and the expected times. Follows the next flights of the plane and of each crew member, and runs the same 60 minute and ten hour checks again. One delay can cause the next, so the search goes on until nothing more breaks. It reports problems to planners and does not quietly change the schedule. Telling passengers is a separate job.',
            },
            {
                prompt: 'The airline wants to sell a trip with a change of plane as one booking. What changes?',
                lookFor: 'A booking has a list of flights in order, each with its own seats and price. It gets seats on all of them or none. Two bookings that lock the same two flights in a different order can block each other forever, so the order must be fixed, or one lock used. Asks for the shortest time allowed between flights, and what happens to the second flight when the first is cancelled.',
            },
            {
                prompt: 'Two planners put the same pilot on two different flights at the same moment, and the flights overlap. What stops this in your code?',
                lookFor: 'Checking the pilot\'s other flights and adding the new one are one protected step. A lock on the flight does not help, because each planner is working on a different one. The lock must cover the pilot, or simply the whole roster, which is fine for a small airline. The second planner is told which flight clashes. The same is true for planes.',
            },
        ],
        patterns: [
            { name: 'Strategy', why: 'Rest and training rules differ by country and change often. A list of small rule objects that can each refuse an assignment fits well. For two or three rules, plain methods in Roster are fine.' },
            { name: 'State', why: 'A flight moves from planned to boarding, departed and landed, or is cancelled before it leaves. A table of allowed moves is enough.' },
            { name: 'Observer', why: 'When a flight is cancelled, bookings, planners and later perhaps messages must all react. Direct calls are easier to follow while there are only two of them.' },
        ],
        commonMistakes: [
            'Putting booked seats on the plane, so a seat sold for Monday is also sold for Tuesday.',
            'Checking only that a plane is not flying at that time, and not that it is at the right airport.',
            'Checking an assignment against the flight before it but not the one after it.',
            'Comparing local times from two time zones, so rest and flight lengths come out wrong.',
            'Cancelling a flight and forgetting that its plane and crew were needed at the other end.',
            'Using one class for the route that runs every day and the flight on one date.',
        ],
        rubric: {
            requirements: {
                weak: 'Builds only seat booking, and treats planes and crew as two fields on the flight.',
                strong: 'Asks for the rules on ground time, rest and training, and what a cancelled flight does to others. Splits planning from selling.',
            },
            classDesign: {
                weak: 'One AirlineManager class does planning, search and booking.',
                strong: 'A flight looks after its own seats and status, and a separate class answers "can this plane or person take this flight?"',
            },
            relationships: {
                weak: 'A plane owns its flights and seats have no date. The two airports have no roles.',
                strong: 'Seats belong to a dated flight. Departure and arrival are separate links, and crew counts are shown.',
            },
            solidPatterns: {
                weak: 'Deep trees of crew subclasses with no different behaviour, or crew rules written inside Flight.',
                strong: 'Assignment rules sit in one place and can grow. Uses roles as data unless behaviour really differs.',
            },
            codeQuality: {
                weak: 'Only checks for overlap, with local times. A booking can end up with some of its seats.',
                strong: 'Uses exact moments in time, checks the flights before and after, and makes each booking and assignment one protected step with a clear reason when refused.',
            },
            extensibility: {
                weak: 'Changing the plane means deleting every booking. A delay only changes one time field.',
                strong: 'Reuses the same assignment checks for a swap or a delay, and names the places where one booking meant one flight.',
            },
            communication: {
                weak: 'Says "flight" for a route, a date and a plane, and moves between them without warning.',
                strong: 'Follows one plane through a day of flights to explain the rules, then one passenger through a booking.',
            },
        },
    },

    'concert-booking': {
        alternativeDesigns: alternatives(
            'For example, every standing place can be given a hidden number so that all areas work like seats, at the cost of many extra objects. A separate class for the doors is also a good choice. What matters is that a count and a seat map both obey the same rules for keeping places and selling them.',
        ),
        clarifications: [
            {
                question: 'How long are places kept while a fan pays?',
                answer: 'Five minutes. After that, anyone can have them.',
            },
            {
                question: 'What exactly does the ticket limit count?',
                answer: 'All tickets for one concert on one account, in every area and every order, including places being paid for now. Six is a common limit.',
            },
            {
                question: 'Can one order mix areas? What if there are not enough places?',
                answer: 'An order is for one area. The fan gets everything they asked for or nothing, and is told how many places are left.',
            },
            {
                question: 'What if the payment fails, or succeeds after the five minutes?',
                answer: 'If it fails, the order ends and the places are free again at once. If it succeeds late and the places are still free and the fan is still within the limit, the order goes through. Otherwise, refund the payment and tell the fan.',
            },
            {
                question: 'Can fans cancel, or leave the concert and come back in?',
                answer: 'No to both. Sales are final for now, and a ticket lets one person in once.',
            },
            {
                question: 'Can the organiser change the areas or the limit later?',
                answer: 'Not after sales open.',
            },
        ],
        entities: [
            { name: 'Concert', responsibility: 'Artist, venue, date, time sales open and ticket limit. Counts each fan\'s tickets, including places being paid for. Refuses orders before sales open, checks the limit and keeps places in one protected step, and finds a ticket by its code at the door.' },
            { name: 'ConcertArea', responsibility: 'Abstract part of the venue with a name and a price. Can say what is left, keep places until a time, sell them and give them back.' },
            { name: 'StandingArea', responsibility: 'Has a total and works with numbers: sold places plus places still being kept can never go above it.' },
            { name: 'SeatedArea', responsibility: 'Has numbered seats, each free, kept until a time, or sold.' },
            { name: 'Order', responsibility: 'One fan\'s places in one area, the amount and the time limit. It is waiting for payment, paid, failed, expired or refunded.' },
            { name: 'Ticket', responsibility: 'Lets one person in, once. Has its own code that cannot be guessed, a seat number if there is one, and the time it was used.' },
            { name: 'TicketOffice', responsibility: 'Runs keep, pay, confirm and make tickets in the right order, and deals with late or failed payments.' },
            { name: 'PaymentGateway', responsibility: 'Interface to the outside payment company: charge and refund.' },
        ],
        relationships: [
            { from: 'Concert', to: 'ConcertArea', kind: 'composition', note: 'One or more areas, set up for this concert only, because the stage and prices differ each time.' },
            { from: 'StandingArea', to: 'ConcertArea', kind: 'inheritance', note: 'A kind of area that counts places.' },
            { from: 'SeatedArea', to: 'ConcertArea', kind: 'inheritance', note: 'A kind of area that tracks each seat.' },
            { from: 'Order', to: 'ConcertArea', kind: 'association', note: 'Exactly one area, with a number of places or a list of seats.' },
            { from: 'Order', to: 'Ticket', kind: 'composition', note: 'None until it is paid, then one for each place.' },
            { from: 'Concert', to: 'Ticket', kind: 'association', note: 'Zero or more, found by code. A ticket for another concert is not found, so it is refused.' },
            { from: 'TicketOffice', to: 'Concert', kind: 'association', note: 'Many concerts. Asks one to keep, sell or give back places.' },
            { from: 'TicketOffice', to: 'PaymentGateway', kind: 'association', note: 'Passed in, so tests can use a slow or failing one.' },
        ],
        followUps: [
            {
                prompt: 'A fan sends a picture of their ticket to a friend. They show it at two different doors at the same moment. What happens in your code?',
                lookFor: 'Checking that the ticket is unused and marking it as used are one step, so exactly one person gets in. The other door is told that it was already used, and when. A strong answer admits that the code cannot tell who bought it, and may ask what happens if a door loses its connection.',
            },
            {
                prompt: 'Fans want to pass a ticket to a friend in the app. What do you add?',
                lookFor: 'A ticket gets a holder who is not always the buyer. The old code stops working and a new one starts in the same step, so an old picture is useless. A used ticket cannot be passed on. Changing the owner of the whole order is wrong, because the group has other tickets. Asks whether a gift counts towards the friend\'s limit.',
            },
            {
                prompt: 'The organiser wants 200 of the standing places kept for fan club members, who each get a personal code. What changes?',
                lookFor: 'The 200 places come out of what the public can buy and are never counted twice. A code works for one member, and the normal ticket limit still applies. Asks what happens to places the members do not buy, for example going to everyone a day before the concert. Watch for "if fan club" checks spread over the order, the area and the office.',
            },
            {
                prompt: 'The singer is ill, and the concert is cancelled. There are 20,000 orders to refund, and the payment company stops answering half way through. How does your code cope?',
                lookFor: 'Sales stop first, tickets stop working at the door, and payments still on their way are refunded when they arrive. Each order keeps its own refund status, so the job can stop and carry on. Every refund uses the same id when it is tried again, so nobody is paid twice. One loop with no record of progress is weak.',
            },
        ],
        patterns: [
            { name: 'Template Method', why: 'The two kinds of area share the same steps for keeping and selling places and differ only in how they track them. Two classes with the same methods and no shared base code are just as good.' },
            { name: 'Adapter', why: 'Hides the details of the payment company, and makes slow or failed payments easy to test.' },
            { name: 'State', why: 'An order can only be paid, fail, expire or be refunded from certain stages. An enum with checks is enough.' },
        ],
        commonMistakes: [
            'Checking the count and lowering it as two steps, so the last ten standing places are sold to twenty people.',
            'Checking the ticket limit against paid orders only, so a fan can open several orders at once and pay for them all.',
            'Locking one area while checking a limit that covers all areas, so two orders in different areas both pass.',
            'Making one ticket for the whole group, so they must arrive together and one scan uses it up.',
            'Holding a lock while waiting for the payment company, which stops everyone else from buying.',
            'Giving places back twice, once when time runs out and once when the payment fails, so the count goes too high.',
        ],
        rubric: {
            requirements: {
                weak: 'Treats everything as numbered seats. Skips the ticket limit and the door.',
                strong: 'Sees that standing and seated areas sell differently. Asks what the limit counts, how long places are kept and whether people can come back in.',
            },
            classDesign: {
                weak: 'One Area class with both a count and a seat list, where half the fields are always empty.',
                strong: 'Both kinds of area answer the same questions in their own way. An order and a ticket are clearly different things.',
            },
            relationships: {
                weak: 'A ticket stands for a whole order, or an order has no link to an area.',
                strong: 'A concert owns its areas, an order leads to one ticket for each person, and the two kinds of area are shown correctly.',
            },
            solidPatterns: {
                weak: 'Checks "is it standing?" in the order, the payment and the door code.',
                strong: 'The difference between areas stays inside them. Payment sits behind a small interface.',
            },
            codeQuality: {
                weak: 'Places are lost when a payment fails, or come back twice. The ticket code is a simple counter.',
                strong: 'The limit and the places are checked and taken in one short step, time limits are checked when used, and a repeated payment message makes no extra tickets.',
            },
            extensibility: {
                weak: 'Passing on a ticket changes the buyer of the order. Refunds are one loop that must not fail.',
                strong: 'Changes to tickets, areas and refunds each stay in one place, and a job that stops half way can carry on safely.',
            },
            communication: {
                weak: 'Says "it will be locked" without saying what the lock covers.',
                strong: 'Uses real numbers, such as three places left and two fans who want two each, to show who wins and what the other one sees.',
            },
        },
    },

    'restaurant-management': {
        alternativeDesigns: alternatives(
            'For example, a separate Bill class is a good choice, and it becomes useful as soon as bills are split. Here an order that has been closed is the bill. The visit and the order can also be one class while every order belongs to a table.',
        ),
        clarifications: [
            {
                question: 'How long does a party keep a table?',
                answer: 'Plan for 90 minutes. Reservations for the same table must not overlap, and a party that walks in can only have a table with no reservation in the next 90 minutes.',
            },
            {
                question: 'Who chooses the table for a reservation?',
                answer: 'The system picks the smallest table that fits and is free for the whole 90 minutes. A host can change it later. If an earlier party is still sitting there, the host moves the reservation to another table or asks the guests to wait.',
            },
            {
                question: 'What if guests with a reservation are late?',
                answer: 'The table is kept for 15 minutes. After that, it can be given to someone else.',
            },
            {
                question: 'Can a dish be cancelled after it was ordered?',
                answer: 'A waiter can cancel it until the kitchen starts on it. After that, only a manager can take it off the bill. It stays in the records but is not charged.',
            },
            {
                question: 'How is the bill worked out?',
                answer: 'Add up the prices at the time each dish was ordered, then add 10% tax to the total and round once to the nearest cent. There are no tips, discounts or split bills for now.',
            },
            {
                question: 'What if guests order more after asking for the bill, or the payment fails?',
                answer: 'Asking for the bill closes the order. A waiter can open it again until it is paid, and the bill is then worked out again. If the payment fails, the bill stays unpaid and the table stays taken.',
            },
        ],
        entities: [
            { name: 'Table', responsibility: 'A number and how many people it seats.' },
            { name: 'TablePlan', responsibility: 'Knows all tables, reservations and visits. Finds a table for a period, and reserves it or seats a party in one protected step.' },
            { name: 'Reservation', responsibility: 'Name, party size, time and table. It is booked, seated, cancelled or missed.' },
            { name: 'Visit', responsibility: 'One party at a table, from sitting down until the bill is paid.' },
            { name: 'Order', responsibility: 'Everything one party asks for. Takes new dishes while it is open. Closing it fixes the total and tax, and it then becomes paid.' },
            { name: 'OrderLine', responsibility: 'One dish that was ordered: any note, the price at that time, and whether it is waiting, cooking, ready, served or cancelled.' },
            { name: 'MenuItem', responsibility: 'A dish with its current price, and whether it can be ordered now.' },
            { name: 'KitchenQueue', responsibility: 'Shows the dishes to cook, oldest first, and the ones that are ready to serve.' },
        ],
        relationships: [
            { from: 'TablePlan', to: 'Table', kind: 'composition', note: 'One plan has all the tables of the restaurant.' },
            { from: 'Reservation', to: 'Table', kind: 'association', note: 'Exactly one table, which a host can change. A table has many reservations that do not overlap.' },
            { from: 'Visit', to: 'Table', kind: 'association', note: 'Exactly one table. A table has at most one open visit, which is how we know it is taken.' },
            { from: 'Visit', to: 'Reservation', kind: 'association', note: 'Zero or one. There is none for a party that walked in.' },
            { from: 'Visit', to: 'Order', kind: 'association', note: 'Exactly one order, which is open for the whole meal.' },
            { from: 'Order', to: 'OrderLine', kind: 'composition', note: 'Zero or more. A line means nothing without its order.' },
            { from: 'OrderLine', to: 'MenuItem', kind: 'association', note: 'Exactly one dish. The price is copied, so later changes to the menu do not matter.' },
            { from: 'KitchenQueue', to: 'OrderLine', kind: 'aggregation', note: 'Lists lines from all open orders. It does not own them.' },
        ],
        followUps: [
            {
                prompt: 'Three friends want to split a bill of 100.00 equally. At the next table, everyone wants to pay for what they ordered. How do you support both?',
                lookFor: 'The parts must add up to the bill: 33.34, 33.33 and 33.33. When people pay by dish, tax is worked out once and shared out, so rounding does not add or lose a cent. A shared starter needs an answer too. Payments become separate records, and the table is free only when all parts are paid. One failed card must not undo the others.',
            },
            {
                prompt: 'A party of ten arrives, and the biggest table seats six. The host wants to push two tables together. What changes?',
                lookFor: '"One visit, one table" was an assumption, and so was one table for each reservation. Both now need a list. The tables must be next to each other and free for the whole period, and are taken together or not at all. Both are freed when the bill is paid. Creating a made-up table while the real ones still look free is a mistake.',
            },
            {
                prompt: 'The restaurant starts to sell takeaway food. People order online, pay first and collect it at a set time. What can you reuse?',
                lookFor: 'Order, lines, menu and kitchen list should work without a table. If an order cannot exist without a visit, that link must become optional or move. Payment comes before cooking, so the steps differ. The kitchen should sort by when food is needed and not only by when it was ordered. A fake table called "takeaway" is a warning sign.',
            },
            {
                prompt: 'A waiter adds a dessert at the same moment as a colleague closes the bill for that table. What are the possible results in your code?',
                lookFor: 'Only two are fine: the dessert is on the bill and goes to the kitchen, or it is refused because the order is closed and the waiter can open it again. A dessert that is cooked but never charged is the bug to look for. Checking that the order is open and adding the line are one step, and so are working out the total and closing. A lock for each order is enough.',
            },
        ],
        patterns: [
            { name: 'Observer', why: 'The kitchen can announce that a dish is ready and the right waiter hears about it. A list that waiters look at also meets this brief.' },
            { name: 'State', why: 'A dish moves from waiting to cooking, ready and served, and can only be cancelled at some stages. An enum with checks is enough.' },
            { name: 'Strategy', why: 'Choosing a table and working out tax could both vary. With one simple rule for each, an extra interface is overkill today.' },
        ],
        commonMistakes: [
            'One kitchen status for the whole order, so starters and desserts cannot be at different stages.',
            'Reading the price from the menu when the bill is made, so a price change in the evening changes meals already ordered.',
            'Keeping a "free" flag on a table and seating people just before a reservation.',
            'Finding a table and taking it as two steps, so two hosts seat two parties at the same one.',
            'Making a new order each time a waiter comes back, then missing one when the bill is added up.',
            'Rounding the tax on every dish, so the total does not match the tax on the whole bill.',
        ],
        rubric: {
            requirements: {
                weak: 'Lists every part of a restaurant and never asks how long a table is kept or when a dish can be cancelled.',
                strong: 'Asks how reservations and walk-ins share tables, when an order is closed and how tax is rounded. Picks a core flow and starts there.',
            },
            classDesign: {
                weak: 'A Table class holds the reservation, the dishes and the bill.',
                strong: 'The reservation, the party at the table and what they ordered are separate. Each dish on an order has its own progress.',
            },
            relationships: {
                weak: 'An order is a list of menu items, with nowhere to put a note, a price or a status.',
                strong: 'Lines belong to an order and point to a dish. A visit works with or without a reservation, and counts are correct.',
            },
            solidPatterns: {
                weak: 'Waiter, Host and Chef classes hold the main logic, or a pattern is added for each noun.',
                strong: 'Rules live with the data they protect. Can say why the kitchen needs dishes but not tables or bills.',
            },
            codeQuality: {
                weak: 'Dishes can be added to a paid bill. Money is a floating-point number.',
                strong: 'Closed orders refuse changes, a cancel and a start in the kitchen cannot both succeed, and money is in whole cents and rounded once.',
            },
            extensibility: {
                weak: 'Takeaway needs a copy of the order and kitchen code. Splitting a bill changes the dishes.',
                strong: 'Orders and the kitchen work for takeaway with little change, and paying is easy to pull out of the order when bills are split.',
            },
            communication: {
                weak: 'Goes through classes one by one with no story, and loses track of the time.',
                strong: 'Follows one party from the door to the paid bill, and points to the class that acts at each step.',
            },
        },
    },
} satisfies Record<string, LldAnswer>;
