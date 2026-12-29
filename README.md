# 장기 · チャンギ

친구를 위해 만든 장기판. 友だちのために作ったチャンギ盤.

A static Janggi board. Open the site and play immediately: no install, no account, no server. You play Cho (blue, first) or Han (red) against Fairy-Stockfish in the browser. The rules come from [ffish.js](https://github.com/fairy-stockfish/Fairy-Stockfish/tree/master/tests/js), and the opponent is [fairy-stockfish-nnue.wasm](https://www.npmjs.com/package/fairy-stockfish-nnue.wasm) with the Janggi network `janggi-9991472750de.nnue`.

The dedication on the start screen is edited in one place: `src/config.ts`.

## Build

```bash
npm install
npm run build
```

The site is written to `dist/`. That folder is the whole deployable site.

Check the rules without a browser:

```bash
npm test
```

The browser test serves `dist/` with Python’s static server, which sends no custom headers:

```bash
npx playwright install chromium
npm run build
npm run test:e2e
```

## Play locally

```bash
python3 -m http.server 4177 --bind 127.0.0.1
```

Run that command inside `dist/`, then open `http://127.0.0.1:4177/`. `file://` will not start the engine.

## Deploy

Copy `dist/` to any static host.

**GitHub Pages.** Push the contents of `dist/` to the Pages branch, or publish `dist/` with an action. Paths are relative, so a project site such as `https://user.github.io/janggi/` works as well as a root site. The first visit registers a service worker and reloads once; after that the engine starts.

**Vercel.** Import the repository, leave the framework as Vite, and use:

- Build command: `npm run build`
- Output directory: `dist`

**Any other host.** Upload `dist/` as the site root. Do not add COOP or COEP headers yourself; the included `coi-serviceworker.js` adds them in the browser. A host that already sends those headers also works.

## What is included

- Fairy-Stockfish Janggi piece rules: palace lines, cannons that cannot jump or capture cannons, the elephant’s long blocked leap, the horse’s blocked leap, and passing.
- The 규칙 / 規則 button opens rule toggles for bikjang, perpetual check, three-fold repetition, and one-sided chase. Bikjang starts off. The other three start on. A change applies from the next game.
- Both sides choose 마상상마, 상마마상, 마상마상, or 상마상마 before the game.
- Eight strengths, from 입문 to 최강, and a think-time limit. The engine runs in a Web Worker. Weaker levels also look ahead less.
- Korean (default) and Japanese.
- Undo, new game, flip, legal-move highlights, the last move, the score, and the move list. Touch and mouse both work.

## Limitations

- The published WASM build uses threads, so it needs `SharedArrayBuffer`. `coi-serviceworker.js` turns that on for ordinary static hosting. The page must be HTTPS or `localhost`. Opening the HTML file directly cannot start the engine. Some mobile browsers apply the service worker only after one refresh.
- Search uses one thread, so phones do not run out of memory. Strength comes from the Janggi NNUE plus the time and depth limits, not from many cores.
- Passing is the general moving to its own square, which is how Fairy-Stockfish encodes a Janggi pass. Two passes in a row ends the game by the engine’s material count: 車 13, 包 7, 馬 5, 象 3, 士 3, 卒/兵 2, with a one-point 덤, so a tie goes to Han. With repetition on, a third occurrence is scored the same way. With perpetual check on, the checking side loses that repetition instead. With bikjang on, leaving the generals facing ends the game by the same score.
- Local chase rule: a non-check move that newly attacks an undefended piece, or a more valuable piece, is a chase. One side may make that chase three times in a row. The fourth chase is illegal, and the chasing side must choose another move. If no other move exists, the chasing side loses. A chase that repeats the position does not end the game on the third occurrence, so the third chase can still be played. Mutual chasing is not one-sided and is scored as an ordinary repetition. Fairy-Stockfish’s `chasingRule` is the Xiangqi rule and is not used. The AI is given only the moves this rule still allows.
- The network file is about 11 MB (`janggi-9991472750de.nnue`, belzedar, 2025-07-31, listed by the Fairy-Stockfish NNUE page). It is stored in the repository so the build does not download it again. Each rule combination uses its own variant name, and the engine reads that same network from a file named after the variant so NNUE stays on.
- There is no online multiplayer and no account.

## License

GPL-3.0-or-later, the same license as Fairy-Stockfish and ffish.js. See `LICENSE`. The COOP/COEP helper `public/coi-serviceworker.js` is MIT.

Piece sounds are CC0 recordings, bundled in `public/sounds/`:

- Move: [Piece Placement.mp3](https://freesound.org/people/el_boss/sounds/546119/) by el_boss, recorded on a wood board.
- Capture: [Piece Capture.mp3](https://freesound.org/people/el_boss/sounds/546120/) by el_boss, recorded on a wood board.
- Check: a single tap trimmed from [Board game taps and clatter.WAV](https://freesound.org/people/taure/sounds/569788/) by taure.
- Game end: [Board Start.mp3](https://freesound.org/people/el_boss/sounds/546121/) by el_boss, pieces scattered on a wooden board.
