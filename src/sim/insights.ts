import {
  ABANDON_PCT,
  AVG_WAIT_MINUTES,
  FOOD_COST_PCT,
  ITEM_MARGIN_PCT,
  LABOR_PCT,
  PRIME_COST_PCT,
  SEAT_FILL_PCT,
  SERVICE_MINUTES,
  WASTE_PCT_OF_COGS,
  lowerStatus,
  upperStatus,
} from './data/benchmarks';
import { DIFFICULTIES } from './data/difficulty';
import { staffOnFloor } from './dayEvents';
import { getMenuItem } from './data/menu';
import { namedText } from './messageNames';
import { msg, type Message } from './notify';
import { servingCost } from './inventory';
import type { DayStats, GameState, InsightMetric, InsightPanel, InsightStatus, Insights, ItemMargin, ItemProfit, MenuItemId } from './types';

/** `part / whole` as a 0..100 percentage, or null when there is no base to divide by. */
function pct(part: number, whole: number): number | null {
  return whole > 0 ? (part / whole) * 100 : null;
}

/** Ingredient cost of one serving in đồng at today's prices (ice-maker discount and difficulty price multiplier). */
export function itemCost(state: GameState, id: Parameters<typeof getMenuItem>[0]): number {
  return Math.round(servingCost(state, id) * DIFFICULTIES[state.difficulty].priceMult);
}

/** Advice and panel only matter when the status calls for action; otherwise the hint is blank. */
function hint(status: InsightStatus | null, advice: Message, panel?: InsightPanel): { advice: string; adviceMessage?: Message; panel?: InsightPanel } {
  return status === 'watch' || status === 'bad' ? { advice: namedText(advice), adviceMessage: advice, panel } : { advice: '' };
}

/** Minutes a customer waits for a barista, on average over the day's arrivals, that call for a second one: a quarter of the usual 40-minute patience. */
export const BARISTA_WAIT_MINUTES = 10;

/**
 * Minutes each customer waited for the shop's only barista on the day of
 * `stats`, when that barista is what holds the shop up (BARISTA_WAIT_MINUTES
 * or more); null otherwise. Null too without a server, who then helps more
 * than a second barista (docs/reports/steady-30.md), and on a day a barista
 * stood at the festival stall (#133): tomorrow they are back.
 */
export function baristaBottleneck(state: GameState, stats: DayStats): number | null {
  const roles = state.staff.map((s) => s.role);
  if (roles.filter((r) => r === 'barista').length !== 1 || !roles.includes('server')) return null;
  if (!staffOnFloor(state).some((s) => s.role === 'barista')) return null;
  if (stats.baristaWaitMinutes === undefined || stats.customersArrived <= 0) return null;
  const wait = stats.baristaWaitMinutes / stats.customersArrived;
  return wait >= BARISTA_WAIT_MINUTES ? wait : null;
}

/**
 * Management insights for a day's stats: cost ratios, margins, service and
 * occupancy figures, each scored against the F&B benchmarks with an action
 * hint. Pure and defensive — any figure it cannot compute (no revenue, no
 * customers, a save without the extra day stats) comes back as null rather
 * than NaN or Infinity.
 */
export function buildInsights(state: GameState, stats: DayStats): Insights {
  const revenue = stats.revenue;
  const cogs = stats.ingredientCost;
  const wages = stats.wages;
  const priceMult = DIFFICULTIES[state.difficulty].priceMult;

  const itemMargins: ItemMargin[] = state.menu
    .filter((m) => m.enabled)
    .map((m) => {
      const grossProfit = m.price - itemCost(state, m.id);
      const marginPct = m.price > 0 ? (grossProfit / m.price) * 100 : 0;
      return { id: m.id, grossProfit, marginPct, status: upperStatus(marginPct, ITEM_MARGIN_PCT) };
    });
  const worstMargin = itemMargins.reduce<ItemMargin | null>((w, m) => (w === null || m.marginPct < w.marginPct ? m : w), null);

  // Profit per item actually sold today, including any item since switched off.
  // Revenue is what the till took for the item (soldRevenue: its price that day, the price policy and upgrades);
  // a day without the tally (older saves) falls back to today's menu price.
  const priceOf = (id: MenuItemId): number => state.menu.find((m) => m.id === id)?.price ?? getMenuItem(id).price;
  const itemProfits: ItemProfit[] = (Object.entries(stats.sold) as [MenuItemId, number][])
    .filter(([, qty]) => qty > 0)
    .map(([id, qty]) => {
      const taken = stats.soldRevenue?.[id];
      const revenue = taken !== undefined && taken > 0 ? taken : priceOf(id) * qty;
      const price = Math.round(revenue / qty);
      const cost = itemCost(state, id);
      const grossProfit = revenue - cost * qty;
      const marginPct = revenue > 0 ? (grossProfit / revenue) * 100 : 0;
      return { id, qty, price, cost, marginPct, revenue, grossProfit, status: upperStatus(marginPct, ITEM_MARGIN_PCT) };
    })
    .sort((a, b) => b.grossProfit - a.grossProfit || a.id.localeCompare(b.id));

  const metrics: InsightMetric[] = [];

  const foodCost = pct(cogs, revenue);
  const foodCostStatus = foodCost === null ? null : lowerStatus(foodCost, FOOD_COST_PCT);
  const foodCostHint =
    worstMargin && worstMargin.status !== 'good'
      ? hint(foodCostStatus, msg('report.advice.foodCostItem', { item: worstMargin.id, margin: Math.round(worstMargin.marginPct) }), 'menu')
      : hint(foodCostStatus, msg('report.advice.foodCostIce'), 'upgrades');
  metrics.push({ id: 'food_cost', value: foodCost, status: foodCostStatus, ...foodCostHint });

  const laborPct = pct(wages, revenue);
  const laborStatus = laborPct === null ? null : lowerStatus(laborPct, LABOR_PCT);
  metrics.push({
    id: 'labor_cost',
    value: laborPct,
    status: laborStatus,
    ...hint(laborStatus, msg('report.advice.labor'), 'staff'),
  });

  const primeCost = pct(cogs + wages, revenue);
  const primeStatus = primeCost === null ? null : lowerStatus(primeCost, PRIME_COST_PCT);
  metrics.push({
    id: 'prime_cost',
    value: primeCost,
    status: primeStatus,
    ...hint(primeStatus, msg('report.advice.prime')),
  });

  const aov = stats.customersServed > 0 ? Math.round(revenue / stats.customersServed) : null;
  metrics.push({ id: 'aov', value: aov, status: null, advice: '' });

  const seats = state.tables.reduce((s, t) => s + t.seats, 0);
  const seatFill =
    stats.seatMinutesUsed !== undefined && seats > 0 ? (stats.seatMinutesUsed / (seats * SERVICE_MINUTES)) * 100 : null;
  const seatStatus = seatFill === null ? null : lowerStatus(seatFill, SEAT_FILL_PCT);
  metrics.push({
    id: 'seat_fill',
    value: seatFill,
    status: seatStatus,
    ...hint(seatStatus, msg('report.advice.seats'), 'upgrades'),
  });

  const avgWait =
    stats.waitMinutesSum !== undefined && stats.waitCount !== undefined && stats.waitCount > 0
      ? stats.waitMinutesSum / stats.waitCount
      : null;
  const waitStatus = avgWait === null ? null : lowerStatus(avgWait, AVG_WAIT_MINUTES);
  const hasBarista = state.staff.some((s) => s.role === 'barista');
  // One barista who holds the shop up needs a second one, as the day's tip says (report.ts), not another server.
  const waitAdvice = !hasBarista
    ? msg('report.advice.waitBarista')
    : baristaBottleneck(state, stats) !== null
      ? msg('report.advice.waitSecondBarista')
      : msg('report.advice.waitServer');
  metrics.push({ id: 'avg_wait', value: avgWait, status: waitStatus, ...hint(waitStatus, waitAdvice, 'staff') });

  const wasteDong = stats.wasteCost !== undefined ? Math.round(stats.wasteCost * priceMult) : null;
  const wastePct =
    stats.wasteCost !== undefined && stats.ingredientsUsed !== undefined && stats.ingredientsUsed > 0
      ? (stats.wasteCost / stats.ingredientsUsed) * 100
      : null;
  const wasteStatus = wastePct === null ? null : lowerStatus(wastePct, WASTE_PCT_OF_COGS);
  metrics.push({
    id: 'waste',
    value: wasteDong,
    status: wasteStatus,
    ...hint(wasteStatus, msg('report.advice.waste'), 'staff'),
  });

  let peakHour: number | null = null;
  if (stats.arrivalsByHour) {
    let best = 0;
    for (let h = 0; h < stats.arrivalsByHour.length; h++) {
      if (stats.arrivalsByHour[h]! > best) {
        best = stats.arrivalsByHour[h]!;
        peakHour = h;
      }
    }
  }
  metrics.push({ id: 'peak_hour', value: peakHour, status: null, advice: '' });

  const abandon = pct(stats.customersLost, stats.customersArrived);
  const abandonStatus = abandon === null ? null : lowerStatus(abandon, ABANDON_PCT);
  metrics.push({
    id: 'abandon_rate',
    value: abandon,
    status: abandonStatus,
    ...hint(abandonStatus, msg('report.advice.abandon'), 'staff'),
  });

  return { metrics, grossProfit: revenue > 0 ? revenue - cogs : null, itemMargins, itemProfits, arrivalsByHour: stats.arrivalsByHour };
}
