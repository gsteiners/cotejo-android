# What to look for in a review

A reader of PDFs and EPUBs for Android, without a server: what the user does lives in the device until Zotero has it, and may exist nowhere else. So a bug that loses data, or that breaks a file another program reads, matters far more than anything about style.

## Important

Report as **Important** only what fits here:

- **Losing what the user did.** Anything in IndexedDB or OPFS that is deleted, replaced or made unreadable: a change of the database in `src/store.ts` that does more than add; `changes` or `written` deleted other than by undoing, deleting a highlight made here, Zotero having it, or the user choosing; a request marked `sent` that vanishes instead of becoming `withdrawn`; reading and writing `changes` and `zotero` in two transactions; storage touched outside `store.ts`, except the language and the theme in `localStorage` and the caches of the program.
- **Replacing in silence what somebody did in Zotero.** Writing without `version`, settling a clash without asking the user, or forgetting what was sent before its answer came. The same for codes: a tag that is not a plain `cod: theme/subtheme`, tags compared other than by `keyOf`, or a codebook note written without what others put there.
- **Breaking a contract.** The shape of `.stacks`, `livros.json`, `pedidos-<n>.json` or `tablet-<n>.json` changed so that the other side could not read it, without raising its `FORMAT` on both sides; a file of another device written here; the links `#destaque=&arquivo=&p=` in any other shape, as they are in drawings that already exist. For a module that does the same as one of Cotejo, say what has to change there.
- **A trap of the platform:**
  - an address added to `connect-src`, or `https://api.zotero.org` or `https://app.koofr.net` asked outside `sync.ts` and `koofr.ts`;
  - `overscroll-contain`, which lets Android open the page again;
  - anything that adds to `history`: Brave then does not let an old tab close;
  - `sw.js` deleting caches that do not begin with `stacks-leitor-`, which are of other programs;
  - `ReadingNote.tsx` renamed to `Notes.tsx`, which Windows takes for `notes.ts`;
  - memory: pdf.js without `disableAutoFetch` or `disableStream`, a canvas over `MAX_PIXELS` or not emptied, or the translator (200 to 400 MB) without `rest`;
  - a decision made from the user agent.
- **Leaking.** Books, packages (`*.pdf`, `*.epub`, `*.stacks`), keys, passwords, personal data or folders of a computer, in the code, tests, logs or addresses. Content of a note that reaches `innerHTML`.
- **A text without translation:** one of the interface outside `tr`/`trn`, a wrong or missing English one, or a decision made by comparing a translated text.
- **Any other bug** that makes a feature do the wrong thing in normal use.

## Everything else is a Nit

Names, style, small simplifications, tests that could be better. **At most five Nits in a review**: keep the ones that matter most, and say how many others there were. If there are only Nits, begin by saying that there is nothing important.

## Evidence

- Each finding has the file and the line, and what happens: with which data or gesture, what goes wrong. Read the code that would show it false before reporting it.
- If it was not confirmed, say so, and what would confirm it.
- When the same mistake is in many places, or is likely to come back, report the pattern once, with all the lines, and not one finding for each.

## Leave out

- `bun.lock`, `dist/`, and files that are made or copied: `src/languages.json`, `src/bergamot.js` and `public/licencas.txt`.
- What the CI already checks (`scripts/check.sh`): types, texts without English, the build and the tests that fail.
- The Portuguese in the code: texts are written in it where they are used, and are the keys of the English ones.
