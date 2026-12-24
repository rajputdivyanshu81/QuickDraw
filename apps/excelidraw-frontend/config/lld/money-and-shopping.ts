import type { LldProblem } from "./types";

export const MONEY_AND_SHOPPING: LldProblem[] = [
    {
        id: "digital-wallet-service",
        title: "Design a Digital Wallet Service",
        difficulty: "Medium",
        description: "People want to keep some money in an app on their phone, so they can pay a friend or a shop in seconds and always see where it went.",
        requirements: [
            "Each person has one wallet and can see how much is in it.",
            "A person can add money from their bank account and move money back to it.",
            "A person can send money to someone else's wallet. It arrives at once, or nothing changes for either of them.",
            "A payment is refused, with a reason, when there is not enough money for it.",
            "A person can look back at what came in and went out, newest first, and pick a range of dates.",
        ],
        constraints: [
            "Amounts are in one currency with two decimal places, and no money may appear or go missing.",
            "Many payments can use the same wallet at the same moment.",
            "Banks are outside companies that can be slow or fail. Everything else runs in one program and can be kept in memory. Leave out sign-in and screens.",
        ],
    },
    {
        id: "online-auction",
        title: "Design an Online Auction System",
        difficulty: "Medium",
        description: "People want to sell things they no longer need to whoever will pay the most, by letting buyers bid against each other until a set time.",
        requirements: [
            "A seller can list something with a title, a category, a starting price and an end time.",
            "Buyers can search what is on sale now by title or category.",
            "Buyers can place bids. A bid that is too low or too late is refused, and the buyer is told why.",
            "Anyone can see the highest bid so far and the bids before it.",
            "Buyers are told when someone bids more than them. When time is up, the highest bidder wins, and the winner and the seller are told.",
        ],
        constraints: [
            "Many people can bid on the same thing at the same moment, most of all in the last few seconds.",
            "Everything runs in one program and can be kept in memory. Sending a message can be a simple call.",
            "Leave out sign-in, screens, payment and delivery.",
        ],
    },
    {
        id: "online-shopping",
        title: "Design an Online Shopping System like Amazon",
        difficulty: "Hard",
        description: "An online shop sells everything from books to blenders, and needs software that takes a customer from finding a product to having it on its way.",
        requirements: [
            "Customers can search for products by name or category, and see the price and whether each one is in stock.",
            "Customers can put products in a cart, change the quantities and come back to it later.",
            "Customers can check out: they give an address and pay for the whole cart as one order.",
            "Customers can see their past orders and how far each one has got, and can cancel an order until it is sent.",
            "Shop staff can add products, change prices and stock, and mark orders as sent or delivered.",
        ],
        constraints: [
            "Many customers may go for the last few of a product at the same moment. The shop must never sell more than it has.",
            "Payment is handled by an outside company, which can be slow or fail.",
            "Everything runs in one program and can be kept in memory. Leave out sign-in, screens, reviews and delivery routes.",
        ],
    },
    {
        id: "stock-brokerage",
        title: "Design an Online Stock Brokerage System",
        difficulty: "Hard",
        description: "A small broker wants an app where ordinary people can buy and sell shares, while the broker passes their orders on to the stock exchange.",
        requirements: [
            "Customers can add cash to their account and take out cash that is not in use.",
            "Customers can look up a company and see the latest price of its shares.",
            "Customers can order a number of shares to buy or sell, either at the best price available now or only at a price they name or better.",
            "Customers can see how far each order has got, and can cancel one that is not finished.",
            "Customers can see their cash, the shares they own and what those are worth now.",
        ],
        constraints: [
            "The exchange is an outside company that finds a buyer or seller for each order. It answers later, and an order can be completed in several parts.",
            "Nobody may spend cash or sell shares they do not have, even with several orders active at the same moment.",
            "Everything else runs in one program and can be kept in memory. Leave out sign-in, screens, fees, tax and real bank transfers.",
        ],
    },
    {
        id: "food-delivery",
        title: "Design an Online Food Delivery Service like Swiggy",
        difficulty: "Hard",
        description: "Hungry people want dinner from a nearby restaurant without going out, so one app has to connect them with the kitchens and with the riders who carry the food.",
        requirements: [
            "Customers can find open restaurants near their address and see each menu with its prices.",
            "Customers can order one or more dishes from one restaurant, and pay when they place the order.",
            "The restaurant accepts or rejects each order, and says when the food is ready.",
            "A free rider near the restaurant is offered each accepted order, and can take it or decline. The rider then collects the food and delivers it.",
            "Customers can follow their order, and can cancel it until the restaurant accepts.",
        ],
        constraints: [
            "Many customers, restaurants and riders use the app at the same moment. A rider carries one order at a time, and an order never goes to two riders.",
            "Payment is handled by an outside company, which can be slow or fail.",
            "Everything runs in one program and can be kept in memory. Riders' phones report where they are. Leave out sign-in, maps, ratings and paying restaurants or riders.",
        ],
    },
];
