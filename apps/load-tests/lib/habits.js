// What people do. The rates of the site are facts, with the file they come from. The rest are guesses:
// nobody measured yet how often people draw. Correct them when the real numbers are known.

/** draw/pointers.ts, POINTER_SEND_MS: a moving pointer is sent 20 times a second. */
export const POINTER_MS = 50;
/** lib/code-sync.ts, UPDATE_BATCH_MS is 80 and CURSOR_BATCH_MS 120. At 5 letters a second, each letter is a message. */
export const LETTER_MS = 200;
/** lib/code-sync.ts, SYNC_RETRY_MS */
export const SYNC_RETRY_MS = 3_000;
/** lib/room-socket.ts: 1, 2, 4 ... 15 seconds and up to one more, and from the start again after 5 seconds of connection. */
export const retryDelay = attempt => Math.min(1_000 * 2 ** attempt, 15_000) + Math.random() * 1_000;
export const STABLE_MS = 5_000;

/** Guess: somebody moves the pointer for some seconds, and then reads, talks or thinks. */
export const MOVE_MS = [2_000, 5_000];
export const REST_MS = [3_000, 9_000];
/** Guess: one change to the board in this time. */
export const EDIT_MS = [4_000, 12_000];
/** Guess: when somebody writes code, and how long they stop. */
export const TYPE_MS = [3_000, 8_000];
export const THINK_MS = [5_000, 15_000];
/** Guess: in a room of 30 most people watch. They do everything five times less often. */
export const CROWD = 10, CROWD_CALM = 5;
/** Guess: every third small room has the code editor open. */
export const CODE_ROOM = 3;
/** Guess: more than this is on few boards. Somebody then deletes instead of adding, or a long run would test huge boards. */
export const FULL_BOARD = 150;

/** Rooms in turn: mostly 2 to 5 people, and one of 40 with 30. */
const SMALL = [2, 2, 3, 2, 4, 3, 2, 5];
const ROUND = 40, BIG = 30, BIG_AT = 20;
export const sizeOf = room => (room % ROUND === BIG_AT ? BIG : SMALL[room % SMALL.length]);
/** `room` counts from 0. */
export function peopleBefore(room) {
    let people = 0;
    for (let i = 0; i < room; i++) people += sizeOf(i);
    return people;
}
export function roomsFor(people) {
    let rooms = 0;
    for (let sum = 0; sum < people; rooms++) sum += sizeOf(rooms);
    return rooms;
}
