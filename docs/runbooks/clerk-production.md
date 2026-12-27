# Move the logins to Clerk's production instance

You do this once. It takes some hours of preparing on one day, and about 45 minutes on another day in which QuickDraw is closed.
Nothing is lost if you stop halfway: every part says how to go back.

Write your own domain wherever this page says **YOUR-DOMAIN**, for example `quickdraw.example`.

## What happens, in short

- Today people log in through the *development instance* of Clerk. It is meant for trying things, and allows only 100 people in new apps.
- A *production instance* is a new, empty one. We copy the people into it with Clerk's own tool.
- **Everybody gets a new user id there.** Our database knows people by that id. So we change the ids in our database once, with a script.
- Clerk does not accept addresses that end in `vercel.app` for production. You need a domain of your own first.

**What people notice**

- They have to log in again. With Google or GitHub they press the same button as before. This works if the address of their Google or
  GitHub account is confirmed, and is the confirmed one in Clerk too.
- Their boards, interviews, teams and progress are all there.
- The site has a new address, so their browser starts empty: they enter **their own AI key again** in Settings, and choose the theme and the
  camera again. Code, notes or a scorecard that a browser had not sent yet stay behind at the old address.

## Rules

- **Never paste a key into a chat, an email, a ticket or a file of this project.** Keys go only into the pages of Clerk, Vercel and Render,
  and into the question of our script. That question shows nothing while you paste.
- What the steps write down goes into the folder `C:/quickdraw-move`, outside of the project and of OneDrive. The files of Clerk's tool have names and
  addresses of people.

## You need

- A domain that you own, and a login to the place where its DNS records are.
- Your logins for Clerk, Vercel, Render, Neon, GitHub and Google Cloud.
- Node 22.18 or newer: `node --version`. In the folder of the project, run `pnpm install` once.
- **Use PowerShell, or the terminal in VS Code**, in the main folder of the project. The window of Git Bash would show passwords while you paste them, so
  the scripts refuse to ask there.
- Once, in the window that you use: `mkdir C:/quickdraw-move`. And in **every** new window, so that Clerk's tool writes there and not into the project:
  `$env:CLERK_MIGRATE_DIR = "C:/quickdraw-move/clerk"`

---

## Part 1. Prepare (any day, about 2 hours and up to 2 days of waiting)

Nothing changes for people in this part.

1. **Add the domain to Vercel.** Vercel > your project > Settings > Domains > Add > `YOUR-DOMAIN`. Vercel shows a DNS record. Add it where your
   domain is. *You should see:* a blue tick at the domain, and QuickDraw at `https://YOUR-DOMAIN`. Leave the old address as it is.
2. **Make the production instance.** Clerk dashboard > the word *Development* at the top > *Create production instance* > **Clone development
   settings** > type `YOUR-DOMAIN`. *You should see:* the word *Production* at the top, and a list of things that are still missing.
3. **DNS records.** Clerk > Domains. Add every record of that list where your domain is. On Cloudflare, set each of them to *DNS only* (grey cloud).
   Wait until all have a tick. This can take minutes, or up to 48 hours.
4. **Google.** Clerk > SSO connections > Google > *Use custom credentials*. Clerk shows an *Authorized Redirect URI*. In
   [Google Cloud](https://console.cloud.google.com/) > APIs & Services > Credentials > Create OAuth client > *Web application*: put `https://YOUR-DOMAIN`
   under origins, and the address from Clerk under redirect URIs. Copy the client ID and the secret into Clerk. Then *OAuth consent screen* >
   **Publish app**. Without that only people on your test list can log in.
5. **GitHub.** Clerk > SSO connections > GitHub > *Use custom credentials*. In GitHub > Settings > Developer settings > OAuth Apps > New: homepage
   `https://YOUR-DOMAIN`, callback address from Clerk. Copy the ID and a new secret into Clerk.
6. **The login token has to look the same.** Clerk > Sessions > *Customize session token*. Compare Development and Production. If one has claims
   and the other has none, copy them. (Clerk does not copy connections, integrations and paths, so look at those pages too.)
7. Press **Deploy certificates** on the home page of the production instance. *You should see:* no missing things any more.

**Go back:** nothing to do. You can delete the production instance.

## Part 2. Practise (about 1 hour, nothing changes for people)

You try everything on a copy of the database.

1. **Make a copy.** Neon > your project > Branches > *New branch*, name `practice`, with the data of now. It takes some seconds.
   Press *Connect*, choose the branch, turn **Connection pooling off**, and copy the address. It looks like
   `postgresql://neondb_owner:PASSWORD@ep-....neon.tech/neondb?sslmode=require`.
2. Take the password out of that address, and keep it for the question of the script:
   `postgresql://neondb_owner@ep-....neon.tech/neondb`. Below this is **PRACTICE-DATABASE**. Compare the part `ep-...` with the live one: it must be
   another one. **The scripts show this host before they ask. Read it every time**: the database has the same name (`neondb`) in both.
3. **Install the tool of Clerk:**

   ```powershell
   npm install -g clerk
   clerk auth login        # opens the browser
   clerk link              # choose QuickDraw
   ```
4. **Copy the people.** Do people have passwords? Look at Clerk > Development > User & authentication.
   - *No passwords:* `clerk migrate export clerk --instance dev`. It shows an id of this run, the RUN-ID.
     Then look first: `clerk migrate import RUN-ID --instance prod --dry-run`
   - *With passwords:* export the users as CSV in the dashboard (Settings of the development instance), because only that file has the passwords.
     Then: `clerk migrate import C:/quickdraw-move/users.csv --source clerk --instance prod --dry-run`

   *You should see:* how many people can be copied. If some are refused, it says why. Then the same command with `--yes` in place of `--dry-run`.
   Note the id of this second run: IMPORT-ID. `clerk migrate runs IMPORT-ID` lists who was left out.
5. **Find the new ids:**

   ```powershell
   node packages/db/scripts/clerk-id-map.ts --out C:/quickdraw-move/people-practice.json
   ```

   It asks for the secret keys of both instances (Clerk > API keys). *You should see:* how many people have a new id. The file has only ids.
6. **Count first.** This changes nothing:

   ```powershell
   node packages/db/scripts/move-user-ids.ts --database "PRACTICE-DATABASE" --people C:/quickdraw-move/people-practice.json
   ```

   Type the name of the database, then its password. *You should see:* the number of people and of rows for each table, and
   "This was only a count".
7. Read the next section if it shows accounts without a login. Then **do it on the copy**: the same command with `--run` at the end.
   *You should see:* "Done. All ids are changed."
8. Run the same command once more. *You should see:* "There was nothing left to change."
9. Try the way back too: the same command with `--run --back`. If it names people who are only in production, add `--leave-behind NUMBER`.
10. **Clean up.** Delete the branch `practice` in Neon, and `people-practice.json` and `users.csv`. Then empty the production instance again:
    `clerk migrate undo IMPORT-ID --dry-run`, and with `--yes`. **After this the old file with ids is worthless**, because the next import makes new ids.

### People who are missing

The script stops when somebody has an account in the database and would have no login. It shows their ids. Look an id up in Clerk > Users:

| What you find | What to do |
|---|---|
| Not in Clerk at all | The login is gone already. Nobody can open this account today either. You can leave it. |
| In development, not in production | The import left them out. `clerk migrate runs IMPORT-ID` says why. Repair it, or ask the person to sign up again. |
| In production with another address | They signed up themselves. If you are sure that it is the same person, add the pair to `"people"` in the file, and take both ids out of `"onlyOld"` and `"onlyNew"`. **Be sure:** a wrong pair gives one person the boards of another. |

When only people are left whom you want to leave, add `--leave-behind NUMBER` with exactly that number. Their data stays in the database.

## Part 3. The day (about 45 minutes, QuickDraw is closed)

Choose a time without an interview, also none in the two hours after it. Nobody may be in a video call: who is in a call
is known by the old id, and could not be removed any more. Tell people a day before.

| | Step | Minutes |
|---|---|---|
| 1 | GitHub > Actions > *Interview reminders* > **Run workflow**. It finishes deletions that somebody left halfway. Wait for the green tick. Then the menu `...` > **Disable workflow**. | 3 |
| 2 | Render > `http-backend` > Settings > **Suspend**. The same for `ws-backend`. *You should see* "Suspended" at both. From now on nobody can save anything. | 2 |
| 3 | Neon > Branches > New branch, name `before-clerk`. This is your way back. | 1 |
| 4 | Export and import the people again, as in part 2, step 4. Both now, so that nobody new is missing. | 5 |
| 5 | `node packages/db/scripts/clerk-id-map.ts --out C:/quickdraw-move/people.json` | 2 |
| 6 | Count: `node packages/db/scripts/move-user-ids.ts --database "LIVE-DATABASE" --people C:/quickdraw-move/people.json`. LIVE-DATABASE is the address of the main branch, without pooling and without the password. Compare the numbers with your practice. They should be about the same. | 3 |
| 7 | The same with `--run`. *You should see* "Done. All ids are changed." If it says that other programs are connected, a server still runs: look at step 2, and close the SQL editor of Neon. | 2 |
| 8 | Render: `http-backend` > Environment: `CLERK_SECRET_KEY` = the secret key of **production**, `CLERK_PUBLISHABLE_KEY` = the publishable one, `SITE_URL` = `https://YOUR-DOMAIN`. `ws-backend`: `CLERK_SECRET_KEY`. Both: `LOGIN_SITES` = `https://YOUR-DOMAIN`, so that only logins from your own site count. | 5 |
| 9 | Vercel > Settings > Environment Variables, only for *Production*: `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`. Then Deployments > the newest > `...` > **Redeploy**. The first key is built into the site, so without this step nothing changes. | 6 |
| 10 | Only if pictures are kept at Cloudflare R2: allow the new site there. If Terraform made the bucket, add `https://YOUR-DOMAIN` to `site_origins` in `infra/terraform/cloudflare/terraform.tfvars` and [apply there](../../infra/terraform/README.md#2-cloudflare-buckets-and-addresses). A change in the dashboard would be undone by the next apply. If you made it by hand: bucket > Settings > CORS. You can do this the day before. | 5 |
| 11 | Render > **Resume** both services. Wait until both say *Live*. | 5 |
| 12 | Check, see below | 10 |
| 13 | GitHub > Actions > *Interview reminders* > **Enable workflow** | 1 |
| 14 | Vercel > Domains > `quick-draw-ai.vercel.app` > Edit > **redirect to** `YOUR-DOMAIN`. Emails and links that people have go to the old address, also reminders that Brevo keeps for up to three days. If Vercel does not offer this, tell people the new address: with the new keys nobody can log in at the old one. | 2 |

**Check, in a private window, at `https://YOUR-DOMAIN`:**

1. Log in with Google. Log out. Log in with GitHub.
2. *My boards* shows your old boards. Open one, draw a line, reload: the line is there.
3. Open the same board in a second browser with another account. Both see each other's pointer.
4. *Interviews* shows your interviews. Open one, and join its video call.
5. *Practice* shows what you solved. *Team* shows your team.
6. Render > Logs: no lines with `Auth error` that come again and again.

If your boards are missing, do not make new ones. Go back first (below) and look for the reason.

## Going back

| When | How | What is lost |
|---|---|---|
| Before step 7 | Resume both services on Render, enable the workflow | Nothing |
| After step 7, before step 11 | Run step 7 with `--run --back`. If you changed keys, put the old ones back, empty `LOGIN_SITES`, and redeploy. Resume. | Nothing |
| Later, as long as the development instance and `people.json` exist | Suspend both services. Step 7 with `--run --back`. The old keys on Render and Vercel, the old `SITE_URL`, and an empty `LOGIN_SITES`. Redeploy, resume. Remove the redirect of step 14. | No data. **People who signed up in production only cannot log in**, because development does not know them. The script counts them, and you allow it with `--leave-behind NUMBER`. |

If a person had two accounts (one from before, one made in production too early), the script joined them. Going back does not split them again:
the old login then has everything of both.

Only if the database itself is broken: Neon > Branches > `before-clerk` > *Restore* the main branch from it. Everything that was saved
since step 3 is then lost.

## Afterwards

- **After a day:** delete `users.csv` if you made one.
- **After 30 quiet days:** delete the Neon branch `before-clerk`, and the whole folder `C:/quickdraw-move`. Then nobody can go back by script.
  Keep the development instance: you need it for your own computer.
- People who deleted their account in these days are still in `before-clerk` and in the development instance. That is why these must go.
- **Stream still knows the old ids with names.** Its video service made an entry for everybody who was ever in a call. When somebody deletes the account later,
  we clean only the new entry. After the 30 days, delete the old ones: Stream dashboard > Video & Audio > Users, or ask for a small script.
- Your own computer keeps the development keys. Production keys do not work on `localhost`.

## What the script does with special cases

| Case | What happens |
|---|---|
| The same person has an old and a new account | Joined into one. In a team, admin stays admin. In an interview, a candidate stays candidate. Notes of both are put below each other, email counts are added, progress keeps the first solved day and the newest try. |
| Somebody deleted the account | It stays deleted, and is never joined with one that is in use |
| Somebody started a deletion and did not finish | It gets the new id. After logging in they can only finish it. |
| Run twice | The second time changes nothing. If an old server had made an old account again, its rows are taken in. |
| Something is wrong at any moment | All or nothing: then nothing was changed |
| A new table has user ids that the script does not know | It stops, and names the table. The test `user-id-places.test.ts` finds this earlier. |
| Both accounts had practised the same problem | The code that was changed last stays on the practice page. The other code stays in the database, but no page shows it. |

Clerk's own pages: [between instances](https://clerk.com/docs/guides/development/migrating/clerk-to-clerk),
[how the tool works](https://clerk.com/docs/guides/development/migrating/how-the-cli-migrates-users),
[production](https://clerk.com/docs/guides/development/deployment/production). Read in December 2026. If a button has another name now, trust Clerk.
