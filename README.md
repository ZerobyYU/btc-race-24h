[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/ZerobyYU/btc-race-24h/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/ZerobyYU/btc-race-24h/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

# BTC 24h race bot — scalp-and-hold

A long-only cbBTC bot for the make.fun bounty
[BTC 24h race on 1-minute bars](https://make.fun/bounty/btc-race-24h-20261201-1800)
($100, 50 paid places).

This is a rescale of the bot built for the 4-hour race
([btc-scalp-race](https://github.com/ZerobyYU/btc-scalp-race)): same
scalp-and-hold strategy, but the pace constants are re-tuned for a 1,440-bar
window and for this race's guardrail, which asks for only 1 trade (the 4-hour
race asked for 20 trades per 240 bars).

## The idea

One-minute BTC bars move only ~5 bps on average, while a full-size round
trip costs 26–38 bps (4 bps fee each way, 2 bps slippage each way, ~13 bps
of price impact each way on a $1,000 trade). So a bot that flips in and out
on 1-minute signals loses about its costs on every round trip — the house
EMA-cross baseline loses $74 on the dev window this way, while plain
buy-and-hold makes $25. But the guardrail still demands at least 1 trade
on the race window, each buy at least $100, and a maximum drawdown of 25%
or less.

This bot splits the job in two:

1. **Core (85% of the cash): buy once, on the first tradable bar, and hold
   to the end.** One full-size round trip captures the window's drift for
   about 13 bps of costs. No stop-loss: every stop we tried (70–200 bps,
   trailing or hard) locked in noise losses and missed the recovery.
2. **Scalps ($120 lots): the guardrail trades.** A $120 round trip costs
   ~15 bps of $120, about $0.18, because price impact is ~1.6 bps at that
   size. The lot is $120 rather than the $100 minimum because a sell must
   be worth at least $100 at the latest close: a $100 lot that slipped
   slightly underwater could not be sold at all. Scalp buys are paced, not
   signalled — an unconditional momentum entry fired about twice as often
   as the pace needs, and each extra round trip loses ~$0.13 net. So the
   bot buys a $120 lot only when it has fallen behind its pace of 2 trades
   per 1440 bars (the bar is 1), preferably on a non-negative 3-bar return,
   and exits it when the 3-bar return drops below −6 bps, after 5 bars,
   or at +12 bps profit.

## Files

- `main.ts` — the bot (Node 22, TypeScript with erasable syntax only).
- `vendor/makefun-bars.ts` — a byte-identical copy of the kit's SDK shim
  (`sdk/makefun-bars.ts`); it owns the wire protocol.
- `README.md` — this file.
- `LICENSE` — MIT.

## Tuning notes

The strategy was picked by backtesting on the frozen dev window. What did
not work, and why:

- **Fast EMA crossovers (5/13, 3/9, 8/21):** −$72 to −$221 on the dev
  window. They capture roughly +10 bps gross per round trip and pay
  ~38 bps in costs. The same fate meets 3–5 bar momentum scalpers at full
  size and Donchian breakouts.
- **Slow trend filters (SMA 60/120/240, EMA 21/50):** −$15 to −$54. They
  whipsaw the core in and out; every full-size flip costs ~$3.40, and the
  filters enter late and exit early on a choppy up-drift.
- **Stop-losses (70–200 bps):** worse than no stop on every variant. A
  24-hour range routinely pulls back 1% from a peak, so stops fire on
  noise, lock the loss in, and — with no re-entry — miss the recovery.
- **The 4-hour pace on this window (24 trades / 240 bars):** +$10.03 with
  145 trades and $7.60 of fees. The extra scalp round trips are pure cost
  here, because this race's guardrail asks for 1 trade, not 20 per 240
  bars. Cutting the pace to 2 trades per 1440 bars raised the dev score
  to +$21.57 with 3 trades and $0.78 of fees.
- **A bigger core (88% instead of 85%) with the same pace:** +$22.27 on
  the dev window — but the extra +$0.70 is exactly 3% of the window's
  +2.87% drift, a pure bet on the unseen window drifting up. Not kept:
  it adds variance with no edge on a window that could drift either way.

## Run it locally

```sh
# from the kit directory:
node cli/makefun.mjs grade-local --kit . --bot <path-to-this-dir> --driver process
```

## Results (dev window, 1,440 bars, kit's own grader)

| metric | value |
| ------ | ----- |
| net PnL | **+$21.57** (gate needs > $0) |
| trades | 3 over the dev window (core buy + 1 scalp round trip; the bar is 1) |
| max drawdown | 1.66% (bar is 25%) |
| fees | $0.78 (at 2x fees the net PnL is still +$20.78) |
| rejected orders | 0 |
| determinism | the grader runs the bot twice; both action logs match |
| per 6-hour block | +$10.05 / +$12.14 / +$11.46 / −$12.08 |

The race window is a different, unseen 24 hours, so the dev number is a
gate check, not a forecast: on a 24-hour window the bot is roughly
0.85 × the window's drift, minus about $0.80 of trading costs.

## Parameters (all in `main.ts`)

| parameter | value | why |
| --------- | ----- | --- |
| core fraction | 85% | leaves $150 cash free for scalp lots |
| scalp size | $120 (or the cash on hand if less) | minimum-size round trips are the cheapest trades; sizing to cash avoids a deadlock once losing round trips have eroded the reserve under $120 |
| scalp enter | 3-bar return > +6 bps | rides the mild 1-min momentum (lag-1 autocorr ≈ +0.11) |
| scalp exit | 3-bar return < −6 bps, or 5 bars held, or +12 bps | |
| pace target | 2 trades / 1440 bars | the bar is 1; the extra 1 is buffer |
| max slippage | 500 bps | 1-minute opens rarely move 5% from the prior close |
