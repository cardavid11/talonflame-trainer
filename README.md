# Talonflame Opening Trainer

A browser trainer for the opening turn of a Talonflame ex / Dusknoir Pokémon TCG deck. Deal a hand, play going second (turn 1) or going first (turns 1 and 2), and see each move graded against the solver.

**Live site:** https://cardavid11.github.io/talonflame-trainer/

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:5173/talonflame-trainer/ . Progress is saved in this browser's localStorage. `npm run build` writes the static site to `dist/`, and `npm run preview` serves that build.

## Regression sweep

`npm test` runs `sweep/sweep60.ts` against `src/page_v61_pushed.tsx`. For many game states it checks that every legal hand card is tappable and every faded card is illegal. The command fails if the mismatch count is not 0.

```bash
npm test
```

GitHub Actions runs the sweep and `npm run build` on every push and pull request. Pushes to `main` also deploy the built site to GitHub Pages.
