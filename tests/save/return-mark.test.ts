import { describe, expect, it, vi } from 'vitest';
import { DRAFT_KEY, leaveDraft, leaveMark, RETURN_KEY, sessionStore, takeDraft, takeMark } from '../../src/save/returnMark';
import { createMemoryStorage } from '../../src/save/storage';

// #265: the mark an update leaves for the page of the new build.

describe('the return mark', () => {
  const mark = { slot: 'line:abc', from: '0.62.0' } as const;

  it('works one time', () => {
    const session = createMemoryStorage();
    leaveMark(mark, session);
    expect(takeMark(session)).toEqual(mark);
    expect(session.getItem(RETURN_KEY)).toBeNull();
    expect(takeMark(session)).toBeNull();
  });

  it('carries the next day and its panel; anything else in their place counts as none', () => {
    const session = createMemoryStorage();
    leaveMark({ ...mark, next: true, panel: 'staff' }, session);
    expect(takeMark(session)).toEqual({ ...mark, next: true, panel: 'staff' });
    session.setItem(RETURN_KEY, JSON.stringify({ ...mark, next: 1, panel: 3, name: 7, card: '402px', more: 'x' }));
    expect(takeMark(session)).toEqual(mark);
  });

  it('carries the name and the height of the card of that night', () => {
    const session = createMemoryStorage();
    leaveMark({ ...mark, next: true, name: 'Quán Mây', card: 402 }, session);
    expect(takeMark(session)).toEqual({ ...mark, next: true, name: 'Quán Mây', card: 402 });
  });

  it.each(['', '{', 'null', '[]', '"line:abc"', '{"slot":"line:abc"}', '{"slot":"line:","from":"1"}', '{"slot":"1","from":"1"}', '{"slot":3,"from":"1"}'])('a broken mark (%s) counts as none, and goes', (text) => {
    const session = createMemoryStorage();
    session.setItem(RETURN_KEY, text);
    expect(takeMark(session)).toBeNull();
    expect(session.getItem(RETURN_KEY)).toBeNull();
  });

  it('a mark that cannot be removed is not used, so it never works twice', () => {
    const session = createMemoryStorage();
    leaveMark(mark, session);
    session.removeItem = () => {
      throw new Error('blocked');
    };
    expect(takeMark(session)).toBeNull();
  });

  it('a page without sessionStorage has no mark and does not fail', () => {
    vi.stubGlobal('sessionStorage', undefined);
    expect(sessionStore()).toBeNull();
    leaveMark(mark, null);
    expect(takeMark(null)).toBeNull();
    vi.unstubAllGlobals();
    const full = createMemoryStorage();
    full.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    expect(() => leaveMark(mark, full)).not.toThrow();
  });
});

describe('the shop name half typed', () => {
  it('is read one time', () => {
    const session = createMemoryStorage();
    expect(takeDraft(session)).toBeNull();
    leaveDraft('Quán Mây Trắng', session);
    expect(takeDraft(session)).toBe('Quán Mây Trắng');
    expect(session.getItem(DRAFT_KEY)).toBeNull();
    expect(takeDraft(session)).toBeNull();
  });

  it('is lost, with no error, on a page without sessionStorage', () => {
    expect(() => leaveDraft('Quán', null)).not.toThrow();
    expect(takeDraft(null)).toBeNull();
    const full = createMemoryStorage();
    full.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    expect(() => leaveDraft('Quán', full)).not.toThrow();
  });
});
