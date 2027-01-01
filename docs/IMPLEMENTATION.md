# TypeScript implementation

How this project is built. The rules of the game itself, file formats and tables are described separately in [ORIGINAL.md](ORIGINAL.md) and are not repeated here.

## In brief

- TypeScript and Canvas, no runtime libraries. For building and checking: esbuild, tsx, tsc.
- The build result is a single file, `dist/supaplex.html`, with the code and original data inside; no server is needed.
- Rules, drawing and sound are separate. The rules can run without a browser, which is how the tests work.
- The user interface is in English (default), Russian and Greek. Code comments, test names and the messages of the developer tools are in English.

## Commands

| Command | What it does |
|---|---|
| `npm run build` | builds `dist/supaplex.html` |
| `npm test` | all tests |
| `npm run typecheck` | type checking |
| `npm run oracle -- 600 1 200` | compares rules and picture with SUPAPLEX.EXE: frames per level, input variants, random levels |
| `npm run oracle:music` | compares the melody with the ADLIB.SND driver |
| `npm run docs:data` | regenerates `docs/*.json` |

All except `typecheck` need the game files in `../supaplex/`; `oracle` and `oracle:music` also need `objdump` (the binutils package).

## Parts and dependencies

    ui ──► render ──► engine ──► formats/level.ts
     ├───► modern ──► engine
     ├───► 3d ──► modern, three.js
     ├───► audio
     ├───► editor ──► engine/tiles.ts, formats
     ├───► storage ──► formats/level.ts
     └───► i18n

- `engine` knows nothing about sprites, sound files or the browser. A test enforces this: importing from `render` or `ui` breaks it.
- `render`, `modern` and `3d` are three views of the same game. `3d` takes the motion (`scene.ts`), the drawings for its textures (`art.ts`) and the bar (`hud.ts`) from `modern`. `modern` takes only the frame rate and the panel description from `render`, the `View` interface from `ui`, and text from `i18n`.
- `formats` reads files. `level.ts` depends on nothing; `level-check.ts` takes cell codes from the engine, `assets.ts` takes sound names.
- `audio` is the melody, the chip and the modern effects, also without the browser.

### engine: rules

| File | Contents |
|---|---|
| `engine.ts` | `Engine`: frame order, object scan, level preparation |
| `world.ts` | `World`: field, counters, frame events, random numbers |
| `tiles.ts`, `cells.ts`, `murphy-state.ts` | names of codes, service words, states and durations |
| `murphy.ts` | Murphy |
| `round.ts` | zonks and infotrons |
| `enemies.ts`, `devices.ts`, `explosions.ts` | enemies; disks, terminals, bugs; explosions |
| `events.ts`, `keys.ts` | frame events and key codes: the boundary with the rest of the code |

The field is stored as in the original, as "code + state" words, with a margin of two rows above and below. "Nicer" objects would make a word-for-word
comparison with the EXE impossible, and that comparison is the main protection against errors here. Notes like `exe:1571` point to the original procedure.

### render: picture

| File | Contents |
|---|---|
| `field-renderer.ts` | frame events → sprite copies, Murphy's position for the camera |
| `video.ts` | model of EGA video memory: addresses and copies as in the original |
| `rom.ts`, `sprites.ts` | tables from the EXE and names for places in them |
| `screen.ts` | the 320×200 frame: field window, panel, `FRAMES_PER_SECOND` |

Video memory is modelled for the sake of a byte-for-byte comparison with the EXE. Another implementation does not need it: an ordinary picture and `animations.json` are enough.

### modern: modern view

| File | Contents |
|---|---|
| `scene.ts` | where each item is and how far it moved during the last frame; no drawing |
| `art.ts` | vector drawings of all cells, Murphy and explosions |
| `modern-view.ts` | camera and drawing order |
| `hud.ts` | the bar with title, time and infotrons |

The whole screen is redrawn at the monitor's refresh rate, and positions between game frames are interpolated. Motion is therefore smooth, but the picture lags behind the rules by less than one game frame.
Drawings are prepared once for the current cell size and only copied after that. Murphy is the exception: he is drawn afresh every time. The test `test/modern.test.ts` checks that no item jumps.

All views implement `View` from `ui/view.ts` and receive every frame, even while hidden, so they can be switched in the middle of a level.
Another view is added the same way: a class with `View` and a line in `Game.views`.

While the graphics are switched, `ui/transition.ts` shows two views at once: the new one opens in a circle around Murphy, whose place comes from `View.murphyAt`. A view with `setDepth` also rises from a flat picture. The game goes on meanwhile. If the system asks for reduced motion, the views change at once.

### 3d: 3D view

| File | Contents |
|---|---|
| `view-3d.ts` | what stands where in the current picture, camera, lights |
| `models.ts` | models of all cells; a cell is a cube with side 1 |
| `murphy.ts` | Murphy: a head that turns, with eyes and a mouth |
| `stage.ts` | draws all copies of a model in one call to the graphics card |

It uses three.js (WebGL 2), which adds about 600 KB to the built file. The renderer is created when the view is first shown. Without WebGL 2 the view is not offered.
The field is a relief on a wall, so the rules and the controls look the same as in the flat views. Dragging with the mouse turns the camera, the wheel zooms, a double click resets it.

### audio: melody and modern effects

`adlib-song.ts` reads the notes and produces register writes. `opl2.ts` models the YM3812 chip and produces sound, 49716 samples per second. The model has no rhythm mode: the game does not use it.

`modern-effects.ts` computes the modern sound effects from formulas, with several variants of each so that repeats differ. Loudness is set in `PEAKS`.
Playback of both sets is in `ui/audio.ts`. `ClassicEffects` plays the original recordings one at a time with the priorities from the EXE; `ModernEffects` lets sounds overlap and adds a short echo and a limiter.

### editor: editing levels

`level-editor.ts` changes a level without any interface: cells, lines, properties, special ports, undo. It makes sure that there is one Murphy, the edge stays solid and there are no more than 10 special ports.
The editor screen is in `ui/editor-screen.ts`.

### i18n: interface text

`messages.ts` describes all the text (`Messages`), and `en.ts`, `ru.ts` and `el.ts` hold it in each language; a missing string is a type error. `index.ts` holds the current language: `msg` is the text, `setLanguage` switches, `onLanguage` redraws labels after a switch.
Static labels in `index.html` name a string with `data-text` or `data-title`.
`engine`, `formats` and `editor` contain no interface text: `checkLevel` and `LevelEditor.paint` return a `kind` and numbers, and the screen looks up the phrase.

### storage: saves

Two independent interfaces with asynchronous operations: `ProgressStorage` (`progress-storage.ts`) for completed levels and `LevelStorage` (`level-storage.ts`) for the player's own levels. `browser-storage.ts` implements both with `localStorage`; these are the defaults.
`progress.ts` and `level-store.ts` are what the screens use. They load everything at start, answer from memory and write in the background, one operation at a time. If a write fails the game goes on, and the editor warns that the level is not saved.

To keep saves elsewhere, for example on a server:

1. Write a class that implements one of the interfaces; the other can stay in the browser. An operation that fails must reject.
2. Create it in `main.ts` instead of `BrowserProgressStorage` or `BrowserLevelStorage`. Nothing else changes.
3. Add it to `PROGRESS_STORAGES` or `LEVEL_STORAGES` in `test/storage.test.ts`: the shared test checks any implementation.

The game waits for loading before it shows the menu, so a slow storage needs a time limit inside its class. Such a class can also use the browser class itself as a local copy.
Settings (music, graphics, language) are not part of this: they belong to the device and stay in `localStorage`.

### ui: browser

`main.ts` connects the parts. `game.ts` is the game screen, `classic-view.ts` the classic view, `menu.ts` the level list, `input.ts` the keyboard, `audio.ts` the effects, `music.ts` decides when the melody plays, `adlib-player.ts` plays it,
`editor-screen.ts` the editor, `own-levels.ts` the "My levels" section, `level-files.ts` reading and downloading .SP files,
`resources.ts` the data embedded at build time.

The browser stores `supaplex.completed` (completed levels), `supaplex.music` (`on` or `off`), `supaplex.graphics` (`classic`, `modern` or `3d`; the last one has the modern effects), `supaplex.language` (`en`, `ru` or `el`) and `supaplex.levels` (the user's own levels, 1536 bytes each in base64).

## What happens in a frame

1. `Game.loop` accumulates elapsed time and makes as many steps as fit into it. After the tab has been idle it catches up by no more than 200 ms.
2. `Engine.step(key)` computes a frame. The key comes from `Input` or `DemoPlayer`; the engine does not care which.
3. Both views receive `engine.visuals` (the classic one passes them to `FieldRenderer.apply`), and `AudioPlayer` receives `engine.sounds`. Both lists live until the next step.
4. After all steps the selected view draws the screen once.

Events must not be skipped even if a frame is not shown: the picture accumulates.

The engine can be run on its own:

    const engine = new Engine(level, seed);
    while (!engine.finished) {
      engine.step(Key.Right);
      engine.visuals;   // what to draw
      engine.sounds;    // what to play
    }
    engine.won;

With the same level, `seed` and keys the result is always the same.

## Checks

| What | How |
|---|---|
| rules and picture match the EXE | `npm run oracle`: the original code runs in `tools/cpu8086.ts`, and after every frame the field, fuses, counters, Murphy and video memory are compared |
| melody matches the driver | `npm run oracle:music` |
| demos, individual rules | `test/engine.test.ts` |
| formats | `test/formats.test.ts` |
| boundaries between parts, sprites | `test/render.test.ts` |
| smoothness of the modern view | `test/modern.test.ts` |
| level editing | `test/editor.test.ts` |
| saves, any storage class | `test/storage.test.ts` |
| translations are complete | `test/i18n.test.ts` |
| player, chip, modern effects | `test/audio.test.ts` |
| data in `docs/` matches the game | `test/docs.test.ts` |

A separate engine was written in Python from the text of ORIGINAL.md (its Russian version), without access to this code. It matched at every checkpoint: 10 demos and 48 random levels.

Besides the comparisons, `tools/` holds `random-game.ts` (random levels and key presses), `checkpoints.ts` and `export-docs.ts` (data for `docs/`) and `build.ts` (the build).

After a change in `engine` or `render`, run `npm run oracle`: the tests are fast but do not catch everything. If behaviour changed on purpose, run `npm run docs:data` afterwards.

There are no automated tests for the menu, the editor screen, the keyboard or sound output in the browser. The timbre of the melody was compared with another emulator only approximately, and the user confirmed it by ear.

## Differences from the original

- **Speed** is a constant 35 frames per second and is changed with the − and + keys. In the original it depended on the computer; see ORIGINAL.md, section 4.
- **The clock** on the panel counts frames: at another speed it runs faster or slower than real time, and it stops on pause. In the original it is driven by the timer.
- **The menu** is our own. There is no need to skip levels, all are available. There are no players, high scores, title screens or joystick.
- **The player name** on the panel is empty; demos show DEMO.
- **Music** is on by default and continues from the same place after the exit sound. How it resumes in the original was not established.
- **Random numbers** start from the clock value.

## How to extend

**A new kind of cell.** The code goes in `tiles.ts`, the name in every language in `i18n`, the rule in the `RULES` table in `engine.ts`, the event in `events.ts`, and drawing in all views: `field-renderer.ts`, `modern/` and `3d/models.ts`. The original will not understand levels with such a cell, and they cannot be compared with the EXE.

**A new language.** A file with `Messages` in `src/i18n/` and a line in `LANGUAGES` in `index.ts`; it appears in the menu by itself.

**Different graphics.** The drawings of the modern view are changed in `art.ts`: each one draws a single 100×100 cell. The rules are not touched.

## Rights

The graphics, sound, music and levels belong to the authors of the original. `dist/supaplex.html` contains them, so it should not be published without permission.
