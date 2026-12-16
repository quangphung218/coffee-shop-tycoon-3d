import type { MessageKey } from '../../i18n/vi';
import type { InsightMetric, MetricId, Suggestion, SuggestionKind } from '../../sim/types';
import { currentLocale, t } from '../core/i18n';
import { localMessage } from '../core/names';

/**
 * Report texts the sim saved with the game (#134): a message key, plus the
 * Vietnamese text that saves from before #134 hold alone. Vietnamese shows that
 * stored text when the key cannot be read; another locale shows a line built
 * from the tip's kind or the metric's id instead, so a player who changed the
 * language never reads Vietnamese in the report (UX-605).
 */

/** What a tip says without its names and counts. */
const TIP_BY_KIND: Readonly<Record<SuggestionKind, MessageKey>> = {
  restock: 'report.tip.saved.restock',
  hire_barista: 'report.tip.saved.hireBarista',
  hire_server: 'report.tip.saved.hireServer',
  hire_cleaner: 'report.tip.saved.hireCleaner',
  marketing: 'report.tip.marketing',
  upgrade: 'report.tip.saved.upgrade',
};

/** What a metric's advice says without its names; null for a metric that never has advice. */
const ADVICE_BY_METRIC: Readonly<Record<MetricId, MessageKey | null>> = {
  food_cost: 'report.advice.saved.foodCost',
  labor_cost: 'report.advice.labor',
  prime_cost: 'report.advice.prime',
  aov: null,
  seat_fill: 'report.advice.seats',
  avg_wait: 'report.advice.saved.wait',
  waste: 'report.advice.waste',
  peak_hour: null,
  abandon_rate: 'report.advice.abandon',
};

/** A tip's text in the current locale. */
export function suggestionText(s: Suggestion): string {
  const local = s.message && localMessage(s.message);
  if (local) return local;
  return currentLocale() === 'vi' ? s.text : t(TIP_BY_KIND[s.kind]);
}

/** A metric's advice in the current locale. */
export function adviceText(m: InsightMetric): string {
  const local = m.adviceMessage && localMessage(m.adviceMessage);
  if (local) return local;
  const key = ADVICE_BY_METRIC[m.id];
  return currentLocale() === 'vi' || !key || m.advice === '' ? m.advice : t(key);
}
