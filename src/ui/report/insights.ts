import { ABANDON_PCT, AVG_WAIT_MINUTES, FOOD_COST_PCT, LABOR_PCT, PRIME_COST_PCT, SEAT_FILL_PCT, WASTE_PCT_OF_COGS } from '../../sim/data/benchmarks';
import type { DailyReport, InsightMetric, InsightPanel, Insights, InsightStatus, MetricId } from '../../sim/types';
import type { MessageKey } from '../../i18n/vi';
import { h } from '../core/dom';
import { t } from '../core/i18n';
import { money, rating } from '../core/l10n';
import { itemName, localMessage } from '../core/names';
import { MENU_ICONS } from '../core/iconMap';
import { icon, type IconId } from '../core/icons';

/** The eight KPI cards, left to right; peak_hour drives the chart instead. */
const KPI_METRICS: MetricId[] = ['food_cost', 'labor_cost', 'prime_cost', 'aov', 'seat_fill', 'avg_wait', 'waste', 'abandon_rate'];

const METRIC_ICON: Record<MetricId, IconId> = {
  food_cost: 'i-beans',
  labor_cost: 'i-people',
  prime_cost: 'i-coin',
  aov: 'i-chart',
  seat_fill: 'i-tables',
  avg_wait: 'i-clock',
  waste: 'i-delete',
  peak_hour: 'i-clock',
  abandon_rate: 'i-face-angry',
};

const METRIC_LABEL: Record<MetricId, MessageKey> = {
  food_cost: 'report.metric.food_cost',
  labor_cost: 'report.metric.labor_cost',
  prime_cost: 'report.metric.prime_cost',
  aov: 'report.metric.aov',
  seat_fill: 'report.metric.seat_fill',
  avg_wait: 'report.metric.avg_wait',
  waste: 'report.metric.waste',
  peak_hour: 'report.metric.peak_hour',
  abandon_rate: 'report.metric.abandon_rate',
};

/** The usual industry term, kept in the label's title for players who know it. */
const METRIC_TERM: Partial<Record<MetricId, string>> = { food_cost: 'Food cost', prime_cost: 'Prime cost' };

/** "Ngưỡng tốt" line under each KPI; AOV is reference only, so it names its formula. */
const METRIC_TARGET: Partial<Record<MetricId, () => string>> = {
  food_cost: () => t('report.target.atMost', { n: FOOD_COST_PCT.good }),
  labor_cost: () => t('report.target.atMost', { n: LABOR_PCT.good }),
  prime_cost: () => t('report.target.atMost', { n: PRIME_COST_PCT.good }),
  aov: () => t('report.target.aov'),
  seat_fill: () => t('report.target.atMost', { n: SEAT_FILL_PCT.good }),
  avg_wait: () => t('report.target.wait', { n: AVG_WAIT_MINUTES.good }),
  waste: () => t('report.target.waste', { n: WASTE_PCT_OF_COGS.good }),
  abandon_rate: () => t('report.target.atMost', { n: ABANDON_PCT.good }),
};

/** Shape + word, not colour alone, for each benchmark status. */
const STATUS_INFO: Record<InsightStatus, { icon: IconId; text: MessageKey; cls: string }> = {
  good: { icon: 'i-ok', text: 'report.status.good', cls: 'badge-ok' },
  watch: { icon: 'i-warning', text: 'report.status.watch', cls: 'badge-warn' },
  bad: { icon: 'i-error', text: 'report.status.bad', cls: 'badge-danger' },
};

const PANEL_LABEL: Record<InsightPanel, MessageKey> = {
  menu: 'report.panel.menu',
  staff: 'report.panel.staff',
  upgrades: 'report.panel.upgrades',
  inventory: 'report.panel.inventory',
  marketing: 'report.panel.marketing',
};
const PANEL_ICON: Record<InsightPanel, IconId> = { menu: 'i-menu', staff: 'i-people', upgrades: 'i-upgrades', inventory: 'i-inventory', marketing: 'i-marketing' };

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function section(iconId: IconId, title: string, ...children: (HTMLElement | null)[]): HTMLElement {
  return h('section', { class: 'rpt-section' }, h('h4', { class: 'rpt-h4' }, icon(iconId), title), ...children);
}

function muted(text: string): HTMLElement {
  return h('p', { class: 'rpt-muted', text });
}

/** KPI value in its own unit; "—" when the save could not supply the figure. */
function metricValue(m: InsightMetric): string {
  if (m.value === null) return '—';
  switch (m.id) {
    case 'aov':
    case 'waste':
      return money(m.value);
    case 'avg_wait':
      return t('report.minutes', { n: rating(m.value) });
    case 'peak_hour':
      return `${pad2(m.value)}:00`;
    default:
      return `${Math.round(m.value)}%`;
  }
}

/** Flat label (never a button): icon + word for good/watch/bad, or a neutral note. */
function statusLabel(m: InsightMetric): HTMLElement {
  if (m.value === null) return h('span', { class: 'badge badge-neutral rpt-kpi-status' }, icon('i-info', { size: 16 }), t('report.status.noData'));
  if (m.status === null) return h('span', { class: 'badge badge-neutral rpt-kpi-status' }, icon('i-info', { size: 16 }), t('report.status.info'));
  const info = STATUS_INFO[m.status];
  return h('span', { class: `badge ${info.cls} rpt-kpi-status` }, icon(info.icon, { size: 16 }), t(info.text));
}

function kpiGrid(ins: Insights): HTMLElement {
  const byId = new Map(ins.metrics.map((m) => [m.id, m]));
  return h(
    'div',
    { class: 'rpt-kpis', attrs: { 'data-block': 'kpis' } },
    ...KPI_METRICS.flatMap((id) => {
      const m = byId.get(id);
      if (!m) return [];
      const target = METRIC_TARGET[id];
      return [
        h(
          'div',
          { class: 'rpt-kpi', attrs: { 'data-metric': id } },
          h('span', { class: 'rpt-kpi-label', attrs: { title: METRIC_TERM[id] } }, icon(METRIC_ICON[id], { size: 16 }), t(METRIC_LABEL[id])),
          h('span', { class: 'rpt-kpi-value', text: metricValue(m) }),
          statusLabel(m),
          target ? h('span', { class: 'rpt-kpi-target', text: target() }) : null,
        ),
      ];
    }),
  );
}

/** Arrivals 07–20 as CSS-height bars, with the peak hour marked and a hidden table for readers. */
function hoursChart(ins: Insights): HTMLElement {
  if (!ins.arrivalsByHour) return section('i-chart', t('report.hours.title'), muted(t('report.hours.old')));
  const arr = ins.arrivalsByHour;
  const hours = Array.from({ length: 14 }, (_, i) => ({ hour: 7 + i, n: arr[7 + i] ?? 0 }));
  const max = Math.max(1, ...hours.map((x) => x.n));
  const total = hours.reduce((s, x) => s + x.n, 0);
  const peak = ins.metrics.find((m) => m.id === 'peak_hour')?.value ?? null;

  const bars = h(
    'div',
    { class: 'rpt-chart-bars', attrs: { 'aria-hidden': 'true' } },
    ...hours.map(({ hour, n }) => {
      const isPeak = n > 0 && n >= max * 0.8;
      const bar = h('span', { class: 'rpt-hour-bar' });
      bar.setAttribute('style', `height:${Math.round((n / max) * 100)}%`);
      return h(
        'div',
        { class: `rpt-hour${isPeak ? ' is-peak' : ''}`, attrs: { 'data-hour': hour } },
        h('span', { class: 'rpt-hour-track' }, bar),
        h('span', { class: 'rpt-hour-label', text: pad2(hour) }),
      );
    }),
  );
  const table = h(
    'table',
    { class: 'sr-only' },
    h('caption', { text: t('report.hours.caption') }),
    h('thead', {}, h('tr', {}, h('th', { attrs: { scope: 'col' }, text: t('report.hours.hour') }), h('th', { attrs: { scope: 'col' }, text: t('report.hours.customers') }))),
    h('tbody', {}, ...hours.map(({ hour, n }) => h('tr', {}, h('th', { attrs: { scope: 'row' }, text: `${pad2(hour)}:00` }), h('td', { text: String(n) })))),
  );
  const peakTag = total > 0 && peak !== null ? h('p', { class: 'rpt-peak' }, h('span', { class: 'badge badge-warn' }, icon('i-clock', { size: 16 }), t('report.hours.peak', { hour: `${pad2(peak)}:00` }))) : null;
  return section('i-chart', t('report.hours.title'), bars, table, peakTag);
}

/** Gross profit per item sold, highest first; average price, cost, margin, quantity and revenue. */
function marginTable(ins: Insights): HTMLElement {
  const rows = ins.itemProfits ?? [];
  if (rows.length === 0) return section('i-coin', t('report.margins.title'), muted(t('report.margins.none')));
  const head = h(
    'tr',
    {},
    h('th', { attrs: { scope: 'col' }, text: t('report.margins.item') }),
    h('th', { class: 'is-num', attrs: { scope: 'col' }, text: t('report.margins.price') }),
    h('th', { class: 'is-num', attrs: { scope: 'col' }, text: t('report.margins.cost') }),
    h('th', { class: 'is-num', attrs: { scope: 'col' }, text: t('report.margins.margin') }),
    h('th', { class: 'is-num', attrs: { scope: 'col' }, text: t('report.margins.sold') }),
    h('th', { class: 'is-num', attrs: { scope: 'col' }, text: t('report.margins.revenue') }),
    h('th', { class: 'is-num', attrs: { scope: 'col' }, text: t('report.margins.profit') }),
  );
  const body = rows.map((p) =>
    h(
      'tr',
      { attrs: { 'data-item': p.id } },
      h('th', { class: 'rpt-margin-name', attrs: { scope: 'row' } }, icon(MENU_ICONS[p.id], { size: 16 }), itemName(p.id)),
      h('td', { class: 'is-num', text: money(p.price) }),
      h('td', { class: 'is-num', text: money(p.cost) }),
      h('td', { class: 'is-num', text: `${Math.round(p.marginPct)}%` }),
      h('td', { class: 'is-num', text: String(p.qty) }),
      // Reports saved before #131 have no revenue: price × qty is what they showed the profit from.
      h('td', { class: 'is-num', attrs: { 'data-col': 'revenue' }, text: money(p.revenue ?? p.price * p.qty) }),
      h('td', { class: 'is-num', text: money(p.grossProfit) }),
    ),
  );
  const table = h('table', { class: 'rpt-margins', attrs: { 'data-block': 'margins' } }, h('thead', {}, head), h('tbody', {}, ...body));
  return section('i-coin', t('report.margins.title'), h('div', { class: 'rpt-table-wrap', attrs: { role: 'region', tabindex: '0', 'aria-label': t('report.margins.region') } }, table));
}

/** Action list from the flagged metrics; each row links to the panel that fixes it, unless onOpenPanel is null. */
function actions(ins: Insights, onOpenPanel: ((panel: InsightPanel) => void) | null): HTMLElement {
  const flagged = ins.metrics.filter((m) => m.advice !== '');
  if (flagged.length === 0) return section('i-tip', t('report.actions.title'), muted(t('report.actions.none')));
  return section(
    'i-tip',
    t('report.actions.title'),
    h(
      'ul',
      { class: 'rpt-list', attrs: { 'data-block': 'insight-tips' } },
      ...flagged.map((m) => {
        const panel = m.panel;
        return h(
          'li',
          { class: 'rpt-sugg', attrs: { 'data-metric': m.id } },
          h('span', { class: 'rpt-tip-icon' }, icon(panel ? PANEL_ICON[panel] : 'i-tip', { size: 24 })),
          h(
            'div',
            { class: 'rpt-sugg-body' },
            h('p', { class: 'rpt-sugg-text', text: adviceText(m) }),
            panel && onOpenPanel
              ? h(
                  'button',
                  { class: 'link-btn', attrs: { type: 'button', 'data-goto': panel }, on: { click: () => onOpenPanel(panel) } },
                  t('report.panel.open', { panel: t(PANEL_LABEL[panel]) }),
                  icon('i-forward', { size: 16 }),
                )
              : null,
          ),
        );
      }),
    ),
  );
}

/** A metric's advice in the current locale; advice saved before #134 keeps its Vietnamese text. */
export function adviceText(m: InsightMetric): string {
  return (m.adviceMessage && localMessage(m.adviceMessage)) ?? m.advice;
}

function emptyBox(reason: string, title: string, text: string): HTMLElement {
  return h(
    'div',
    { class: 'rpt-empty', attrs: { 'data-empty': 'insights', 'data-reason': reason } },
    icon('i-chart', { size: 48, class: 'rpt-empty-icon' }),
    h('p', { class: 'rpt-strong', text: title }),
    h('p', { class: 'rpt-muted', text }),
  );
}

/**
 * The "Chỉ số" tab: KPI cards, the hourly chart, the per-item margin table and
 * the action list. Degrades to an empty note for a quiet day or an old save
 * that carries no insights. A null onOpenPanel (the week is over) drops the links.
 */
export function renderInsights(r: DailyReport, onOpenPanel: ((panel: InsightPanel) => void) | null): HTMLElement[] {
  const ins = r.insights;
  if (!ins) return [emptyBox('old', t('report.insights.oldTitle'), t('report.insights.oldText'))];
  if (r.customersArrived === 0) return [emptyBox('quiet', t('report.insights.quietTitle'), t('report.insights.quietText'))];
  return [kpiGrid(ins), hoursChart(ins), marginTable(ins), actions(ins, onOpenPanel)];
}
