# Clockwork Theatre

A miniature theatre, built by hand, that puts on a show with a marble machine.
Write a cue such as "Ring the bell twice, then raise the paper moon. Use one
marble." The theatre builds a machine from the parts in its drawer, rehearses
it under work light, and puts on the show once the mechanism works.

Everything is generated in the browser: the stage, the parts, the textures and
the sound. There are no image or audio files.

![The theatre between shows](docs/opening.png)

![The show](docs/show.png)

## Run it

```bash
npm install
cp .env.example .env      # add your OpenAI key for live cues
npm run build
npm start                 # http://localhost:5173
```

For development, `npm run dev` runs the API on port 5174 and Vite on 5173.

Without an API key the labelled sample still plays from the opening screen
through both bell strikes to the rising moon.

## How it works

- **Simulation.** A deterministic fixed-step physics run (240 steps a second)
  on one flat mechanical plane: the marble, the hinged parts, the bell, the
  ratchet on the linkage and the moon all come from the same state. The same
  layout always gives the same outcome, in rehearsal and in performance.
- **Parts.** Ramps, stops, levers, strikers and a pulley linkage live in the
  drawer. A striker is a see-saw with a mallet: the marble lands on its long
  arm, the arm tips, and the mallet rings the bell. The pulley linkage is a
  catch cup in a well in the floor; the marble's weight in the cup pulls the
  thread over the pulley and the moon rises.
- **Measuring.** A bell strike is an actual impact of at least 1.05 units per
  second, and impacts less than 0.22 s apart count once, so a single bounce
  never rings twice. The rehearsal reports what it measured in plain language.
- **Live cues.** The browser posts the cue, the drawer and the placement rules
  to this project's own server, which holds the API key and asks the model for
  a structured layout. The layout is validated before it is simulated. If the
  rehearsal falls short, the measurements go back to the model, up to four
  attempts. If the request fails or the attempts run out, the last machine
  that worked stays on the stage.

## Environment

| Variable | Purpose | Default |
| --- | --- | --- |
| `OPENAI_API_KEY` | Enables live cues. Read by the server only. | unset |
| `OPENAI_MODEL` | The model that writes layouts. | `gpt-5.4-mini` |
| `OPENAI_REASONING_EFFORT` | How hard it thinks. | `low` |
| `PORT` | Port for `npm start`. | `5173` |
| `OPENAI_TIMEOUT_MS` | How long to wait for the model. | `45000` |

## Tests

```bash
npm test                  # the simulation, the sample and its determinism
node tests/e2e.mjs        # the sample in a real browser, desktop and mobile
node tests/e2e-live.mjs   # a live cue, taking a part out, and no API key
node tests/e2e-fail.mjs   # a cue the drawer cannot satisfy, to the last attempt
```

The browser tests need `npm run build` first and a Chrome install.

`node tests/live-loop.mjs "cue"` rehearses a cue against a running server
without a browser, and `node tests/watch-live.mjs "cue"` prints the strip while
a cue is built.

## Layout of the code

```
src/sim/      the physics, the parts, the placement rules, the measurements
src/scene/    the theatre, the part meshes, the textures, the camera and lights
src/audio/    the synthesised sound
src/ui/       the controls around the stage
server/       the static host, the model proxy and the stage brief for the model
reference/    the reference photograph the stage is built from
```
