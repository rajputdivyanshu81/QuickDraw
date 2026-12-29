import type { Page } from '@playwright/test';
import { expect, test } from './ai';

const PROBLEM = 'Two Sum';
const WRONG = `function twoSum(nums: number[], target: number): number[] {
    return [0, 0];
}`;
const RIGHT = `function twoSum(nums: number[], target: number): number[] {
    const seen = new Map<number, number>();
    for (let i = 0; i < nums.length; i++) {
        const other = seen.get(target - nums[i]);
        if (other !== undefined) return [other, i];
        seen.set(nums[i], i);
    }
    return [];
}`;

const editor = (page: Page) => page.getByRole('textbox', { name: /^Code in / });
const hints = (page: Page) => page.getByRole('log', { name: 'Hints' });
/** Only what they should see is asked for, so this fails when one of them is hidden. */
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** Replaces the whole code, like pasting over it. */
async function write(page: Page, code: string) {
    await editor(page).click();
    await page.keyboard.press('Control+A');
    await page.keyboard.insertText(code);
}

/** Runs in the page: writes down the recordings that people hear. */
function listen() {
    const heard: string[] = [], play = HTMLMediaElement.prototype.play;
    Object.assign(globalThis, { heardSounds: heard });
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
        const playing = play.call(this), sound = this.getAttribute('src');
        // Not the one without a sound, which only asks the browser for the permission
        if (sound && !this.muted) void playing.then(() => heard.push(sound), () => {});
        return playing;
    };
}
const heardSounds = (page: Page) => page.evaluate(() => (globalThis as unknown as { heardSounds: string[] }).heardSounds);

/** Opens the problem, in a language that runs without another server. */
async function practise(page: Page) {
    await page.addInitScript(listen);
    // Their code runs in a frame that has no storage
    await page.addInitScript(() => { if (origin !== 'null') localStorage.setItem('quickdraw:practice-language', 'typescript'); });
    await page.goto('/problems/two-sum');
    await expect(page.getByRole('heading', { name: PROBLEM })).toBeVisible();
    await expect(editor(page)).toContainText('twoSum');
}

test('hints after failed runs, an answer, and nothing more after the solution', async ({ talker, ai: { services } }) => {
    const ann = await talker('ann');
    const others: string[] = [];
    ann.on('request', request => { if (request.url().includes('livekit')) others.push(request.url()); });
    await practise(ann);
    // Nobody interviews somebody who practises DSA
    await expect(ann.getByRole('button', { name: /AI voice|AI is on|AI interviewer/ })).toHaveCount(0);

    const before = services.asked.length, asked = () => services.asked.slice(before);
    services.answer = () => 'Your code always gives the same two places. Which numbers of the first test add up to 9?';
    await button(ann, 'AI hints').click();
    await expect(hints(ann)).toBeVisible();
    await write(ann, WRONG);
    for (let run = 1; run <= 3; run++) {
        expect(asked(), `hints after ${run - 1} runs`).toHaveLength(0);
        await button(ann, 'Run').click();
        await expect(ann.getByRole('heading', { name: '0 of ' })).toBeVisible();
    }

    // It comes by itself, and says where it is
    await button(ann, 'Problem').click();
    await expect(ann.getByText('I added a hint about the failing test.')).toBeVisible();
    await expect.poll(() => heardSounds(ann)).toEqual(['/sounds/hint-failing-test.mp3']);
    const { system, messages } = asked()[0]!, sent = messages.at(-1)!.text;
    expect(system).toContain('Never write code');
    for (const part of [PROBLEM, '2|     return [0, 0];', 'The first test that failed is test 1', 'Their tests failed several times in a row.']) expect(sent).toContain(part);
    await button(ann, 'Show it').click();
    await expect(hints(ann)).toContainText('Which numbers of the first test add up to 9?');

    // They write back
    services.answer = () => 'Yes. Think about what you could remember while you go through the list.';
    await ann.getByRole('textbox', { name: 'Write back' }).fill('Is it 2 and 7?');
    await ann.keyboard.press('Enter');
    await expect(hints(ann)).toContainText('Think about what you could remember');
    expect(asked()).toHaveLength(2);
    expect(asked()[1]!.messages.at(-1)!.text).toMatch(/You: Your code always gives[^]*They: Is it 2 and 7\?[^]*Answer the last thing they wrote\./);

    await write(ann, RIGHT);
    await button(ann, 'Submit').click();
    await expect(ann.getByRole('heading', { name: 'Accepted' })).toBeVisible();
    expect(asked()).toHaveLength(2);
    expect(others, 'DSA practice has no voice').toEqual([]);
});

test('a hint after three quiet minutes, and at most two for somebody who went away', async ({ talker, ai: { services } }) => {
    const ann = await talker('ann');
    await ann.clock.install();
    await practise(ann);
    const before = services.asked.length, asked = () => services.asked.length - before;
    let hint = 'What do you need to know about each number?';
    services.answer = () => hint;
    await button(ann, 'AI hints').click();
    await write(ann, WRONG);

    await ann.clock.runFor('02:30');
    // Reading the problem is not being stuck. The browser tells the page about scrolling a moment later.
    await ann.mouse.move(200, 300);
    const scrolled = ann.evaluate(() => new Promise<void>(done => addEventListener('wheel', () => done(), { once: true })));
    await ann.mouse.wheel(0, 100);
    await scrolled;
    await ann.clock.runFor('02:30');
    // And nobody is stuck while the computer sleeps
    await ann.clock.fastForward('10:00');
    await ann.clock.runFor('02:30');
    expect(asked()).toBe(0);

    await ann.clock.runFor('00:40');
    await expect(hints(ann)).toContainText(hint);
    expect(services.asked.at(-1)!.messages.at(-1)!.text).toContain('They have done nothing for some minutes');
    // The next sound would stop this one before it begins, because these three minutes take no time
    await expect.poll(() => heardSounds(ann)).toEqual(['/sounds/hint-added.mp3']);
    hint = 'Which number would you need for the first one?';
    await ann.clock.runFor('03:05');
    await expect(hints(ann)).toContainText(hint);
    await expect.poll(() => heardSounds(ann)).toEqual(['/sounds/hint-added.mp3', '/sounds/hint-another.mp3']);

    await ann.clock.runFor('06:10');
    expect(asked()).toBe(2);

    // They are back
    await ann.keyboard.press('ArrowRight');
    await ann.clock.runFor('03:05');
    await expect.poll(asked).toBe(3);
});

test('hints need an own AI key, and an error of the AI is said once', async ({ talker, ai: { services } }) => {
    const ann = await talker('ann', { ai: null });
    await practise(ann);
    await button(ann, 'AI hints').click();
    await expect(ann.getByRole('link', { name: 'Add your AI key' })).toBeVisible();
    await expect(button(ann, 'Give me a hint')).toBeDisabled();

    const bob = await talker('bob');
    await practise(bob);
    services.answer = () => 401;
    await button(bob, 'AI hints').click();
    await button(bob, 'Give me a hint').click();
    await expect(hints(bob).getByRole('alert')).toContainText('key');
    services.answer = () => 'What goes in, and what should come out?';
    await button(bob, 'Give me a hint').click();
    await expect(hints(bob)).toContainText('What goes in, and what should come out?');
});
