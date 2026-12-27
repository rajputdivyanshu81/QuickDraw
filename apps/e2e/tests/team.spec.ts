import { expect, nameOf, test } from './people';

test('a second person joins a team with the link', async ({ person, idOf }) => {
    const ann = await person('ann'), bob = await person('bob'), cleo = await person('cleo');
    await ann.goto('/interviews/team');
    await ann.getByLabel('Name of the team').fill('Acme hiring');
    await ann.getByRole('button', { name: 'Make the team' }).click();
    await expect(ann.getByRole('heading', { name: 'Acme hiring' })).toBeVisible();
    await ann.getByRole('button', { name: 'Make an invite link' }).click();
    const link = await ann.getByRole('textbox', { name: 'Invite link' }).inputValue();

    // On the other API server
    await bob.goto(link);
    await bob.getByRole('button', { name: 'Join the team' }).click();
    await expect(bob.getByRole('heading', { name: 'Acme hiring' })).toBeVisible();
    await expect(bob.getByText('You are a member.')).toBeVisible();
    await expect(bob.getByRole('heading', { name: 'Invite someone' })).toHaveCount(0);

    // Each link is for one person
    await cleo.goto(link);
    await cleo.getByRole('button', { name: 'Join the team' }).click();
    await expect(cleo.getByRole('heading', { name: "You can't join with this link" })).toBeVisible();

    await ann.reload();
    const people = ann.getByRole('region', { name: 'People' }).getByRole('listitem');
    await expect(people).toHaveCount(2);
    await expect(people.filter({ hasText: nameOf(idOf('bob')) })).toContainText('Member');
});
