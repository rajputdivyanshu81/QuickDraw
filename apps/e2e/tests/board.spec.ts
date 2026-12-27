import { drag, drawRectangle, expectDrawing, expectLaser, expectNoDrawing, expectNoLaser, messages, newBoard, openChat, pickTool, say, shareLink, waitForBoard, waitForBoardToLookAt } from './board';
import { expect, nameOf, socketOf, test } from './people';

// The left side of the rectangle that is drawn, and the same side after it moved
const FROM = { x: 300, y: 300 }, TO = { x: 420, y: 380 };
const SIDE = { x: 300, y: 340 }, MOVED_SIDE = { x: 500, y: 340 };

test('two people on different servers draw on one board', async ({ person }) => {
    const ann = await person('ann'), bob = await person('bob');
    await newBoard(ann);
    await bob.goto(await shareLink(ann, 'Can edit'));
    await waitForBoard(bob);
    expect(new URL(socketOf(ann)!.url).port, 'they use different servers').not.toBe(new URL(socketOf(bob)!.url).port);

    await expectNoDrawing(bob, SIDE);
    await drawRectangle(ann, FROM, TO);
    await expectDrawing(ann, SIDE);
    await expectDrawing(bob, SIDE);

    await pickTool(bob, 'Select (V)');
    await drag(bob, SIDE, MOVED_SIDE);
    await expectDrawing(ann, MOVED_SIDE);
    await expectNoDrawing(ann, SIDE);

    await ann.reload();
    await expectDrawing(ann, MOVED_SIDE);
    await expectNoDrawing(ann, SIDE);

    await waitForBoard(ann);
    await pickTool(ann, 'Eraser (E)');
    await drag(ann, MOVED_SIDE, MOVED_SIDE);
    await expectNoDrawing(bob, MOVED_SIDE);
    // This one stays. After loading again it shows that the board is there, so that the erased one is really gone.
    await drawRectangle(ann, FROM, TO);
    await bob.reload();
    await expectDrawing(bob, SIDE);
    await expectNoDrawing(bob, MOVED_SIDE);
});

test('the laser of one person is seen by the other, and goes away again', async ({ person }) => {
    const ann = await person('ann'), bob = await person('bob');
    await newBoard(ann);
    await bob.goto(await shareLink(ann, 'Can edit'));
    await waitForBoard(bob);

    await expectNoLaser(bob, SIDE);
    await pickTool(ann, 'Laser Pointer');
    await expectLaser(ann, bob, SIDE);
    // Ann still has the laser in her hand, and holds still
    await expectNoLaser(bob, SIDE);
});

test('chat arrives with the name of the writer', async ({ person, idOf }) => {
    const ann = await person('ann'), bob = await person('bob');
    await newBoard(ann);
    await bob.goto(await shareLink(ann, 'Can edit'));
    await waitForBoard(bob);

    await openChat(bob);
    await say(ann, 'Shall we begin?');
    await expect(messages(bob)).toHaveText(`${nameOf(idOf('ann'))}Shall we begin?`);
    await say(bob, 'Yes');
    await expect(messages(ann)).toContainText(`${nameOf(idOf('bob'))}Yes`);
});

test('everyone knows how many people are on the board', async ({ person }) => {
    const ann = await person('ann'), bob = await person('bob'), cleo = await person('cleo');
    // The page only shows whether there is somebody else. The number itself is in the message of the server.
    const othersFor = (page: typeof ann) => expect.poll(() => socketOf(page)?.got.filter(m => m.type === 'room_people').at(-1)?.others);
    const pointers = ann.getByRole('button', { name: "Hide other people's pointers" });

    await newBoard(ann);
    const link = await shareLink(ann, 'Can edit');
    await othersFor(ann).toBe(0);
    await expect(pointers).toBeHidden();

    await bob.goto(link);
    await othersFor(ann).toBe(1);
    await othersFor(bob).toBe(1);
    await expect(pointers).toBeVisible();

    // On the same server as ann
    await cleo.goto(link);
    for (const page of [ann, bob, cleo]) await othersFor(page).toBe(2);

    await bob.close();
    await othersFor(ann).toBe(1);
    await cleo.close();
    await othersFor(ann).toBe(0);
    await expect(pointers).toBeHidden();
});

test('someone who can only look cannot draw', async ({ person }) => {
    const ann = await person('ann'), bob = await person('bob');
    await newBoard(ann);
    await drawRectangle(ann, FROM, TO);
    await bob.goto(await shareLink(ann, 'Can only look'));
    await waitForBoardToLookAt(bob);
    await expect(bob.getByText('You can only look at this board.')).toBeVisible();
    await expect(bob.getByRole('toolbar', { name: 'Drawing tools' })).toBeHidden();
    await expectDrawing(bob, SIDE);

    // Also when the browser of bob asks for it anyway
    const url = socketOf(bob)!.url, roomId = /canvas\/(\d+)/.exec(bob.url())![1]!;
    const shape = { type: 'rect', id: 'forbidden', x: MOVED_SIDE.x, y: FROM.y, width: 100, height: 80, color: '#22c55e' };
    await bob.evaluate(({ url, messages }) => new Promise<void>((resolve, reject) => {
        const socket = new WebSocket(url);
        socket.onerror = () => reject(new Error('no connection'));
        socket.onopen = () => messages.forEach(message => socket.send(JSON.stringify(message)));
        // The answer to the chat comes after the drawing was refused
        socket.onmessage = ({ data }) => { if (JSON.parse(data).type === 'group_message') resolve(); };
    }), { url, messages: [{ type: 'join_room', roomId }, { type: 'chat', roomId, message: JSON.stringify({ shape }) }, { type: 'group_message', roomId, message: 'I tried' }] });
    await openChat(ann);
    await expect(messages(ann)).toContainText('I tried');
    await expectNoDrawing(ann, MOVED_SIDE);
    await ann.reload();
    await expectDrawing(ann, SIDE);
    await expectNoDrawing(ann, MOVED_SIDE);
});

test('a removed person loses the board at once', async ({ person, idOf }) => {
    const ann = await person('ann'), bob = await person('bob'), name = nameOf(idOf('bob'));
    await newBoard(ann);
    const link = await shareLink(ann, 'Can edit');
    await bob.goto(link);
    await waitForBoard(bob);

    await ann.getByTitle('Share this board').click();
    await ann.getByRole('button', { name: `Remove ${name}` }).click();
    await ann.getByRole('button', { name: 'Yes, remove' }).click();
    await expect(ann.getByText(`${name} was removed, and the link is new.`)).toBeVisible();
    await expect(bob.getByText("You can't open this room any more.")).toBeVisible();
    await expect(bob.locator('canvas')).toBeHidden();

    // The link that bob still has does not help
    await bob.goto('/boards');
    await bob.goto(link);
    await expect(bob.getByRole('alert').filter({ hasText: /\w/ })).toBeVisible();
    await expect(bob.locator('canvas')).toBeHidden();
});
