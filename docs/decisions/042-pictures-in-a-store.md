# ADR 042: Pictures on Boards in a Store of Their Own

## Status
Accepted. Optional: without the `R2_*` settings nothing changes. Not tried with a real bucket yet.

## Context
A picture on a board was text inside its drawing, up to 32 MB in one database row. Everyone who opened the board loaded it again from PostgreSQL through our API, and every new one went through the drawing server to everybody. A few people with photos could fill the database and its connections.

## Decision
**New pictures go to a private bucket that speaks S3 (Cloudflare R2, which does not charge for downloads).** The drawing only holds the name of the picture. PNG, JPEG, WebP and GIF go there. SVG and everything else stay inside the drawing, so nothing that can run scripts reaches the bucket.

**The browser sends and loads the bytes itself.** Our API checks who may do what in the room, and signs an address that works for two minutes. One for sending takes exactly the type and size that were asked for. The name of the room is part of the path and comes from the check, so a picture of another room is not found.

**The picture is sent first, and then put on the board.** Nobody sees one that is not there. If it cannot be sent, the person reads why and can try again.

**If the API has no store, is older, or does not answer, the picture goes into the drawing as before.** Old boards keep the pictures they have. Nothing is moved.

**Deleting a room deletes its pictures first.** If that fails the room stays, so it can be tried again and no picture is forgotten. An upload can still arrive just after its room was deleted. The daily job looks for such folders. It leaves out all numbers from the newest room on, so an empty database cannot make it delete everything.

**The copy of someone's data has an address for each picture that works for an hour,** because they may have left the board by the time they open it.

## Alternatives
- **Send the bytes through our API.** Simpler rules for the browser, but every picture would use its memory and time twice.
- **A public bucket with names that nobody can guess.** Someone who was removed from a board could go on looking at its pictures.
- **Move the old pictures too.** Every old drawing would have to be rewritten, and it only saves space. It can be done later.

## Consequences
- The site must be released before the settings are made. An open tab with the older site does not show stored pictures.
- The settings cannot be taken away again, or the pictures would be out of reach.
- Each database needs its own bucket, because pictures of rooms it does not know are deleted.
- A picture that was erased from a board stays in the bucket until the board is deleted, because undo can bring it back.
- 60 pictures an hour for each person limit what one account can store.
