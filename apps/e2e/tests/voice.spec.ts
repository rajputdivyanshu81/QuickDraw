import type { Page } from '@playwright/test';
import type { Asked } from '../pretend-ai/services';
import { expect as usual, GROQ, say, soundsIn, talk, test, timesAskedForMicrophone } from './ai';
import { drag, newBoard, pickTool, waitForBoard, writeOnBoard } from './board';

test.skip(!process.env.E2E_LIVEKIT_URL, 'The AI interviewer needs LiveKit on this computer, see README.md');
test.use({ withVoice: true });
test.setTimeout(240_000);

/** The AI interviewer needs much memory. Where there is little, everything takes longer. */
const expect = usual.configure({ timeout: 30_000 });
/** A program for each call starts first, and that takes long on a busy computer. */
const FIRST_WORDS = { timeout: 90_000 };
/** LiveKit waits 20 seconds for somebody to come back. */
const EMPTY = { timeout: 40_000 };

const room = (page: Page) => page.getByRole('navigation', { name: 'Room' });
const panel = (page: Page) => room(page).getByRole('heading', { name: 'AI interviewer' });
const openScreen = (page: Page, name: 'HLD' | 'LLD' | 'DSA') => page.getByRole('group', { name: 'Your screen' }).getByRole('button', { name }).click();
/** What this person says from now on reaches the call. */
const hasOpenMicrophone = (page: Page) => expect(room(page).getByRole('button', { name: 'Microphone', pressed: true })).toBeVisible();

/** What the AI says. Before that, it is asked for the number in a picture. hook.mjs makes sure that this is always the same one. */
const says = (words: string, { canSee = true } = {}) => ({ messages }: Asked) =>
    messages.at(-1)!.text.includes('Which number is in this picture?') ? canSee ? '7777' : 'no' : words;
/** Everything that the AI got with one question, also the work. */
const all = ({ messages }: Asked) => messages.map(({ text }) => text).join('\n');
const picturesIn = ({ messages }: Asked) => messages.flatMap(({ pictures }) => pictures);

test('in practice the AI interviewer sees the board and asks about it by itself', async ({ talker, ai }) => {
    const { services } = ai, ann = await talker('ann');
    services.answer = says('Why is there only one load balancer?');
    await newBoard(ann);
    await openScreen(ann, 'HLD');
    await writeOnBoard(ann, { x: 150, y: 200 }, 'Load balancer');
    await pickTool(ann, 'Pencil (P)');
    await drag(ann, { x: 150, y: 300 }, { x: 250, y: 340 });

    await room(ann).getByRole('button', { name: 'AI voice' }).click();
    await expect(panel(ann)).toBeVisible();
    await expect.poll(() => services.spoken, FIRST_WORDS).toContainEqual(expect.stringContaining('I can see your board'));
    await expect.poll(() => soundsIn(ann)).toBe(1);

    await say(ann, ai, 'What do you see?');
    await expect.poll(() => services.spoken).toContain('Why is there only one load balancer?');
    const asked = services.asked.at(-1)!, heard = services.heard.length;
    expect(asked.system).toContain('high-level design');
    expect(asked.messages.at(-1)!.text).toContain('What do you see?');
    expect(all(asked)).toContain('Board:\nOnly counted, because words cannot show it: 1 freehand stroke\n\nNot joined to anything:\nLoad balancer\n');

    // Nobody says anything about this one. What words cannot show is in a picture.
    await expect(room(ann).getByText('It sees your board')).toBeVisible();
    services.answer = says('What is the cache for?');
    await writeOnBoard(ann, { x: 150, y: 400 }, 'Cache');
    // After 8 quiet seconds
    await expect.poll(() => services.spoken).toContain('What is the cache for?');
    expect(services.heard).toHaveLength(heard);
    const byItself = services.asked.at(-1)!;
    expect(all(byItself)).toContain('Load balancer\nCache');
    // The first bytes of every JPEG
    expect(picturesIn(byItself)).toEqual([expect.stringMatching(/^\/9j\//)]);

    await room(ann).getByRole('button', { name: 'Leave' }).click();
    await expect(panel(ann)).toBeHidden();
    await expect.poll(ai.calls, EMPTY).toEqual([]);
});

test('an AI that cannot see reads the code, and still knows everything after a reload', async ({ talker, ai }) => {
    const { services } = ai, ann = await talker('ann', { ai: GROQ });
    services.answer = says('Which class owns the spots?', { canSee: false });
    await newBoard(ann);
    await openScreen(ann, 'LLD');
    await ann.getByRole('tab', { name: 'Code' }).click();
    await ann.getByRole('textbox', { name: /^Code in / }).click();
    await ann.keyboard.insertText('class ParkingLot {}');

    await room(ann).getByRole('button', { name: 'AI voice' }).click();
    await expect.poll(() => services.spoken, FIRST_WORDS).toContainEqual(expect.stringContaining('Let us start with the requirements'));
    await expect.poll(() => soundsIn(ann)).toBe(1);
    await expect(room(ann).getByText('It cannot see handwriting and pictures.')).toBeVisible();
    await say(ann, ai, 'This is my first class.');
    await expect.poll(() => services.spoken).toContain('Which class owns the spots?');
    const asked = services.asked.at(-1)!;
    expect(asked.company).toBe('api.groq.com');
    expect(asked.system).toContain('low-level design');
    expect(all(asked)).toContain('class ParkingLot {}');
    expect(picturesIn(asked)).toEqual([]);

    services.answer = says('And who pays?', { canSee: false });
    await ann.reload();
    await waitForBoard(ann);
    await room(ann).getByRole('button', { name: 'AI voice' }).click();
    await hasOpenMicrophone(ann);
    await say(ann, ai, 'I am back.');
    await expect.poll(() => services.spoken).toContain('And who pays?');
    expect(all(services.asked.at(-1)!)).toContain('This is my first class.');

    await room(ann).getByRole('button', { name: 'Leave' }).click();
    await expect.poll(ai.calls, EMPTY).toEqual([]);
});

test('the interviewer starts the AI, pauses it, and Finish ends it for everybody', async ({ talker, ai }) => {
    const { services } = ai, ann = await talker('ann'), bob = await talker('bob', { ai: null });
    ann.on('dialog', dialog => dialog.accept());
    services.answer = says('How much time does that take?');

    await ann.goto('/interviews/schedule');
    await ann.getByLabel('Title').fill('First round');
    await ann.getByRole('switch', { name: 'AI interviewer' }).check();
    await ann.getByRole('button', { name: 'Book interview' }).click();
    const link = await ann.getByLabel('Candidate invite link').inputValue();
    const page = await ann.getByRole('link', { name: 'Open its page' }).getAttribute('href');
    await ann.goto(`/canvas/${page!.split('/').at(-1)}?interview=1`);
    await waitForBoard(ann);
    await bob.goto(link);
    await bob.getByRole('button', { name: 'Join the interview' }).click();
    await waitForBoard(bob);
    await expect(bob.getByText('An AI interviewer will take part.')).toBeVisible();

    // It waits for the start, and then for a problem
    const tools = ann.getByRole('region', { name: 'AI interviewer' }), needs = tools.getByRole('list', { name: 'What the AI interviewer needs' });
    await expect(needs).toContainText('Show a problem first');
    await ann.getByRole('button', { name: 'Start interview' }).click();
    await openScreen(ann, 'DSA');
    await expect(bob.getByRole('heading', { name: 'Your interviewer will start soon' })).toBeHidden();
    await expect(needs).toContainText('Show a problem first');
    for (const person of [ann, bob]) await expect(panel(person)).toBeHidden();
    expect(await ai.calls()).toEqual([]);

    // The interviewer only listens. The candidate decides about the microphone.
    await ann.getByRole('combobox', { name: 'Problem' }).selectOption({ label: 'Two Sum' });
    await expect(panel(ann)).toBeVisible();
    await expect(needs).toContainText('Problem: Two Sum');
    expect(await timesAskedForMicrophone(bob)).toBe(0);
    await bob.getByRole('button', { name: 'Join with microphone' }).click();
    await expect.poll(() => services.spoken, FIRST_WORDS).toContainEqual(expect.stringContaining('Please read the problem'));
    for (const person of [ann, bob]) await expect.poll(() => soundsIn(person)).toBe(1);
    expect(await timesAskedForMicrophone(ann)).toBe(0);
    await expect(bob.getByRole('switch')).toHaveCount(0);
    await expect(bob.getByRole('button', { name: 'Pause AI' })).toHaveCount(0);

    await say(bob, ai, 'I would use a hash map.');
    await expect.poll(() => services.spoken).toContain('How much time does that take?');
    const asked = services.asked.at(-1)!;
    expect(asked.system).toContain('coding interview');
    expect(all(asked)).toContain('Problem:\nTwo Sum (Easy)');

    // While it is paused nothing reaches speech recognition, also after a reload of the candidate
    await tools.getByRole('button', { name: 'Pause AI' }).click();
    await expect(tools.getByRole('button', { name: 'Go on' })).toBeVisible();
    await expect(room(bob).getByText(/paused/i)).toBeVisible();
    const seconds = services.secondsHeard, heard = services.heard.length, spoken = services.spoken.length;
    await talk(bob);
    const reload = async () => {
        await bob.reload();
        await bob.getByRole('button', { name: 'Join with microphone' }).click();
        await hasOpenMicrophone(bob);
    };
    await reload();
    await expect(room(bob).getByText(/paused/i)).toBeVisible();
    await talk(bob);
    expect([services.secondsHeard, services.heard.length, services.spoken.length]).toEqual([seconds, heard, spoken]);

    services.answer = says('Where are you with your solution now?');
    await tools.getByRole('button', { name: 'Go on' }).click();
    await expect.poll(() => services.spoken).toContain('Where are you with your solution now?');

    // The interviewer saves minutes. The AI goes on without them, and remembers everything.
    await room(ann).getByRole('button', { name: 'Stop listening' }).click();
    await expect(panel(ann)).toBeHidden();
    await reload();
    await say(bob, ai, 'I have written the loop.');
    await expect.poll(() => all(services.asked.at(-1)!)).toContain('I have written the loop.');
    expect(all(services.asked.at(-1)!)).toContain('I would use a hash map.');

    const progress = ann.getByRole('region', { name: 'Interview progress' });
    await progress.getByRole('button', { name: 'Extend' }).click();
    await progress.getByRole('button', { name: 'Finish' }).click();
    await expect(panel(bob)).toBeHidden();
    // Not after 2 minutes, which is how long a call of an interview waits for somebody to come back
    await expect.poll(ai.calls, EMPTY).toEqual([]);
});
