/** SERVER ONLY. Interviewer material: see ../lld-answers.ts before using any of it. */
import { alternatives, type LldAnswer } from './types.js';

export const GAMES_AND_MORE = {
    cricinfo: {
        alternativeDesigns: alternatives(
            'For example, running totals can be updated after each ball if a correction rebuilds them, or everything can be counted again from the list of balls. An Over class is fine but not needed, because overs can be worked out from the balls. Followers can be told by the match itself or by a separate feed.',
        ),
        clarifications: [
            {
                question: 'What makes up an over, and when does an innings end?',
                answer: 'Six legal balls make an over. Wides and no-balls are not legal balls, so they are bowled again. An innings ends when ten batters are out, the overs are used up, or the side batting second passes the other score.',
            },
            {
                question: 'How are extra runs counted?',
                answer: 'A wide or a no-ball adds one run to the team and counts against the bowler, as do any runs taken on a wide. Byes and leg byes go to the team only. A batter gets only the runs they hit, so a no-ball hit for four adds five to the team and four to the batter.',
            },
            {
                question: 'Does every wicket count for the bowler?',
                answer: 'No. Bowled, caught, leg before wicket, stumped and hit wicket do. A run out does not.',
            },
            {
                question: 'Does the program work out who is facing the next ball?',
                answer: 'No. The scorer gives both batters and the bowler for every ball. The program checks that they are in the right teams and that nobody bats after being out. Leave out injured and replaced players.',
            },
            {
                question: 'How far back can a scorer correct a ball?',
                answer: 'Any ball in the latest innings, even just after the match has ended, so the result may change. Refuse a correction that makes a later ball impossible, such as one bowled after the innings should have ended.',
            },
            {
                question: 'What if both sides finish with the same score?',
                answer: 'The match is a tie.',
            },
        ],
        entities: [
            { name: 'MatchCatalogue', responsibility: 'Lists matches that are coming up, live or finished, and finds one for a fan or scorer.' },
            { name: 'Match', responsibility: 'Two sides, the number of overs, the stage it is at and the result. The only way to record or correct a ball.' },
            { name: 'TeamSheet', responsibility: 'One side in one match: the team name and the eleven players picked.' },
            { name: 'Player', responsibility: 'A person who can play in many matches.' },
            { name: 'Innings', responsibility: 'One side\'s turn to bat. Keeps its balls in order, checks each new one and knows when it is over.' },
            { name: 'Delivery', responsibility: 'One ball: both batters, the bowler, runs hit, extra runs of each kind and any wicket. It is replaced, not edited, when corrected.' },
            { name: 'Scorecard', responsibility: 'A read-only picture of the score, overs and player figures, worked out from the balls of one innings.' },
            { name: 'MatchFollower', responsibility: 'Interface for anything that wants to hear about balls, corrections and the result. It must return at once, for example by adding to its own queue.' },
        ],
        relationships: [
            { from: 'MatchCatalogue', to: 'Match', kind: 'aggregation', note: 'One catalogue lists many matches.' },
            { from: 'Match', to: 'TeamSheet', kind: 'composition', note: 'Exactly two, made for this match.' },
            { from: 'TeamSheet', to: 'Player', kind: 'aggregation', note: 'Eleven players, who also play in other matches.' },
            { from: 'Match', to: 'Innings', kind: 'composition', note: 'None before the start, then one, then two.' },
            { from: 'Innings', to: 'Delivery', kind: 'composition', note: 'Zero or more, in the order they were bowled.' },
            { from: 'Delivery', to: 'Player', kind: 'association', note: 'Two batters and one bowler, and also who was out and any fielder.' },
            { from: 'Innings', to: 'Scorecard', kind: 'association', note: 'Keeps the latest one for fans to read, and replaces it with a new one after each ball or correction.' },
            { from: 'Match', to: 'MatchFollower', kind: 'aggregation', note: 'Zero or more followers, who can join or leave at any time.' },
        ],
        followUps: [
            {
                prompt: 'Many fans find a message for every ball too much. They want to choose, such as only wickets, or only when a batter reaches 50 or 100. What changes?',
                lookFor: 'A filter around each follower, and nothing in how a ball is recorded. A batter reaches 50 by crossing it (48 to 52 counts), so the filter compares the figures before and after the ball. Each milestone is sent once, and a correction can take one away, so ask what fans should be told then.',
            },
            {
                prompt: 'For safety, two scorers now record the same match. Both send the same ball at the same moment, or one corrects a ball while the other adds the next. What happens?',
                lookFor: 'One change at a time for each match, with the check and the change in one protected step. Each request says which ball it is for or which version of the match it was based on, so the second copy is refused instead of counted twice. A correction names a ball by its id and not as "the last one". Different matches do not wait for each other.',
            },
            {
                prompt: 'A fan loses their connection for two minutes and then comes back. How do they catch up without missing or repeating anything?',
                lookFor: 'Every change in a match gets the next number, corrections included. The fan sends the last number they saw and gets the changes after it, or a full scorecard with its number if they are far behind. Listing only the new balls would miss a correction to an old one.',
            },
            {
                prompt: 'Now add five-day matches, where each side can bat twice and there is no limit on overs. What has to change?',
                lookFor: 'The rules for the end of an innings, the end of a match and the result move behind a match format. Recording a ball and counting figures stay the same. Look for "two innings" assumptions, a lead that carries over, a captain ending an innings early, and a draw, which is not the same as a tie.',
            },
        ],
        patterns: [
            { name: 'Observer', why: 'Apps, screens and alerts can follow a match without Match knowing what they are. A slow one must not hold up the scorer.' },
            { name: 'Event Sourcing', why: 'The useful part is the idea: the list of balls is the truth and scores are worked out from it, so a correction is simple. An innings has only a few hundred balls, so no special framework is needed.' },
            { name: 'Strategy', why: 'Worth adding when match formats have different rules. With only the number of overs changing, a plain number on Match is enough.' },
        ],
        commonMistakes: [
            'Storing only running totals, so a wrong ball cannot be corrected safely.',
            'Counting wides and no-balls towards the six balls of an over.',
            'Giving byes to the batter, or charging byes and run outs to the bowler\'s figures.',
            'Treating 4.3 overs as a decimal number. It means four overs and three balls, which is 27 balls, and matters for run rates.',
            'Allowing one result for each ball, so a no-ball that is hit for four, or a run out after two runs, cannot be recorded.',
            'Telling every follower while the scorer waits, so one slow fan delays the match.',
        ],
        rubric: {
            requirements: {
                weak: 'Lists teams and players at length, but never asks about extra runs, corrections or when an innings ends.',
                strong: 'Asks what one ball can contain, what counts for the bowler and how far back a correction can go, then leaves other formats out.',
            },
            classDesign: {
                weak: 'Match holds every total, and each new kind of ball adds more fields and branches to it.',
                strong: 'A ball is a small record, an innings protects the order and rules, and the scorecard is worked out from the balls.',
            },
            relationships: {
                weak: 'Balls hang directly off the match with no innings, or a match owns its players.',
                strong: 'A match has up to two innings, each with its own balls. Each ball names its batters and bowler, and players outlive the match.',
            },
            solidPatterns: {
                weak: 'Match sends messages to phones and screens by name, or has empty subclasses for each kind of ball.',
                strong: 'Followers sit behind one small interface, and the candidate can say why the balls are the source of truth.',
            },
            codeQuality: {
                weak: 'Handles only plain runs. Overs go wrong after a wide, and fans can read a score that is half updated.',
                strong: 'Extras, wickets and the last ball are counted correctly. A correction rebuilds the score, and readers always get one complete scorecard.',
            },
            extensibility: {
                weak: 'Alerts for a fifty or a new format mean changing how every ball is recorded.',
                strong: 'Alerts are filters on updates. For a five-day match, names each place that assumed one innings for each side.',
            },
            communication: {
                weak: 'Assumes the interviewer knows cricket, or hides being unsure about a rule.',
                strong: 'Explains each rule in a few words and follows one ball, such as a wide, from the scorer to a fan.',
            },
        },
    },

    chess: {
        alternativeDesigns: alternatives(
            'For example, pieces can be subclasses, or a piece can have a type with a movement rule for each type. The board can be a grid, or a map from square to piece. Testing a move on a copy of the board, or making it and then undoing it, both work.',
        ),
        clarifications: [
            {
                question: 'Do we include the special moves?',
                answer: 'Yes: castling, en passant and promotion. A player who promotes a pawn chooses a queen, rook, bishop or knight.',
            },
            {
                question: 'When exactly is castling allowed?',
                answer: 'The king and that rook have never moved, and every square between them is empty. The king is not in check, and does not cross or land on an attacked square. It does not matter if the rook is attacked.',
            },
            {
                question: 'What if a player has no legal move?',
                answer: 'If their king is in check, it is checkmate and they lose. If not, it is stalemate and the game is a draw.',
            },
            {
                question: 'Which other draws should the game notice?',
                answer: 'None for now. The only other draw is one that both players agree to.',
            },
            {
                question: 'Can a player take a move back?',
                answer: 'Not for now. A legal move stands once it is made.',
            },
            {
                question: 'Does every game start from the usual set-up?',
                answer: 'Yes for players, but tests should be able to start from any position.',
            },
        ],
        entities: [
            { name: 'Game', responsibility: 'Runs the turns, keeps the list of moves and knows the result. The only way to move, resign or agree a draw.' },
            { name: 'Player', responsibility: 'A name and a colour for this game.' },
            { name: 'Board', responsibility: 'What stands on each of the 64 squares, and whether a square is attacked by one side.' },
            { name: 'Piece', responsibility: 'Abstract class with a colour. Each kind says where it could move and what it attacks, without thinking about its own king.' },
            { name: 'Pawn', responsibility: 'Moves straight ahead but attacks diagonally. Shown as the kind of piece with the most unusual moves.' },
            { name: 'Move', responsibility: 'Start and end squares, any captured piece, and whether it is castling, en passant or a promotion, with the piece chosen.' },
            { name: 'TurnState', responsibility: 'What the board alone cannot show: whose turn it is, who may still castle, and any square open to en passant.' },
            { name: 'MoveRules', responsibility: 'Turns possible moves into legal ones. Adds the special moves and removes any that leave the player\'s own king attacked.' },
        ],
        relationships: [
            { from: 'Game', to: 'Player', kind: 'aggregation', note: 'Exactly two, one for each colour.' },
            { from: 'Game', to: 'Board', kind: 'composition', note: 'One board per game.' },
            { from: 'Game', to: 'TurnState', kind: 'composition', note: 'One current state, replaced after each move.' },
            { from: 'Game', to: 'Move', kind: 'composition', note: 'Zero or more, in the order they were made.' },
            { from: 'Game', to: 'MoveRules', kind: 'association', note: 'One set of rules, used to check a move and to see if the other side has any.' },
            { from: 'Board', to: 'Piece', kind: 'composition', note: 'From 2 to 32 pieces, at most one on a square. The kings are never captured.' },
            { from: 'Pawn', to: 'Piece', kind: 'inheritance', note: 'One of six kinds. King, queen, rook, bishop and knight work the same way.' },
            { from: 'MoveRules', to: 'Board', kind: 'dependency', note: 'Tries each move on a copy, or makes it and puts everything back.' },
        ],
        followUps: [
            {
                prompt: 'Friends playing for fun want to take back moves, as many as they like. How would you do it?',
                lookFor: 'Each saved move must hold enough to reverse it: the captured piece and its square (not the end square for en passant), the rook in castling, and the pawn behind a promotion. The turn, castling rights, en passant square and result must also go back. Saving the old TurnState with each move is a neat answer.',
            },
            {
                prompt: 'Now call a draw when the same position comes up three times, or when each side has made 50 moves with no capture and no pawn move. What do you need?',
                lookFor: 'The same position means the same pieces on the same squares, the same side to move, the same castling rights and the same en passant chance, so a picture of the board is not enough. Count positions in a map. Keep a counter of single moves that goes back to zero after a capture or pawn move, and call the draw at 100. Checkmate on that last move still wins.',
            },
            {
                prompt: 'The players are now on two different computers, and each has ten minutes for all of their moves. A move arrives at the same moment as the clock runs out. Who wins?',
                lookFor: 'One place decides, using its own clock, and handles a move and a time-out one at a time for each game. The time left is checked again when the move is handled, and not left to a timer alone. Once the game has ended, the later event changes nothing. A move sent twice must not count twice. The clock is passed in, so tests need not wait.',
            },
        ],
        patterns: [
            { name: 'Command', why: 'A move saved as an object gives the history for free and makes taking moves back possible. Without undo, a plain record is enough.' },
            { name: 'Strategy', why: 'A movement rule given to each piece also works. Subclasses are simpler here, because the six kinds really do behave differently and never change. A promotion replaces the pawn with a new piece.' },
            { name: 'Factory', why: 'Can create the starting pieces or a promoted piece. One small function is enough, and a family of factories is too much.' },
        ],
        commonMistakes: [
            'Accepting a move that leaves the player\'s own king in check, such as moving a piece that was shielding it.',
            'Calling checkmate when the king cannot move, and forgetting that another piece can block or capture the attacker.',
            'Never looking for stalemate, or calling it a win.',
            'Finding attacked squares with the full legal move check. Castling then asks about attacks and attacks ask about castling, without end. A shielding piece also still gives check, although it may not be able to move.',
            'Using the same squares for where a pawn moves and what it attacks.',
            'Making a test move on the real board and not putting everything back, such as the captured piece or castling rights.',
        ],
        rubric: {
            requirements: {
                weak: 'Assumes "standard rules" needs no questions, then finds castling and promotion halfway through the code.',
                strong: 'Lists the special moves and ways a game can end, agrees which draws are left out, then designs for all of them.',
            },
            classDesign: {
                weak: 'One Board class with a long switch on the type of piece, or pieces that move themselves with no check of the king.',
                strong: 'A piece knows how it moves, one place decides what is legal, and Game handles turns and the result.',
            },
            relationships: {
                weak: 'Pieces, squares and players all point at each other, or a player owns a second list of pieces that can disagree with the board.',
                strong: 'The board owns the pieces, Game owns the board and moves, and the kinds of piece point to one parent.',
            },
            solidPatterns: {
                weak: 'Checks the type of piece in many methods, or adds a factory and a builder that solve nothing.',
                strong: 'Uses different behaviour for each piece where it is real, and keeps the king\'s safety out of the pieces.',
            },
            codeQuality: {
                weak: 'Moves through other pieces, lets a player ignore check, or stops with an error when a square is off the board.',
                strong: 'Refused moves change nothing. Check, checkmate and stalemate come from one legal move list and one attack check, and tricky positions are tested.',
            },
            extensibility: {
                weak: 'Taking back a castling move or promotion leaves the board or the rights wrong.',
                strong: 'Each move can be reversed in full. Knows that comparing positions needs more than the board.',
            },
            communication: {
                weak: 'Describes how each piece moves at length and runs out of time before explaining check.',
                strong: 'Says early that a possible move and a legal move are different, then walks through one move that is refused because of check.',
            },
        },
    },

    'snake-and-ladder': {
        alternativeDesigns: alternatives(
            'For example, snakes and ladders can be a plain map from start square to end square, and positions can be kept in the game or in a small counter object for each player. The core problem is small, so a short design with clear rules is a good sign.',
        ),
        clarifications: [
            {
                question: 'Does a player need the exact number to reach the last square?',
                answer: 'Yes. If the roll would take them past it, they stay where they are and the turn passes.',
            },
            {
                question: 'Which dice do we use, and does a six give another turn?',
                answer: 'One normal six-sided die. A six is nothing special for now.',
            },
            {
                question: 'Where do players start, and can two of them share a square?',
                answer: 'Everyone starts before square 1, and any roll gets them going. Any number of players can share a square.',
            },
            {
                question: 'Can a snake or ladder end where another one begins?',
                answer: 'No. A player follows at most one in each turn, so refuse a board like that.',
            },
            {
                question: 'What else makes a board wrong?',
                answer: 'A snake or ladder outside the board, one that starts and ends on the same square, two that begin on the same square, or a snake on the last square. Do not check whether the board can be finished. A ladder may end on the last square, and climbing it wins.',
            },
            {
                question: 'Do the others play on after someone wins?',
                answer: 'No. The game ends at once.',
            },
        ],
        entities: [
            { name: 'Game', responsibility: 'Whose turn it is, where each player stands and whether someone has won. The only way to play a turn.' },
            { name: 'Board', responsibility: 'The number of squares and the snakes and ladders. Refuses to be created if they break the rules, and does not change afterwards.' },
            { name: 'Jump', responsibility: 'A start and an end square. It is a snake if it goes down and a ladder if it goes up.' },
            { name: 'Player', responsibility: 'A name. It has no position, so the same players can go on to a new game.' },
            { name: 'Dice', responsibility: 'Interface that gives the next roll.' },
            { name: 'RandomDice', responsibility: 'Rolls one fair six-sided die.' },
            { name: 'TurnResult', responsibility: 'What happened in one turn: the player, roll, start and end squares, any snake or ladder, who is next and any winner.' },
        ],
        relationships: [
            { from: 'Game', to: 'Board', kind: 'association', note: 'Exactly one. It never changes, so a new game can use it again.' },
            { from: 'Game', to: 'Player', kind: 'aggregation', note: 'Two or more, in turn order. They outlive the game.' },
            { from: 'Board', to: 'Jump', kind: 'composition', note: 'Zero or more, found quickly by start square.' },
            { from: 'Game', to: 'Dice', kind: 'association', note: 'Passed in, so tests can use rolls that are known in advance.' },
            { from: 'RandomDice', to: 'Dice', kind: 'implementation', note: 'Used in real games. A test version returns a fixed list.' },
            { from: 'Game', to: 'TurnResult', kind: 'dependency', note: 'Creates one for each turn and hands it to the screen.' },
        ],
        followUps: [
            {
                prompt: 'Families have their own rules. In one, a six gives another roll, but three sixes in a row cancel the whole turn. In another, going past the end makes you bounce back. How do you support these?',
                lookFor: 'Rules are chosen when the game starts and are kept apart from the board. A turn can now have several rolls, so the square at the start of the turn must be remembered to cancel it. Say what happens when the first six ends at a ladder or wins the game. Bouncing back can land on a snake, so snakes and ladders are checked after the final square is known.',
            },
            {
                prompt: 'Add special squares, such as one where you miss your next turn and one where you swap places with the leader. What changes?',
                lookFor: 'A jump is now one kind of square effect. An effect may need the whole game and not only one position. Missing a turn is stored in the game for each player. Agree what happens when a swap lands someone on a snake or another special square, so effects cannot run forever, and what the leader\'s own swap does.',
            },
            {
                prompt: 'Players can now build and share their own boards. One family could never finish their game. How do you refuse a board like that?',
                lookFor: 'Six snake heads in a row stop a player with one die. Search the squares as a graph, with a step for each roll and its snake or ladder. It is not enough that the end can be reached from the start: a player who misses a ladder may be stuck, so the end must be reachable from every square a player can get to. Trying some random games does not prove it.',
            },
            {
                prompt: 'Each player now uses their own phone. One player taps "roll" twice, and the next player taps at the same moment. What stops this from going wrong?',
                lookFor: 'One turn at a time for each game, with "is it your turn?" checked inside the same protected step as the move. Each tap says which turn it is for, so a repeated tap is refused or gets the same result back, even when a player has an extra roll. The roll is made by the game and never sent by the phone.',
            },
        ],
        patterns: [
            { name: 'Strategy', why: 'Dice are the one part that must be replaced straight away, because random rolls cannot be tested. House rules can follow the same idea later.' },
            { name: 'Builder', why: 'Can collect the snakes and ladders and check them once at the end. A constructor that checks its input does the same job and is enough here.' },
            { name: 'Observer', why: 'A screen can listen for events, but returning a result from each turn is simpler while there is one screen.' },
        ],
        commonMistakes: [
            'Rolling random numbers inside Game, so no test can say what should happen.',
            'Creating Snake and Ladder subclasses, or a class for every square, that contain nothing different.',
            'Accepting any board, such as a snake on the last square or two that begin on the same square.',
            'Checking for a win before following a ladder, so climbing to the last square does not win.',
            'Moving a player past the last square, or forgetting to pass the turn when they stay where they are.',
            'Keeping the position on Player, so the next game starts where the last one ended.',
        ],
        rubric: {
            requirements: {
                weak: 'Starts coding from memory of the game and never says which version of the rules is used.',
                strong: 'Asks about going past the end, sixes, shared squares and wrong boards, then writes the agreed rules down.',
            },
            classDesign: {
                weak: 'All the rules are in one main loop with printing, or a small game is spread over a dozen classes.',
                strong: 'Game runs turns, Board is fixed and always valid, and dice are separate. No class is there only for show.',
            },
            relationships: {
                weak: 'The board owns the players, or each square points to its players, snakes and neighbours.',
                strong: 'Links run one way from Game. The board owns its jumps, and players and dice come from outside.',
            },
            solidPatterns: {
                weak: 'Adds factories for snakes and ladders, but still has the random call fixed inside the turn.',
                strong: 'Passes the dice in, uses one type for snakes and ladders, and can say why nothing more is needed yet.',
            },
            codeQuality: {
                weak: 'Works for a lucky game. The last square, a missed exact roll or a bad board gives a wrong result.',
                strong: 'A turn is short: roll, move, follow one jump, check for a win, pass the turn. Edge cases have tests with known rolls.',
            },
            extensibility: {
                weak: 'An extra roll for a six adds flags all over the turn code. Never notices that some boards cannot be finished.',
                strong: 'House rules are kept in one place, and a graph search proves that every square a player can reach leads to the end.',
            },
            communication: {
                weak: 'Treats the problem as too easy and skips the rules.',
                strong: 'Keeps the first version small, says so, and plays three or four turns aloud, including one that ends the game.',
            },
        },
    },

    'ride-sharing': {
        alternativeDesigns: alternatives(
            'For example, matching can be its own service, a price quote can be its own object, and ride stages can be an enum or State classes. One lock for all matching steps, or a lock for each driver and ride, both work if used correctly. Offering a ride to several drivers at once is also fine if only one can win.',
        ),
        clarifications: [
            {
                question: 'Which driver is offered the ride first?',
                answer: 'The nearest free driver with the right type of car, within 5 km of the pick-up point. Ask one driver at a time.',
            },
            {
                question: 'How long does a driver have to answer, and what happens next?',
                answer: '15 seconds. If they decline or do not answer, ask the next nearest, and never the same driver twice for one ride. After five drivers, or when nobody is left, tell the rider that no car was found.',
            },
            {
                question: 'How is the price worked out? Can it change during the ride?',
                answer: 'A starting price for the type of car, plus an amount for each kilometre and each minute, using the distance and time the map company expects. Round once, at the end. The price shown is held for five minutes and is what the rider pays, even if the ride takes longer.',
            },
            {
                question: 'What happens when someone cancels?',
                answer: 'It is free before the ride starts and not possible afterwards. If the rider cancels, the ride ends and any driver is free again. If the driver cancels after accepting, the system looks for another driver.',
            },
            {
                question: 'What if the payment fails?',
                answer: 'The ride is still finished and the driver can take new rides. The payment stays due and can be tried again, and the rider cannot ask for another ride until it is paid.',
            },
            {
                question: 'Are there other limits on riders and drivers?',
                answer: 'A rider can have one open ride at a time. A driver cannot go offline during a ride. Each can rate the other once, from one to five stars, after the ride has finished.',
            },
        ],
        entities: [
            { name: 'Rider', responsibility: 'A person who asks for rides, with their average rating.' },
            { name: 'Driver', responsibility: 'Type of car, last known place, rating, and whether they are offline, free, being asked or on a ride. Protects changes between these.' },
            { name: 'Ride', responsibility: 'One request from start to end: the places, the agreed price, its stage, whether it is paid and both ratings. Allows only valid changes of stage.' },
            { name: 'RideOffer', responsibility: 'One driver being asked about one ride, with a time limit and their answer.' },
            { name: 'DriverFinder', responsibility: 'Interface that knows where the online drivers are and lists suitable ones for a pick-up point, best first. It does not reserve anyone.' },
            { name: 'FareCalculator', responsibility: 'Gets the distance and time from the map company and turns them into a price for a type of car. Keeps each price it has shown until its five minutes are over.' },
            { name: 'PaymentGateway', responsibility: 'Interface to the outside payment company.' },
            { name: 'RideService', responsibility: 'Runs request, offer, accept, start, finish and cancel. Changes a ride and its driver together.' },
        ],
        relationships: [
            { from: 'Ride', to: 'Rider', kind: 'association', note: 'Exactly one. A rider has many rides over time, but only one open.' },
            { from: 'Ride', to: 'Driver', kind: 'association', note: 'None until someone accepts, then one. A driver has at most one current ride.' },
            { from: 'Ride', to: 'RideOffer', kind: 'composition', note: 'One for each driver asked. At most one is waiting for an answer.' },
            { from: 'RideOffer', to: 'Driver', kind: 'association', note: 'Exactly one. A driver has at most one waiting offer.' },
            { from: 'RideService', to: 'Ride', kind: 'aggregation', note: 'Looks after many rides, open and finished.' },
            { from: 'RideService', to: 'DriverFinder', kind: 'association', note: 'Passed in, so the way drivers are chosen can be replaced.' },
            { from: 'RideService', to: 'FareCalculator', kind: 'association', note: 'Used before the rider asks for the ride. The price they accept is then kept on the ride.' },
            { from: 'RideService', to: 'PaymentGateway', kind: 'association', note: 'Passed in, so tests can use one that fails.' },
        ],
        followUps: [
            {
                prompt: 'On busy evenings, prices should go up in areas with many requests and few drivers. What changes?',
                lookFor: 'Only pricing changes, as a rule added to the normal fare. It needs a count of requests and free drivers for each area from somewhere else. The raised price is part of what the rider sees and is kept on the ride, so it cannot change later. The multiplier is applied before the one rounding step.',
            },
            {
                prompt: 'The rider taps "cancel" at the same moment as the driver taps "accept". What can happen in your code?',
                lookFor: 'Both changes go through one protected step that looks at the current stage of the ride. If cancel is first, the accept is refused and the driver is free again. If accept is first, the cancel ends a ride that has a driver, so the driver is freed and told. The driver must never be left on a cancelled ride. The same check covers an accept that arrives after the 15 seconds.',
            },
            {
                prompt: 'There are now 50,000 drivers online, and looking at every one of them for each request is too slow. What would you change?',
                lookFor: 'Only the finder. Divide the city into a grid, keep the free drivers for each cell and move a driver when they cross into another. Search the rider\'s cell and the ones around it, because the nearest driver can be just over an edge. The list can be slightly old, so a driver is still checked when they are reserved.',
            },
            {
                prompt: 'Two riders who are going the same way can now share a car and pay less. Which parts of your design no longer hold?',
                lookFor: '"One driver, one ride" was built into the driver status and the offer. A trip now has several riders and an ordered list of stops, with each pick-up before its drop-off. A driver is available while seats are left, so taking a seat must be a protected step. Each rider has their own price, payment and stage, and one can cancel without ending the trip.',
            },
        ],
        patterns: [
            { name: 'Strategy', why: 'Which driver to ask first and how to price a ride are both rules the business will keep changing.' },
            { name: 'State', why: 'A ride has clear stages, and what is allowed depends on them. An enum with one table of allowed changes is just as good and shorter.' },
            { name: 'Adapter', why: 'Keeps the map and payment companies\' details outside the ride code, so either can be replaced or faked in tests.' },
            { name: 'Observer', why: 'The rider and driver screens need to hear about each change of stage. Sending happens after the change is saved, so a slow phone holds nothing up.' },
        ],
        commonMistakes: [
            'Finding a free driver and then marking them as taken in two steps, so two riders get the same driver.',
            'Holding a lock while waiting for a driver to answer or for the map or payment company.',
            'Changing the ride but not the driver, so a driver stays busy after a cancelled ride.',
            'Accepting an answer to an offer that has run out or was already passed on.',
            'Working out the price again at the end, so the rider pays more than they were shown.',
            'Treating Rider and Driver as one class with many empty fields, or letting any code set the stage of a ride.',
        ],
        rubric: {
            requirements: {
                weak: 'Talks about maps and phone screens, and never asks what happens when a driver does not answer.',
                strong: 'Asks how drivers are chosen, how long they have, who can cancel and when, and whether the price can change.',
            },
            classDesign: {
                weak: 'One service sets every field, or Ride finds drivers, works out prices and takes payment.',
                strong: 'A ride protects its stages, a driver protects their status, and finding, pricing and paying are separate.',
            },
            relationships: {
                weak: 'A ride always has a driver, or there is no record of who was asked and what they said.',
                strong: 'A ride has no driver at first and one after an accept. Offers join a ride to each driver asked, with correct counts.',
            },
            solidPatterns: {
                weak: 'Matching and price rules are long branches inside the request method.',
                strong: 'Two rules that change often sit behind small interfaces, and outside companies can be replaced by fakes.',
            },
            codeQuality: {
                weak: 'Works when the first driver accepts. A decline, no answer or a late accept leaves someone stuck.',
                strong: 'Reserves a driver in one protected step, lets go of the lock while waiting, and handles time-outs, cancels and failed payments.',
            },
            extensibility: {
                weak: 'Higher prices on busy evenings change Ride and Driver. Shared cars are said to be "just another type".',
                strong: 'New prices and faster search each change one part. For shared cars, names each place that assumed one ride for each driver.',
            },
            communication: {
                weak: 'Lists classes and leaves the order of events unclear.',
                strong: 'Tells the story of one ride with a decline and an accept, and says who is holding what at each step.',
            },
        },
    },

    'course-registration': {
        alternativeDesigns: alternatives(
            'For example, a teacher can be a name on the section or its own class, and a waiting student can be a separate list or an enrolment with a waiting status. The rules can be objects or methods in one place. A single lock around register and drop is a good answer for one program.',
        ),
        clarifications: [
            {
                question: 'When is a student allowed to register for a group?',
                answer: 'They have passed every course it depends on, they stay within 20 credits for the term, the times do not overlap with their other groups, and they are not already in a group for the same course.',
            },
            {
                question: 'Does a course they are taking this term count as passed? Do back-to-back times overlap?',
                answer: 'No to both. A course must already be passed. A group that ends at 11:00 and one that starts at 11:00 fit together.',
            },
            {
                question: 'How does waiting in line work?',
                answer: 'First come, first served. A student must meet the rules to join the line. When a place opens, the first person who still meets them gets it at once and is told. Anyone who does not is passed over but stays in line. If nobody in line can take it, it is open to everyone.',
            },
            {
                question: 'Does waiting count towards the 20 credits or the timetable?',
                answer: 'No. A student can wait for several groups, and only registered ones count.',
            },
            {
                question: 'When can students register and drop?',
                answer: 'Between two dates set for the term. Refuse anything outside them.',
            },
            {
                question: 'Can the university change or cancel a group after registration opens?',
                answer: 'Not for now. Groups are fixed before it opens.',
            },
        ],
        entities: [
            { name: 'Course', responsibility: 'Code, name, subject, credits and the courses that must be passed first.' },
            { name: 'Section', responsibility: 'One group for a course in a term: teacher, weekly times and number of places. Never accepts more students than places.' },
            { name: 'Student', responsibility: 'Who they are and which courses they have passed.' },
            { name: 'Enrolment', responsibility: 'One student in one section, with the date and whether it is active or dropped.' },
            { name: 'WaitingList', responsibility: 'Students waiting for one section, in order, with nobody listed twice.' },
            { name: 'RegistrationRule', responsibility: 'Interface that checks one rule and gives a reason when the answer is no.' },
            { name: 'CourseCatalogue', responsibility: 'Finds sections by name, subject or teacher.' },
            { name: 'RegistrationService', responsibility: 'Runs register, drop and wait as whole steps, within the dates. Also gives timetables and lists of students.' },
        ],
        relationships: [
            { from: 'Course', to: 'Course', kind: 'association', note: 'Zero or more courses to pass first. They must not form a loop.' },
            { from: 'Section', to: 'Course', kind: 'association', note: 'Exactly one. A course can have many sections.' },
            { from: 'Section', to: 'Enrolment', kind: 'composition', note: 'Active ones never exceed the number of places.' },
            { from: 'Enrolment', to: 'Student', kind: 'association', note: 'Exactly one. A student has many enrolments, but at most one active for a course.' },
            { from: 'Section', to: 'WaitingList', kind: 'composition', note: 'One list for each section, often empty.' },
            { from: 'WaitingList', to: 'Student', kind: 'aggregation', note: 'Zero or more, in the order they joined.' },
            { from: 'CourseCatalogue', to: 'Section', kind: 'aggregation', note: 'Lists every section for the term.' },
            { from: 'RegistrationService', to: 'RegistrationRule', kind: 'aggregation', note: 'Four for now: passed courses, credits, times and same course. All must agree.' },
        ],
        followUps: [
            {
                prompt: 'A student wants to move to another group for the same course, but does not want to lose the place they have if it does not work. How would you add that?',
                lookFor: 'One all-or-nothing step, not a drop and then a register. The rules are checked as if the old place were already gone, or the same course and times would refuse it. If the new group is full, the old place is kept. After a move, the old place goes to the first suitable person in line. Strong candidates notice two students in full groups who want to swap with each other.',
            },
            {
                prompt: 'One student is signed in on two devices and registers for two different groups at the same moment. Each is allowed alone, but together they go over 20 credits. Does your design stop it?',
                lookFor: 'A lock on the section is not enough, because the two requests use different sections. The rules read the student\'s other groups, so the check and the change must also be protected for that student. One lock around register and drop is simple and right here. With smaller locks, they must always be taken in the same order, and giving a freed place to someone in line touches a second student.',
            },
            {
                prompt: 'For the first week, ten places in some groups are kept for final-year students. What changes?',
                lookFor: 'It is not only a yes or no rule about the student, because it depends on how many places of each kind are taken. That count and taking the place stay in one step. Ask whether a final-year student uses a kept place or an open one first. When the week ends, unused kept places open up and must go to people in line before anyone new.',
            },
            {
                prompt: 'Staff can now add places, take places away or cancel a group in the middle of registration. How does your design cope?',
                lookFor: 'Added places are given out one at a time from the line, with the rules checked for each person. Cutting below the number already in must be refused or agreed as a clear rule, and never drops people silently. Cancelling ends every enrolment and the line, keeps the history and tells everyone. These changes use the same protection as registering.',
            },
        ],
        patterns: [
            { name: 'Strategy', why: 'Each rule is a small object with the same check, so rules can be added or tested alone. A few plain methods are enough if the rules never change.' },
            { name: 'Chain of Responsibility', why: 'Often suggested for the rules, but a simple list is clearer and can report every reason at once.' },
            { name: 'Observer', why: 'Students need to hear that they got a place. The message is sent after the change is complete, so it cannot slow down or undo a registration.' },
        ],
        commonMistakes: [
            'Mixing up a course and a group that is taught, so places and times sit on the course.',
            'Checking for a free place and then adding the student as two steps, so the last place is given twice.',
            'Giving a freed place to whoever asks next while others are waiting in line.',
            'Moving someone up from the line without checking credits and times again, although they may have registered elsewhere since they joined.',
            'Treating a course that is still being taken as passed, or back-to-back times as overlapping.',
            'Keeping a separate count of places left that can drift away from the real list of students.',
        ],
        rubric: {
            requirements: {
                weak: 'Lists screens for students and staff, but never asks who is allowed to register or how the line works.',
                strong: 'Asks for each rule, how a freed place is given out and when registration closes, then says what is left out.',
            },
            classDesign: {
                weak: 'One Course class holds times, places and students, or Student contains every registration rule.',
                strong: 'Course and section are separate, a section protects its places, and each rule has one clear home.',
            },
            relationships: {
                weak: 'Joins students to courses directly and loses which group they are in.',
                strong: 'An enrolment joins one student to one section. The waiting list keeps its order, and a course can depend on others.',
            },
            solidPatterns: {
                weak: 'One long method of nested checks that says only "not allowed".',
                strong: 'Rules share one small interface and give reasons, and the candidate avoids a pattern where a list is enough.',
            },
            codeQuality: {
                weak: 'Works for one student at a time. Dropping frees a place but forgets the line.',
                strong: 'Checks and changes happen in one protected step. A drop fills the place from the line, checking each person again.',
            },
            extensibility: {
                weak: 'Changing groups is a drop followed by a hopeful register. Kept places are spread over several classes.',
                strong: 'Moves are all or nothing, and new rules are added in one place. Can say which rules also depend on counts.',
            },
            communication: {
                weak: 'Says "we use a lock" but not what it protects.',
                strong: 'Follows two students going for the last place, then a drop that moves the line, and says what is protected at each step.',
            },
        },
    },
} satisfies Record<string, LldAnswer>;
