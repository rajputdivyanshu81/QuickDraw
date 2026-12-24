import type { SystemDesignProblem } from "./types";

export const COMMERCE_AND_PAYMENTS: SystemDesignProblem[] = [
    {
        id: "parking-garage",
        title: "Design a Parking Garage System",
        difficulty: "Easy",
        description: "Design the online system behind a company that runs hundreds of parking garages in many cities. Drivers can book a spot ahead on their phone or just drive in, and the garages must keep working even when their internet connection fails.",
        functionalRequirements: [
            "Drivers can search for garages near a place and see the price and the number of free spots for the times they want.",
            "Drivers can book a spot for a start and end time, pay for it, and cancel for a refund before the start time.",
            "The gate lets in booked cars and, when there is room, cars without a booking. It records every entry and exit.",
            "At exit the driver pays for the time used beyond any booking. Prices can differ by garage, day and hour.",
            "If cars that stay too long leave no room for a driver with a booking, that driver is offered another garage nearby or a full refund."
        ],
        nonFunctionalRequirements: [
            "Correct bookings: A garage must never promise more spots for the same time than it has.",
            "Works offline: Gates must keep letting cars in and out for at least 4 hours without internet, and no visit may be lost.",
            "Low latency: The gate should decide within 1 second, and a search should return in under 500ms.",
            "Fresh numbers: The free spot count of a connected garage should be at most 30 seconds old.",
            "Highly available: Booking should be up 99.9% of the time, and a problem in one garage must not affect the others."
        ],
        scaleEstimations: [
            "Assume 500 garages with 600 spots each: 500 * 600 = 300,000 spots.",
            "Assume each spot is used by 2 cars a day: 300,000 * 2 = 600,000 visits per day.",
            "One entry and one exit per visit = 1.2M gate events per day = ~14 per second. At a peak of 5 times the average = ~70 per second.",
            "Assume 30% of visits are booked ahead: 600,000 * 0.3 = 180,000 bookings per day = ~2 per second.",
            "Assume 3M searches per day = ~35 per second on average, and ~175 per second at the same 5 times peak.",
            "At 1KB per visit record: 600,000 * 1KB = 600MB per day, or ~220GB per year."
        ]
    },
    {
        id: "vending-machine-network",
        title: "Design a Vending Machine Network",
        difficulty: "Easy",
        description: "Design the online system for a company that owns a large number of connected vending machines in offices, stations and schools. The machines take payments and report what they sell, and the company uses that data to refill, reprice and repair them.",
        functionalRequirements: [
            "A customer can pay at the machine with cash, a card or a phone, and get the item they picked.",
            "If a customer has paid but no item comes out, the money is returned without the customer having to ask.",
            "Staff can see the stock, sales, temperature and faults of every machine.",
            "Refill workers get a list of the machines to visit and the items to bring, and they record what they loaded.",
            "Staff can change the prices and the items on sale for one machine or for a large group of machines."
        ],
        nonFunctionalRequirements: [
            "Works offline: A machine must keep selling for up to 3 days without a connection. Card sales in that time can have a small limit.",
            "Correct sales: Every sale must be counted exactly once, even when a machine sends the same report again after reconnecting.",
            "Low latency: When the machine is connected, a card payment should be approved or refused within 3 seconds.",
            "Fresh data: Staff should see a fault or a lost connection within 2 minutes. Price changes should reach connected machines within 5 minutes.",
            "Security: One machine must not be able to send reports as another machine, and card details must never be kept on a machine in readable form."
        ],
        scaleEstimations: [
            "Assume 100,000 machines with 50 sales each per day: 100,000 * 50 = 5M sales per day.",
            "Average sales rate = 5M / 86,400 = ~58 per second. At a lunch peak of 4 times the average = ~230 per second.",
            "Assume each machine reports its state once a minute: 100,000 / 60 = ~1,670 reports per second.",
            "100,000 * 1,440 minutes = 144M reports per day. At 200 bytes each = ~29GB per day.",
            "At 500 bytes per sale: 5M * 500 bytes = 2.5GB per day, or ~910GB per year.",
            "A machine that is offline for 3 days has about 3 * 50 = 150 sales to report when it reconnects."
        ]
    },
    {
        id: "upi",
        title: "Design a Unified Payments Interface (UPI)",
        difficulty: "Easy",
        description: "Design the central network that lets people move money straight from one bank account to another in seconds, using any payment app and any bank that has joined. The network never holds the money itself: it sits between the apps and the banks and makes sure both sides of each payment agree.",
        functionalRequirements: [
            "A user can link a bank account to a short payment address, such as name@bank, in any payment app.",
            "A user can pay to a payment address, a phone number or a QR code. The money leaves the payer's bank account and arrives in the receiver's bank account.",
            "A user can ask someone else for money, and that person can approve or decline.",
            "Both people are told the result, and an app can ask for the status of a payment at any time.",
            "Every few hours, the network works out how much each bank owes or is owed by the others."
        ],
        nonFunctionalRequirements: [
            "Correct money: A retried payment must never move money twice. If a bank stops answering after money has left the payer, the payment must still end as fully paid or fully returned.",
            "Low latency: 95% of payments should finish within 5 seconds, including the time the banks take.",
            "Highly available: The network should be up 99.99% of the time, and one slow or broken bank must not slow down payments between other banks.",
            "Security: Every payment needs the payer's secret PIN, and only the payer's bank may be able to read it.",
            "Durable: Every payment record must be kept for 5 years and be easy to check in a dispute."
        ],
        scaleEstimations: [
            "Assume 300 million users, 500 banks and 500 million payments per day.",
            "Average payment rate = 500M / 86,400 = ~5,800 per second. At a peak of 4 times the average = ~23,000 per second.",
            "Assume 4 messages per payment (a request and a reply for each of the two banks): 500M * 4 = 2B messages per day = ~23,000 per second on average and ~93,000 per second at peak.",
            "Assume 0.5% of payments do not get a clear answer from a bank at first: 500M * 0.005 = 2.5M payments per day to sort out.",
            "At 1KB per payment: 500M * 1KB = 500GB per day.",
            "5-year storage = 500GB * 365 * 5 = ~913TB."
        ]
    },
    {
        id: "amazon",
        title: "Design an E-commerce Store like Amazon",
        difficulty: "Medium",
        description: "Design a large online store like Amazon, where many sellers list products in one shared catalogue and millions of shoppers search, compare and buy. It must stay fast and correct on big sale days, when huge numbers of people want the same few items.",
        functionalRequirements: [
            "Shoppers can search for products and filter the results by category, price and rating.",
            "A product page shows the photos, price, stock, delivery date and reviews.",
            "Shoppers can add products to a cart that stays the same on all their devices.",
            "Shoppers can place one order with products from several sellers, pay for it, follow its delivery and cancel it before it is sent.",
            "Sellers can add products and change their prices and stock."
        ],
        nonFunctionalRequirements: [
            "Correct stock: The store must never sell more units of an item than are in stock.",
            "Correct payments: Pressing the buy button twice, or a retry after an error, must never create a second order or a second charge.",
            "Low latency: 95% of search results and product pages should load in under 300ms.",
            "Highly available: Browsing and checkout should be up 99.99% of the time. If reviews or suggestions fail, shoppers must still be able to buy.",
            "Fresh data: Search results can be up to 1 minute behind, but the price and stock must be checked again at checkout."
        ],
        scaleEstimations: [
            "Assume 100 million shoppers per day, each opening 20 pages: 100M * 20 = 2B page views per day.",
            "Average page rate = 2B / 86,400 = ~23,000 per second. On a sale day, at 5 times the average = ~116,000 per second.",
            "Assume 5 million orders per day = ~58 per second. In the first minutes of a sale, at 20 times the average = ~1,160 per second.",
            "Assume one sale item has 1,000 units and 100,000 people try to buy it in the first minute: 100,000 / 60 = ~1,670 tries per second for one item.",
            "Assume 200 million products, each with 10KB of text and 1MB of photos: 2TB of text and 200TB of photos.",
            "At 2KB per order: 5M * 2KB = 10GB per day, or ~3.7TB per year."
        ]
    },
    {
        id: "shopify",
        title: "Design an Online Store Builder like Shopify",
        difficulty: "Medium",
        description: "Design a platform like Shopify where a small business can open its own online store without writing code. Each store looks like a separate website, but all the stores run on one platform and must not disturb each other.",
        functionalRequirements: [
            "A merchant can create a store, choose its look and use their own web address for it.",
            "A merchant can manage products, stock, prices and discount codes.",
            "Shoppers can browse a store, fill a cart and pay at checkout.",
            "A merchant can see orders, give refunds and view daily sales reports.",
            "A merchant can connect outside apps, such as shipping or accounting tools, that are told about new orders and stock changes."
        ],
        nonFunctionalRequirements: [
            "Fair sharing: A flash sale in one store must not make the other stores slower.",
            "Data privacy: A merchant, or an app they connect, must never be able to see data from a store they have no access to.",
            "Low latency: 95% of store pages should load in under 300ms for shoppers in any region, and a merchant's price change should show within 10 seconds.",
            "Highly available: Store pages and checkout should be up 99.99% of the time, even while the merchant admin pages have problems.",
            "Correct orders: A store must never sell more units than it has, and a shopper must never be charged twice for one order."
        ],
        scaleEstimations: [
            "Assume 1 million stores with 200 products each: 1M * 200 = 200M products.",
            "Assume 500 page views per store per day: 1M * 500 = 500M page views per day = ~5,800 per second.",
            "Assume 2 orders per store per day: 1M * 2 = 2M orders per day = ~23 per second.",
            "Assume one store's flash sale brings 30,000 page views and 200 orders per second for 10 minutes: 200 * 600 = 120,000 orders. Its page view rate is ~5 times the average rate of all stores together.",
            "At 1.5MB of photos and text per product: 200M * 1.5MB = 300TB.",
            "At 2KB per order: 2M * 2KB = 4GB per day, or ~1.46TB per year."
        ]
    },
    {
        id: "airbnb",
        title: "Design a Home Rental Marketplace like Airbnb",
        difficulty: "Medium",
        description: "Design a marketplace like Airbnb where hosts rent out their homes by the night and guests find and book them for a trip. Two guests may want the same home for dates that overlap by only one night.",
        functionalRequirements: [
            "A host can list a home with photos, a location, a price for each night and dates when it is closed.",
            "A guest can search by place, dates, number of guests and price, and sees homes that are free for every night of the trip.",
            "A guest can book a home for a range of dates and pay for it.",
            "A host can choose to accept bookings at once or to approve each one within 24 hours. The dates are held for the guest while the host decides.",
            "A guest or a host can cancel, with a refund based on the home's rules. After a stay, both can leave a review."
        ],
        nonFunctionalRequirements: [
            "Correct bookings: Two bookings or holds for the same home must never share a night. One guest can arrive on the day another leaves.",
            "Correct payments: A guest must never be charged twice, and must not be left charged for a stay that was not booked.",
            "Low latency: 95% of searches should return in under 500ms.",
            "Fresh data: Search results can be up to 1 minute behind, but the final booking step must always use the true dates and price.",
            "Highly available: Search and booking should be up 99.99% of the time, and photos must never be lost."
        ],
        scaleEstimations: [
            "Assume 7 million homes, with 40% of them in use on an average night: 7M * 0.4 = 2.8M nights sold per day.",
            "Assume a stay lasts 4 nights on average: 2.8M / 4 = 700,000 bookings per day = ~8 per second.",
            "Assume 100 searches for every booking: 700,000 * 100 = 70M searches per day = ~810 per second. At a peak of 4 times the average = ~3,240 per second.",
            "Homes can be booked up to a year ahead: 7M * 365 = ~2.6B nights, each of which can be open, closed or booked.",
            "Assume 20 photos of 500KB per home: 7M * 20 * 500KB = 70TB.",
            "At 1KB per booking: 700,000 * 1KB = 700MB per day, or ~256GB per year."
        ]
    },
    {
        id: "flight-booking",
        title: "Design a Flight Booking System",
        difficulty: "Medium",
        description: "Design the booking system shared by a group of airlines, which holds their flights, prices and seats. A trip can use several flights, prices change often, and nobody should pay for a trip with a missing flight.",
        functionalRequirements: [
            "Customers can search by route, dates and number of passengers, and see direct flights and trips with a change of plane.",
            "Customers can hold a trip for 10 minutes while they pay. The seats and the price are fixed during that time.",
            "If the price has changed since the search, the customer sees the new price and must accept it before the hold starts.",
            "Customers can pay, get tickets for every passenger, choose seat numbers, and later change or cancel the trip.",
            "When an airline delays or cancels a flight, the passengers are told and offered another flight or a refund."
        ],
        nonFunctionalRequirements: [
            "All or nothing: A booking gets seats on all its flights for all its passengers, or on none of them.",
            "Correct seats: Sales for a flight must never go over the limit set by the airline, and two passengers must never get the same seat number.",
            "Correct payments: If payment succeeds but the tickets cannot be made, the customer must get the tickets or a full refund without having to ask.",
            "Low latency: 95% of searches should return in under 1 second. Search results can be up to 5 minutes behind.",
            "Durable and available: Booking should be up 99.99% of the time, and booking records must be kept for 7 years."
        ],
        scaleEstimations: [
            "Assume 10,000 flights per day with 180 seats each, 80% full: 10,000 * 180 * 0.8 = 1.44M seats sold per day.",
            "Assume each passenger takes 2 flights per trip: 1.44M / 2 = 720,000 passengers per day. With 1.8 passengers per booking = 400,000 bookings per day = ~5 per second.",
            "Assume 200 searches for every booking: 400,000 * 200 = 80M searches per day = ~930 per second. At a peak of 5 times the average = ~4,600 per second.",
            "Flights are on sale 330 days ahead: 10,000 * 330 = 3.3M flights, with 3.3M * 180 = ~594M seats.",
            "Assume a cheap fare sale brings 20 times the average bookings: 400,000 * 20 / 86,400 = ~93 bookings per second, many for the same few flights.",
            "At 5KB per booking: 400,000 * 5KB = 2GB per day. For 7 years: 2GB * 365 * 7 = ~5.1TB."
        ]
    },
    {
        id: "payment-system",
        title: "Design a Payment System",
        difficulty: "Medium",
        description: "Design a payment system that online shops use to take card and bank payments from their customers. The real charge is made by outside payment providers, which can be slow, fail, or leave you not knowing if a charge went through.",
        functionalRequirements: [
            "A shop can ask for a payment of an amount in a given currency, and gets a clear result: paid, failed or still waiting.",
            "A shop can refund a payment in full or in parts, but never for more than was paid.",
            "A shop is told when a payment or refund changes state, even if the shop's own system was down for a while.",
            "Each shop gets one payout per day of its payments minus refunds and fees.",
            "Every day, the system compares its own records with each provider's records and reports every difference."
        ],
        nonFunctionalRequirements: [
            "Correct charges: A customer must never be charged twice for one payment, even when the shop, the network or a server retries.",
            "Correct records: Every amount must be exact to the smallest unit of its currency, and the full history of every payment must be kept for 7 years, with nothing edited or lost.",
            "Highly available: The system should be up 99.99% of the time, and should keep taking payments when one provider is down.",
            "Low latency: The system should add less than 300ms to the time the provider takes. A payment with no clear answer should be settled within 1 hour.",
            "Security: Full card numbers must be readable by as few parts of the system as possible and must never appear in logs."
        ],
        scaleEstimations: [
            "Assume 100,000 shops with 200 payments each per day: 100,000 * 200 = 20M payments per day.",
            "Average payment rate = 20M / 86,400 = ~230 per second. At a peak of 5 times the average = ~1,160 per second.",
            "Assume an average payment of $40: 20M * $40 = $800M moved per day.",
            "Assume 3% of payments are refunded: 20M * 0.03 = 600,000 refunds per day = ~7 per second.",
            "Assume 0.1% of payments get no clear answer from the provider: 20M * 0.001 = 20,000 payments per day.",
            "At 3KB per payment with its full history: 20M * 3KB = 60GB per day. For 7 years: 60GB * 365 * 7 = ~153TB."
        ]
    },
    {
        id: "digital-wallet",
        title: "Design a Digital Wallet",
        difficulty: "Medium",
        description: "Design a digital wallet that stores a money balance for each user and lets them pay other people and shops from it. Because the company holds the money, every balance must be right and easy to explain at any time.",
        functionalRequirements: [
            "A user can add money to the wallet from a bank account or card.",
            "A user can send money from the wallet to another user or to a shop, and it arrives at once.",
            "A user can move money from the wallet back to a bank account.",
            "A user can see the current balance and the full history of money in and out.",
            "The company can set daily limits, freeze a wallet when it suspects fraud, and reverse a payment made by mistake if the receiver still has the money."
        ],
        nonFunctionalRequirements: [
            "Correct balances: Moving money between wallets must never create or lose money, even if a server stops halfway through a transfer.",
            "No overspending: A balance must never go below zero, even when a user pays from two devices at the same time. A retry must never move money twice.",
            "Low latency: 95% of transfers between wallets should finish in under 500ms, and users must see their own new balance right away.",
            "Highly available: The wallet should be up 99.99% of the time, but it should refuse a transfer rather than risk a wrong balance.",
            "Easy to check: Any balance must be explainable from its history, and that history must be kept for 5 years."
        ],
        scaleEstimations: [
            "Assume 50 million wallets, with 10 million used per day and 3 money movements each: 10M * 3 = 30M movements per day.",
            "Average rate = 30M / 86,400 = ~350 per second. At a holiday peak of 10 times the average = ~3,500 per second.",
            "Assume 60% are transfers, 30% add money and 10% take money out: 18M, 9M and 3M per day.",
            "Assume each active user checks the balance 8 times a day: 10M * 8 = 80M checks per day = ~930 per second.",
            "Assume one very popular shop or charity can receive 1,000 transfers per second during a live event.",
            "At 1KB per movement: 30M * 1KB = 30GB per day. For 5 years: 30GB * 365 * 5 = ~55TB."
        ]
    },
    {
        id: "doordash",
        title: "Design a Food Delivery App like DoorDash",
        difficulty: "Hard",
        description: "Design a food delivery app like DoorDash that connects hungry customers, restaurants and couriers. Each order needs all three to work together within about 40 minutes, and most orders come in a few busy hours.",
        functionalRequirements: [
            "Customers can find open restaurants that deliver to their address and see each menu with prices and items that have run out.",
            "Customers can place and pay for an order. The restaurant accepts or rejects it, and marks it ready for pickup.",
            "Each order is offered to a suitable courier nearby, who can accept or decline. A declined or ignored offer goes to someone else.",
            "Customers can follow the order and the courier on a map, with an expected arrival time that is kept up to date.",
            "If the restaurant rejects the order or no courier can be found, the customer is told and gets a full refund."
        ],
        nonFunctionalRequirements: [
            "Correct orders: A paid order must never be lost or charged twice, and two couriers must never be sent for the same order.",
            "Fast matching: 95% of orders should have a courier within 1 minute of the time the system starts looking.",
            "Low latency: The restaurant list should load in under 500ms, and the courier's place on the map should be at most 10 seconds old.",
            "Highly available: Ordering should be up 99.99% of the time, and a problem in one city should not stop orders in others.",
            "Handles busy hours: The system must stay within these limits in the dinner rush, at more than 3 times the average order rate."
        ],
        scaleEstimations: [
            "Assume 5 million orders per day = ~58 per second on average. With 15% of them in the busiest hour: 5M * 0.15 = 750,000 orders per hour = ~208 per second.",
            "Assume 400,000 couriers are online in that hour and each can deliver 2.5 orders per hour: room for 1M orders per hour.",
            "Assume each online courier sends a location every 5 seconds: 400,000 / 5 = 80,000 updates per second.",
            "With 750,000 orders per hour and 40 minutes per order, about 750,000 * 40 / 60 = 500,000 orders are open at the same time.",
            "Assume 25 million customers per day each open 10 restaurant lists or menus: 250M views per day = ~2,900 per second. With 15% in the busiest hour = ~10,400 per second.",
            "Assume 500,000 restaurants with 100 menu items of 1KB each: 500,000 * 100 * 1KB = 50GB of menus, without photos."
        ]
    },
    {
        id: "bookmyshow",
        title: "Design a Ticket Booking System like BookMyShow",
        difficulty: "Hard",
        description: "Design a ticket booking system like BookMyShow for movies, concerts and sports. A normal day is easy, but when tickets for a famous artist go on sale, millions of people want the same seats in the same minute.",
        functionalRequirements: [
            "Users can browse movies and events by city and date.",
            "Users can open the seat plan of a show and see which seats are free, held or sold.",
            "Users can pick up to 6 seats, which are held for 8 minutes while they pay. Unpaid seats go back on sale after that.",
            "After payment, users get a ticket that can be checked once at the door.",
            "Organisers can add shows, set prices for each area, and cancel a show, which refunds every ticket."
        ],
        nonFunctionalRequirements: [
            "Correct seats: A seat must never be held by or sold to two people at the same time. A user gets all the seats they picked or none of them.",
            "Correct payments: If a payment arrives after the hold has ended, the user gets the seats if they are still free, or else a full refund.",
            "Handles rushes: One huge sale must not slow down or stop bookings for other shows.",
            "Fairness: In a big sale, people should be served in about the order they arrived, and bots should not take most of the seats.",
            "Low latency: On a normal day, the seat plan should load in under 300ms and be at most 5 seconds old. Booking should be up 99.99% of the time."
        ],
        scaleEstimations: [
            "Assume 10,000 screens with 5 shows per day and 200 seats each: 10,000 * 5 * 200 = 10M seats per day.",
            "Assume 30% are sold: 10M * 0.3 = 3M tickets per day. At 2.5 tickets per booking = 1.2M bookings per day = ~14 per second.",
            "Assume 10 million users per day each open 10 pages: 100M page views per day = ~1,160 per second.",
            "Assume a famous concert has 50,000 seats and 2 million people arrive in the first minute: 2M / 60 = ~33,000 arrivals per second, and 40 people for every seat.",
            "If all 2 million reload the page every 10 seconds: 2M / 10 = 200,000 requests per second for one event.",
            "At 2KB per booking: 1.2M * 2KB = 2.4GB per day, or ~876GB per year."
        ]
    }
];
