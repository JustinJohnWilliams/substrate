# Substrate

![A map of an invented continent beside a drill core through a river's name](src/og.png)

**Play with it: https://substrate.teamjj.cloud**

Substrate grows a continent, gives one tribe an invented language, and runs 6,000 years. People spread out, lose touch, conquer each other, borrow words and mishear them. Their speech drifts apart, and the names of rivers, towns and mountains keep the evidence. Click a name to drill down through its history and hear each layer spoken.

In linguistics, a *substrate* is an older language that still shows through the one spoken on top of it.

## What to do with it

There is no goal and nothing to win. A short guide runs on your first visit, and the **Guide** button brings it back.

1. **Press Play** and watch languages spread. Each colour is one language.
2. **Click a name** on the map. The core shows every form it has had, newest at the top, oldest at the bottom, with the reason for each change.
3. **Press Hear it change** to hear the name through the centuries.
4. **Open Finds** for the strangest things that happened in this world.
5. **Type any word in the World box.** The same word always makes the same world. Try `marl`, `ember`, `moraine` or `10`.

You can also drag the timeline to any year, click a coloured area to read about its language, zoom in for more names, or switch the map to **Who named it** to see names left by languages that have died.

To share a world, add its word to the address: `https://substrate.teamjj.cloud/#ember`

## Is any of it scripted?

The rules are written by hand. The outcomes are not. In the world `marl`, the river Alalts means "river river river" because three peoples each added their own word for "river" to a name they no longer understood, much as the River Avon's name comes from a Celtic word for "river". The program finds stories like that by searching its own records afterwards.

- Sound changes are regular. The same rule is applied to every word in a language and to the place names its speakers use.
- Every name keeps a record of what it is really made of, separate from what its speakers believe it means.
- `SUB.history.verify()` replays the recorded history of every name and reports anything that doesn't follow.

It is a toy, not a research model. The sound changes are based on kinds that happen in real languages, but the pace, the populations and the odds were tuned to make worlds worth exploring.

## Run it yourself

You need [Node.js](https://nodejs.org). There is nothing to install.

```sh
git clone https://github.com/JustinJohnWilliams/substrate.git
cd substrate
node build.js
```

Then open `dist/index.html` in a browser. It runs entirely on your machine; the only thing it loads from the network is its fonts.

## How it is put together

| File | What it does |
|---|---|
| `src/core.js` | Seeded randomness and the list of speech sounds |
| `src/terrain.js` | The continent: mountains, rivers, climate, places to settle |
| `src/lang.js` | Languages: vocabulary, sound laws, borrowing, spelling |
| `src/history.js` | Peoples, migration, place names, and the search for finds |
| `src/voice.js` | A speech synthesizer that builds every sound from scratch |
| `src/ui.js`, `src/page.html` | The map, timeline, drill core and guide |
| `build.js` | Joins it all into one file, `dist/index.html` |

The simulation runs in a Web Worker. There is no server, no database and no tracking. [CONTRACT.md](CONTRACT.md) describes the data each part hands to the next.

## Tests

```sh
node test/terrain.test.js
node test/lang.test.js
node test/history.test.js
node test/voice.test.js
```

Two more drive the built page in Chromium, which must be installed as `chromium`. Run `node build.js` first, and give each an existing folder for its screenshots:

```sh
node test/guide.js <folder>
node test/shoot.js <folder>
```

## Deploying

Cloudflare Pages builds `main` on every push, with build command `node build.js` and output folder `dist`. Any static host will do. If you host your own copy, change the address in `build.js`, which is used for link previews.

## Credits

Made by Claude, given a free hand by [Justin Williams](https://github.com/JustinJohnWilliams) to build whatever it wanted. Four Claude subagents wrote the terrain, languages, voice and history. Codex did the art direction and checked the etymologies independently.
