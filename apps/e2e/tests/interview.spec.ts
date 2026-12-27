import type { Page } from '@playwright/test';
import { drawRectangle, expectDrawing, waitForBoard, waitForBoardToLookAt } from './board';
import { expect, nameOf, test } from './people';

const PROBLEM = 'Two Sum';
/** What the candidate draws, and its left side. */
const FROM = { x: 150, y: 300 }, TO = { x: 250, y: 380 }, SIDE = { x: 150, y: 340 };

const problems = (page: Page) => page.getByRole('combobox', { name: 'Problem' });

test('an interview from the invitation to the end', async ({ person, visitor, idOf }) => {
    const ann = await person('ann'), bob = await visitor();
    // Starting and finishing ask first
    ann.on('dialog', dialog => dialog.accept());

    await ann.goto('/interviews/schedule');
    await ann.getByLabel('Title').fill('First round');
    await ann.getByRole('button', { name: 'Book interview' }).click();
    await expect(ann.getByRole('heading', { name: 'First round is booked' })).toBeVisible();
    const link = await ann.getByLabel('Candidate invite link').inputValue();
    const page = await ann.getByRole('link', { name: 'Open its page' }).getAttribute('href');
    await ann.goto(`/canvas/${page!.split('/').at(-1)}?interview=1`);
    await waitForBoard(ann);
    await expect(ann.getByRole('heading', { name: 'Interviewer tools' })).toBeVisible();

    // The candidate is not logged in yet, and comes back to the invitation after that
    await bob.goto(link);
    await expect(bob.getByRole('heading', { name: "You're invited to an interview" })).toBeVisible();
    await bob.getByRole('main').getByRole('link', { name: 'Log in' }).click();
    await bob.getByLabel('Person of the tests').fill(idOf('bob'));
    await bob.getByRole('button', { name: 'Continue' }).click();
    await bob.getByRole('button', { name: 'Join the interview' }).click();
    await waitForBoard(bob);
    await expect(bob.getByRole('heading', { name: 'Your interviewer will start soon' })).toBeVisible();

    const seesNoTools = async () => {
        await expect(bob.getByText('Interviewer tools')).toHaveCount(0);
        await expect(bob.getByRole('button', { name: 'Start interview' })).toHaveCount(0);
        await expect(problems(bob)).toHaveCount(0);
    };
    await seesNoTools();

    // The candidate follows the interviewer
    await ann.getByRole('button', { name: 'Start interview' }).click();
    await expect(bob.getByRole('heading', { name: 'Your interviewer will start soon' })).toBeHidden();
    await ann.getByRole('group', { name: 'Your screen' }).getByRole('button', { name: 'DSA' }).click();
    await expect(bob.getByRole('heading', { name: PROBLEM })).toHaveCount(0);
    await problems(ann).selectOption({ label: PROBLEM });
    await expect(bob.getByRole('heading', { name: PROBLEM })).toBeVisible();
    await seesNoTools();

    await drawRectangle(bob, FROM, TO);
    await expectDrawing(ann, SIDE);

    // Finish is there in the last stage
    const progress = ann.getByRole('region', { name: 'Interview progress' });
    await progress.getByRole('button', { name: 'Extend' }).click();
    await progress.getByRole('button', { name: 'Finish' }).click();
    await expect(bob.getByText('Your work is saved and can no longer be changed')).toBeVisible();
    await expect(bob.getByRole('toolbar', { name: 'Drawing tools' })).toBeHidden();
    await waitForBoardToLookAt(bob);
    await expectDrawing(bob, SIDE);

    // The candidate can come back for some minutes, but only to look
    await bob.reload();
    await waitForBoardToLookAt(bob);
    await expectDrawing(bob, SIDE);
    await expect(bob.getByText('Your work is saved and can no longer be changed')).toBeVisible();
    await expect(bob.getByRole('toolbar', { name: 'Drawing tools' })).toBeHidden();
    await seesNoTools();

    await ann.reload();
    await expectDrawing(ann, SIDE);
    await ann.getByRole('button', { name: 'Interviewer tools', exact: true }).click();
    await expect(ann.getByRole('region', { name: 'People' }).getByText(nameOf(idOf('bob')))).toBeVisible();
});
