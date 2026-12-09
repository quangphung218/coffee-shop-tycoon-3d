import { describe, expect, it } from 'vitest';
import type { PlaceholderNames } from '../../src/i18n/format';
import { msg } from '../../src/sim/notify';

/**
 * #152 review 🟠1: msg() params are typed by key, so a renamed param at a
 * call site is a tsc error (`npm run check` runs tsc over tests). Each
 * @ts-expect-error below fails tsc if the typing stops catching its case.
 */

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
const names = <A, B>(ok: Equal<A, B>) => ok;

describe('msg() params by key', () => {
  it('reads the names from the catalogue string', () => {
    names<PlaceholderNames<'Giá {item} đặt từ {min:money} đến {max:money}'>, 'item' | 'min' | 'max'>(true);
    names<PlaceholderNames<'{ days , plural, one {# day} other {# days}} left'>, 'days'>(true);
    names<PlaceholderNames<'Quán đã mở cửa!'>, never>(true);
  });

  it('takes the right names', () => {
    expect(msg('week.reward', { cups: 3, amount: 50_000 })).toEqual({ key: 'week.reward', params: { cups: 3, amount: 50_000 } });
    expect(msg('shop.opened')).toEqual({ key: 'shop.opened' });
  });

  it('refuses a misspelt, missing or extra name, and params on a string without placeholders', () => {
    // @ts-expect-error misspelt: amont (the review's mutation R2)
    msg('week.reward', { cups: 3, amont: 50_000 });
    // @ts-expect-error missing: amount
    msg('week.reward', { cups: 3 });
    // @ts-expect-error renamed: till (event.powerCut takes until)
    msg('event.powerCut', { till: 600 });
    // @ts-expect-error no params at all
    msg('event.powerCut');
    // @ts-expect-error the string has no placeholder
    msg('shop.opened', { day: 1 });
    // @ts-expect-error #134 stream B: the param carries the upgrade id now, under its kind's name
    msg('buy.noMoney', { name: 'Cây xanh' });
    // @ts-expect-error a staff name goes in person
    msg('staff.hired', { name: 'Lan' });
  });
});
