# Documentation site (Mintlify)

This folder is the Mintlify project root. `docs.json` holds the navigation.

Preview and check (needs Node 22.20 or newer, not 25):

```bash
cd docs
pnpm dlx mint@latest dev --port 3333
pnpm dlx mint@latest validate
pnpm dlx mint@latest broken-links
```
