# TrackMate's wired drag units

What SlotForge Stage knows about the messages of the DragPro 2000, 3000 and 500 (wired). It was learned by reading how TrackMate's DragPro 16.7 talks to
them, and from the DP3000 manual. No code of DragPro is used. **Not yet tried on a real unit.** The wireless DragPro 900 is not supported.

## The line

| | DragPro 2000 / 3000 | DragPro 500 (wired) |
|---|---|---|
| Speed | 9600 baud, 8N1 | 38400 baud, 8N1 |
| A command | the command + LF | `@0201123` + the command + LF |
| An answer | lines, closed by `!` | one line that starts with `@01`; its kind is the ninth character |

DTR and RTS stay off, as DragPro leaves them.

## Commands

| Command | What it does |
|---|---|
| `V` | the version |
| `T` | 2000/3000: every beam as it is now. 500: the sensor test (after one `g`) |
| `M` | 500: the staging beams as they are now |
| `s` | 500: the times so far |
| `N` / `P` | start: full tree / pro tree |
| `A` | the handicap: what each lane waits. 2000/3000: `A`, then the left and the right wait as lines of their own. 500: `A<left>,<right>` |
| `O` | tree off |
| `Q` | cancel the run |
| `1` / `2` | the win light (and the flashing green) of the left / right lane |
| `J` | light show |
| `B<n>` / `K<n>` | how long the ambers burn: pro tree / full tree |
| `C<n>` | the time limit of a run |
| `R` / `S` | the cars stage in the stage beam / before it |
| `X` / `Y` | the sensor signal as it is / turned round |
| `U1` / `U0` | the tree signal as it is / turned round |
| `t1` / `t0` | "true start" on / off |
| `I` | closes the setup |

`<n>` and every time below: ten-thousandths of a second.

## Answers of a DragPro 2000 / 3000

- A line with `DP3000v…`: the version.
- Two lines and `!`: two numbers, the beams as they are now. A bit that is on is a blocked beam.
  - first number: 1/2 AUX left/right, 4/8 prestage, 16/32 stage, 64/128 mid 1
  - second number: 4/8 mid 2, 16/32 speed trap, 64/128 finish
- Fourteen lines and `!`: a run that is over. Two lines we do not use, then left and right of: reaction time, mid 1, mid 2, AUX, speed trap, finish.

## Answers of a DragPro 500

- `M` + four characters: `p` `s` `p` `s` for prestage and stage, left and right; another character is a clear beam.
- `S<n>=<time>`: 3/4 reaction time left/right, 5/6 mid 1, 7/8 mid 2, 9/10 AUX, 11/12 speed trap, 13/14 finish.
- `T` + `S`, `X`, `M` or `F` + `<left>,<right>`: the sensor test of stage, mid 1, speed trap, finish. Above 0 is blocked.
- `v…`: the version. `z`: the start button on the unit.

## Times

Every time counts from the green of the lane itself, so the ET is the finish minus the reaction time, and a reaction time below zero is a red light. 999 s or
more (or 0 for a beam) means there is no time.

## Not known

- Whether the unit waits for both stage beams before its tree comes down, and what it does when only one lane runs.
- Whether its time limit counts from the start or from the green. The app sets it a second shorter than its own.
- What the first two of the fourteen lines are.
