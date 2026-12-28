import { isShortened } from './shorten.js';

/** One line for each thing on a board, without the titles between them. A class is one thing together with its fields and methods. */
const thingsOn = (board: string) => board.replace(/\n {2}(?=\S)/g, ' | ').split('\n').filter((line) => line.trim() && !line.endsWith(':'));

/** "+ API -> Cache" is new, and "- API -> Database" is gone. Another order is no change. */
export function changesBetween(before: string, now: string): string[] {
  // Nobody knows what was in the part that is left out
  if (isShortened(before) || isShortened(now)) return [];
  const gone = thingsOn(before);
  const added = thingsOn(now).filter((thing) => {
    const at = gone.indexOf(thing);
    if (at >= 0) gone.splice(at, 1);
    return at < 0;
  });
  return [...added.map((thing) => `+ ${thing}`), ...gone.map((thing) => `- ${thing}`)];
}

/** Remembers which board the AI had seen when it last spoke. */
export class BoardMemory {
  private known?: string;
  private looks: { board: string; at: number }[] = [];

  /** What was drawn before the AI came is not a change. */
  start(board: string | undefined): void {
    this.known = board;
  }

  /** A board that comes later, when there was none at the start. */
  first(board: string): void {
    this.known ??= board;
  }

  /** The AI gets this board now, to think of an answer. */
  look(board: string): void {
    this.looks.push({ board, at: Date.now() });
  }

  /** The AI said an answer, and began at this moment. Many answers are thought of and thrown away, so a look alone counts for nothing. */
  spoke(at: number): void {
    const last = this.looks.map((look) => look.at <= at).lastIndexOf(true);
    if (last < 0) return;
    this.known = this.looks[last]!.board;
    this.looks.splice(0, last + 1);
  }

  /** What changed since the AI last spoke. */
  changes(board: string): string[] {
    return this.known === undefined ? [] : changesBetween(this.known, board);
  }
}
