[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/ZerobyYU/btc-race-24h/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/ZerobyYU/btc-race-24h/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

# cbBTC day-long race bot

A long-only bot for the make.fun
[BTC 24h race](https://make.fun/bounty/btc-race-24h-20261201-1800)
on one-minute cbBTC bars ($100 across 50 places).

## Why it trades this way

A typical one-minute bar moves only a few basis points, while a
full-size round trip costs about 26 bps once the 4 bps fee, the 2 bps
slippage and the pool impact are all counted. Any bot that flips in and
out on one-minute signals pays its costs on nearly every round trip, so
this one trades as rarely as the rules allow: it rides the window's
drift with one large holding and only takes the small trades the
guardrail asks for.

## The two parts

**Core — 85% of the cash, bought once and held.** On the first tradable
bar the bot spends 85% of its $1,000 on cbBTC and holds it to the end of
the window. One big round trip captures the drift for roughly 13 bps of
costs. There is no stop-loss on the core: on a 24-hour window the price
routinely pulls back about 1% from a peak, so stops fire on noise and
miss the recovery.

**Scalps — $120 lots, paced.** The race asks for at least one trade and
a drawdown under 25%, so the bot keeps a small scalp book running at a
pace of 2 scalp trades per 1,440 bars. It buys a $120 lot only while it
is behind that pace and the 3-bar return is flat or rising, and it sells
the lot when the 3-bar return falls below −6 bps, when the 3-bar return
runs up to +12 bps, or after the lot has been held 5 bars. The lot is
$120 rather than the $100 minimum because a sell has to be worth at
least $100 at the latest close: a $100 lot that slipped slightly
underwater could not be sold at all. Orders cap their slippage at 500
bps. The bot is fully deterministic — every decision is a fixed function
of the bars seen so far, with no clock and no randomness.

Settings, all in `main.ts`: core share 85%, lot $120, pace 2 trades per
1,440 bars, enter on a 3-bar return of 0 bps or better, exit below −6 bps
or above +12 bps on the 3-bar return, 5-bar hold cap, 500 bps slippage cap.

## Dev window (kit's own grader, 1,440 bars)

Net PnL **+$21.62** (the gate needs more than $0), from 3 trades: the
core buy plus one scalp round trip. Maximum drawdown 1.66% (the bar is
25%), fees $0.78, and at doubled fees the net PnL is still +$20.82. Zero
rejected orders, and the grader's two runs produce identical action logs.

The dev window only decides who races, so this number is a gate check
rather than a forecast: on an unseen 24 hours the bot comes out near
0.85 times the window's drift, minus about $0.80 of trading costs.

## Files

- `main.ts` — the bot (Node 22, TypeScript with erasable syntax only).
- `vendor/makefun-bars.ts` — a byte-identical copy of the kit's SDK shim
  (`sdk/makefun-bars.ts`); it owns the wire protocol.
- `README.md` — this file.
- `LICENSE` — MIT.

## Check it locally

```sh
# from the kit directory:
node cli/makefun.mjs grade-local --kit . --bot <path-to-this-dir> --driver process
```
