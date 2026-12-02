# BTC 24h race bot — trend-confirmed rider

[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/tqphuong/btc-race-24h-20261201-1800/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/tqphuong/btc-race-24h-20261201-1800/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

A bot for the make.fun **24-hour BTC race on 1-minute bars**
(`btc-race-24h-20261201-1800`). It trades Coinbase Wrapped BTC (cbBTC)
against USDC, long only, starting from $1,000 of paper money. `main.ts`
speaks `agent-fun/bars-replay/v1` (NDJSON stdin/stdout) via the kit's SDK
shim in `vendor/makefun-bars.ts`.

## Strategy

cbBTC on this pool spends most of a day doing nothing, then walks in one
direction for hours. The bot waits for a trend two averages agree on,
rides it, and leaves when the walk breaks:

- **Entry.** The 25-bar EMA sits above the 120-bar EMA and the close rides
  above the fast EMA. The buy commits 85% of cash, trimmed further when
  the pool's latest depth is shallow enough that the order's own price
  impact would cost more than ~12 bps.
- **Exit.** A 300 bps disaster stop under the best close since entry is
  always armed. Once the hold is an hour old, a 150 bps trailing stop or
  the fast EMA dropping back under the slow one also closes it.
- **Cooldown.** After any exit the bot stays flat for 30 bars, so a choppy
  patch cannot shake it in and out and bleed the ~26 bps round-trip cost.

Everything is deterministic: every decision is a pure function of the bars
seen. No clock, no randomness, no environment, no files outside the repo.

## Local grade (dev window)

```sh
node <kit>/cli/makefun.mjs grade-local --kit <kit> --bot . --driver process
```

Dev window: net PnL **+$19.83** on $1,000 paper (8 trades, max drawdown
1.37%), double-run reproduced byte for byte.

---
Built for the make.fun bounty — https://make.fun/r/3ccwy03x
