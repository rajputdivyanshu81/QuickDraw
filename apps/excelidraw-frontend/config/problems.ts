import { byDifficulty } from "./by-difficulty";
import { BUILDING_BLOCKS } from "./hld/building-blocks";
import { COMMERCE_AND_PAYMENTS } from "./hld/commerce-and-payments";
import { FIRST_SET } from "./hld/first-set";
import { SOCIAL_AND_MEDIA } from "./hld/social-and-media";
import { TOOLS_AND_PLACES } from "./hld/tools-and-places";
import type { SystemDesignProblem } from "./hld/types";

export type { SystemDesignProblem };

export const SYSTEM_DESIGN_PROBLEMS: SystemDesignProblem[] = byDifficulty([
    ...FIRST_SET,
    ...BUILDING_BLOCKS,
    ...SOCIAL_AND_MEDIA,
    ...COMMERCE_AND_PAYMENTS,
    ...TOOLS_AND_PLACES,
]);
