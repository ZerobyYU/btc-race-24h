[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/ZerobyYU/btc-race-24h/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/ZerobyYU/btc-race-24h/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

# cbBTC 24-hour race bot

A long-only bot for the make.fun
[BTC 24h race](https://make.fun/bounty/btc-race-24h-20261201-1800)
on one-minute cbBTC bars ($100 across 50 places).

## How it trades

One-minute bars move only a few basis points, while a full round trip costs
about 26 bps once fees, slippage and pool impact are counted, so the bot
does not scalp. It makes a single drift bet in two parts:

- The first tradable bar buys 85% of the $1,000 starting cash.
- The leftover cash is spent on a second buy, but only after a close lands
  at least 0.5% above that first close. If the second buy is rejected, it
  is retried on the next bar that still qualifies; it can only fill once.
- The holding is marked against its best equity on every batch. A 12%
  drawdown from that peak sells everything and ends buying for the rest of
  the window. The sell is re-queued on every following batch, so it still
  fills after a gap in the feed.
- The exit normally allows 500 bps of slippage. It allows more only when
  the sale would still leave at least 75% of peak equity in cash after
  fees; a gap before the fill can still push the realised loss past that.

Buys respect the SDK's weight room, the minimum notional from the hello
message, and a 500 bps slippage limit. Every decision is a fixed function
of the bars seen so far — no clock, no randomness, no environment reads —
so two runs of the same window produce identical replies.

## Dev window

The bundled 24-hour window (1,440 bars) is the eligibility gate; the race
window is a separate, unseen day. Local grading with the kit's process
driver gave:

| Version | Net PnL (USDC) | Max drawdown | Fills |
| --- | ---: | ---: | ---: |
| Two-buy version (this bot) | +24.79 | 1.94% | 2 |
| Earlier single-style bot | +21.62 | 1.66% | 3 |

With the fee doubled from 4 to 8 bps, the two-buy version still makes
about +$23.97. In the bundled window the 12% exit never triggers — the
bot simply rides the day's drift.

The honest limit: on an unseen 24-hour window this bot makes roughly
0.85 times the window's drift, minus fees, plus whatever the second leg
adds when the open confirms. A flat or falling day costs it money; the
exit only caps the damage.

## Grade it

```sh
node cli/makefun.mjs grade-local --kit . --bot <path-to-this-dir> --driver process
```

## What it will not do

It never shorts, never trades a second symbol, and never places more than
one order per bar. If the close never rises 0.5% above the first close,
the reserve cash simply sits out the window and the bot finishes on the
core position alone.
