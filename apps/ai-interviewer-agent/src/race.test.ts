import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { race } from './race.js';

setFlagsFromString('--expose-gc');
const throwAwayGarbage: () => void = runInNewContext('gc');

const ofNode = Promise.race;
beforeAll(() => { Promise.race = race; });
afterAll(() => { Promise.race = ofNode; });

/** LiveKit has a class like this one. */
class Own<T> extends Promise<T> {
  static override race(values: Iterable<unknown>): any {
    return super.race(values);
  }
}
const later = <T>(ms: number, value: T) => new Promise<T>((resolve) => { setTimeout(resolve, ms, value); });
const failsLater = (ms: number) => new Promise<never>((_, reject) => { setTimeout(reject, ms, new Error('late')); });

describe.each([['Promise', Promise], ['a class made from it', Own]] as const)('%s', (_, Class) => {
  it('gives the result of whoever is first', async () => {
    expect(await Class.race([later(20, 'slow'), later(1, 'fast')])).toBe('fast');
    expect(await Class.race([later(20, 'slow'), 'no promise at all', later(1, 'fast')])).toBe('no promise at all');
    expect(await Class.race([later(20, 'slow'), Promise.resolve('first'), Promise.resolve('second')])).toBe('first');
    expect(await Class.race(new Set([later(20, 'slow'), later(1, undefined)]))).toBeUndefined();
    const thenable = { then: (resolve: (value: string) => void) => { resolve('thenable'); } };
    expect(await Class.race([later(20, 'slow'), thenable])).toBe('thenable');
    expect(Class.race([1])).toBeInstanceOf(Class);
  });

  it('fails when whoever is first fails, and only then', async () => {
    await expect(Class.race([later(20, 'slow'), failsLater(1)])).rejects.toThrow('late');
    await expect(Class.race([Promise.reject(new Error('at once')), later(1, 'fast')])).rejects.toThrow('at once');
    // Nobody handles this error any more, and that must not end the program
    expect(await Class.race([failsLater(10), later(1, 'fast')])).toBe('fast');
    await later(20, null);
    await expect(Class.race(5 as any)).rejects.toThrow(TypeError);
  });

  it('never ends without anybody in it', async () => {
    const ended = vi.fn();
    void Class.race([]).then(ended, ended);
    await later(5, null);
    expect(ended).not.toHaveBeenCalled();
  });

  it('many races can wait for the same promise, before and after it is done', async () => {
    const stop = later(10, 'stop');
    const races = [Class.race([stop, later(1, 'sound')]), Class.race([stop, later(30, 'late sound')]), Class.race([stop, stop])];
    expect(await Promise.all(races)).toEqual(['sound', 'stop', 'stop']);
    expect(await Class.race([stop, later(1, 'sound')])).toBe('stop');
  });

  it('keeps nothing of the sound while the call goes on', async () => {
    const callEnds = new Promise(() => {}), sounds: WeakRef<object>[] = [];
    for (let i = 0; i < 200; i++) {
      const sound = { value: new Uint8Array(1_000) };
      sounds.push(new WeakRef(sound));
      await Class.race([i % 2 ? later(0, sound) : Promise.resolve(sound), callEnds]);
    }
    await later(5, null);
    throwAwayGarbage();
    // The last one can still be in use here
    expect(sounds.filter((sound) => sound.deref()).length).toBeLessThan(3);
    await expect(Class.race([callEnds, later(1, 'still works')])).resolves.toBe('still works');
  }, 20_000);
});
