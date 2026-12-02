// Trend-confirmed rider for the make.fun 24h BTC race (btc-race-24h-20261201-1800).
//
// One idea, held loosely: cbBTC on this pool spends most of a day doing
// nothing, then walks in one direction for hours. The bot waits for a trend
// that two averages agree on, rides it with most of its cash, and leaves
// when the walk breaks — either the price falls far enough from its peak
// close, or the fast average gives the trend back. After any exit it sits
// out a cooldown so a choppy patch cannot shake it in and out.
//
// Everything below is a pure function of the bars received: no clock, no
// randomness, no environment, no files. Two runs on the same bars send the
// same orders.

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch, OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';

// Trend yardsticks, in bars (1 bar = 1 minute).
const EMA_FAST = 25;
const EMA_SLOW = 120;
// Share of cash a buy commits. Less than everything, so the order's own
// price impact stays a small part of the move it is trying to catch.
const SIZE_SHARE = 0.85;
// A buy also stays under the size whose own price impact on the pool's
// latest close depth would cost more than this: on a shallower day the
// bot trades smaller rather than paying the pool to move against it.
const IMPACT_CAP_BPS = 12;
// Exits, in basis points below the best close since the position opened.
const TRAIL_BPS = 150; // ordinary trailing stop once the hold is seasoned
const HARD_BPS = 300; // disaster stop, live from the first bar of the hold
const MIN_HOLD_BARS = 60; // trailing/cross exits wait this long; the hard stop does not
const COOLDOWN_BARS = 30; // bars to stay flat after an exit before re-entering
// Orders are decided on a close and fill at the next open; allow that gap.
const MAX_SLIPPAGE_BPS = 200;

let emaFast: number | null = null;
let emaSlow: number | null = null;
let barsSeen = 0; // batches that carried a CBBTC bar
let peakClose = 0; // best close since the current position opened (raw price units)
let heldBars = 0; // batches the current position has been open
let cooldownUntil = -1; // barsSeen at which re-entry is allowed again

function onBatch(state: BarsState, batch: Batch): OrderInput[] {
  const bar = batch.bars.find((b) => b.symbol === SYMBOL);
  if (bar === undefined) return []; // no CBBTC bar this minute: nothing to decide on
  const close = Number(bar.c);
  barsSeen += 1;

  const kFast = 2 / (EMA_FAST + 1);
  const kSlow = 2 / (EMA_SLOW + 1);
  emaFast = emaFast === null ? close : close * kFast + emaFast * (1 - kFast);
  emaSlow = emaSlow === null ? close : close * kSlow + emaSlow * (1 - kSlow);

  const held = state.positions.get(SYMBOL);
  const holding = held !== undefined && held.qty > 0n;

  if (holding) {
    heldBars += 1;
    if (close > peakClose) peakClose = close;
  } else {
    heldBars = 0;
    peakClose = 0;
  }

  if (state.warmingUp) return [];
  if (barsSeen <= EMA_SLOW) return []; // let both averages season first

  if (!holding) {
    // Entry: the averages agree on an uptrend and price rides the fast one.
    if (barsSeen < cooldownUntil) return [];
    if (emaFast > emaSlow && close > emaFast) {
      let notional = (state.cash * BigInt(Math.round(SIZE_SHARE * 10000))) / 10000n;
      const depth = state.depthAt(SYMBOL);
      if (depth !== null && depth.length > 0 && depth[0] > 0n) {
        // impact of a trade worth `a` on depth `d` runs near a / d, so the
        // spend that pays IMPACT_CAP_BPS of impact is d * cap / 10000.
        const cap = (depth[0] * BigInt(IMPACT_CAP_BPS)) / 10000n;
        if (notional > cap) notional = cap;
      }
      if (notional < 1_000_000n) return []; // under the 1 USDC minimum spend
      return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: notional, max_slippage_bps: MAX_SLIPPAGE_BPS }];
    }
    return [];
  }

  // Exit: the disaster stop is always armed; the trailing stop and the
  // trend-give-back only once the hold has had an hour to breathe.
  const disaster = peakClose > 0 && close * 10000 < peakClose * (10000 - HARD_BPS);
  let leave = disaster;
  if (!leave && heldBars >= MIN_HOLD_BARS) {
    const trailed = peakClose > 0 && close * 10000 < peakClose * (10000 - TRAIL_BPS);
    const gaveBack = emaFast < emaSlow;
    leave = trailed || gaveBack;
  }
  if (leave) {
    cooldownUntil = barsSeen + COOLDOWN_BARS;
    return [{ side: 'sell', symbol: SYMBOL, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
  }
  return [];
}

await runBars({ onBatch });
