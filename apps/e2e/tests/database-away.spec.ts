import { startCopy } from '../stack/servers';
import { databaseWithSwitch } from '../stack/switch';
import { drag, drawRectangle, expectDrawing, expectNoDrawing, newBoard, pickTool, shareLink, waitForBoard } from './board';
import { addresses, expect, test } from './people';

test('what somebody draws while the database is away is saved when it is back', async ({ person }) => {
    test.setTimeout(90_000);
    const { database, redis } = addresses(), between = await databaseWithSwitch(database);
    const server = await startCopy('ws-backend', 'ws-backend-without-database', { database: between.address, redis });
    try {
        const ann = await person('ann', server.url.replace('http', 'ws')), bob = await person('bob');
        await newBoard(ann);
        await bob.goto(await shareLink(ann, 'Can edit'));
        await waitForBoard(bob);
        await drawRectangle(ann, { x: 200, y: 150 }, { x: 260, y: 230 });
        await drawRectangle(ann, { x: 200, y: 300 }, { x: 260, y: 380 });
        await expectDrawing(bob, { x: 200, y: 190 });
        await expectDrawing(bob, { x: 200, y: 340 });

        between.off();
        const notSaved = ann.getByText('Your last changes are not saved yet.');
        await drawRectangle(ann, { x: 420, y: 150 }, { x: 480, y: 230 });
        await pickTool(ann, 'Select (V)');
        await drag(ann, { x: 200, y: 340 }, { x: 320, y: 340 });
        await expectDrawing(ann, { x: 420, y: 190 });
        await expect(notSaved).toBeVisible({ timeout: 20_000 });
        // Others see only what is saved
        await expectNoDrawing(bob, { x: 420, y: 190 });

        between.on();
        await expect(notSaved).toBeHidden({ timeout: 20_000 });
        for (const page of [ann, bob]) {
            await page.reload();
            await expectDrawing(page, { x: 200, y: 190 });
            await expectDrawing(page, { x: 420, y: 190 });
            await expectDrawing(page, { x: 320, y: 340 });
            await expectNoDrawing(page, { x: 200, y: 340 });
        }
    } finally {
        await server.stop();
        between.close();
    }
});
