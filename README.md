# Cheeseville: The Long Night (Gate slice)

A two-night vertical slice: plan by evening, fight by moonlight. three.js r188, plain ES modules, no build step.

## Run

Serve the folder over HTTP (modules do not load from `file://`):

    python3 -m http.server 8000

Then open http://localhost:8000/. All paths are relative, so it also works from a subfolder.

## Evening planning

Cats enter at the gate. Keep the Great Wheel in town until dawn. The purple paths show tonight's traffic through the court and alley. Tap the Wheel to trace its only way out.

White outlines are Indy's proposals. Solid marks belong to the town. The purse shows what you have, what the chalk costs and what will remain. Indy saves four wheels to distract thieves, but you can spend them. Tap a proposal to buy it immediately or choose a different card first to replace it. Open **Orders** to change the court exit or send the Poms to a post.

Pick a card to see the legal spots in gold. A plus marks an empty spot. The outlines show where a wall runs, how far a closing net reaches or where an ordinary cat triggers a Swiss floor. For a Gouda Gun, the gold ground shows the clear shots Bella can aim with Bark. Tap a built gun to check its post before moving it.

**Build plan** buys the affordable proposals. Daisy then sends an extra group to the weaker side. **Start night** accepts the plan. **Change one thing** lets you respond once, with Undo available until you start. A pickup spends the change, so use **Move free** to relocate cheese.

## Controls

| Action | Desktop | Phone |
|---|---|---|
| Move | WASD or arrows | Drag on the left |
| Paw Swipe: paw, paw, then a crown headbutt | J or left click; hold it to swipe on the beat | Paw Swipe; hold it to swipe on the beat |
| Bark | K | Bark |
| Roll: ride a cheese wheel | Space | Roll |
| Squad: with me / hold here | L | Squad button |
| "Now, Bella!" | E twice | Tap Indy twice |
| Town map (half speed) | Tab | Minimap |
| Pause | Esc or P | Pause button |
| Sound on or off | Speaker button | Speaker button |
| Skip the camera drop | Any key or click | Tap |

## Rules worth knowing

- Hold the Great Wheel until dawn: 150 s on Night One, 165 s on Night Two. The strip of sky across the top shows the moon crossing, cat eyes where each wave comes, and the time left. The night is lost only if the Great Wheel leaves by the gate.
- Only a net keeps a cat. Beaten once, a cat loses its helmet, runs, and is back bareheaded 9 seconds later. Beaten again, it sits dizzy for 5 seconds (three stars, then two, then one) and gets up. No cat is ever harmed.
- A dizzy cat weighs nothing: one knock, Bark, Roll or a flick from Indy sends it into a net within 8 m, and the Poms drag it to one.
- **Bark parry.** When Bark turns gold and reads **Parry!**, tap it or press K in the last 0.35 seconds of a visible attack. Bella lobs the attacker toward a ready net within 8 m, even behind her. Without a ready net the cat sits dizzy for two seconds. Big Chonk always sits. A parry halves Bark’s recovery time. Only a sprung net counts as a catch.
- Every second cat to reach the square goes for the Great Wheel, even with Bella beside it. The others steal unspent wheels from the stores. Each cat pulling adds speed, so every cat still on the streets counts.
- Nets hold 5, 6 and 6 cats as they ripen and re-arm after 12, 10 and 8 seconds. A cat sitting on a net when it re-arms goes straight in. Each caught cat pays a wheel at dawn.
- The streets hold 28 cats at once. The rest queue outside the gate, where their eyes show in the dark.
- The court opens either Main Street or the dead-end cellar. Indy's chalk plan picks the cellar; choosing for yourself or erasing the chalk overrides him. An empty cellar fools three cats, then the rest climb the court's gate. "Now, Bella!" turns it, tips its riders down the open street and springs every primed trap with a cat near it.
- One Great Move per night. A squad left holding on the court rewinds it once.
- The town keeps time at 120 beats a minute. A tap swings at once; holding the button lands each blow on the beat: one, two, three, rest. Nets, cannon shots, falls and bites go off on the nearest eighth note. The Great Move is two knocks, three clunks and a breath, then one trap on each eighth note.
- A blow stops Bella and the cats she hit for an instant, and nobody else: 35 ms for a light hit, 90 ms for the third, 140 ms for Big Chonk.
- A cat that lingers under a lantern puts it out, and Bella lights it again by running past. Lanterns change what you see, never who wins.
- Indy's Night Two sketch leaves the middle alley bare. Two Big Chonks join a flexible group in wave two. A net can catch them, and a wall makes a Chonk sit and rest after smashing it.
- The view steps back when five cats crowd the court, and follows the cats when the court tips them. Nothing can hurt Bella unless she and the cat are both in the picture.
- There is one Gouda Gun. Placing it again moves it.
- Dawn gives up to three medals: the Great Wheel is safe, enough cats caught (24, then 40), and the Great Wheel dragged less than 15% of the way out.
- A squad next to the Gouda Gun doubles its fire rate. Next to a damaged wall, it repairs it.
- Cheese that survives a night ripens. Moving it makes it Fresh again. Ripe and Vintage cheese draws an extra cat.
- On Night Two, flexible groups avoid the side you guarded most on Night One. Every third new cat tries to hop the most-used floor trap anywhere in town. Daisy picks the extra group separately, after seeing tonight's build.
- Closing the game mid-night returns you to that evening's plan.

## Files

| File | Role |
|---|---|
| `src/config.js` | Layout, costs, cat stats, waves. Start here for tuning. |
| `src/plan.js` | Evening rules, chalk plan, Daisy's memory and reply, dawn income |
| `src/coverage.js` | Map previews for floor defenses and cannon lines of sight |
| `src/sim.js` | The night, fixed 60 Hz step, no rendering |
| `src/characters.js` | One factory per character, and the GLB manifest |
| `src/geom.js`, `src/actors.js`, `src/world.js` | Geometry helpers, instanced drawing and poses, the district |
| `src/frame.js` | Where the night camera stands for each screen shape |
| `src/view.js` | Camera, animation, what everyone is doing |
| `src/sky.js` | The colours of dusk, Deep Night, Midnight and dawn, and when each one comes |
| `src/glow.js`, `src/paint.js` | Lantern light as a small map of the town, and the shaders that paint everything with it |
| `src/react.js` | What each event looks like, sounds like and does to the camera: one row each |
| `src/fx.js` | Bits, floor marks, mozzarella nets, flashes, and the splats that stay until dawn |
| `src/moves.js` | The names, keys and descriptions of Bella's moves, and the Night One lesson |
| `src/movefx.js` | How her moves look: the slash, the gold flash, the shockwave and the wheel she rides |
| `src/samples.js` | Recorded voices and sound effects |
| `src/voices.js`, `src/score.js`, `src/audio.js` | Every sound, made in code; the tune, written as numbers; and the player that keeps both on the simulation's clock |
| `src/quality.js` | Lowers sharpness, then shadows, when frames are rough, and brings them back when they are smooth |
| `src/ui.js`, `src/input.js`, `src/perf.js`, `src/main.js` | Screens, controls, frame timing, game flow |
| `tests/` | Rule tests and scripted players |

## Tuning light, hits and sound

- Colours of an hour: `KEY` in `src/sky.js`. Everything is painted in its Deep Night colour, and the other hours are worked out from the key.
- Lanterns: `LAMPS` in `src/config.js` for where they stand, `REACH` in `src/glow.js` for how far they light. They cost no real lights.
- One event's splash, noise or camera shove: its row in `src/react.js`. The noise itself is under the same name in `SOUNDS` in `src/audio.js`. A test fails if an event has no row, or a row is missing one of the three.
- The tune: `SONG`, `SNEAK`, `LULLABY` and `HYMN` in `src/score.js`, one bar to a line. Bella's motif is `MOTIF`.
- Limits: 256 bits, 32 floor marks and 6 nets at once, 24 sounds at once, 12 singing cats. The cheese map is 2.7 MB and the sound clips are about 1.8 MB.

## URL parameters

- `?stats=1` shows a small overlay: FPS, average FPS, 1% low, frames over 33 ms, draw calls, triangles, picture sharpness ("flat" means shadows are off) and JS heap where the browser reports it. Each night then ends with a short report and a button to copy it. Draw calls include the shadow pass.
- `?skipintro=1` skips the title and starts a new game at the first evening. This replaces any saved evening.
- `?debug` shows the same overlay, adds detailed timing to the pause menu and exposes the internal `window.__cv` object.
- `?debug&stress` adds 20 cats at the start of the night. `&keep` holds full picture quality however slow the frames are.

## Test hooks

`window.__slice` is always available and calls the same functions as the buttons. Actions return `false` (`toggleSquad()`: `null`) when they do not apply in the current phase.

| Hook | What it does |
|---|---|
| `state()` | `{phase, paused, night, wheels, greatWheelSafe, catsAlive, catsCaptured, bellaWinded, courtPosition, placed, result, dawnIn, helmetsOff}` |
| `start()` | New game, first evening |
| `place(type, spotId)`, `setCourt(pos)` | Evening only. Valid ids are in `__slice.types` and `__slice.spots`; `pos` is `'A'` (Main Street) or `'B'` (cellar) |
| `ready()` | Build the chalk plan and let Daisy answer |
| `skipDaisy()` | Go straight to "Change one thing?" |
| `go()` | Start the camera drop from any evening phase |
| `triggerTwoTaps()`, `toggleSquad()` | "Now, Bella!" and the squad button |
| `winNight()`, `loseNight()` | End tonight at once, starting it first if needed |
| `continueDawn()` | Press Continue at dawn, or Retry night after a loss |
| `setTimeScale(x)` | Simulation speed, 0 to 50 |
| `errors` | Uncaught errors, failed loads and `console.error` calls since page load |

- `phase` is `title`, `plan`, `reply`, `fix`, `drop`, `night`, `dawn`, `lost` or `end`.
- `bellaWinded` runs from 0 to 1; at 1 she is curled up.
- `placed` holds `{spot, type, age, spent}`; `age` is 0 Fresh, 1 Ripe, 2 Vintage.
- `result` is `null`, `'won'` or `'lost'`. `dawnIn` is seconds until sunrise, or `null` outside the night.
- Waves use a fixed seed, so each night is the same every time.

## Swapping in Game Art's models

`src/characters.js` has one factory per character and an `ASSET_MANIFEST` of GLB names, all `null` for now. The TODO in `createCharacter()` marks where loaded parts go; the notes at the top of the file list the part names and attributes a model needs. Cats need their helmet as a separate `hat` part, because it comes off. Nothing is fetched.

## Test

    node --test tests/*.mjs

Run the longer paired-seed balance check with `node tools/check-balance.mjs`. To check a single case, use e.g. `node tools/check-balance.mjs kid wall`. The players are `kid`, `idle` and `good`. The responses are `untouched`, `net` and `wall`. Each run carries its own Night One results through dawn, then starts Night Two with the next seed. The shipped pair is reported separately.

## Credits

Open-source libraries and their licenses are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
