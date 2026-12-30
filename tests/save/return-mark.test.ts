import { describe, expect, it, vi } from 'vitest';
import { leaveMark, RETURN_KEY, sessionStore, takeMark } from '../../src/save/returnMark';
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
