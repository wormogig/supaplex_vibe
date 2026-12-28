# Supaplex (1991): how the original game works

This description does not depend on any language or library. Together with the original game files it is enough to rebuild the game in anything.
How it is implemented here is described in [IMPLEMENTATION.md](IMPLEMENTATION.md).

Data for any implementation lies next to this file:

- [animations.json](animations.json): all animations, sprite coordinates in pixels.
- [demo-checkpoints.json](demo-checkpoints.json) and [random-checkpoints.json](random-checkpoints.json): the state of the field in the demos and on random levels, for checking your own version.

## 1. Where this information comes from

Source: the game files and the machine code of SUPAPLEX.EXE. The game has no published source code, and no third-party remakes were used.

| What | How it was obtained | How reliable it is |
|---|---|---|
| Rules, processing order, cell states | disassembly of the EXE | the original procedures were run in an emulator and compared with the implementation after every frame: hundreds of thousands of frames, 111 levels, 10 demos, random levels, no differences |
| Animations | tables in the EXE data segment | video memory compared (colour plane 0), coordinates checked against all planes |
| Melody | the ADLIB.SND driver | 20 minutes of music, all register writes matched |
| File formats | the loading code and the files themselves | levels are read and written back byte for byte |
| Game speed | **not established**, see section 4 | 35 frames per second is from memory |

Never encountered during the comparison: pushing a yellow disk left, and eating a red disk on the left with space. They are described from the code only.
Which branches of the other rules the comparison reached was not counted separately.

A note like `exe:1571` is the address of a procedure in the code segment, see section 13.

## 2. Files

All multi-byte numbers are little-endian unless stated otherwise.

| File | Contents |
|---|---|
| LEVELS.DAT | 111 levels, 1536 bytes each |
| LEVEL.LST | 111 lines of 28 bytes: 3-digit number, space, 23-character title, byte 0x0A |
| DEMO0.BIN – DEMO9.BIN | recorded key presses |
| MOVING.DAT | sprite sheet, 320×462 |
| FIXED.DAT | 40 tiles of 16×16 in a 640×16 strip |
| PANEL.DAT | bottom panel, 320×24 |
| CHARS8.DAT | 8×8 font, 64 characters |
| PALETTES.DAT | 4 palettes of 16 colours |
| BLASTER.SND | Sound Blaster driver and 7 sampled effects |
| ADLIB.SND | AdLib driver, melody and synthesised effects |
| SUPAPLEX.CFG | 4 letters of settings |

Not studied: CHARS6.DAT, ROLAND.SND, BEEP.SND, SAMPLE.SND. The pictures MENU, BACK, TITLE, TITLE1, TITLE2, GFX, CONTROLS
fit the 320×200 format by size (some files have an extra 0xFF byte at the end); they are not needed here.

### Pictures

16 colours, 4 bit planes. For each row, planes 0, 1, 2, 3 follow one another, width/8 bytes each.
The most significant bit of a byte is the left pixel, and plane p supplies bit p of the colour number:

    colour(x, y) = sum over p: bit (7 − x mod 8) of byte [(y·4 + p)·(width/8) + x div 8] << p

### Palette

64 bytes per palette, 4 bytes per colour: red, green, blue (0–15) and a fourth byte that is not used here.
For 8 bits per channel, multiply the value by 17. The palette with index 1 is active during a level.

### Font

Characters with codes 32–95; lower case letters are replaced by upper case. The byte for row r of character c is at `r·64 + (c − 32)`.
7 rows are drawn. The character background is filled with colour 0.

### Level, 1536 bytes

| Offset | Size | Field |
|---|---|---|
| 0 | 1440 | cells row by row, 60×24, one byte each |
| 1440 | 4 | unused |
| 1444 | 1 | gravity: 0 off, anything else on |
| 1445 | 1 | unused |
| 1446 | 23 | title, ASCII |
| 1469 | 1 | zonk freeze: 2 means frozen, other values mean not frozen |
| 1470 | 1 | how many infotrons to collect, 0 means all on the level |
| 1471 | 1 | number of special ports, up to 10 |
| 1472 | 60 | special ports, 6 bytes each |
| 1532 | 4 | unused |

Special port: 2 bytes `(y·60 + x)·2`, **high byte first**; gravity; zonk freeze (2 means yes);
enemy freeze (1 means yes); an unused byte. Unused fields are worth preserving when a level is written back.

### Demo

The first byte is the level number, counting from one. Then come bytes `(repeats − 1) << 4 | key`, and 0xFF ends the recording.
On the frame where 0xFF is read, the engine makes one more step with key 15, and then the demo ends.

### Settings

Four letters in order: sound device (`i s a b r c`; by the code, `a` is AdLib), `k` keyboard or `j` joystick,
`m` music on or `n` off, `x` effects on or `y` off.

## 3. Cells

| Code | Cell | Code | Cell |
|---|---|---|---|
| 00 | empty | 11 | scissors (Snik Snak) |
| 01 | zonk (rock) | 12 | yellow disk |
| 02 | base (green circuit board) | 13 | terminal |
| 03 | Murphy | 14 | red disk |
| 04 | infotron | 15 | vertical port |
| 05 | chip | 16 | horizontal port |
| 06 | wall | 17 | port in all directions |
| 07 | exit | 18 | electron |
| 08 | orange disk | 19 | bug (sparking base) |
| 09, 0A, 0B, 0C | port right, down, left, up | 1A, 1B | chip: left, right half |
| 0D, 0E, 0F, 10 | special port right, down, left, up | 1C–25 | decorated walls |
| 1F | explosion, only during play | 26, 27 | chip: top, bottom half |

Codes are hexadecimal. The tile number in FIXED.DAT equals the cell code. Code 1F is shared with one of the decorated walls,
so walls are converted to 06 on loading, and the picture of the field is built from the source codes before that.

## 4. Time

The game runs in frames. Each object is processed at most once per frame, and all durations below are in frames.

**Frame rate.** After computing a frame, the main loop of the EXE (exe:1841–1990) waits for the vertical retrace. The number of waits
is stored in ds:16f7, initially 1. That is an upper limit: one frame per screen refresh, about 70 per second on VGA.
On a slow machine, computing a frame took longer than one refresh and the game ran slower. So the code contains no single "correct"
speed. This project uses 35 frames per second, half of 70.

**The timer**, 1193182 / 23864 ≈ 50 Hz, drives the clock on the panel (50 ticks are a second), the music and the length of effects. It does not depend on the frame rate.

## 5. Field and states

Each cell is a 16-bit word: the low byte is the code, the high byte is the state. An empty cell is the whole word 0000.
Below, "the cell equals X" means that the whole word is equal (state 0), and "the cell code is X" refers to the low byte only.

In memory, the last row of the field is followed by the 96 bytes of the level header, also expanded into words. If the edge of the field is solid,
this has no effect; in your own levels the edge must be made of wall.

Directions are numbered counter-clockwise: 0 up, 1 left, 2 down, 3 right.

Service words:

| Word | Meaning |
|---|---|
| FFFF | the item has left, the cell is still occupied |
| 8888 | reserved for a roll |
| 9999 | an item is falling into this cell |
| AAAA | the tail of a rolling item |
| d+1 in the high byte, BB in the low byte | trail of an enemy leaving in direction d |
| 0300 | cell occupied by an action of Murphy |

Round items, which others roll off: zonk, infotron, chip (whole word equality).

### Preparing a level (exe:26bf)

Cells are scanned row by row from first to last, comparing the whole word:

- infotrons are counted; if the level specifies the required number, that is used instead (low byte);
- 1A, 1B, 26, 27 become 05; 1C–25 become 06;
- a special port 0D–10 becomes an ordinary port 09–0C with state 01;
- an enemy: if the cell to the left is empty, its state is 01. Otherwise, if the cell above is empty, the enemy moves up with state 10; otherwise, if the cell to the right is empty,
  it moves right with state 28; the previous cell becomes FFFF. If all are occupied, the enemy keeps state 00.

The first Murphy in scan order is the one that plays.

### Random numbers

    seed = (seed · 0x5E5 + 0x31) mod 65536;  result = seed >> 1

Terminals and bugs depend on them. Which initial value the original uses was not investigated.

## 6. Order of one frame

1. Murphy (exe:5e40).
2. Moving objects (exe:2276). First the field is scanned in consecutive row order from cell (1, 1) to (58, 22) inclusive, building
   a list of cells with codes 01, 04, 08, 11, 13, 18, 19, 1F. Then the list is processed in the same order.
   If the code of a cell has changed by then, it is skipped. The state used is the current one, not the one at the time the list was built.
3. If an explosion has hit Murphy and the level end countdown is not running: explode the cell where Murphy was registered at the start of his processing in this frame (step 1); countdown = 64.
   That cell is stored on every frame while Murphy is alive, including frames without a key press and frames in the middle of an action.
4. The red disk with a burning fuse (exe:2c40).
5. Delayed explosions (exe:2910).
6. Frame number + 1 (16 bits). The first frame of a level has number 0.
7. If the countdown is above zero, it is decremented; when it reaches zero, the level is over.

**Leaving a level** (exe:21e5): Esc does not close the level at once. If the countdown is not running, it marks Murphy as hit, so step 3 blows him up and the level ends 64 frames later;
while the countdown is running, Esc does nothing. This also works during a demo. The level has no restart key.

The scan order affects the game: for example, an item that has fallen into the next row is not processed again in the same frame, because its new cell is not in the list.

## 7. Objects

States and words are hexadecimal; counts, delays and phase numbers are decimal. "Free a cell" means: write 0000 unless it holds an explosion, and nothing else.

### 7.1. Zonk and infotron (exe:0d00, exe:117a)

The high nibble of the state is the motion, the low nibble is the phase:

| State | Motion |
|---|---|
| 00 | at rest |
| 10–17 | falling, already in the new cell |
| 20–27 / 30–37 | rolling left / right, already in the new cell |
| 40–41 | about to fall |
| 50–51 / 60–61 | tilting left / right |
| 70 | waiting to fall further |

**Starting to move**, when the item is at rest (state 00):

- a frozen zonk does nothing;
- empty below: state 40;
- a round item below: try to tilt left, then right. If neither works, nothing;
- otherwise nothing.

Having received a state, the item performs its first phase in the same frame.

**A left tilt** is possible if the left cell is empty and the cell below-left is 0000, 8888 or AAAA. **A right tilt** is the same on the right, with one addition for the zonk: the cell to the right may be
not only empty but also equal to 9999, if the code of the cell above-right of the zonk is a zonk (that is the one falling there). On a tilt the state is 50 or 60, and the neighbouring cell on that side = 8888.

**Phases.** Zonk freeze stops everything except a fall or roll that has already begun.

- 40: becomes 41. 41: if the cell below is empty, the current cell = FFFF and the cell below = the item with state 10; otherwise it stays 41 and waits.
- 50/60: show roll phase 0, phase + 1. 51/61: show phase 1; if the cell diagonally below on that side is empty and the side cell is 0000 or 8888:
  current = FFFF, side = the item with state 22 or 32, diagonally below = FFFF for a zonk and 9999 for an infotron. Otherwise wait.
- 20/30 + phase: show the phase. New phase 4: the vacated cell = AAAA. New phase 6: the vacated cell is freed (see below).
  New phase 8: zonk: current = FFFF, below = zonk with state 10; infotron: state 70.
- 70: if the cell below is 0000 or 9999, current = FFFF, below = the item with state 11, show fall phase 0.
- 10 + phase: show the phase. New phase 6: the cell above is freed, and, as with rolling, a neighbour may roll into it (see below). New phase 8: state 00 and landing. A frozen zonk simply stops at this point.

**A cell vacated by an item** (exe:164f, exe:16ca). Let p be the vacated cell. If the cell above p is empty, or the cell above p is 9999 and the code of the cell above that is the other round
item (infotron for a zonk, zonk for an infotron), an item of the same kind may roll into p:

- the same kind of item (whole word) lies above-left of p, and the cell to the left of p is round: that item tilts right;
- otherwise the same on the right, tilting left.

Here the tilt starts without further conditions, even if the cell above p is 9999. The check also runs when p holds an explosion and was not cleared.

**A zonk lands** (exe:0e42); q is the cell below it, checks in order:

1. q is 0000 or 9999: state 70, q = 9999.
2. Murphy: if he is pushing something sideways (states 0E, 0F, 25, 26, 28, 29), nothing. Otherwise explode q with the trail rule to the left.
3. Enemy code: explode q.
4. The trail of an enemy leaving left (02BB) or right (04BB): explode q with the trail rule to that side.
5. An orange disk at rest: the delayed explosion counter of q = 6 (it is decremented for the first time in this same frame).
6. Otherwise it has settled: fall sound and an attempt to roll off.

Trail rule: if the code of the cell next to q on that side is an electron, q becomes an electron (the explosion will give infotrons); the neighbouring cell is freed whatever it holds, even a wall.

**An infotron lands** (exe:1294): 1 and 2 are the same but without the trail rule; an enemy, or a red, yellow or orange disk at rest: explode q; otherwise it has settled.

**Settled**, with a round item q below:

- if the cell to the left of q is 0000, 8888 or AAAA: a left tilt is tried (if it succeeds, its first phase comes in the next frame); if it fails and a right tilt succeeds, the first phase of the right tilt is performed at once, in this same frame;
- otherwise, if the cell to the right of q is one of these values and the cell to the right of the item is empty: tilt right, with the phase in the next frame.

### 7.2. Orange disk (exe:27af)

- State below 20 (as a signed value): if the cell below is empty, state 20, and the cell below gets state 08.
- 20–2F: if the cell below is empty, state 00. Otherwise + 1, but 30 directly instead of 22.
- From 30: show the fall phase (low 3 bits), + 1. After the eighth phase: cell = 0000, below = disk. If the cell under it is empty, state 30, and the next
  cell gets state 08. If the cell under it is not an explosion, explode. A disk that has fallen onto anything explodes.

### 7.3. Red disk (exe:2c40)

Murphy plants the disk, fuse counter = 2. Every frame, if the counter is above 1: the disk cell, if empty, becomes 14; the disk is drawn; counter + 1.
At the value 0x28, explode the disk cell, counter 0. Only one can burn at a time.

### 7.4. Scissors and electrons (exe:75b0, exe:7a6f)

They travel keeping to the left-hand side. Enemy freeze stops them completely.

A state below 10 is turning on the spot: bit 3 means clockwise, the low 3 bits are the phase. By frame number mod 4:

- 0: show the phase, phase + 1 modulo 8;
- 3 and an even phase: direction = phase/2 (for a clockwise turn, minus phase/2 modulo 4). Empty ahead: depart. Murphy ahead: the enemy explodes,
  except when it is scissors and Murphy is passing through a port (states 18–1B).

Departing: current cell = trail, neighbouring cell = enemy with state 10h + direction·8 (10, 18, 20, 28).

States 10–2F are movement, 8 phases per direction: show the phase; when the new phase is 7, the vacated cell is freed; when it is 8, a direction is chosen.
A cell "beckons" if it is empty or holds Murphy. The state is reset to 00 and:

1. left beckons: state 2·direction + 1 (counter-clockwise turn);
2. empty ahead: depart further;
3. Murphy ahead: the enemy explodes, here without the port exception;
4. right beckons: state 8 + 2·((−direction) mod 4) + 1 (clockwise turn);
5. otherwise as in item 1.

### 7.5. Terminal (exe:247f)

State + 1 (signed byte). While the result is ≤ 0, nothing more. Otherwise state = −(random & 7Fh), or −(random & 7) after a terminal has been used, and the lines on the screen scroll.

### 7.6. Bug (exe:23ea)

Every fourth frame: state + 1 (signed byte); if it reaches 14 (0Eh) or more, it becomes −((random & 3Fh) + 20h). While negative, the bug sleeps and is safe. Otherwise it sparks:
show the phase, and if Murphy is in one of the 8 neighbouring cells, play the sound.

### 7.7. Explosions (exe:294f)

Exploding cell c:

- c is a wall: nothing. c is Murphy: mark him as hit;
- if c is an electron, the explosion is "with infotrons": word 801F, delay −13. Otherwise it is ordinary: word 001F, delay +13;
- the 3×3 cells are processed row by row, and c itself becomes an explosion. For a neighbour:

| Neighbour | What happens |
|---|---|
| wall | nothing |
| zonk, infotron | becomes an explosion, the cells occupied by its movement are cleared |
| electron | delayed explosion with a delay of the **opposite sign**, word 801F |
| Murphy | mark him, delayed explosion with the delay, explosion word |
| orange or yellow disk, scissors | delayed explosion with the delay, explosion word |
| everything else | becomes an explosion |

Clearing the cells of a zonk or infotron (except exploding ones; each is also erased on screen), by kind of motion:
10 and 70: the cell above, and the cell below if it is 9999; 20/30: the cell behind, and the cell below (always for a zonk, for an infotron if it is 9999); 50/60: the cell it is tilting into.

**Burning** (exe:2873), every fourth frame. State 88: the cell becomes an infotron. Otherwise show the phase and + 1; an ordinary explosion that reaches 8 leaves an empty cell.

**Delayed explosions** (exe:2910): each cell has a signed counter that moves towards zero every frame. A new explosion covering the cell does not reset a running counter unless a rule above gives it a new value. Reached zero from 1: explode the cell. Reached zero from −1: FF18 (electron) is written to the cell and it explodes, that is, with infotrons.

## 8. Murphy

### Keys

| Code | Action |
|---|---|
| 0 | nothing |
| 1–4 | move up, left, down, right |
| 5–8 | the same with space: eat the neighbouring cell without moving |
| 9 | space: plant a red disk |
| 10–15 | do nothing; while falling, they are replaced by "down" like any other key |

### Start of a turn

If the code of Murphy's cell is not 03, nothing (he is dead). If its state is not 00, the current action continues. Otherwise:

1. **Falling:** gravity is on, the cell below is empty, and the cell above is not an up port, a vertical port or a port in all directions.
2. No key: remember that space has been released; when falling, step down, otherwise boredom.
3. When falling, the key is replaced by "down", except for a move up, left or right into a cell equal to base.
4. Space: plant a red disk. Any other key clears the "space released" flag.
5. Moves left and right, including those with space, record which way Murphy faces (initially right).

### Ordinary move

q is the cell ahead, r is the one behind it. Checks in order:

| Cell q | Action |
|---|---|
| equals 0000 | walk |
| equals base, or bug code | dig; if the bug is sparking (state ≥ 0), Murphy's own cell explodes instead and he does not move |
| equals infotron | eat |
| equals exit | leave, if 0 infotrons remain |
| terminal code | switch it on |
| port that lets through in this direction | pass, if r is empty, otherwise nothing |
| red disk code | take |
| yellow disk code | push if r is empty, otherwise nothing; possible in all 4 directions |
| equals zonk or orange disk, sideways move | push if r is empty. **To the right**, only if the cell below q is also not empty |
| anything else | bump, see below |

When moving left, red and yellow disks are compared as a whole word, not by code.

**Bump** (exe:74b7). Nothing if q equals FFFF or AAAA, the state of q is 0, or the code of q is 08 to 0C. Also nothing for a zonk when moving left or right, if its motion is 40 or 70,
or it is rolling or tilting in the direction of the move. If it is an explosion with state 04 to 7F, the cell is cleared and the move is evaluated again. In all other cases, explode q.

**With space:** base or bug (code): eat without moving, and a sparking bug explodes in the same way; infotron (word): state of q = FF and eat; terminal: switch on; red disk (code): state of q = 03 and take. Anything else: nothing.

### Actions

At the start of an action Murphy's cell receives the state from the table, and the first frame is shown in the same frame. After the last frame the state becomes 00 and the completion is performed.

| Action | States: up, left, down, right | Frames |
|---|---|---|
| walk | 01, 02, 03, 04 | 8 |
| dig | 05, **02**, 07, 08 | 8 |
| eat an infotron | 09, 0A, 0B, 0C | 8 |
| exit | 0D | 40 |
| push a zonk | —, 0E, —, 0F | 8 + 8 |
| eat base without moving | 10, 11, 12, 13 | 8 |
| eat an infotron without moving | 14, 15, 16, 17 | 7 |
| port | 18, 19, 1A, 1B | 8 |
| take a red disk by stepping | 1C, 1D, 1E, 1F | 8, right 9 |
| take a red disk without moving | 20, 21, 22, 23 | 8 |
| push a yellow disk | 24, 25, 27, 26 | 8 + 8 |
| push an orange disk | —, 28, —, 29 | 8 + 8 |
| plant a red disk | 2A | 64 + 1 |

**Walk, dig, eat an infotron:** Murphy is moved to q at once, and the previous cell = 0300. At the end, for an infotron, remaining − 1 (not below 0). After any of the three actions downwards, the cell above is simply freed.
After the same actions up, left and right, the previous cell p is freed (exe:1571), and if a zonk or infotron (word) lies above p, it receives state 40; if the cell above p is 0000 or 9999, a zonk or infotron
may roll into p by the rule from 7.1, and either kind qualifies. All other actions (without moving, port, push, red disk) do not have this rule; cells are simply freed.

**Without moving:** at the end q is freed, and remaining − 1 or the number of red disks + 1.

**Red disk by stepping:** sideways it is like a walk, but at the end the previous cell is simply freed. Up and down: q receives state 03, and Murphy is moved into it only at the end. Number of disks + 1.

**Port:** r receives state 03. At the end Murphy is moved to r. If the state of the port is 01, the special port record with these coordinates is looked up, and
its gravity, zonk freeze (2) and enemy freeze (1) are applied.

**Push:** r receives a state equal to the item's code (for an orange disk pushed right, the zonk code; that is how the original does it). For 8 frames the same key must be held, and q must remain equal to the item.
Otherwise it is cancelled: Murphy = 0003, q = item, r is freed. On the eighth frame, the push sound. Then 8 frames of movement, during which q and r do not change and are not checked. At the end Murphy is in q and the item is in r. If under the pushed zonk there is the scissors code or an enemy trail, that cell explodes.
If an orange disk was pushed right and the cell below it is empty: state 20, and the cell below it gets 08.

**Plant a disk:** he has disks, none is burning, and space was released beforehand (at the start of a level it counts as not released). Fuse counter = 1. Space must be held for 64 frames (from the 32nd the disk is visible in his hands), otherwise it is cancelled and the counter is 0. At the end
the counter is 2, disks − 1, push sound. The disk appears when Murphy leaves the cell.

**Terminal:** the first time, explode all yellow disks in row order and change the picture on the screen. The action is instantaneous.

**Exit:** sound, end countdown 64; after 40 frames of animation the level is over with a win.

### Boredom (exe:5ea6)

Every fourth frame without key presses the counter n + 1; any animation resets it to 0. n = 4: stand facing forward. After 500, 1000 and 1600, a yawn: 22 steps, phase (n − start) div 2.
n from 1623 to 1654: falls asleep, phase (n − 1622) div 16, leaning on the left cell if it is not empty, otherwise on the right one. If both are empty, n = 36.

## 9. Sound

### Effects

Seven recordings in BLASTER.SND. At address 8FA8 there are 7 words, the addresses of Creative Voice recordings in this order: explosion, infotron, push, fall, bug, base, exit.
In a recording, the word at offset 20 is the start of the blocks. A block: type byte, 3 bytes of length; type 1: rate byte (1000000 / (256 − byte) Hz), compression byte, then unsigned 8-bit sound; type 0 is the end.

One effect sounds at a time. A new one starts if the priority of the current one is below the threshold; once its duration has passed, the current priority counts as zero.

| Effect | Threshold | Priority | Duration, 1/50 s | When |
|---|---|---|---|---|
| explosion | 5 | 5 | 15 | every explosion |
| infotron | 5 | 4 | 15 | eaten |
| push | 2 | 2 | 7 | an item moved, a disk was planted |
| fall | 2 | 2 | 7 | a zonk or infotron settled |
| bug | 3 | 3 | 3 | sparking next to Murphy |
| base | 1 | 1 | 3 | eaten |
| exit | always | 10 | 250 | entering the exit |

### Melody

ADLIB.SND holds the driver and the notes together; the addresses below are offsets in the file. The melody is written for the Yamaha YM3812 (OPL2) chip: any emulator of it will do, and the driver produces writes to its registers. Music plays both in the menu and during a level. The exit sound stops it.

Tables: 0F93, melodies of 11 bytes (tempo and 5 addresses of pattern lists), the game's melody is the first; 0128, instrument addresses; 0068 and 00C8, low and high pitch byte for each note.

**Start:** registers 01, 04, 08 = 0, BD = 40h, B0–B4 = 0. Each of the 5 voices: place in the list = start, position = first pattern, wait = 1. Accumulator = FF.

**Tick, 50 times per second:** accumulator + tempo; if the byte does not overflow, that is all. Otherwise, for each voice in order: wait − 1; if it reaches 0, pattern bytes are read:

| Byte | Meaning |
|---|---|
| 00–7F | note, stop reading |
| E0–FF | length = byte − DF |
| 80 | silence the note, stop reading |
| 81 | rest, the previous note keeps sounding, stop reading |
| 82 | end of pattern: next address from the list; after 0000, from the start of the list |
| 83 | end of the melody, silence everything |
| 84 n / 85 n | transpose the voice / all voices |
| 86 n | instrument |
| 87 n | volume 0–63 |
| 88 address | switch to another pattern list |
| 89 n | tempo |
| 8A n | detune, added to the low pitch byte |

After reading, wait = length. Note for voice v: number = note + both transpositions (byte); B0+v = previous high byte (key released); A0+v = low byte + detune; B0+v = new high byte | 20h.

An instrument is 11 bytes: registers 60, 80, 20, 40, E0 of the carrier, then the same for the modulator, then C0+v. Carrier offsets are 03, 04, 05, 0B, 0C, modulator offsets 00, 01, 02, 08, 09.
Volume: carrier register 40 = (the two high bits from the instrument) | (63 − volume).

The driver uses voices 7 and 8 for its own synthesised effects, which are not described here.

## 10. Picture

### Field

A 960×384 canvas, cells of 16×16. All sprites are copied **opaquely, over what was there before**, and the field is never redrawn as a whole. The order of events within a frame matters: later ones cover earlier ones.

Initially (exe:1ac7): cells with x 1–58 and y 1–22 from FIXED.DAT by their source codes. Then a frame of 8×8 tiles (the `border` section):

1. top at y = 8 and bottom at y = 368 (height 9), x from 16 to 936 in steps of 8;
2. left side x = 8 and right side x = 944, y from 16 to 360 in steps of 8;
3. corners (8, 8), (944, 8), (8, 368), (944, 368).

### What to draw

(X, Y) is the top left corner of the cell in question. Names are sections of animations.json.

| Event | Sprite | Where |
|---|---|---|
| fall, phase f, from the cell | `fall` | (X, Y + 2f) |
| roll, phase f | `rollLeft` / `rollRight` frame f | left cell of the pair |
| enemy turning | `turn…` frame f | the cell |
| enemy moving up into the cell | `moveUp` | (X, Y + 16 − 2(f + 1)) |
| down | `moveDown` | (X, Y − 16 + 2f) |
| left / right | `moveLeft` / `moveRight` | (X, Y) / (X − 16, Y) |
| explosion | `explosion` / `explosionToInfotron` | the cell |
| erasing, red disk, bug | `blank`, `redDisk`, `bug` | the cell |
| terminal switched on | `terminalUsed` | the cell |
| terminal lines | row 10 = row 2, then rows 2–10 in order = the next row | the cell |
| Murphy's action, frame k | `murphy.actions` | the cell where he is registered, + offset + stepPerFrame·k |

Sprites 18 high contain two empty rows that erase the trail. A port is drawn with two sprites: `frames` shifted by `offset` and `secondFrames` shifted by `offset + secondOffset`.
The `FacingLeft` and `FacingRight` variants are chosen by which way Murphy last faced. Poses: `pushLeft`/`pushRight` at the start of a push (`pushRight` for up and down),
`plantRedDisk` with the disk in his hands, `stand` on cancelling and in boredom. `look` is a glance to the side, by direction, when eating base or an infotron without moving and at a terminal.

Two irregularities in the tables exist in the original itself: the fifth frame of the infotron's `rollLeft` is shifted ([8, 164] instead of [128, 164]), and frames 5 and 6 of the electron's `moveDown` are one row lower.

### Camera and panel

The screen is 320×200: 176 rows of field and 24 rows of panel. Murphy's pixel position starts at the corner of his cell and changes by `murphyMovesPerFrame` on every animation frame.

    left = clamp(murphy.x − 152, 8, 632)
    top  = clamp(murphy.y − 88, 0, 192) + 8

The panel is PANEL.DAT with text over it in the CHARS8 font, coordinates from the corner of the panel: player name (72, 3); hours, minutes, seconds (160, 184 and 208, 3); level number, 3 digits (16, 14);
title (48, 14); infotrons remaining, 3 digits (272, 14); number of red disks (304, 14), if there are any. The top line and the red disks are in colour 6, the bottom line in colour 8, zero infotrons in colour 6.

## 11. Quirks that must be preserved

Each one affects whether demos and levels play out as in the original:

- a zonk or orange disk cannot be pushed right if the cell below it is empty, but can be pushed left;
- when digging left, Murphy gets the state of an ordinary walk;
- for an electron next to an explosion, the sign of the delay is reversed;
- scissors turning on the spot do not touch Murphy in a port, but an electron does; when moving, both explode;
- a zonk resting on Murphy's head is safe, a falling one kills, but not someone who is pushing an item sideways;
- to the left, disks are compared together with their state; in other directions they are not;
- taking a red disk to the right lasts 9 frames.

## 12. How to check your implementation

1. **Demos.** Run the engine with seed = 1 and compare with demo-checkpoints.json. `won` tells whether Murphy entered the exit before the end of the recording; the exit animation may still be running at that point.
   A checkpoint is `[frame, x, y, infotrons remaining, crc32]`. The CRC-32 (as in zip) is computed over the 1440 words of the field, 2880 bytes, low byte first.
   A mismatch at frame 500 means that the error lies between frames 1 and 500.
2. **Random levels.** The demos do not touch gravity, freezing, yellow disks and some of the explosions. random-checkpoints.json covers them: the level (`level`, base64, 1536 bytes), `seed`, keys as one hexadecimal digit per frame, and the same kind of checkpoints every 50 frames.
   The checkpoints still do not cover: enemy freeze, digging a bug, a yellow disk pushed left and down, a red disk taken without moving up and left, the explosion of a rolling item,
   pushing a zonk onto scissors or an enemy trail, a zonk tilting into a 9999 cell. Read those places with special care.
3. **Picture.** The rules of section 10 and animations.json are sufficient: a test in this project draws from them separately and gets the same pixels.
4. **Comparison with the EXE.** The strongest check, see the next section. Random levels find more errors than real ones.

A convenient order of work: formats and showing the field, Murphy, zonks and infotrons, explosions, enemies, disks and ports, then animations, effects, melody.

## 13. SUPAPLEX.EXE

The file is packed with EXEPACK. The addresses below refer to the unpacked image. Unpacking: the EXEPACK block lies at the end of the image (at the paragraph given by the CS field of the MZ header), and the word at offset 12 in it is the size of the result in paragraphs.
The data is parsed from the end, after skipping FF bytes: a command byte, a length word n; command B0 fills n bytes with the next byte, B2 copies n bytes; the lowest bit of the command marks the last block.

The code segment starts at 36C20, the data segment at 3F600.

| Code | Procedure | Code | Procedure |
|---|---|---|---|
| 1841 | main loop of a level | 5e40 | Murphy |
| 2223 | Murphy, objects, death | 5ea6 | boredom |
| 2276 | object scan | 62e2 | plant a red disk |
| 0d00, 117a | zonk, infotron | 6c2b, 6d4c | animation, completion of an action |
| 1571, 164f, 16ca | vacating a cell | 7570 | special port |
| 23ea, 247f, 27af | bug, terminal, orange disk | 74b7 | bump |
| 2873, 2910, 294f | burning, delays, explosion | 75b0, 7a6f | scissors, electron |
| 2675, 1790 | preparing for a level | 1ac7 | initial field |
| 26bf | preparing the cells | 5a7b, 5afe, 5e10 | music: start, stop, tick |
| 2c40 | red disk | 54d9 | waiting for the retrace |

| Data | Contents | Data | Contents |
|---|---|---|---|
| 0631 | key | 1668 | level end countdown |
| 0dd8, 0dda | Murphy in pixels | 16f7 | retrace waits per frame |
| 0dfe–1549 | animation tables | 17ba | field, 1440 words |
| 160a | handlers by cell code | 23ba | delayed explosions, 1440 bytes |
| 164a, 164c | infotrons, red disks | 60cb | cell addresses in video memory |
| 164d | frame number | 6c2f | random number |

**Comparison with the EXE.** It takes an interpreter for about 40 8086 instructions; ports and interrupts are hardly needed. Write the level (as bytes at 0768 and as words at 17ba), call 2675, 1ac7, 26bf, 1790.
Then on every frame write the key to 0631, call 2223, 2c40, 2910, increment 164d, decrement 1668 if it is not zero, and compare the field, counters and video memory.
Panel output and screen handling (839e, 84f6, 8071, 7fe1, 5319, 2306) can be skipped. The initial field must be drawn by the EXE itself: a copy from your own implementation would hide its errors, which is exactly what happened here once.

## 14. What this description leaves out

The original menu and settings screens, player list and high scores, title screens, joystick, debug keys, panel flashing, synthesised AdLib effects, Roland and internal speaker sound.
