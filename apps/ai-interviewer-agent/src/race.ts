/**
 * A Promise.race that keeps nothing of a race that is over.
 *
 * LiveKit lets every piece of sound race against one promise, which only says that the call ends. The race of Node leaves
 * something behind at the promise that loses, each time, and that keeps the sound too: about 800 MB in an hour for each
 * call. A long interview would have ended when the memory was full. The newest version of LiveKit does the same (1.12.1).
 * https://github.com/nodejs/node/issues/17469
 */
interface Race {
  resolve(value: unknown): void;
  reject(reason: unknown): void;
}

/** The races that are waiting for a promise. It gets only one reaction, however many they are. */
const racesFor = new WeakMap<object, Set<Race>>();

function enter(race: Race, runner: object): void {
  const known = racesFor.get(runner);
  if (known) {
    known.add(race);
    return;
  }
  const races = new Set([race]);
  racesFor.set(runner, races);
  const finish = (how: keyof Race) => (result: unknown) => {
    racesFor.delete(runner);
    for (const each of races) each[how](result);
  };
  Promise.resolve(runner).then(finish('resolve'), finish('reject'));
}

/** The same rules as the one of Node. `this` can be a class made from Promise, as LiveKit has one. */
export const race = function (this: PromiseConstructor, values: Iterable<unknown>) {
  return new this<unknown>((resolve, reject) => {
    const runners = [...values].map((value) => (Object(value) === value ? (value as object) : Promise.resolve(value)));
    const leave = () => { for (const runner of runners) racesFor.get(runner)?.delete(self); };
    const self: Race = {
      resolve: (value) => { leave(); resolve(value); },
      reject: (reason) => { leave(); reject(reason); },
    };
    for (const runner of runners) enter(self, runner);
  });
} as PromiseConstructor['race'];
