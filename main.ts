// A one-day cbBTC race bot: buy the drift, confirm the second leg, cut on a deep fall.
//
// A one-minute bar barely moves, while a round trip costs roughly 26 bps
// once fees, slippage and pool impact are counted, so flipping in and out
// on short signals loses money. This bot makes one big drift bet instead:
// most of the cash goes in on the first tradable bar, the rest follows
// only after the open confirms the move, and the whole book is sold if it
// ever falls far enough below its best mark.
import { runBars } from "./vendor/makefun-bars.ts";
import type { BarsState, Batch, OrderInput } from "./vendor/makefun-bars.ts";

const ASSET = "CBBTC";

// Share of the cash the opening buy takes, in basis points.
const OPEN_SHARE_BPS = 8500n;
// The second buy needs the close this far above the first tradable close.
const CONFIRM_BPS = 50n;
// A fall this far below the best equity seen so far ends the trade.
const CUT_BPS = 1200n;
// The race guardrail, as a share of best equity: the exit must not leave
// the book below this after fees.
const FLOOR_BPS = 7500n;
// Ordinary slippage allowance on every order.
const SLIP_BPS = 500;
const FULL_BPS = 10000n;
// Bars in the scored window.
const WINDOW_BARS = 1439;

const book = {
  // Close of the first tradable bar; the confirm trigger is measured off it.
  firstClose: null as bigint | null,
  // Best equity seen so far this run.
  peak: 0n,
  // True once the reserve buy has filled, or once the exit has triggered.
  reserveDone: false,
  cutting: false,
  // Client id of the reserve buy while it is still awaiting its fill.
  reserveId: null as string | null,
};

// Integer division rounded up.
function roundUp(n: bigint, d: bigint): bigint {
  return (n + d - 1n) / d;
}

// True when `now` sits at least `bps` basis points above `base`.
function roseAtLeast(now: bigint, base: bigint, bps: bigint): boolean {
  return (now - base) * FULL_BPS >= bps * base;
}

// How far the exit sell may slip: the ordinary allowance, widened only
// while the sale can still leave the book at or above its 75% floor after
// fees. If the cash on hand already clears the floor, any slip is fine.
function exitAllowance(state: BarsState, qty: bigint): number {
  const floor = roundUp(book.peak * FLOOR_BPS, FULL_BPS);
  if (state.cash >= floor) return Number(FULL_BPS);
  const worth = state.value(ASSET, qty);
  const netBps = FULL_BPS - BigInt(state.hello.fees.fee_bps);
  if (worth === 0n || netBps === 0n) return SLIP_BPS;
  const needed = roundUp((floor - state.cash) * FULL_BPS, netBps);
  if (needed >= worth) return SLIP_BPS;
  const giveUp = (worth - needed) * FULL_BPS / worth;
  return Math.max(SLIP_BPS, Number(giveUp));
}

// Nothing here reads the clock, the environment, or any randomness: every
// decision is a fixed function of the bars seen so far, so two runs of the
// same window answer byte for byte the same.
await runBars({
  onBatch(state: BarsState, batch: Batch): OrderInput[] {
    if (state.warmingUp || batch.seq >= state.warmupBars + WINDOW_BARS) return [];

    // Settle the reserve buy: a fill (or a rejection) ends the wait, and a
    // rejection leaves the reserve open to try again on the next bar.
    if (book.reserveId !== null) {
      for (const fill of batch.fills) {
        if (fill.client_id === book.reserveId) {
          book.reserveDone = fill.status === "filled";
          book.reserveId = null;
        }
      }
    }

    if (state.equity > book.peak) book.peak = state.equity;
    if (state.equity * FULL_BPS <= book.peak * (FULL_BPS - CUT_BPS)) book.cutting = true;

    const held = state.positions.get(ASSET)?.qty ?? 0n;
    if (book.cutting) {
      // Keep the exit queued through gaps: the engine holds its last close
      // over a missing bar, so the next open can still fill it.
      return held > 0n
        ? [{ symbol: ASSET, side: "sell", qty: held, max_slippage_bps: exitAllowance(state, held) }]
        : [];
    }

    const bar = batch.bars.find((b) => b.symbol === ASSET);
    if (!bar) return [];
    if (book.firstClose === null) book.firstClose = BigInt(bar.c);
    const first = book.firstClose;
    const close = BigInt(bar.c);

    const opening = held === 0n;
    if (!opening && (book.reserveDone || book.reserveId !== null ||
        !roseAtLeast(close, first, CONFIRM_BPS))) return [];

    const target = opening ? state.cash * OPEN_SHARE_BPS / FULL_BPS : state.cash;
    const room = state.weightRoom(ASSET);
    const spend = target < room ? target : room;
    if (spend < BigInt(state.hello.fees.min_notional_quote_units)) return [];
    const id = state.clientId();
    if (!opening) book.reserveId = id;
    return [{ symbol: ASSET, side: "buy", notional_quote_units: spend,
      max_slippage_bps: SLIP_BPS, client_id: id }];
  },
});
