import { byDifficulty } from "./by-difficulty";
import { BOOKINGS } from "./lld/bookings";
import { EVERYDAY_SYSTEMS } from "./lld/everyday-systems";
import { FIRST_SET } from "./lld/first-set";
import { GAMES_AND_MORE } from "./lld/games-and-more";
import { MONEY_AND_SHOPPING } from "./lld/money-and-shopping";
import { PLATFORMS } from "./lld/platforms";
import type { LldProblem } from "./lld/types";

export type { LldProblem };

/** Public. Read the note in ./lld/types.ts before you add a problem. */
export const LLD_PROBLEMS: LldProblem[] = byDifficulty([
    ...FIRST_SET,
    ...EVERYDAY_SYSTEMS,
    ...PLATFORMS,
    ...BOOKINGS,
    ...MONEY_AND_SHOPPING,
    ...GAMES_AND_MORE,
]);
