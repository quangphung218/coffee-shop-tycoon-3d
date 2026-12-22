import { isClaimed } from '../../sim/orders';
import type { Command, GameState, StaffTaskKind } from '../../sim/types';
import { h } from '../core/dom';
import { t } from '../core/i18n';
import { itemName as menuItemName } from '../core/names';
import { icon } from '../core/icons';
import { keyHint } from '../core/keyHint';
import { commandForCustomer, commandForHit } from '../core/serveCommands';

/**
 * #87: serving without a pointer. One control, the F key or a button that
 * shows when it gets keyboard focus, queues the next serving job in the
 * order a player works: carry a ready drink, brew a pending order, take the
 * order of the first in line, collect a table's money, clean a table. Each
 * job is the Command a click on that customer, the machine or the table
 * sends (src/ui/core/serveCommands.ts); jobs the player already queued, or a
 * staff member is on, are skipped. No sim change.
 */

/** KeyboardEvent.code of the key (Q/E and WASD belong to the camera). */
export const SERVE_NEXT_CODE = 'KeyF';
export const SERVE_NEXT_KEY_LABEL = 'F';

export interface ServeJob {
  readonly command: Command;
  /** What it does, for the button's name and the live message ("Nhận order khách đầu hàng"). */
  readonly text: string;
}

const OPEN: ReadonlySet<GameState['phase']> = new Set(['opening', 'peak', 'closing']);

/** The player task (kind, target) a serving command queues. */
function taskOf(cmd: Command): { kind: StaffTaskKind; id: number } | null {
  switch (cmd.type) {
    case 'take_order':
      return { kind: 'take_order', id: cmd.customerId };
    case 'brew':
      return { kind: 'brew', id: cmd.orderId };
    case 'deliver':
      return { kind: 'serve', id: cmd.orderId };
    case 'collect_cash':
      return { kind: 'collect', id: cmd.tableId };
    case 'clean_table':
      return { kind: 'clean', id: cmd.tableId };
    default:
      return null;
  }
}

/** Not queued by the player yet, and no staff member is on it. */
function free(state: GameState, cmd: Command | null): cmd is Command {
  const task = cmd ? taskOf(cmd) : null;
  if (!task) return false;
  if (state.playerTasks.some((t) => t.kind === task.kind && t.targetId === task.id)) return false;
  return !isClaimed(state, task.kind, task.id, null);
}

function itemName(state: GameState, orderId: number): string {
  const order = state.orders.find((o) => o.id === orderId);
  return order ? menuItemName(order.itemId) : t('hud.serveNext.itemFallback');
}

/** The job F would queue now, or null when the shop is closed or there is nothing to do. */
export function nextServeJob(state: GameState): ServeJob | null {
  if (!OPEN.has(state.phase)) return null;
  for (const c of state.customers) {
    if (c.state !== 'waiting') continue;
    const cmd = commandForCustomer(state, c.id);
    if (free(state, cmd) && cmd.type === 'deliver') return { command: cmd, text: t('hud.serveNext.carry', { item: itemName(state, cmd.orderId) }) };
  }
  // The machine brews the oldest pending order not queued; step past the ones a staff member has.
  const brew = commandForHit(state, { kind: 'machine' });
  if (free(state, brew) && brew.type === 'brew') return { command: brew, text: t('hud.serveNext.brew', { item: itemName(state, brew.orderId) }) };
  for (const o of state.orders) {
    if (o.status !== 'pending') continue;
    const cmd: Command = { type: 'brew', orderId: o.id };
    if (free(state, cmd)) return { command: cmd, text: t('hud.serveNext.brew', { item: itemName(state, o.id) }) };
  }
  for (const c of state.customers) {
    if (c.state !== 'queueing') continue;
    const cmd = commandForCustomer(state, c.id);
    if (free(state, cmd)) return { command: cmd, text: t('hud.serveNext.order') };
  }
  for (const [i, table] of state.tables.entries()) {
    const cmd = table.cash > 0 ? commandForHit(state, { kind: 'cash', tableId: table.id }) : null;
    if (free(state, cmd)) return { command: cmd, text: t('hud.serveNext.collect', { table: i + 1 }) };
  }
  for (const [i, table] of state.tables.entries()) {
    const cmd = table.trash > 0 ? commandForHit(state, { kind: 'trash', tableId: table.id }) : null;
    if (free(state, cmd)) return { command: cmd, text: t('hud.serveNext.clean', { table: i + 1 }) };
  }
  return null;
}

export interface ServeNext {
  /** The control: a button that shows on keyboard focus, and a polite live region. */
  readonly el: HTMLElement;
  /** Queues the next job (the F key, or the button); false when there was none or it was refused. */
  run(): boolean;
  /** Per frame: names the next job on the button; hidden while the shop is closed or under a screen. */
  update(state: GameState | null, covered: boolean): void;
  /** Writes the button text and the job's aria-label again in the current locale, from the current state (#134, #165). */
  relabel(): void;
}

export function createServeNext(getState: () => GameState | null, dispatch: (cmd: Command) => boolean): ServeNext {
  const live = h('span', { class: 'sr-only', attrs: { 'aria-live': 'polite', 'data-live': 'serve-next' } });
  const buttonText = h('span', { text: t('hud.serveNext.button') });
  const button = h(
    'button',
    {
      class: 'serve-next-btn',
      attrs: { type: 'button', 'data-action': 'serve-next', 'aria-keyshortcuts': SERVE_NEXT_KEY_LABEL },
      on: { click: () => void run() },
    },
    icon('i-role-server'),
    buttonText,
    keyHint(h('kbd', { text: SERVE_NEXT_KEY_LABEL })),
  );
  const el = h('div', { class: 'serve-next', hidden: true }, button, live);
  let shownText: string | null | undefined;

  function name(text: string | null): void {
    if (text === shownText) return;
    shownText = text;
    button.setAttribute('aria-label', t('hud.serveNext.aria', { job: text ?? t('hud.serveNext.noJob'), key: SERVE_NEXT_KEY_LABEL }));
    button.setAttribute('aria-disabled', String(text === null));
  }

  function run(): boolean {
    const state = getState();
    const job = state ? nextServeJob(state) : null;
    if (!job) {
      live.textContent = t('hud.serveNext.none');
      return false;
    }
    const ok = dispatch(job.command);
    live.textContent = ok ? t('hud.serveNext.queued', { job: job.text }) : t('hud.serveNext.none');
    if (state) name(nextServeJob(state)?.text ?? null);
    return ok;
  }

  return {
    el,
    run,
    relabel() {
      buttonText.textContent = t('hud.serveNext.button');
      shownText = undefined;
      // Under Pause › Settings no update runs: name the job now, so a screen reader hears the new language (#165).
      const state = getState();
      if (state) name(nextServeJob(state)?.text ?? null);
    },
    update(state, covered) {
      const open = !!state && !covered && OPEN.has(state.phase);
      el.hidden = !open;
      if (!open) {
        live.textContent = '';
        return;
      }
      name(nextServeJob(state)?.text ?? null);
    },
  };
}
