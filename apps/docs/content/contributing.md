---
title: Contributing
description: Report a bug, suggest an idea, or send a change to the code or to these docs.
---

## Report a bug or suggest an idea

- **Bug:** open an [issue](https://github.com/rajputdivyanshu81/QuickDraw/issues). Write what you did, what you expected and what happened, and name your browser.
- **Idea or question:** use the [discussions](https://github.com/rajputdivyanshu81/QuickDraw/discussions).
- **Security problem:** do not open an issue. See [Security](/docs/security#report-a-problem).

## Change the code

1. [Run QuickDraw on your computer](/docs/local-setup).
2. Make a branch from `main`, for example `feat/new-tool` or `fix/undo`.
3. Make the change, with a test if you can.
4. Run the checks. The same ones run on GitHub:

   ```bash
   pnpm lint
   pnpm check-types
   pnpm test
   ```

5. Open a pull request. Say what changed and why. Add a picture if people can see the difference.

### Style

- TypeScript, four spaces, double quotes in the site.
- `PascalCase` for React components, `camelCase` for functions and variables, `kebab-case` for folders.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org), such as `fix: keep the eraser on after undo`.
- A large change gets a short decision record in `docs/decisions`.
- A new environment variable also goes in `.env.example`, without a value.

### Things that must fit together

| If you change | Also change |
| --- | --- |
| A WebSocket event | The schema in `packages/common/src/types.ts`, and [the page about events](/docs/api/ws) |
| An HTTP route | [The page about the HTTP API](/docs/api/http) |
| A shortcut | `lib/shortcuts.ts` in the site, and [the list of shortcuts](/docs/board/shortcuts) |
| The database | A new migration in `packages/db/prisma/migrations` |

## Change these docs

Every page has the link **Edit this page on GitHub**. The pages are Markdown files in `apps/docs/content`. To see your change:

```bash
pnpm --filter docs dev
```

Write short sentences in simple English, and check each statement in the code. The build stops if a link or a picture is missing.

## License

QuickDraw has the [MIT license](https://github.com/rajputdivyanshu81/QuickDraw/blob/main/LICENSE). By sending a change you agree that it is published under this license. Please also read the [code of conduct](https://github.com/rajputdivyanshu81/QuickDraw/blob/main/CODE_OF_CONDUCT.md).
