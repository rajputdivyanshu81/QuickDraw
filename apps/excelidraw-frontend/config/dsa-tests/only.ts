/** For tests: RUN_ONLY="trees" checks only the problems of config/dsa-tests/trees.ts. */
const GROUP = process.env.RUN_ONLY;
const ids = GROUP ? Object.keys((await import(`./${GROUP}.ts`))[GROUP.toUpperCase().replaceAll("-", "_")]) : null;

export const isChosen = ({ id }: { id: string }) => !ids || ids.includes(id);
