import type { Page } from '@playwright/test';
import { expect } from './people';

interface Place { x: number; y: number }

const canvas = (page: Page) => page.locator('canvas');
/** How Green looks on a dark board, and on a light one, which candidates have. */
const GREEN = [[0x7d, 0xd3, 0x9c], [0x1b, 0x78, 0x46]];

/** The pointer changes when the board listens to the mouse. What is drawn before that is lost. */
export const waitForBoard = (page: Page) => expect(canvas(page)).toHaveCSS('cursor', 'crosshair');
export const waitForBoardToLookAt = (page: Page) => expect(canvas(page)).toHaveCSS('cursor', 'grab');

/** Makes a new board that belongs to this person. */
export async function newBoard(page: Page) {
    await page.goto('/boards');
    await page.getByRole('button', { name: 'New board' }).click();
    await page.waitForURL(/\/canvas\/\d+/);
    await waitForBoard(page);
}

/** The link that the owner copies from the Share window. */
export async function shareLink(page: Page, access: 'Can edit' | 'Can only look') {
    await page.getByTitle('Share this board').click();
    const window = page.getByRole('dialog', { name: 'Share this board' });
    const choice = window.getByRole('radio', { name: access });
    if (!await choice.isChecked()) {
        await choice.click();
        await expect(window.getByText('Saved.')).toBeVisible();
    }
    const link = await window.getByLabel('Link to this board').inputValue();
    await window.getByRole('button', { name: 'Close' }).click();
    return link;
}

export const pickTool = (page: Page, name: string) => page.getByRole('toolbar', { name: 'Drawing tools' }).getByRole('button', { name }).click();

/** Presses at one place of the board and lets go at another. */
export async function drag(page: Page, from: Place, to: Place) {
    const { x, y } = (await canvas(page).boundingBox())!;
    await page.mouse.move(x + from.x, y + from.y);
    await page.mouse.down();
    await page.mouse.move(x + to.x, y + to.y, { steps: 5 });
    await page.mouse.up();
}

/** Draws a green rectangle. */
export async function drawRectangle(page: Page, from: Place, to: Place) {
    await pickTool(page, 'Rectangle (R)');
    await page.getByRole('button', { name: 'Green', exact: true }).click();
    await drag(page, from, to);
}

/** Whether there is something green on this line of the board. There is no other way to see a drawing: it is a picture. */
const hasGreen = (page: Page, { x, y }: Place) => canvas(page).evaluate((element, { x, y, green }) => {
    const board = element as HTMLCanvasElement, scale = board.width / board.clientWidth, size = 9;
    const { data } = board.getContext('2d')!.getImageData((x - size / 2) * scale, (y - size / 2) * scale, size * scale, size * scale);
    for (let i = 0; i < data.length; i += 4) if (green.some(color => color.every((part, channel) => Math.abs(part - data[i + channel]!) < 24))) return true;
    return false;
}, { x, y, green: GREEN });

export const expectDrawing = (page: Page, at: Place) => expect.poll(() => hasGreen(page, at), { message: `a line at ${at.x}, ${at.y}` }).toBe(true);
export const expectNoDrawing = (page: Page, at: Place) => expect.poll(() => hasGreen(page, at), { message: `no line at ${at.x}, ${at.y}` }).toBe(false);

/** Opens the chat if it is not open. */
export async function openChat(page: Page) {
    const button = page.getByTitle('Toggle Room Chat');
    if (await button.getAttribute('aria-pressed') !== 'true') await button.click();
}

export async function say(page: Page, message: string) {
    await openChat(page);
    await page.getByRole('textbox', { name: 'Message' }).fill(message);
    await page.keyboard.press('Enter');
}

export const messages = (page: Page) => page.getByRole('log', { name: 'Messages' });
