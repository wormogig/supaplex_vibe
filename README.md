# Supaplex vibe

Play in the browser: https://wormogig.github.io/supaplex_vibe/

An unofficial fan rewrite of the 1991 game Supaplex in TypeScript and Canvas. It is not affiliated with the authors or the publisher of the original.

The original game files are not included in the source code. To build and test, put your own copy of the DOS version (`SUPAPLEX.EXE`, `*.DAT`, `*.SND`, `DEMO*.BIN`)
into a folder named `supaplex` next to this one. The files are only read, never modified.

    npm install
    npm run build      # dist/supaplex.html, a single file, opens with a double click
    npm test

## Controls

Arrows or WASD: move. Space with an arrow: eat the neighbouring cell without moving. Hold space: plant a red disk.
R: restart, K: blow up, P: pause, M: effects, N: music, G: graphics and effects, −/+: speed, Esc: menu.
As in the original, Murphy blows up before the level is left or restarted; a second press skips the wait.
Graphics can be classic, modern or 3D, sound effects classic or modern. They switch together, with a button in the menu or the G key, even in the middle of a level.
In 3D, drag with the mouse to turn the camera, use the wheel to zoom, double-click to reset.
Music (the original AdLib melody) is switched on and off with a button in the menu or the N key.
The interface is in English (default), Russian or Greek; the language is chosen in the menu. Level titles stay as in the original.
The address can be extended with `#level=12` or `#demo=3`.

## Your own levels

The "My levels" section of the menu: create an empty level or a copy of any of the 111, edit, play, delete.
Levels are stored in the browser. The "Download .SP" button saves a level to a file in the original format; "Open file" reads .SP and LEVELS.DAT.

## Documentation

- [docs/ORIGINAL.md](docs/ORIGINAL.md): how the original game works. Rules, file formats, animations, sound. Independent of any language; the game can be written anew from it.
- [docs/IMPLEMENTATION.md](docs/IMPLEMENTATION.md): how this code is built, how to check and extend it.

## Rights

The rights to Supaplex, its graphics, sound and levels belong to their owners. The built page (`dist/supaplex.html`, branch `gh-pages`) contains this data.
