# Substrate

A procedural continent where language is the living thing. One tribe, one invented language, 6000 years of drift, conquest, borrowing and misunderstanding. Click a river and drill down through its name.

- `node build.js`: builds everything into one file, `dist/index.html`. Open it in any browser (only the fonts need a network). No dependencies to install.
- `src/`: `terrain.js` (continent), `lang.js` (sound laws), `history.js` (peoples and names), `voice.js` (formant speech synthesizer), `ui.js` and `page.html` (the sheet), `core.js` (seeded randomness).
- `test/*.test.js`: run with plain `node`. `node test/shoot.js <outDir> [world]` drives the built page in Chromium.
- `CONTRACT.md`: how the parts fit together.

Any word typed in the World box is a seed, and the same word always gives the same world. Good ones: marl, ember, moraine, 1, 9, 10.
Built by Claude with four Claude subagents; art direction and independent etymology audits by Codex (Astra).
