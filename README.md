# Carom

Carom is a neon top-down paddle duel for the browser. Two players, or one player
against a beatable AI, bank a glowing ball around midfield obstacles. Paddle
movement at impact adds spin, so shots curve after contact.

## Install

```sh
npm ci
```

## Development

```sh
npm run dev
```

The dev server prints a local URL. Open it in a browser to play.

## Production Build

```sh
npm run build
```

The static site is written to `dist/`. Serve that directory at the root of any
static file server.

## Proof Capture

```sh
npm run build
npm run proof
```

This writes the required screenshots and rally clip into `proof/`.

## Controls

- Menus: `Up`/`Down` or `W`/`S` move the selection, `Enter` or `Space` confirms,
  and `Esc` goes back.
- Solo and Gyre: player one uses `W`/`S` or `Up`/`Down`; the right paddle is AI.
- Versus: player one uses `W`/`S`; player two uses `Up`/`Down`.
- In match: `Esc` or `P` pauses.

First to 11 wins, with a two-point lead required.
