// Probe for the #133 decision events: on each decision day, play the day twice
// from the same state, once accepting and once declining, and compare the
// daily reports. Not part of `sim:long` (no band): run with `npm run probe:events`.
// It prints, per event and per bot, how often accepting earned more profit.
import { test } from 'vitest';
import { dispatch } from '../../src/sim/index';
import { isDecisionEvent } from '../../src/sim/data/week';
import { todayPlan } from '../../src/sim/week';
import type { GameState } from '../../src/sim/types';
import { playDay } from '../integration/helpers';
import { STRATEGIES, playWeeks } from './run';

const SEEDS = [1, 42, 7, 2026];

/** Node's env (the tsconfig has no Node types). */
declare const process: { env: Record<string, string | undefined>; stdout: { write(text: string): void } };
/** Through a variable: the project has no Node types. */
const FS_MODULE = 'node:fs';
const WEEKS = Number(process.env.PROBE_WEEKS ?? 40);
/** Shop kinds: 2 staff saving (a2), 2 staff steady (b_steady2), 4 staff spending (d_manage, c4_set). */
const BOTS = (process.env.PROBE_BOTS ?? 'a2,b_steady2,d_manage,c4_set').split(',') as (keyof typeof STRATEGIES)[];

interface Row {
  ev: string;
  bot: string;
  week: number;
  accepted: boolean;
  staff: number;
  dProfit: number;
  dMoney: number;
  line: number;
}

/** Pairs per decision day: pair k > 0 restarts both days from the same other RNG state, to average out the noise of one draw. */
const PAIRS = Number(process.env.PROBE_PAIRS ?? 2);

function playBoth(snap: GameState, bot: string): Row | null {
  const base = structuredClone(snap);
  dispatch(base, { type: 'next_day' });
  const plan = todayPlan(base);
  if (!plan || !isDecisionEvent(plan.event)) return null;
  dispatch(base, { type: 'apply_restock' });
  let accepted = false;
  let dProfit = 0;
  let dMoney = 0;
  let line = 0;
  for (let k = 0; k < PAIRS; k++) {
    const start = structuredClone(base);
    if (k > 0) start.rngState = (Math.imul(start.rngState ^ k, 0x9e3779b1) >>> 0) || 1;
    const a = structuredClone(start);
    const d = structuredClone(start);
    accepted = dispatch(a, { type: 'answer_event', accept: true });
    dispatch(d, { type: 'answer_event', accept: false });
    a.events = [];
    d.events = [];
    playDay(a);
    playDay(d);
    dProfit += a.lastReport!.profit - d.lastReport!.profit;
    dMoney += a.lastReport!.money - d.lastReport!.money;
    line += a.lastReport!.event?.money ?? NaN;
  }
  return { ev: plan.event, bot, staff: base.staff.length, week: Math.ceil(base.day / 7), accepted, dProfit: dProfit / PAIRS, dMoney: dMoney / PAIRS, line: line / PAIRS };
}

const fmt = (v: number) => (Number.isFinite(v) ? Math.round(v).toLocaleString('vi-VN') : '–');
const pct = (k: number, n: number) => (n ? `${k}/${n} (${Math.round((k / n) * 100)}%)` : '–');

test('probe: accept vs decline on decision days', async () => {
  const rows: Row[] = [];
  for (const bot of BOTS) {
    for (const seed of SEEDS) {
      playWeeks('normal', seed, STRATEGIES[bot], WEEKS, (state) => {
        const r = playBoth(state, bot);
        if (r) rows.push(r);
      });
    }
  }
  const lines: string[] = ['| Sự kiện | Bot | Ngày | Nhận được | Nhận lời hơn | Lợi nhuận chênh TB | Dòng báo cáo TB | Sai dấu |', '| --- | --- | --- | --- | --- | --- | --- | --- |'];
  const events = [...new Set(rows.map((r) => r.ev))].sort();
  for (const ev of events) {
    for (const bot of [...BOTS, 'tất cả']) {
      const rs = rows.filter((r) => r.ev === ev && (bot === 'tất cả' || r.bot === bot));
      const ok = rs.filter((r) => r.accepted);
      const avg = (f: (r: Row) => number) => (ok.length ? ok.reduce((s, r) => s + f(r), 0) / ok.length : NaN);
      const wrongSign = ok.filter((r) => Math.sign(r.line) !== Math.sign(r.dProfit) && Math.abs(r.dProfit) > 20_000).length;
      lines.push(
        `| ${ev} | ${bot} | ${rs.length} | ${ok.length} | ${pct(ok.filter((r) => r.dProfit > 0).length, ok.length)} | ${fmt(avg((r) => r.dProfit))} | ${fmt(avg((r) => r.line))} | ${wrongSign} |`,
      );
    }
  }
  // The same rows by staff count: a choice that depends on the shop wins more often with more hands.
  lines.push('', '| Sự kiện | Nhân viên | Ngày nhận | Nhận lời hơn | Lợi nhuận chênh TB |', '| --- | --- | --- | --- | --- |');
  for (const ev of events) {
    for (const staff of [...new Set(rows.map((r) => r.staff))].sort((a, b) => a - b)) {
      const ok = rows.filter((r) => r.ev === ev && r.staff === staff && r.accepted);
      if (ok.length === 0) continue;
      lines.push(`| ${ev} | ${staff} | ${ok.length} | ${pct(ok.filter((r) => r.dProfit > 0).length, ok.length)} | ${fmt(ok.reduce((s, r) => s + r.dProfit, 0) / ok.length)} |`);
    }
  }
  const text = ['', ...lines, ''].join('\n');
  process.stdout.write(text);
  // console output of a passing test may not show: PROBE_OUT also writes the table to a file.
  const out = process.env.PROBE_OUT;
  if (out) {
    const fs = (await import(/* @vite-ignore */ FS_MODULE)) as { writeFileSync(path: string, data: string): void };
    fs.writeFileSync(out, text);
  }
}, 3_600_000);
