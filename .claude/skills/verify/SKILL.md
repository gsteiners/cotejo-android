---
name: verify
description: Verify a change to the reader by running the built program in a browser, with the tests of what changed, screenshots and a case that must fail. Use before saying that a change to the interface, the storage, the synchronising or the packages works.
---

# Verify a change

Types and a green suite do not show that a change works. See it happen in the built program, and see the check fail without it.

## Never the real accounts

- Zotero and Koofr are always the invented ones: `tests/zotero.ts` and `tests/koofr.ts`, which the browser finds in place of the real ones. Never type a real key or password, and never use a real book: `tests/book.ts` and `tests/epub.ts` invent them.
- Do not run `bun run send`, `bun run koofr` or `bun run pack` to verify something: they reach what is the user's. For `pack/`, run its tests through `scripts/check.sh`, which points Cotejo to an empty folder and to addresses where nothing listens.
- `firefox.test.ts` brings the real files of the translator. Run it only when the change is about them, as `CLAUDE.md` says.

## Steps

1. **Build**, always, as the tests open `dist` and not `src`:

   ```bash
   bun run build
   ```

2. **Run the tests of what changed.** Find them by a button, a function or a text: `grep -ln "Recortar" tests/*.test.ts`. A name after `-t` runs only one test:

   ```bash
   mkdir -p /tmp/shots
   SHOTS=/tmp/shots bun test ./tests/cropping.test.ts -t "a finger draws a crop"
   ```

   In PowerShell: `$env:SHOTS = "$env:TEMP\shots"`, with the folder already made.

3. **Look at the pictures.** With `SHOTS`, each `await b.shot('name')` leaves `name.png` there: open them, and do not trust only that the test passed. If none shows the change, add a `b.shot`. For what is seen, look at a tablet, a phone that stands (360 × 640) and one that lies down (640 × 340), and at the dark paper if it has colours.

4. **Try what no test does**, with a new test in the file of its subject. `tests/setup.ts` opens the invented book before each test and has the gestures (`press`, `at`, `b.tap`, `b.until`); the texts it looks for are the Portuguese ones. Wait for something to happen, never for a time.

5. **See it fail.** A check that cannot fail proves nothing. Do both:
   - break the line that makes the change work, build, and see its test fail for that reason; then put the line back by editing it, and build again;
   - try the case that must be refused: no internet, a key that only reads, a file that is damaged, both sides having changed the same.

6. **Run everything**, once, at the end:

   ```bash
   bash scripts/check.sh
   ```

## What to say at the end

What was run, what was seen in the pictures, what failed when it had to, and what was not verified. A browser without a window says nothing about how a gesture feels or how much memory a tablet has: if the change is about that, ask the user to try it on the device, and say what to look at.
