# ccbs/: a copy of the Custom Character Builder System

Copied from `CAPFlyingFun/Custom-Character-Builder-System`, branch `main`, commit `b1c97fe`
(2026-12-03, v0.9.92: a room opened and closed in code is let go -- PocketForge's leaks).

What was copied, unchanged: `src/`, `package.json`, `tsconfig.json`, `README.md`. Not copied: `public/` (the models,
textures and pictures: PocketForge loads them from the builder's own site, the same website), `assets-archive/`,
`docs/`, `scripts/`, `tests/`.

Rules (as Galaxy Defenders' Char_B):

- The builder repo is the source of truth. Nothing in this folder is edited by hand.
- PocketForge reads it through the `@ccbs` alias (vite.config.ts, tsconfig.json). The builder's asset loader is
  pointed at the builder's site as the file is read (vite.config.ts `ccbs()`), the file on disk is not changed.
- Its models come from the builder's LIVE site, so this copy should follow the builder's `main`: to update, copy the
  same paths again from the newest `main`, change the commit and date here, and check a character in PocketForge.
- PocketForge uses three.js 0.185.1, the builder's own version.
