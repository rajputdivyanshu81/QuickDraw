/** SERVER ONLY. Interviewer material: see ../lld-answers.ts before using any of it. */
import { alternatives, type LldAnswer } from './types.js';

export const MONEY_AND_SHOPPING = {
    'digital-wallet-service': {
        alternativeDesigns: alternatives(
            'For example, a balance can be stored and updated with each entry, or added up from the entries each time. Top-ups, withdrawals and transfers can be three classes or one class with a type. Some designs also keep a special wallet that stands for the bank, so that every movement has two sides.',
        ),
        clarifications: [
            {
                question: 'Can a balance go below zero, and which amounts are allowed?',
                answer: 'Never below zero. The smallest amount is 0.01. Refuse zero, negative amounts and sending money to yourself.',
            },
            {
                question: 'When does money added from a bank account reach the wallet?',
                answer: 'Only when the bank confirms it. Until then it is pending and cannot be spent.',
            },
            {
                question: 'What happens to the money while a move back to the bank is waiting?',
                answer: 'It leaves the balance at once, so it cannot be spent again. It comes back only if the bank says the move failed. No answer yet means pending, not failed.',
            },
            {
                question: 'What if the phone loses its connection and sends the same payment again?',
                answer: 'It must be paid once. The phone gives each payment its own id, and a repeat gets the result of the first one.',
            },
            {
                question: 'Can a payment to another person be undone?',
                answer: 'Not for now. The other person can send the money back as a new payment.',
            },
        ],
        entities: [
            { name: 'PaymentService', responsibility: 'Entry point for top-up, withdrawal and transfer. Runs the steps in order and recognises a repeated request.' },
            { name: 'User', responsibility: 'A person who owns one wallet and has a linked bank account.' },
            { name: 'Wallet', responsibility: 'Holds the balance and refuses any change that would take it below zero.' },
            { name: 'Money', responsibility: 'An amount kept as a whole number of cents, so nothing is lost to rounding.' },
            { name: 'Transaction', responsibility: 'One request to move money: request id, type, amount, time, and whether it is pending, completed or failed.' },
            { name: 'LedgerEntry', responsibility: 'One line in a wallet\'s history: an amount in or out, the time and the balance after it. Never changed or deleted.' },
            { name: 'WalletStatement', responsibility: 'Reads one wallet\'s entries for a range of dates, newest first.' },
            { name: 'BankGateway', responsibility: 'Interface to the bank: take money from an account, pay money in, and ask what happened to an earlier request.' },
        ],
        relationships: [
            { from: 'Wallet', to: 'User', kind: 'association', note: 'Exactly one owner, and each person has one wallet.' },
            { from: 'Wallet', to: 'LedgerEntry', kind: 'composition', note: 'Zero or more entries. Added together, they equal the balance.' },
            { from: 'Wallet', to: 'Money', kind: 'composition', note: 'Exactly one balance.' },
            { from: 'Transaction', to: 'LedgerEntry', kind: 'association', note: 'Two for a transfer, one out and one in. One for a completed top-up. One for a withdrawal, and a second if the money comes back. None for a top-up that is pending or failed.' },
            { from: 'PaymentService', to: 'Transaction', kind: 'aggregation', note: 'Many transactions, found by person and request id.' },
            { from: 'PaymentService', to: 'Wallet', kind: 'aggregation', note: 'Many wallets. A transfer uses two of them.' },
            { from: 'PaymentService', to: 'BankGateway', kind: 'association', note: 'Passed in, so tests can use a fake bank.' },
            { from: 'WalletStatement', to: 'LedgerEntry', kind: 'dependency', note: 'Reads many entries and changes none.' },
        ],
        followUps: [
            {
                prompt: 'By law, a person may send at most 500 a day, or 5,000 once their identity has been checked. What changes?',
                lookFor: 'A limit rule outside Wallet, given the person and what they have sent today. The check must be in the same protected step as taking the money, or two payments can each fit alone and break the limit together. Strong candidates ask when a day starts and whether moves back to the bank count.',
            },
            {
                prompt: 'Asha sends money to Ben at the same moment as Ben sends money to Asha. Walk me through what happens in your code.',
                lookFor: 'Each transfer needs both wallets. Locking the sender first and then the receiver can leave both waiting forever, so wallets are always locked in a fixed order, such as by id. The balance check, both changes and both entries happen inside. One lock for all wallets is also correct, but the candidate should say what it costs.',
            },
            {
                prompt: 'People now want to pay their rent automatically on the first of every month. How would you add that?',
                lookFor: 'A standing instruction that creates normal transfers through the same path. The request id comes from the instruction and the due date, so running the job twice cannot pay twice. Decides what happens when there is not enough money: skip, try again or tell the person.',
            },
            {
                prompt: 'The app is opening in other countries. A person with euros wants to pay someone who keeps dollars. What has to change?',
                lookFor: 'Money gains a currency, and amounts in different currencies can never be added. The transaction saves the rate and both amounts, so history never changes later. There is one clear rounding rule. Taking and giving money no longer add up to zero in one currency, so totals are checked for each currency.',
            },
        ],
        patterns: [
            { name: 'Adapter', why: 'Each bank has its own way of working. A small interface keeps that away from the wallet code and lets tests use a fake bank.' },
            { name: 'State', why: 'A transaction moves from pending to completed or failed, and never back. A full State pattern is overkill here. An enum with one checked method is enough.' },
            { name: 'Facade', why: 'PaymentService gives the app a few simple calls and hides locking, entries and the bank.' },
        ],
        commonMistakes: [
            'Checking the balance and then taking the money as two steps, so two payments can spend the same money.',
            'Taking money from the sender and then failing before the receiver gets it, with nothing to undo or finish the transfer.',
            'Keeping money as a floating-point number.',
            'Giving the money back when the bank is only slow. If the bank then pays, the person has it twice.',
            'Changing a balance without writing an entry, so the history cannot explain it.',
            'Holding a wallet lock while waiting for the bank, which blocks every other payment for that person.',
        ],
        rubric: {
            requirements: {
                weak: 'Treats adding and removing money as one simple step. Never asks what happens when the bank fails or a request is sent twice.',
                strong: 'Asks when money can be spent, what a slow bank means and how repeats are handled. States that no money may appear or vanish and designs for it.',
            },
            classDesign: {
                weak: 'A balance field that any code can set, with no record of what changed it.',
                strong: 'A wallet protects its balance, a transaction records the request, and entries record what really happened.',
            },
            relationships: {
                weak: 'A transfer points to one wallet only, or history belongs to nobody.',
                strong: 'A wallet owns its entries. A transfer links two entries in two wallets, and the counts are correct for bank movements too.',
            },
            solidPatterns: {
                weak: 'A named bank is called directly from Wallet, or patterns are added with no reason.',
                strong: 'The bank is behind a small interface, and moving money is kept apart from reading history. Says where a simple enum is enough.',
            },
            codeQuality: {
                weak: 'Works for one payment at a time. Negative amounts are accepted, or money is lost when a step fails.',
                strong: 'Both sides of a transfer change in one protected step. Uses whole cents, checks amounts, and handles repeats, bank failure and no answer.',
            },
            extensibility: {
                weak: 'Daily limits are copied into every method, and a second currency would mean starting again.',
                strong: 'Adds limits as one rule in one place. For currencies, names what must be saved and which sums stop being valid.',
            },
            communication: {
                weak: 'Says "it is atomic" without saying what is protected or how.',
                strong: 'Follows one payment through the balances and entries with real numbers, then shows the same for a failed withdrawal.',
            },
        },
    },

    'online-auction': {
        alternativeDesigns: alternatives(
            'For example, the item\'s details can simply be fields of the auction. The highest bid can be stored or read as the last bid in the list. Bids for one auction can be protected by a lock or handled one by one from a queue.',
        ),
        clarifications: [
            {
                question: 'How much higher must a new bid be?',
                answer: 'The first bid must be at least the starting price. After that, a bid must beat the highest one by at least a step that the seller sets. An equal bid is refused.',
            },
            {
                question: 'What decides whether a bid is too late?',
                answer: 'Our own clock at the moment the bid is checked, not the buyer\'s phone. A bid at exactly the end time is too late.',
            },
            {
                question: 'Who is allowed to bid?',
                answer: 'Anyone except the seller. The highest bidder may raise their own bid.',
            },
            {
                question: 'What happens when nobody bids?',
                answer: 'The auction ends unsold and the seller is told. They can list the item again.',
            },
            {
                question: 'Can a bid be taken back, or a listing be cancelled?',
                answer: 'A bid is final. A seller can cancel only while there are no bids.',
            },
            {
                question: 'Does the end time move when someone bids at the last second?',
                answer: 'No. The end time is fixed for now.',
            },
        ],
        entities: [
            { name: 'AuctionService', responsibility: 'Entry point for listing, bidding and cancelling. Ends auctions that are due and sends messages after each change.' },
            { name: 'AuctionCatalogue', responsibility: 'Keeps all auctions and finds the open ones by title or category.' },
            { name: 'Auction', responsibility: 'Starting price, step, end time, bids and status: open, sold, unsold or cancelled. Decides if a bid is good enough and who won.' },
            { name: 'Item', responsibility: 'The thing for sale: title, description and category.' },
            { name: 'Bid', responsibility: 'Who offered how much, and when. Never changed.' },
            { name: 'User', responsibility: 'A person who can sell in one auction and bid in another.' },
            { name: 'Notifier', responsibility: 'Interface that tells a person they were outbid, won or sold something.' },
            { name: 'Clock', responsibility: 'Interface that gives the current time, so tests can set it.' },
        ],
        relationships: [
            { from: 'AuctionCatalogue', to: 'Auction', kind: 'aggregation', note: 'One catalogue lists many auctions.' },
            { from: 'Auction', to: 'Item', kind: 'association', note: 'Exactly one item. An unsold item can be in a later auction, but only one can be open at a time.' },
            { from: 'Auction', to: 'Bid', kind: 'composition', note: 'Zero or more bids, each higher than the one before.' },
            { from: 'Auction', to: 'User', kind: 'association', note: 'Exactly one seller.' },
            { from: 'Bid', to: 'User', kind: 'association', note: 'Exactly one bidder, who is not the seller.' },
            { from: 'Auction', to: 'Clock', kind: 'association', note: 'One clock, passed in. The time is read in the same protected step that accepts a bid.' },
            { from: 'AuctionService', to: 'AuctionCatalogue', kind: 'association', note: 'One catalogue, used to find the auction for each request.' },
            { from: 'AuctionService', to: 'Notifier', kind: 'association', note: 'Passed in, so the way people are told can be replaced.' },
        ],
        followUps: [
            {
                prompt: 'The highest bid is 100 and the step is 5. Two people bid 105 at the same moment, just before the end. What happens in your code?',
                lookFor: 'Reading the time, comparing with the highest bid and saving the new one are one protected step for that auction. One bid is accepted, and the other is refused because it now needs 110. Ending the auction uses the same protection, so no bid is accepted after a winner is chosen. A lock for each auction is enough, and messages are sent after it is released.',
            },
            {
                prompt: 'Buyers do not want to sit and watch. They want to give a secret maximum and let the system bid for them. How would you add that?',
                lookFor: 'Each auction keeps the maximums and works out the result in one go. The highest maximum leads, and an earlier one wins a tie. The price is the lower of the leader\'s maximum and the second highest maximum plus the step. With one bidder it is the starting price. The price never goes down, and maximums stay secret. Watch for a loop of tiny bids, or for doing this outside the protected step.',
            },
            {
                prompt: 'Some people wait until the last second to bid. If a bid arrives in the final two minutes, the auction should now stay open for two minutes after that bid. What changes?',
                lookFor: 'The end time can now change, and it changes in the same step that accepts the bid. Whatever ends auctions must look at the end time again before it ends one. Strong candidates ask whether there is a latest possible end.',
            },
            {
                prompt: 'We also want sales where the price starts high and drops every hour until someone says yes. Does your design allow it?',
                lookFor: 'The rules for price and for ending now vary, so they move behind an interface or into two kinds of auction. The price is worked out from the time, not changed by a timer. The first person to accept wins and the sale ends in that same step. Listing, search and messages are reused.',
            },
        ],
        patterns: [
            { name: 'Observer', why: 'Several people care when a bid is accepted or an auction ends. With one Notifier, a plain call after the change is enough. Observer pays off when more parts of the system want to know.' },
            { name: 'State', why: 'An auction goes from open to sold, unsold or cancelled and never back. An enum with checks is enough for four states.' },
            { name: 'Strategy', why: 'Not needed while there is one way to bid. It becomes useful when auctions with other price rules are added.' },
        ],
        commonMistakes: [
            'Reading the highest bid, comparing and saving as separate steps, so a lower bid can replace a higher one.',
            'Trusting only a timer to end auctions. If it runs late, the auction still shows in search and takes bids after the end time.',
            'Ending an auction twice, so the winner is told twice or two winners are chosen.',
            'Sending messages while the auction is locked, so one slow message holds up every bidder.',
            'Making Buyer and Seller separate subclasses, so one person cannot do both.',
            'Forgetting the first bid, which must match the starting price and not the price plus the step.',
        ],
        rubric: {
            requirements: {
                weak: 'Assumes any higher number is a good bid. Never asks about the step, the exact end or an auction with no bids.',
                strong: 'Settles the rule for the first bid, the step, equal bids and the end time early. Points out that the last seconds are the hard part.',
            },
            classDesign: {
                weak: 'Bidding rules sit in a service that changes auction fields directly, or the winner is a flag on Bid that other code sets.',
                strong: 'The auction checks and keeps its own bids. Search, messages and time are separate jobs.',
            },
            relationships: {
                weak: 'A bid is linked to an item with no auction, or the seller and the bidders are mixed up.',
                strong: 'An auction owns its bids and has one seller and one item. Each bid has one bidder, and the counts are correct.',
            },
            solidPatterns: {
                weak: 'Adds a State class for every status, or sends email directly from Auction.',
                strong: 'Hides messages and time behind small interfaces and can say why. Adds nothing that this brief does not need.',
            },
            codeQuality: {
                weak: 'Two bids can both become the highest, or a bid is accepted after the auction has ended.',
                strong: 'Checks time and amount and saves the bid in one protected step. Ending happens exactly once, and each refusal gives a clear reason.',
            },
            extensibility: {
                weak: 'Secret maximums need a second set of bidding code, or fake users that bid in a loop.',
                strong: 'Works out the new leader and price in one place. Can point to the exact lines where a fixed end time was assumed.',
            },
            communication: {
                weak: 'Says "the highest bid wins" and skips what happens near the end.',
                strong: 'Draws a short timeline of bids and the end time with real numbers, and says who wins at each point.',
            },
        },
    },

    'online-shopping': {
        alternativeDesigns: alternatives(
            'For example, stock counts can be kept in each product\'s own stock record instead of one Inventory. A Customer class is fine, but a customer id on the cart and order is enough. Stock can be reduced at payment instead of when the order is sent, if cancelling then adds it back exactly once.',
        ),
        clarifications: [
            {
                question: 'Does putting a product in the cart keep it for the customer?',
                answer: 'No. Stock is kept only when they check out, for fifteen minutes while they pay. Once they have paid, it stays kept until the order is sent.',
            },
            {
                question: 'What if a price changes while a product is in the cart?',
                answer: 'The cart always shows the price now. The price is fixed on the order at checkout, and later changes do not affect it.',
            },
            {
                question: 'What if one of the products has run out at checkout?',
                answer: 'Refuse the whole checkout and say which product is short. No part orders for now.',
            },
            {
                question: 'What if payment fails, or succeeds after the fifteen minutes?',
                answer: 'If it fails, the order is cancelled, the stock is free again and the cart is kept for a new checkout. If it succeeds too late, or after the customer has cancelled, the order stays closed and the payment is refunded.',
            },
            {
                question: 'What are the rules for cancelling?',
                answer: 'The customer can cancel the whole order until it is sent, for a full refund. Returns after delivery are not needed for now.',
            },
            {
                question: 'Are there other sellers or more than one warehouse?',
                answer: 'No. One seller and one warehouse, so each product has one stock count.',
            },
        ],
        entities: [
            { name: 'ProductCatalogue', responsibility: 'Adds products and finds them by name or category.' },
            { name: 'Product', responsibility: 'Name, description, category and the price now.' },
            { name: 'Inventory', responsibility: 'For each product, how many are in the building and how many of those are reserved. The difference can still be sold. Reserves everything asked for or nothing, and never lets staff set a count below what is reserved.' },
            { name: 'Cart', responsibility: 'One customer\'s chosen products and quantities. It fixes no price and keeps no stock.' },
            { name: 'Order', responsibility: 'Customer, address, lines and status: waiting for payment, paid, sent, delivered, cancelled or expired. Allows only valid moves.' },
            { name: 'OrderLine', responsibility: 'One product, the quantity and the price at checkout.' },
            { name: 'OrderService', responsibility: 'Runs checkout, payment results, cancelling, sending and delivery in the right order, and lists a customer\'s orders.' },
            { name: 'PaymentGateway', responsibility: 'Interface to the outside payment company: charge and refund.' },
        ],
        relationships: [
            { from: 'ProductCatalogue', to: 'Product', kind: 'aggregation', note: 'One catalogue lists many products.' },
            { from: 'Inventory', to: 'Product', kind: 'association', note: 'One pair of counts for each product.' },
            { from: 'Cart', to: 'Product', kind: 'association', note: 'Zero or more products, each with a quantity of at least one.' },
            { from: 'Order', to: 'OrderLine', kind: 'composition', note: 'One or more lines, which mean nothing without the order.' },
            { from: 'OrderLine', to: 'Product', kind: 'association', note: 'Exactly one product. The name and price are copied, so old orders never change.' },
            { from: 'OrderService', to: 'Order', kind: 'aggregation', note: 'Many orders, found by customer. Each is created from one cart.' },
            { from: 'OrderService', to: 'Inventory', kind: 'association', note: 'One inventory: reserve at checkout, release if the order ends early, reduce when it is sent.' },
            { from: 'OrderService', to: 'PaymentGateway', kind: 'association', note: 'Passed in, so tests can use a fake one.' },
        ],
        followUps: [
            {
                prompt: 'The shop wants offers: 10% off all books, buy two and get one free, and codes that each customer can use once. What changes?',
                lookFor: 'Price rules move behind their own interface and are applied in a clear order. Each line saves what was really paid, with leftover cents handled, so a refund is correct. Using up a one-time code is part of the protected checkout step, and the code is given back if payment fails.',
            },
            {
                prompt: 'One blender is left. Two customers check out at the same moment, and one of them presses the button twice. What happens?',
                lookFor: 'Checking and reserving stock is one step, so one customer gets the blender and the other is refused with nothing reserved. The second press carries the same checkout id and returns the first order, so there is one order and one charge. With several products in a cart, one lock for all stock, or locks in a fixed order, avoids a deadlock. No lock is held while paying.',
            },
            {
                prompt: 'The shop opens a second warehouse. An order may now leave in two parcels from two places. What has to change?',
                lookFor: 'Stock is counted for each product in each warehouse, and a new parcel or shipment class holds some of the lines. The order\'s progress comes from its parcels. Reserving is still all or nothing across both places. Asks whether an order can be cancelled when one parcel has left. Choosing a warehouse is a separate rule.',
            },
            {
                prompt: 'Customers can now send back some of the products within 30 days of delivery. How would you add that?',
                lookFor: 'A return is a new record that refers to order lines and quantities. The old order is not edited. The amount returned can never be more than was bought, counting earlier returns. The refund uses the price on the line. Stock goes up only when the product is back and in good condition.',
            },
        ],
        patterns: [
            { name: 'State', why: 'An order has several stages and only some moves are allowed, such as never cancelling after it is sent. An enum with a table of allowed moves also works.' },
            { name: 'Adapter', why: 'Keeps the payment company\'s details out of checkout, so it can be replaced or faked in tests.' },
            { name: 'Strategy', why: 'Useful once there are offers, because price rules change far more often than checkout. With one plain price it is overkill.' },
        ],
        commonMistakes: [
            'Reading a price from Product to show an old order, so past orders change when the price does.',
            'Checking stock and then reducing it as two steps, so the last one is sold twice.',
            'Reserving the first products in a cart and leaving them reserved when a later one has run out.',
            'Reserving stock when something goes in the cart, so forgotten carts make the shop look empty.',
            'Changing stock at the wrong time, for example reducing it at payment and again when the order is sent.',
            'Sending an order while it is being cancelled, because each only checks the status and then changes it later.',
        ],
        rubric: {
            requirements: {
                weak: 'Spends most of the time on search and product pages. Never asks when stock is kept or when a price is fixed.',
                strong: 'Goes to checkout early. Asks about stock, price changes, failed and late payment, and cancelling, then says what is left out.',
            },
            classDesign: {
                weak: 'Cart and Order are the same class with a flag, or a stock number on Product is changed from many places.',
                strong: 'A cart is a changing wish, and an order is a fixed record. Stock has one owner that protects its counts.',
            },
            relationships: {
                weak: 'An order points at a cart or straight at products, with no quantity or saved price.',
                strong: 'An order owns its lines, and each line refers to one product and keeps its own price. Counts are correct.',
            },
            solidPatterns: {
                weak: 'Checkout calls a named payment company, or product types such as Book and Blender become empty subclasses.',
                strong: 'Payment is behind a small interface, and stock, orders and search change for different reasons. Can say why each pattern is there.',
            },
            codeQuality: {
                weak: 'Only the happy path works. A failed payment leaves stock reserved, or two clicks make two orders.',
                strong: 'Reserves all lines in one protected step, pays outside it, and releases exactly once on failure, expiry or cancelling. Repeats are safe.',
            },
            extensibility: {
                weak: 'Offers become "if" checks inside Order, Cart and checkout. A second warehouse breaks the stock code without the candidate noticing.',
                strong: 'Adds offers as price rules and saves the result on the line. Names one stock count per product as the assumption that breaks.',
            },
            communication: {
                weak: 'Lists classes one by one without showing how a purchase happens.',
                strong: 'Follows one blender from the cart to the door, giving both stock counts after each step, and then shows a failed payment.',
            },
        },
    },

    'stock-brokerage': {
        alternativeDesigns: alternatives(
            'For example, buying and selling can be two classes or one class with a side field. Held cash can be one number on the account, or worked out from the open orders. An order can work out how much is filled from its fills, or store it.',
        ),
        clarifications: [
            {
                question: 'We do not know the final price of an order at the best price. How do we stop a customer from spending too much?',
                answer: 'Send a buy order with a cap of 2% above the latest price, and keep enough cash for that cap. Anything the exchange cannot fill at once within the cap is cancelled. A sell order at the best price needs no cap, and any part not filled at once is cancelled too.',
            },
            {
                question: 'Can customers borrow money, sell shares they do not own, or trade part of a share?',
                answer: 'No to all three. Whole shares only, paid for with cash in the account.',
            },
            {
                question: 'When does the customer get the shares or cash from a trade?',
                answer: 'As soon as the exchange reports that part of the order. Ignore the days this takes in real life.',
            },
            {
                question: 'Does cancelling work at once?',
                answer: 'No. We ask the exchange. Parts filled before it confirms still count, and only the rest is cancelled.',
            },
            {
                question: 'How long does an order with a named price stay open?',
                answer: 'Until the end of the trading day. The exchange then tells us it has expired, and the rest is treated like a cancelled order.',
            },
            {
                question: 'Can we trust the reports from the exchange?',
                answer: 'They are correct, and those for one order arrive in the right order. After a lost connection the same report may come twice, with the same id.',
            },
        ],
        entities: [
            { name: 'OrderService', responsibility: 'Places and cancels orders, and applies each exchange report to the order and the account once.' },
            { name: 'Account', responsibility: 'One customer\'s cash, how much of it is held for buy orders, and their holdings. Never lets free cash go below zero.' },
            { name: 'Holding', responsibility: 'How many shares of one company the customer owns, and how many are held for sell orders.' },
            { name: 'Stock', responsibility: 'A company whose shares are traded: symbol and name. It is shared by all customers.' },
            { name: 'Order', responsibility: 'Buy or sell, quantity, price limit or cap, how much is filled, and its status. Knows what is still held for it.' },
            { name: 'Fill', responsibility: 'One completed part of an order: report id, quantity and price.' },
            { name: 'MarketData', responsibility: 'Interface that finds a stock and gives its latest price.' },
            { name: 'ExchangeGateway', responsibility: 'Interface to the exchange: send an order, ask to cancel it, and receive reports.' },
        ],
        relationships: [
            { from: 'Account', to: 'Holding', kind: 'composition', note: 'Zero or more, at most one for each stock.' },
            { from: 'Holding', to: 'Stock', kind: 'association', note: 'Exactly one stock, which many customers can hold.' },
            { from: 'Order', to: 'Account', kind: 'association', note: 'Exactly one account. An account has many orders over time.' },
            { from: 'Order', to: 'Stock', kind: 'association', note: 'Exactly one stock.' },
            { from: 'Order', to: 'Fill', kind: 'composition', note: 'Zero or more. Their quantities never add up to more than the order.' },
            { from: 'OrderService', to: 'Order', kind: 'aggregation', note: 'Many orders, found by customer or by the exchange\'s id.' },
            { from: 'OrderService', to: 'ExchangeGateway', kind: 'association', note: 'Passed in, so tests can use a fake exchange.' },
            { from: 'OrderService', to: 'MarketData', kind: 'association', note: 'Passed in. Sets the cap for a buy order. The same prices are used to value an account.' },
        ],
        followUps: [
            {
                prompt: 'A customer has 1,000 in free cash. They place two buy orders for 800 each, from a phone and a laptop, at the same moment. What happens?',
                lookFor: 'Checking free cash and holding 800 is one protected step for that account, so one order is accepted and the other is refused. The order is sent to the exchange after the lock is released. If the exchange clearly refuses it, the hold is released. If there is no answer, the hold stays until the result is known. Reports and withdrawals use the same protection.',
            },
            {
                prompt: 'The broker will now charge a fee for each order: 0.1% of its value, but at least 1.00. What changes?',
                lookFor: 'A separate fee rule. For a buy order, the hold must include the highest possible fee. An order filled in parts pays the minimum once, so the fee is worked out on the total so far, less what was already charged. An order with no fills pays nothing. Asks what happens when a small sale is worth less than the fee.',
            },
            {
                prompt: 'Customers want to say "sell my shares if the price falls to 90". How would you add that?',
                lookFor: 'A new waiting stage before an order is sent, and something that compares new prices with the waiting orders. It must trigger only once, even if several prices arrive together. The shares are held from the start, or the candidate explains what happens if they are gone by then. Once triggered it is a normal sell order, and the final price can be below 90.',
            },
            {
                prompt: 'Customers want to see the average price they paid for their shares, and the profit on each sale. Where does that go?',
                lookFor: 'Holding also keeps the total cost, updated with every fill. Buying adds quantity times price. Selling removes the same fraction of the cost as of the shares, so the average does not change. Storing only a rounded average slowly loses cents. Selling every share leaves a cost of exactly zero.',
            },
        ],
        patterns: [
            { name: 'State', why: 'An order can be sent, open, partly filled, waiting to be cancelled, filled, cancelled, expired or rejected. The allowed moves must be in one place. An enum with a table of moves is enough.' },
            { name: 'Adapter', why: 'The exchange has its own messages and ids. A small interface keeps them out of the account and order code.' },
            { name: 'Strategy', why: 'Overkill for the two kinds of order in the brief, which differ only in how the price limit is chosen. It helps when fee rules are added.' },
            { name: 'Observer', why: 'Not needed to show the latest price. It becomes useful when waiting orders must react to each new price.' },
        ],
        commonMistakes: [
            'Taking the full cost when a buy order is placed and never returning the difference when it fills at a lower price.',
            'Checking cash only when the order is placed, without holding it, so several open orders can spend the same money.',
            'Marking an order as cancelled when the customer asks, and then losing a fill that was already on its way.',
            'Assuming that an order is filled all at once and at one price.',
            'Applying the same exchange report twice, so the customer gets double the shares.',
            'Designing how the exchange matches buyers and sellers, which is the job of the outside company.',
        ],
        rubric: {
            requirements: {
                weak: 'Starts to build an exchange that matches orders. Never asks about parts of orders or cash that is already in use.',
                strong: 'Sets the line between broker and exchange first. Asks about parts of orders, cancelling, unknown prices and selling shares that are not owned.',
            },
            classDesign: {
                weak: 'One balance field with no idea of held cash, or Order changes the account\'s numbers directly.',
                strong: 'The account protects cash and holdings, and an order tracks its own progress. The outside exchange is kept separate.',
            },
            relationships: {
                weak: 'An account owns Stock objects, or an order has room for only one trade.',
                strong: 'A holding joins an account and a stock. An order has zero or more fills, and the counts are correct.',
            },
            solidPatterns: {
                weak: 'Exchange messages are read inside Account, or each type of order is a subclass that repeats the others.',
                strong: 'The exchange and prices are small interfaces. Types of order share one flow, and each pattern has a clear reason.',
            },
            codeQuality: {
                weak: 'Only a full fill at the named price works. Cash stays held after a cancelled order.',
                strong: 'Gets this right: a buy of 10 at 50 holds 500. A fill of 4 at 48 costs 192 and frees 8. Cancelling the rest frees 300. Repeated reports change nothing.',
            },
            extensibility: {
                weak: 'Fees are taken at the end and can push cash below zero. Orders that wait for a price need a copy of the order code.',
                strong: 'Includes the fee in the hold from the start. Adds one waiting stage before sending and reuses the rest.',
            },
            communication: {
                weak: 'Uses market words without explaining them, or cannot say where the customer\'s cash is at each stage.',
                strong: 'Follows one order through two fills and a cancel, giving total and held cash after each step.',
            },
        },
    },

    'food-delivery': {
        alternativeDesigns: alternatives(
            'For example, each dish in an order can be its own OrderLine class. An offer to a rider can be its own class with a deadline. The delivery can be split from the order, with its own status, as long as the two cannot disagree.',
        ),
        clarifications: [
            {
                question: 'What does near mean?',
                answer: 'Within 5 km in a straight line, both from the customer to the restaurant and from the restaurant to the rider.',
            },
            {
                question: 'What if a restaurant rejects an order or never answers?',
                answer: 'No answer in ten minutes counts as rejecting it. Either way the order ends and the customer gets a full refund.',
            },
            {
                question: 'How are riders asked?',
                answer: 'Start when the restaurant accepts. Ask the nearest free rider, one at a time. If they decline or do not answer in 30 seconds, ask the next one.',
            },
            {
                question: 'What if no rider takes the order?',
                answer: 'Keep looking, because riders become free all the time. If nobody has taken it 30 minutes after the restaurant accepted, cancel the order and refund it in full.',
            },
            {
                question: 'What if a price changes or a dish runs out?',
                answer: 'Prices are fixed and dishes are checked when the order is placed. If a dish runs out after that, the restaurant rejects the whole order.',
            },
            {
                question: 'What does the restaurant see while the customer is paying?',
                answer: 'Nothing. It sees the order only after payment succeeds. If the payment fails, the order ends.',
            },
        ],
        entities: [
            { name: 'RestaurantDirectory', responsibility: 'Finds restaurants that are open and near an address.' },
            { name: 'Restaurant', responsibility: 'Name, location, opening hours and menu. Knows if it is open.' },
            { name: 'MenuItem', responsibility: 'One dish: name, price now, and whether it can be ordered.' },
            { name: 'Order', responsibility: 'Customer, address, dishes with quantities and copied prices, status and rider. Allows only valid moves: waiting for payment, placed, accepted, ready, collected, delivered, or an early end.' },
            { name: 'OrderService', responsibility: 'Runs placing, payment results, cancelling, and updates from the restaurant and the rider in the right order. Starts refunds and the search for a rider, and frees the rider when the order ends.' },
            { name: 'Rider', responsibility: 'Last known place, and whether they are off duty, free, being asked, or busy with one order.' },
            { name: 'RiderDispatcher', responsibility: 'Offers an accepted order to one rider at a time, handles declines and time limits, and remembers who has been asked.' },
            { name: 'PaymentGateway', responsibility: 'Interface to the outside payment company: charge and refund.' },
        ],
        relationships: [
            { from: 'RestaurantDirectory', to: 'Restaurant', kind: 'aggregation', note: 'One directory lists many restaurants.' },
            { from: 'Restaurant', to: 'MenuItem', kind: 'composition', note: 'One or more dishes, which belong to this restaurant only.' },
            { from: 'Order', to: 'Restaurant', kind: 'association', note: 'Exactly one restaurant.' },
            { from: 'Order', to: 'MenuItem', kind: 'association', note: 'One or more dishes from that restaurant, each with a quantity and its price at that time.' },
            { from: 'Order', to: 'Rider', kind: 'association', note: 'None until a rider accepts, then exactly one. A rider has at most one active order.' },
            { from: 'OrderService', to: 'RiderDispatcher', kind: 'association', note: 'One dispatcher, asked for a rider once the restaurant accepts.' },
            { from: 'RiderDispatcher', to: 'Rider', kind: 'aggregation', note: 'One dispatcher knows many riders.' },
            { from: 'OrderService', to: 'PaymentGateway', kind: 'association', note: 'Passed in, so tests can use a fake one.' },
        ],
        followUps: [
            {
                prompt: 'A customer presses cancel at the same moment as the restaurant presses accept. What happens in your code?',
                lookFor: 'Accepting is allowed only from "placed", and cancelling only before "accepted". Checking and changing the status is one protected step for that order. Exactly one wins and the other person is told. If cancel wins, there is one refund and no rider is asked. If accept wins, the cancel is refused. Refunds and the search for a rider start after the status has changed, outside the lock.',
            },
            {
                prompt: 'To save time, a rider may now carry two orders from restaurants that are close together. What changes?',
                lookFor: '"One rider, one order" was an assumption. A rider now has a list of orders and a limit, or a trip with stops in a good order. Taking a rider means checking for space, not only for free. Choosing which orders fit together is a new rule. Each order keeps its own status, and one being late or cancelled must not break the other.',
            },
            {
                prompt: 'A rider\'s bike breaks down after they have taken an order. How does your design handle it?',
                lookFor: 'Before the food is collected, the rider is removed and the search starts again, while the kitchen carries on. After it is collected, the food is with the rider, so the next one meets them there or it is cooked again. The first rider becomes unavailable, not free, and can no longer mark the order as delivered.',
            },
            {
                prompt: 'Customers want to order at lunch for seven in the evening. How would you add that?',
                lookFor: 'A new waiting stage before the restaurant sees the order, and something that releases it early enough to cook and deliver. Opening hours are checked for the evening, and dishes are checked again on release. Decides when to charge and when a cancel is still free. The rest of the flow is reused.',
            },
        ],
        patterns: [
            { name: 'State', why: 'An order has many stages, and each move belongs to one person: the customer, the restaurant or the rider. One table of allowed moves is simpler than a class for each stage.' },
            { name: 'Strategy', why: 'Which rider to ask first is a rule that will change. With only "nearest first", one separate method is enough to begin with.' },
            { name: 'Observer', why: 'The customer, restaurant and rider all want to hear about changes to an order. A plain call to one notifier also works at this size.' },
            { name: 'Adapter', why: 'Keeps the payment company\'s details out of the order flow, so it can be replaced or faked in tests.' },
        ],
        commonMistakes: [
            'Finding a free rider and marking them as busy in two steps, so one rider gets two orders.',
            'Accepting a rider\'s late yes after the order was already offered to someone else.',
            'Using one status for both the kitchen and the search for a rider. A rider may be found before or after the food is ready.',
            'Reading dish prices from the menu later, so the total of an old order changes.',
            'Setting the status freely from any class, so food can be delivered before it is collected.',
            'Dropping a payment that succeeds after the customer has cancelled. It must be refunded.',
        ],
        rubric: {
            requirements: {
                weak: 'Thinks only about the customer. Never asks what happens when a restaurant or a rider says no.',
                strong: 'Covers all three sides. Asks about rejecting, no answer, no rider and refunds, and agrees on the stages of an order early.',
            },
            classDesign: {
                weak: 'One service sets every status and picks riders, while Order and Rider only hold data.',
                strong: 'An order guards its own moves, a rider guards being free, and finding a rider is its own job.',
            },
            relationships: {
                weak: 'An order can mix restaurants without anyone noticing, or a rider belongs to a restaurant.',
                strong: 'An order has one restaurant and at most one rider at a time. A restaurant owns its menu, and the counts are correct.',
            },
            solidPatterns: {
                weak: 'Checks like "if status is" appear in every class, or a pattern is added for each noun.',
                strong: 'Allowed moves are in one place, and choosing a rider and paying can be replaced. Explains why each one is worth it.',
            },
            codeQuality: {
                weak: 'Only works when everybody says yes. A decline or no answer leaves the order stuck.',
                strong: 'Taking a rider changes the rider and the order in one protected step, time limits are handled, and every early end after payment gives exactly one refund.',
            },
            extensibility: {
                weak: 'Two orders for each rider means changing Order, Rider and the service without a plan.',
                strong: 'Names the places where one rider meant one order. Adds later orders as one new stage and reuses the rest.',
            },
            communication: {
                weak: 'Jumps between customer, kitchen and rider, and the order of events is unclear.',
                strong: 'Draws the stages of an order, says who makes each move, and then walks through one that fails.',
            },
        },
    },
} satisfies Record<string, LldAnswer>;
