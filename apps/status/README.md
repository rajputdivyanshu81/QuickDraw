# Status site

A small public page that says if QuickDraw is up, with 90 days of history. It is one Cloudflare Worker with a D1 database, apart from Vercel and AWS, so it stays up when they fail. Why: [ADR 055](../../docs/decisions/055-status-site.md).

Once a minute it asks four addresses. A part is down after two failed checks in a row.

| Shown as | Asked |
| --- | --- |
| Website | the home page |
| Boards and interviews | `/health` of the HTTP API |
| Drawing together | `/health` of the WebSocket server |
| Saved work | `/health/database` of the HTTP API |

`/status.json` has the same as JSON.

## On your computer

In this folder:

```bash
pnpm migrate:dev
pnpm start:dev
```

Open http://localhost:8787. To run a check at once, open http://localhost:8787/__scheduled. Put addresses of your own into a file `.dev.vars`, such as `API_URL=http://localhost:3001`.

## Put it online

1. Release the API first. Without `/health/database`, the page says that saved work is down.
2. `pnpm dlx wrangler@4 login`
3. `pnpm dlx wrangler@4 d1 create quickdraw-status`, and put the id that it prints into `wrangler.jsonc`.
4. `pnpm dlx wrangler@4 d1 migrations apply quickdraw-status --remote`
5. `pnpm dlx wrangler@4 deploy`. It prints the address.
6. Wait two minutes. All four parts should be up. If one is not, look at the firewall of Cloudflare: it may block the checks.
7. Set `NEXT_PUBLIC_STATUS_URL` in Vercel and deploy the site again. Then the footer links to it.

The names and addresses are `vars` in `wrangler.jsonc`.
