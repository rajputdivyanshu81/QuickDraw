import { addPicture, drawRectangle, expectDrawing, expectNoDrawing, greenPicture, middleOf, newBoard, shareLink, waitForBoard } from './board';
import { expect, socketOf, test } from './people';

/** The largest picture that a board takes, as in packages/common/src/limits.ts */
const LARGEST = 24_000_000;

test.setTimeout(120_000);

// The servers of the tests have no store for pictures, so these are inside their drawings
for (const [name, bytes] of [['a picture', undefined], ['the largest picture', LARGEST]] as const) {
    test(`${name} is seen by the other person, and is still there later`, async ({ person }) => {
        // 32 MB go through two servers and the database
        const patiently = { timeout: bytes ? 40_000 : 10_000 };
        const ann = await person('ann'), bob = await person('bob');
        await newBoard(ann);
        const link = await shareLink(ann, 'Can edit'), middle = await middleOf(ann);
        await bob.goto(link);
        await waitForBoard(bob);
        await expectNoDrawing(bob, middle);

        const connection = socketOf(ann), others = socketOf(bob)!;
        await addPicture(ann, await greenPicture(ann, bytes));
        await expectDrawing(ann, middle, patiently);
        // Bob gets it at once, and not when his page asks for the board again
        await expect.poll(() => others.got.some(message => message.type === 'chat'), patiently).toBe(true);
        await expectDrawing(bob, middle, patiently);
        expect(socketOf(ann), 'the server ended the connection').toBe(connection);

        await ann.reload();
        await expectDrawing(ann, middle, patiently);

        // Another day, when nobody has the board open any more
        await Promise.all([ann.close(), bob.close()]);
        const again = await person('ann');
        await again.goto(link);
        await expectDrawing(again, middle, patiently);
    });
}

test('a picture that is too large is refused with a message, and the board goes on', async ({ person }) => {
    const ann = await person('ann'), bob = await person('bob');
    await newBoard(ann);
    await bob.goto(await shareLink(ann, 'Can edit'));
    await waitForBoard(bob);
    const middle = await middleOf(ann), connection = socketOf(ann);

    await addPicture(ann, await greenPicture(ann, LARGEST + 1));
    const message = ann.getByRole('alert').filter({ hasText: 'This picture is too large. The largest is 24 MB.' });
    await expect(message).toBeVisible();
    await message.getByRole('button', { name: 'Close' }).click();
    await expect(message).toBeHidden();

    await drawRectangle(ann, { x: 300, y: 300 }, { x: 420, y: 380 });
    await expectDrawing(bob, { x: 300, y: 340 });
    for (const page of [ann, bob]) await expectNoDrawing(page, middle);
    expect(socketOf(ann), 'the server ended the connection').toBe(connection);
});
