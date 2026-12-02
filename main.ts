// cbBTC 24-hour race bot.
//
// One-minute bars move only a few basis points, while a full-size round
// trip costs about 26 bps once fees, slippage and pool impact are counted,
// so flipping in and out on short signals loses money. This bot therefore
// rides the window's drift with one big buy-and-hold core and trades only
// a couple of small lots, just enough to clear the race guardrail.
//
// Long only and fully deterministic: every decision is a fixed function of
// the bars seen so far. No clock, no randomness, no environment reads.

import { runBars } from "./vendor/makefun-bars.ts";
import type { BarsState, Batch, OrderInput } from "./vendor/makefun-bars.ts";

const SYMBOL = "CBBTC";

// Share of the starting cash the core buy takes, in basis points.
const CORE_SHARE_BPS = 8500n;
// One scalp lot, in micro-USDC. A sell has to be worth at least $100 at
// the latest close, so the lot sits above that floor and stays sellable
// after a small adverse move.
const LOT_SIZE = 120_000_000n;
// How many scalp trades (buys plus sells) the pace allows over the window.
const PACE_TRADES = 2;
const PACE_BARS = 1440;
// A scalp lot is only bought when the 3-bar return is flat or positive.
const ENTER_MIN_BPS = 0n;
// A scalp lot is sold when the 3-bar return falls below this, when it has
// been held this many bars, or when the 3-bar return runs up to this.
const EXIT_MIN_BPS = -6n;
const MAX_HOLD_BARS = 5;
const PROFIT_MIN_BPS = 12n;
// How far a fill may move from the latest close before it is rejected.
const SLIPPAGE_BPS = 500;

// One open scalp lot: what it holds, and the batch its buy fill arrived on.
interface OpenLot {
  qty: bigint;
  filledBar: number;
}

// True when (a - b) / b is at least `bps` basis points, worked out without
// any division so the comparison stays exact.
function atLeastBps(a: bigint, b: bigint, bps: bigint): boolean {
  return (a - b) * 10000n >= bps * b;
}

// True when (a - b) / b is below `bps` basis points, again with no division.
function belowBps(a: bigint, b: bigint, bps: bigint): boolean {
  return (a - b) * 10000n < bps * b;
}

function makeBot() {
  // Latest closes, oldest first; one entry per batch that carried a bar.
  const closes: bigint[] = [];
  let coreFilled = false;
  let coreSent = false;
  let lot: OpenLot | null = null;
  let buyWaiting = false;
  let sellWaiting = false;
  let scalpTrades = 0;
  let buyNo = 0;
  let sellNo = 0;

  // The latest close and the close three bars back, or null before four
  // closes have been seen.
  function threeBar(): [bigint, bigint] | null {
    if (closes.length < 4) return null;
    return [closes[closes.length - 1], closes[closes.length - 4]];
  }

  // Fold this batch's fills into the bookkeeping: open or close the scalp
  // lot, count the scalp trades that actually filled, and clear the flags
  // of orders the market refused so they can be tried again.
  function noteFills(batch: Batch): void {
    for (const fill of batch.fills) {
      if (fill.client_id === "core") {
        if (fill.status === "filled") coreFilled = true;
        else coreSent = false;
        continue;
      }
      if (fill.client_id.startsWith("scalp-buy-")) {
        buyWaiting = false;
        if (fill.status === "filled") {
          lot = { qty: BigInt(fill.qty), filledBar: batch.seq };
          scalpTrades += 1;
        }
        continue;
      }
      if (fill.client_id.startsWith("scalp-sell-")) {
        sellWaiting = false;
        if (fill.status === "filled") {
          lot = null;
          scalpTrades += 1;
        }
      }
    }
  }

  return {
    onBatch(state: BarsState, batch: Batch): OrderInput[] {
      if (state.warmingUp) return [];
      const close = state.close(SYMBOL);
      if (close !== null) closes.push(close);
      noteFills(batch);

      // Core: one buy of 85% of the cash, on the first tradable bar, then
      // hold it to the end. No stop-loss on the core.
      if (!coreFilled && !coreSent && close !== null) {
        coreSent = true;
        const spend = (state.cash * CORE_SHARE_BPS) / 10000n;
        return [
          {
            side: "buy",
            symbol: SYMBOL,
            notional_quote_units: spend,
            max_slippage_bps: SLIPPAGE_BPS,
            client_id: "core",
          },
        ];
      }
      if (!coreFilled) return [];

      // Scalp exit: the lot leaves on a falling 3-bar return, on the
      // 3-bar return running up to the take-profit line, or once it has
      // been held long enough. One exit order at a time; a refused exit
      // is tried again.
      if (lot !== null) {
        if (sellWaiting) return [];
        const pair = threeBar();
        const falling =
          pair !== null && belowBps(pair[0], pair[1], EXIT_MIN_BPS);
        const profitable =
          pair !== null && atLeastBps(pair[0], pair[1], PROFIT_MIN_BPS);
        const stale = state.seq - lot.filledBar >= MAX_HOLD_BARS;
        if (falling || profitable || stale) {
          sellWaiting = true;
          sellNo += 1;
          return [
            {
              side: "sell",
              symbol: SYMBOL,
              qty: lot.qty,
              max_slippage_bps: SLIPPAGE_BPS,
              client_id: `scalp-sell-${sellNo}`,
            },
          ];
        }
        return [];
      }

      // Scalp entry: only while the pace says the bot is behind, only on
      // a flat-or-rising 3-bar return, and only one lot at a time. The
      // lot is $120, or whatever cash is left when that is less.
      if (buyWaiting) return [];
      const behind = scalpTrades * PACE_BARS < PACE_TRADES * state.seq;
      const pair = threeBar();
      const rising =
        pair !== null && atLeastBps(pair[0], pair[1], ENTER_MIN_BPS);
      if (behind && rising) {
        // Never open a lot smaller than $100: a sell has to be worth at
        // least $100 at the latest close, and a smaller lot could strand
        // itself unsellable after a small adverse move.
        const size = state.cash < LOT_SIZE ? state.cash : LOT_SIZE;
        if (size >= 100_000_000n) {
          buyWaiting = true;
          buyNo += 1;
          return [
            {
              side: "buy",
              symbol: SYMBOL,
              notional_quote_units: size,
              max_slippage_bps: SLIPPAGE_BPS,
              client_id: `scalp-buy-${buyNo}`,
            },
          ];
        }
      }
      return [];
    },
  };
}

await runBars(makeBot());
