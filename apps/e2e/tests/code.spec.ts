import type { Page } from '@playwright/test';
import { isCodeSaved } from '../stack/saved-code';
import { startCopy } from '../stack/servers';
import { newBoard, shareLink, waitForBoard } from './board';
import { addresses, expect, nameOf, socketOf, stack, test } from './people';

const editor = (page: Page) => page.getByRole('textbox', { name: /^Code in / });

/** The text without the names at the cursors of the others, which are in the same place of the page. */
const text = (page: Page) => editor(page).evaluate(element => {
    const copy = element.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('.cm-ySelectionCaret').forEach(caret => caret.remove());
    return [...copy.querySelectorAll('.cm-line')].map(line => line.textContent).join('\n');
});

const screens = (page: Page) => page.getByRole('group', { name: 'Your screen' });

async function openCode(page: Page) {
    await screens(page).getByRole('button', { name: 'LLD' }).click();
    await page.getByRole('tab', { name: 'Code' }).click();
    await expect(editor(page)).toBeVisible();
}

/** Puts it in at once, like pasting. */
async function write(page: Page, words: string) {
    await editor(page).click();
    await page.keyboard.press('Control+End');
    await page.keyboard.insertText(words);
}

const roomOf = (page: Page) => /canvas\/(\d+)/.exec(page.url())![1]!;

test('two people write in the same code', async ({ person }) => {
    const ann = await person('ann'), bob = await person('bob');
    await newBoard(ann);
    await bob.goto(await shareLink(ann, 'Can edit'));
    await waitForBoard(bob);
    await openCode(ann);
    await openCode(bob);

    // At the end and at the start, while the other one is writing too
    await editor(ann).click();
    await ann.keyboard.press('Control+End');
    await editor(bob).click();
    await bob.keyboard.press('Control+Home');
    await Promise.all([ann.keyboard.type('written by ann', { delay: 20 }), bob.keyboard.type('written by bob ', { delay: 20 })]);

    for (const page of [ann, bob]) await expect.poll(() => text(page)).toMatch(/^written by bob [^]*written by ann$/);
    const both = await text(ann);
    expect(await text(bob)).toBe(both);

    await ann.reload();
    await waitForBoard(ann);
    await ann.getByRole('tab', { name: 'Code' }).click();
    await expect.poll(() => text(ann)).toBe(both);
});

test('code is saved when the server of its writer stops at once', async ({ person }) => {
    const { database } = addresses(), words = 'written just before the end';
    const server = await startCopy('ws-backend', 'ws-backend-that-stops', addresses());
    try {
        const ann = await person('ann', server.url.replace('http', 'ws')), bob = await person('bob');
        await newBoard(ann);
        const link = await shareLink(ann, 'Can edit'), roomId = Number(roomOf(ann));
        await openCode(ann);
        // Bob's server must not have something of its own to save, or it would save this too
        await expect.poll(() => isCodeSaved(database, roomId, 'class')).not.toBeNull();
        await bob.goto(link);
        await waitForBoard(bob);
        await openCode(bob);

        await write(ann, words);
        await expect.poll(() => text(bob), { intervals: [50] }).toContain(words);
        await server.stop();
        expect(await isCodeSaved(database, roomId, words), 'the server stopped before it saved').toBe(false);
        // Her browser has it too, and would bring it back
        await ann.close();

        // The server of bob looks after 15 seconds
        await expect.poll(() => isCodeSaved(database, roomId, words), { timeout: 25_000 }).toBe(true);
        await bob.close();

        const again = await person('ann');
        await again.goto(link);
        await waitForBoard(again);
        await openCode(again);
        await expect.poll(() => text(again)).toContain(words);
    } finally {
        await server.stop();
    }
});

test('a removed person gets no more code', async ({ person, idOf }) => {
    const second = stack().ws[1]!, name = nameOf(idOf('bob'));
    // Cleo is on the server of bob, and shows when it has sent the new code
    const ann = await person('ann'), bob = await person('bob', second), cleo = await person('cleo', second);
    await newBoard(ann);
    const link = await shareLink(ann, 'Can edit'), roomId = roomOf(ann);
    for (const page of [bob, cleo]) {
        await page.goto(link);
        await waitForBoard(page);
        await openCode(page);
    }
    await openCode(ann);

    // The page of bob closes its connection when it hears that he was removed. This one stays, and listens.
    const heard = () => bob.evaluate(() => (globalThis as unknown as { heard: { type: string }[] }).heard.map(message => message.type));
    await bob.evaluate(({ url, roomId }) => {
        const messages: { type: string }[] = [], socket = new WebSocket(url);
        const ask = () => socket.send(JSON.stringify({ type: 'code_sync', roomId, stateVector: btoa('\0') }));
        Object.assign(globalThis, { heard: messages, ask });
        socket.onopen = () => { socket.send(JSON.stringify({ type: 'join_room', roomId })); ask(); };
        socket.onmessage = ({ data }) => messages.push(JSON.parse(data));
    }, { url: socketOf(bob)!.url, roomId });
    await expect.poll(heard).toContain('code_sync');
    await write(ann, 'bob may read this');
    await expect.poll(heard).toContain('code_update');

    await ann.getByTitle('Share this board').click();
    await ann.getByRole('button', { name: `Remove ${name}` }).click();
    await ann.getByRole('button', { name: 'Yes, remove' }).click();
    await expect.poll(heard).toContain('room_denied');
    await expect(bob.getByText("You can't open this room any more.")).toBeVisible();
    await ann.getByRole('dialog').getByRole('button', { name: 'Close' }).click();

    await bob.evaluate(() => (globalThis as unknown as { ask: () => void }).ask());
    await write(ann, 'bob may not read this');
    await expect.poll(() => text(cleo)).toContain('bob may not read this');
    const all = await heard();
    expect(all.slice(all.indexOf('room_denied')).filter(type => type.startsWith('code'))).toEqual([]);
});
