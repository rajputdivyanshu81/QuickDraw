import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { isDatabaseAway, Saves, type Change } from './saves';

const away = (code = 'P1001') => Object.assign(new Error('away'), { code });
const me = {}, other = {};
const change = (more: Partial<Change> = {}): Change => ({ type: 'update_shape', from: me, size: 100, kept: true, ...more });

let isAway: boolean, saved: string[];
/** Saves `what`, or fails while the database is away. */
const write = (what: string) => async () => { if (isAway) throw away(); saved.push(what); };

beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    isAway = true;
    saved = [];
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it('knows a database that is away from data that is wrong', () => {
    for (const code of ['P1001', 'P1002', 'P1008', 'P1017', 'P2024', 'P2028']) expect(isDatabaseAway(away(code))).toBe(true);
    for (const text of ['FATAL: terminating connection due to administrator command', 'Server has closed the connection.', 'E57P01', 'Error { kind: Closed, cause: None }']) expect(isDatabaseAway(new Error(text))).toBe(true);
    for (const e of [away('P2003'), away('P2002'), Object.assign(new Error('connection closed'), { code: 'P2003' }), new Error('something else'), null, undefined, 'text']) expect(isDatabaseAway(e)).toBe(false);
});

it('tries again until the database is back, and keeps the order of one shape', async () => {
    const saves = new Saves();
    const all = [
        saves.save('a', change({ type: 'chat' }), write('a new')),
        saves.save('a', change({ from: other }), write('a changed')),
        saves.save('a', change({ type: 'delete_shape' }), write('a gone')),
        saves.save('b', change({ type: 'chat' }), write('b new'))
    ];
    await vi.advanceTimersByTimeAsync(30_000);
    expect(saved).toEqual([]);
    isAway = false;
    await vi.advanceTimersByTimeAsync(4_000);
    expect(await Promise.all(all)).toEqual(['saved', 'saved', 'saved', 'saved']);
    expect(saved.filter(s => s[0] === 'a')).toEqual(['a new', 'a changed', 'a gone']);
    expect(saved).toContain('b new');
});

it('gives up after a minute, together with what waited behind it, and the next change starts afresh', async () => {
    const saves = new Saves();
    const first = saves.save('a', change({ type: 'chat' }), write('new')), second = saves.save('a', change(), write('changed'));
    await vi.advanceTimersByTimeAsync(61_000);
    expect(await Promise.all([first, second])).toEqual(['away', 'away']);
    isAway = false;
    expect(await saves.save('a', change({ type: 'chat' }), write('again'))).toBe('saved');
    expect(saved).toEqual(['again']);
});

it('something wrong with the data fails at once, and does not hold up the next change', async () => {
    const saves = new Saves();
    isAway = false;
    const bad = saves.save('a', change(), async () => { throw away('P2003'); });
    const next = saves.save('a', change({ from: other }), write('next'));
    await expect(bad).rejects.toMatchObject({ code: 'P2003' });
    expect(await next).toBe('saved');
});

it('only the newest of the waiting changes of one window is saved, but never instead of one of somebody else', async () => {
    const saves = new Saves();
    const all = [1, 2, 3].map(n => saves.save('a', change(), write(`mine ${n}`)));
    all.push(saves.save('a', change({ from: other }), write('theirs')));
    isAway = false;
    await vi.advanceTimersByTimeAsync(4_000);
    await Promise.all(all);
    expect(saved).toEqual(['mine 3', 'theirs']);
});

it('what another server saved later is not saved over', async () => {
    const saves = new Saves();
    const old = saves.save('a', change(), write('old'));
    await vi.advanceTimersByTimeAsync(100);
    saves.overtake('a', Date.now() - 1000); // from before it: changes nothing
    const newer = saves.save('b', change(), write('newer'));
    saves.overtake('b', Date.now() - 1000);
    saves.overtake('a', Date.now());
    isAway = false;
    await vi.advanceTimersByTimeAsync(4_000);
    expect(await Promise.all([old, newer])).toEqual(['saved', 'saved']);
    expect(saved).toEqual(['newer']);
});

it('never starts a second try while the first one hangs', async () => {
    const saves = new Saves();
    let tries = 0;
    let finish = () => {};
    const hanging = saves.save('a', change(), () => { tries++; return new Promise<void>(done => { finish = done; }); });
    const next = saves.save('a', change({ from: other }), write('next'));
    isAway = false;
    await vi.advanceTimersByTimeAsync(300_000);
    expect(tries).toBe(1);
    expect(saved).toEqual([]);
    finish();
    expect(await Promise.all([hanging, next])).toEqual(['saved', 'saved']);
});

it('holds only so much while the database is away, and as much as before while it is not', async () => {
    const saves = new Saves(60_000, 100_000);
    isAway = false;
    const slow = Array.from({ length: 5 }, (_, i) => saves.save(i, change({ size: 50_000 }), () => new Promise<void>(done => setTimeout(done, 100))));
    await vi.advanceTimersByTimeAsync(100);
    expect(await Promise.all(slow)).toEqual(Array(5).fill('saved'));

    isAway = true;
    const all = [saves.save('first', change(), write('first'))];
    await vi.advanceTimersByTimeAsync(1);
    for (let i = 0; i < 1000; i++) all.push(saves.save(`s${i}`, change({ size: 1_000 }), write('small')));
    isAway = false;
    await vi.advanceTimersByTimeAsync(4_000);
    const outcomes = await Promise.all(all);
    expect(outcomes.filter(o => o === 'saved')).toHaveLength(saved.length);
    expect(saved.length).toBeLessThan(35);
    expect(outcomes.filter(o => o === 'away').length).toBeGreaterThan(960);
    // Everything was let go again
    expect(await saves.save('later', change({ size: 90_000 }), write('later'))).toBe('saved');
});

it('holds only so much too when the connections hang, but refuses nothing that no browser brings again', async () => {
    const saves = new Saves(60_000, 100_000);
    const hang = () => new Promise<void>(() => {});
    void saves.save('first', change({ size: 90_000 }), hang);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await saves.save('second', change({ size: 90_000 }), hang)).toBe('away');
    isAway = false;
    expect(await saves.save('third', change({ size: 90_000, kept: false }), write('old site'))).toBe('saved');
});

it('when the server stops, only what no browser brings again is tried on', async () => {
    const saves = new Saves();
    const kept = saves.save('a', change(), write('kept')), old = saves.save('b', change({ kept: false }), write('old site'));
    await vi.advanceTimersByTimeAsync(100);
    saves.stop();
    isAway = false; // the next server has something newer by now
    await vi.advanceTimersByTimeAsync(3_600);
    expect(await kept).toBe('away');
    await vi.advanceTimersByTimeAsync(4_000);
    expect(await old).toBe('saved');
    expect(saved).toEqual(['old site']);
});
