// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { CATALOGUES, placeholders } from '../../src/i18n/format';
import { vi, type MessageKey } from '../../src/i18n/vi';
import { dispatch } from '../../src/sim';
import { namedText } from '../../src/sim/messageNames';
import { createNewGame } from '../../src/sim/state';
import type { GameEvent, GameState, MarketingId, MenuItemId, UniformId, UpgradeId } from '../../src/sim/types';
import { Toasts } from '../../src/ui/core/toast';
import { setLocale } from '../../src/ui/core/i18n';
import { toastForEvent } from '../../src/ui/hud/events';
import { playDay } from '../integration/helpers';

type Notify = Extract<GameEvent, { type: 'notify' }>;

const notifies = (events: readonly GameEvent[]): Notify[] => events.filter((e): e is Notify => e.type === 'notify');

/** Refused commands in preparation: each one pushes an error notify. */
function refusals(s: GameState): Notify[] {
  const money = s.money;
  s.money = 0;
  s.events = [];
  dispatch(s, { type: 'buy_upgrade', upgradeId: 'plants' as UpgradeId });
  dispatch(s, { type: 'start_campaign', campaignId: 'flyers' as MarketingId });
  dispatch(s, { type: 'set_uniform', uniformId: 'gold' as UniformId });
  dispatch(s, { type: 'train_staff', staffId: -1 });
  dispatch(s, { type: 'buy_style', styleId: 'nope' });
  dispatch(s, { type: 'select_style', styleId: 'nope' });
  dispatch(s, { type: 'claim_daily_gift', dateKey: 'not-a-date' });
  dispatch(s, { type: 'set_item_price', itemId: 'espresso' as MenuItemId, price: 1 });
  dispatch(s, { type: 'remove_decor', upgradeId: 'plants' as UpgradeId });
  dispatch(s, { type: 'set_menu_item', itemId: 'cold_brew' as MenuItemId, enabled: true });
  const out = notifies(s.events);
  s.events = [];
  s.money = money;
  return out;
}

describe('#134 sim notify events', () => {
  afterEach(() => setLocale('vi'));

  it('carry a catalogue key whose Vietnamese text is the event text, over days of play and refused commands', () => {
    const s = createNewGame('Quán Chữ', 'normal', 11);
    const seen: Notify[] = [...refusals(s)];
    for (let day = 0; day < 8; day++) {
      seen.push(...notifies(playDay(s)));
      dispatch(s, { type: 'next_day' });
      seen.push(...notifies(s.events), ...refusals(s));
      s.events = [];
    }
    expect(seen.length).toBeGreaterThan(20);
    const keys = new Set(seen.map((e) => e.key));
    for (const k of ['shop.opened', 'day.ended', 'buy.noMoney', 'uniform.unknown', 'train.notFound', 'style.unknown', 'gift.badDate', 'price.offBand'] as MessageKey[]) {
      expect(keys, k).toContain(k);
    }
    s.phase = 'preparation';
    for (const e of seen) {
      expect(Object.keys(vi), e.text).toContain(e.key);
      // Id params (src/sim/messageNames.ts) read as their Vietnamese names in the stored text.
      expect(namedText(e), e.key).toBe(e.text);
      expect(toastForEvent(e, s, 0)?.title, e.key).toBe(e.text);
      // The params the sim really sent fill every placeholder (#152 review 🟠1): no "{amount:money}" on screen.
      expect(Object.keys(e.params ?? {}).sort(), e.key).toEqual(placeholders(CATALOGUES.vi[e.key]));
      expect(e.text, e.key).not.toMatch(/[{}]/);
    }
  });

  it('toast in the current locale, from the key and not the text, an id param as its name', () => {
    const s = createNewGame('Quán Chữ', 'normal', 3);
    const e: Notify = { type: 'notify', level: 'error', key: 'buy.noMoney', params: { upgrade: 'ice_maker' }, text: 'stored text' };
    expect(toastForEvent(e, s, 0)?.title).toBe('Không đủ tiền mua Máy làm đá');
    setLocale('en');
    expect(toastForEvent(e, s, 0)?.title).toBe('Not enough money for Ice maker');
    // A staff name (person) loses its tone marks in en; an id this build does not know shows the stored text.
    expect(toastForEvent({ type: 'notify', level: 'info', key: 'staff.hired', params: { person: 'Tuấn' }, text: 'Đã tuyển Tuấn' }, s, 0)?.title).toBe('Hired Tuan');
    expect(toastForEvent({ type: 'notify', level: 'error', key: 'buy.noMoney', params: { upgrade: 'jukebox' }, text: 'Không đủ tiền mua Máy hát' }, s, 0)?.title).toBe('Không đủ tiền mua Máy hát');
  });

  it('two notifies with one key and other values stay two toasts', () => {
    const s = createNewGame('Quán Chữ', 'normal', 3);
    const toasts = new Toasts();
    for (const upgrade of ['plants', 'paintings']) {
      const input = toastForEvent({ type: 'notify', level: 'error', key: 'buy.noMoney', params: { upgrade }, text: `Không đủ tiền mua ${upgrade}` }, s, 0);
      toasts.show(input!);
    }
    expect(toasts.count).toBe(2);
  });

  it('hide only the day-end notify over the report, told by its key', () => {
    const s = createNewGame('Quán Chữ', 'normal', 3);
    s.phase = 'report';
    expect(toastForEvent({ type: 'notify', level: 'info', key: 'day.ended', params: { day: 3 }, text: 'Kết thúc ngày 3' }, s, 0)).toBeNull();
    // A text that reads like the day end but has another key still shows.
    expect(toastForEvent({ type: 'notify', level: 'info', key: 'staff.hired', params: { person: 'Kết thúc ngày 3' }, text: 'Đã tuyển Kết thúc ngày 3' }, s, 0)).not.toBeNull();
  });
});
