import { consoleErrors, expect, test } from './people';

/** Looks like the secret of an invitation. Nobody made it. */
const TOKEN = 'A'.repeat(43);

test('the first page opens without an account', async ({ visitor }) => {
    const page = await visitor();
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Draw anything. Defend everything.' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sign up' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'My boards' })).toHaveCount(0);

    await page.getByRole('link', { name: 'Log in' }).click();
    await expect(page).toHaveURL(/\/signin$/);
    await expect(page.getByLabel('Person of the tests')).toBeVisible();
    expect(consoleErrors(page)).toEqual([]);
});

test('a page of your own asks you to log in, and then opens', async ({ visitor, idOf }) => {
    const page = await visitor();
    await page.goto('/boards');
    await expect(page).toHaveURL(/\/signin\?redirect_url=/);
    await page.getByLabel('Person of the tests').fill(idOf('ann'));
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
    await expect(page.getByText('No boards yet.')).toBeVisible();
    expect(consoleErrors(page)).toEqual([]);
});

test('an invitation can be read without an account', async ({ visitor }) => {
    const page = await visitor();
    await page.goto(`/invite#${TOKEN}`);
    await expect(page.getByRole('heading', { name: "You're invited to an interview" })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Join the interview' })).toHaveCount(0);
    // The secret does not stay in the address, where others could read it
    await expect(page).toHaveURL(/\/invite$/);

    const team = await visitor();
    await team.goto('/invite/team');
    await expect(team.getByRole('heading', { name: 'No invite here' })).toBeVisible();
    for (const each of [page, team]) expect(consoleErrors(each)).toEqual([]);
});
