# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/jimingkuang-glitch/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/jimingkuang-glitch/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Launch Radar: a self-contained `main.ts` (Node 22, standard library only) that reads the sealed DefiLlama snapshot (`/input/snapshot.json`), scores every genuine pre-token protocol with a peer-anchored implied-value model (`lib/model.ts`), and writes a ranked board of launch candidates — each row with an implied value and a concrete farm plan — to `/output/board.json`. It also writes the dashboard's data file, copies the fully offline `dashboard/` and `screenshots/` into the output, and builds `dossier.json` with the vendored make.fun library, exactly as the scorer does.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <dir with snapshot.json>
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=0sx12g61&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
