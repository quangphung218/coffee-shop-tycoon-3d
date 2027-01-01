// @vitest-environment jsdom
// #135: "Chia sẻ" on the week end. The card data reads the same figures as
// the screen; the button shares the PNG where the browser takes files, else
// downloads it; a cancelled share says nothing; a card that finishes after
// the screen closed or the week changed is dropped.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WEEK_LENGTH, weekGoal } from '../../src/sim/data/week';
import { grantWeekReward } from '../../src/sim/progression';
import { createDayStats, createNewGame } from '../../src/sim/state';
import type { GameState } from '../../src/sim/types';
import { rollWeekPlan, scoreWeek, summarizeWeek } from '../../src/sim/week';
import { createWeekEnd, weekCardData, type WeekEndScreen } from '../../src/ui/screens/weekEnd';
import type { WeekCardData } from '../../src/ui/share/weekCard';

const render = vi.hoisted(() => ({
  fn: vi.fn<(data: WeekCardData) => Promise<Blob>>(),
}));
vi.mock('../../src/ui/share/weekCard', () => ({
  renderWeekCard: (data: WeekCardData) => render.fn(data),
}));

const URL_ = 'https://example.test/cafe/';

function scoreLastDay(state: GameState): void {
  const result = scoreWeek(state)!;
  state.week!.result = result;
  (state.week!.archive ??= []).push(summarizeWeek(state, result)!);
  result.reward = grantWeekReward(state, result);
}

/** Week 1 scored at day 7 (as week-end.test.ts atReport). */
function week1({ pastRevenue = 3_000_000, todayRevenue = 2_000_000, rating = 4.4 } = {}): GameState {
  const state = createNewGame('Quán Cuối Tuần', 'hard', 42);
  for (let d = 1; d < WEEK_LENGTH; d++) {
    const stats = createDayStats(d, 4);
    stats.revenue = d === 3 ? 4_500_000 : pastRevenue;
    stats.customersServed = 40 + d;
    state.history.push(stats);
  }
  state.day = WEEK_LENGTH;
  state.today = createDayStats(WEEK_LENGTH, 4);
  state.today.revenue = todayRevenue;
  state.today.customersServed = 50;
  state.rating = rating;
  state.phase = 'report';
  scoreLastDay(state);
  return state;
}

/** Week 2 (days 8–14) scored on day 14. */
function week2(): GameState {
  const state = week1();
  const archive = state.week!.archive;
  state.history.push(state.today);
  state.week = {
    length: 7,
    index: 2,
    startedDay: 8,
    plan: rollWeekPlan(state.seed, 2),
    goal: weekGoal('hard', 2),
    archive,
  };
  for (let d = 8; d < 14; d++) {
    const stats = createDayStats(d, 4);
    stats.revenue = d === 10 ? 5_000_000 : 4_000_000;
    stats.customersServed = 60;
    state.history.push(stats);
  }
  state.day = 14;
  state.today = createDayStats(14, 4);
  state.today.revenue = 3_000_000;
  state.today.customersServed = 60;
  scoreLastDay(state);
  return state;
}

/** A week scored before profit counted and before the reward was paid (v2 save). */
function v2Week(): GameState {
  const state = week1();
  const r = state.week!.result!;
  delete r.profit;
  delete r.profitTarget;
  delete r.reward;
  return state;
}

let game: GameState;
const actions = { onNextWeek: vi.fn(), onReplay: vi.fn(), onMenu: vi.fn() };

function open(state: GameState): WeekEndScreen {
  game = state;
  const screen = createWeekEnd({ getState: () => game, ...actions });
  document.body.append(screen.el);
  screen.el.hidden = false;
  screen.onShow!();
  return screen;
}

function q<T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string): T {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`missing ${sel}`);
  return el;
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
};

beforeEach(() => {
  const og = document.createElement('meta');
  og.setAttribute('property', 'og:url');
  og.content = URL_;
  document.head.append(og);
});

afterEach(() => {
  document.head.replaceChildren();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  render.fn.mockReset();
  for (const k of ['share', 'canShare'] as const) delete (navigator as unknown as Record<string, unknown>)[k];
});

describe('weekCardData: the card reads the figures of the week-end screen', () => {
  function expectSame(state: GameState): WeekCardData {
    const screen = open(state);
    const el = screen.el;
    const d = weekCardData(state, URL_)!;
    expect(d).not.toBeNull();
    expect(q(el, 'h3').textContent).toBe(`Tổng kết tuần ${d.week}`);
    const sub = q(el, '.rpt-sub').textContent!;
    expect(sub).toContain(d.shopName);
    expect(sub.startsWith(`${d.shopName} · ${d.difficulty}`)).toBe(true);
    if (d.dayRange) expect(sub).toContain(d.dayRange);
    expect(q(el, '[data-block="score"] .rpt-result-value').textContent).toBe(`${d.score}/100`);
    expect(q(el, '[data-block="cups"]').dataset.cups).toBe(String(d.cups));
    const reward = el.querySelector('[data-block="reward"] b');
    expect(reward?.textContent ?? null).toBe(d.reward);
    for (const g of d.goals) {
      const block = q(el, `[data-block="${g.id}"]`);
      expect(q(block, '.wk-goal-num b').textContent).toBe(g.value);
      expect(q(block, '.wk-goal-num .rpt-muted').textContent).toBe(` / mục tiêu ${g.target}`);
      expect(q(block, '.wk-goal-foot').textContent).toContain(`${g.pct}% mục tiêu`);
      expect(q(block, '.wk-goal-foot').textContent).toContain(g.reached ? 'Đạt mục tiêu' : 'Chưa đạt');
    }
    expect(el.querySelector('[data-block="profit"]') !== null).toBe(d.goals.some((g) => g.id === 'profit'));
    const stars = q(el, '[data-block="stars"]').textContent!;
    expect(q(el, '[data-block="stars"] .rpt-stars-num').textContent).toBe(d.stars.text);
    expect(stars).toContain(`mục tiêu ${d.stars.target} sao`);
    expect(stars).toContain(d.stars.reached ? 'Đạt mục tiêu' : 'Chưa đạt');
    const cols = [...el.querySelectorAll<HTMLElement>('[data-block="days"] li')];
    expect(cols).toHaveLength(d.days.length);
    d.days.forEach((day, i) => {
      const col = cols[i]!;
      expect(col.getAttribute('aria-label')).toContain(`Ngày ${day.day} · `);
      expect(q(col, '.wk-col-value').textContent).toBe(day.short);
      expect(col.hasAttribute('data-best')).toBe(day.best);
    });
    return d;
  }

  it('a custom run says "Ván tuỳ chỉnh" on the card as on the screen', () => {
    const state = week1();
    state.custom = { startMoney: 5_000_000 };
    const d = expectSame(state);
    expect(d.difficulty).toContain('Ván tuỳ chỉnh');
  });

  it('week 1 with profit and a cup reward', () => {
    const d = expectSame(week1());
    expect(d.goals.map((g) => g.id)).toEqual(['revenue', 'profit']);
    expect(d.dayRange).toBe('Ngày 1–7');
    expect(d.fileName).toBe('tuan-1-quan-cuoi-tuan.png');
    expect(d.url).toBe('example.test/cafe');
    expect(d.shareText).toContain(`${d.score}/100`);
    expect(d.shareText).toContain(URL_);
    expect(d.days.filter((x) => x.best).map((x) => x.day)).toEqual([3]);
  });

  it('week 2 counts run days 8–14 and names the file tuan-2', () => {
    const d = expectSame(week2());
    expect(d.week).toBe(2);
    expect(d.dayRange).toBe('Ngày 8–14');
    expect(d.days.map((x) => x.day)).toEqual([8, 9, 10, 11, 12, 13, 14]);
    expect(d.fileName).toBe('tuan-2-quan-cuoi-tuan.png');
  });

  it('a v2 week: no profit row and no reward', () => {
    const d = expectSame(v2Week());
    expect(d.goals.map((g) => g.id)).toEqual(['revenue']);
    expect(d.reward).toBeNull();
  });

  it('a week whose cups paid nothing has no reward', () => {
    const d = expectSame(week1({ pastRevenue: 200_000, todayRevenue: 100_000, rating: 1 }));
    expect(d.cups).toBeLessThan(2);
    expect(d.reward).toBeNull();
  });

  it('null without a scored week', () => {
    const state = week1();
    delete state.week!.result;
    expect(weekCardData(state, URL_)).toBeNull();
  });
});

describe('"Chia sẻ" button', () => {
  const png = (): Blob => new Blob(['png'], { type: 'image/png' });

  function shareApi(impl: (data: ShareData) => Promise<void>, can = true) {
    const share = vi.fn(impl);
    const canShare = vi.fn((d?: ShareData) => can && !!d?.files?.length);
    Object.defineProperty(navigator, 'share', {
      value: share,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(navigator, 'canShare', {
      value: canShare,
      configurable: true,
      writable: true,
    });
    return share;
  }

  /** Captures downloads: the hidden <a download> link clicks. */
  function downloads(): string[] {
    const names: string[] = [];
    Object.defineProperty(URL, 'createObjectURL', {
      value: () => 'blob:card',
      configurable: true,
      writable: true,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: () => {},
      configurable: true,
      writable: true,
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    return names;
  }

  const button = (s: WeekEndScreen) => q<HTMLButtonElement>(s.el, '[data-action="share"]');
  const noteText = (s: WeekEndScreen) => q(s.el, '[data-line="share"]').textContent;

  it('is a labelled native button in the score block, and focus still starts on "Sang tuần"', () => {
    const s = open(week1());
    const b = button(s);
    expect(b.tagName).toBe('BUTTON');
    expect(b.type).toBe('button');
    expect(b.textContent).toBe('Chia sẻ');
    expect(b.getAttribute('aria-label')).toBe('Chia sẻ kết quả tuần thành ảnh');
    expect(b.tabIndex).toBe(0);
    expect(b.closest('[data-block="score"]')).not.toBeNull();
    expect(q(s.el, '[data-line="share"]').getAttribute('role')).toBe('status');
    expect(s.initialFocus!()?.getAttribute('data-action')).toBe('next-week');
  });

  it('is left out where canvas.toBlob is missing', () => {
    const toBlob = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'toBlob')!;
    delete (HTMLCanvasElement.prototype as unknown as Record<string, unknown>).toBlob;
    try {
      const s = open(week1());
      expect(s.el.querySelector('[data-action="share"]')).toBeNull();
      expect(s.el.querySelector('[data-block="score"] .rpt-result-value')).not.toBeNull();
    } finally {
      Object.defineProperty(HTMLCanvasElement.prototype, 'toBlob', toBlob);
    }
  });

  it('opens the share sheet with the PNG file where the browser takes files', async () => {
    render.fn.mockResolvedValue(png());
    const share = shareApi(async () => {});
    const names = downloads();
    const s = open(week1());
    button(s).click();
    await flush();
    expect(render.fn).toHaveBeenCalledTimes(1);
    expect(render.fn.mock.calls[0]![0]).toEqual(weekCardData(game));
    expect(share).toHaveBeenCalledTimes(1);
    const sent = share.mock.calls[0]![0];
    expect(sent.files![0]!.name).toBe('tuan-1-quan-cuoi-tuan.png');
    expect(sent.files![0]!.type).toBe('image/png');
    expect(sent.text).toContain('/100 điểm');
    expect(names).toEqual([]);
    expect(noteText(s)).toBe('');
    expect(button(s).hasAttribute('aria-busy')).toBe(false);
  });

  it('downloads tuan-<N>-<quán>.png where there is no Web Share for files', async () => {
    render.fn.mockResolvedValue(png());
    shareApi(async () => {}, false);
    const names = downloads();
    const s = open(week2());
    button(s).click();
    await flush();
    expect(names).toEqual(['tuan-2-quan-cuoi-tuan.png']);
    expect(noteText(s)).toBe('Đã tải ảnh tuan-2-quan-cuoi-tuan.png.');
  });

  it('downloads where navigator.share does not exist at all', async () => {
    render.fn.mockResolvedValue(png());
    const names = downloads();
    const s = open(week1());
    button(s).click();
    await flush();
    expect(names).toEqual(['tuan-1-quan-cuoi-tuan.png']);
  });

  it('a cancelled share is not an error and downloads nothing', async () => {
    render.fn.mockResolvedValue(png());
    shareApi(async () => {
      throw new DOMException('cancelled', 'AbortError');
    });
    const names = downloads();
    const s = open(week1());
    button(s).click();
    await flush();
    expect(names).toEqual([]);
    expect(noteText(s)).toBe('');
    expect(q(s.el, '[data-line="share"]').classList.contains('is-error')).toBe(false);
  });

  it('a share refused for lack of a fresh click keeps the card; the next click shares it without drawing again', async () => {
    render.fn.mockResolvedValue(png());
    let calls = 0;
    const share = shareApi(async () => {
      if (++calls === 1) throw new DOMException('no activation', 'NotAllowedError');
    });
    const names = downloads();
    const s = open(week1());
    button(s).click();
    await flush();
    expect(noteText(s)).toBe('Ảnh đã sẵn sàng. Bấm Chia sẻ lần nữa để gửi.');
    button(s).click();
    await flush();
    expect(render.fn).toHaveBeenCalledTimes(1);
    expect(share).toHaveBeenCalledTimes(2);
    expect(share.mock.calls[1]![0].files![0]).toBe(share.mock.calls[0]![0].files![0]);
    expect(names).toEqual([]);
    expect(noteText(s)).toBe('');
  });

  it('refused twice in a row (Web Share blocked), the card downloads', async () => {
    render.fn.mockResolvedValue(png());
    shareApi(async () => {
      throw new DOMException('blocked', 'NotAllowedError');
    });
    const names = downloads();
    const s = open(week1());
    button(s).click();
    await flush();
    button(s).click();
    await flush();
    expect(names).toEqual(['tuan-1-quan-cuoi-tuan.png']);
  });

  it('any other share failure downloads the card', async () => {
    render.fn.mockResolvedValue(png());
    shareApi(async () => {
      throw new TypeError('bad data');
    });
    const names = downloads();
    const s = open(week1());
    button(s).click();
    await flush();
    expect(names).toEqual(['tuan-1-quan-cuoi-tuan.png']);
  });

  it('a kept card belongs to its week: after the next week, the click draws week 2', async () => {
    render.fn.mockResolvedValue(png());
    let calls = 0;
    const share = shareApi(async () => {
      if (++calls === 1) throw new DOMException('no activation', 'NotAllowedError');
    });
    downloads();
    const s = open(week1());
    button(s).click();
    await flush();
    game = week2();
    s.onShow!();
    expect(noteText(s)).toBe('');
    button(s).click();
    await flush();
    expect(render.fn).toHaveBeenCalledTimes(2);
    expect(share.mock.calls[1]![0].files![0]!.name).toBe('tuan-2-quan-cuoi-tuan.png');
  });

  it('a kept card is not reused when the state changed without reopening', async () => {
    render.fn.mockResolvedValue(png());
    let calls = 0;
    const share = shareApi(async () => {
      if (++calls === 1) throw new DOMException('no activation', 'NotAllowedError');
    });
    downloads();
    const s = open(week1());
    button(s).click();
    await flush();
    game = week2();
    button(s).click();
    await flush();
    expect(render.fn).toHaveBeenCalledTimes(2);
    expect(share.mock.calls[1]![0].files![0]!.name).toBe('tuan-2-quan-cuoi-tuan.png');
  });

  it('a failed draw (chunk not loaded, no canvas) says so and the button works again', async () => {
    render.fn.mockRejectedValueOnce(new Error('Failed to fetch dynamically imported module')).mockResolvedValueOnce(png());
    const names = downloads();
    const s = open(week1());
    button(s).click();
    await flush();
    expect(noteText(s)).toBe('Chưa tạo được ảnh. Bấm Chia sẻ để thử lại.');
    expect(q(s.el, '[data-line="share"]').classList.contains('is-error')).toBe(true);
    expect(button(s).hasAttribute('aria-disabled')).toBe(false);
    button(s).click();
    await flush();
    expect(names).toEqual(['tuan-1-quan-cuoi-tuan.png']);
    expect(q(s.el, '[data-line="share"]').classList.contains('is-error')).toBe(false);
  });

  it('a second click while the card is drawn does nothing; the button keeps focus', async () => {
    let done!: (b: Blob) => void;
    render.fn.mockReturnValue(new Promise<Blob>((r) => (done = r)));
    const share = shareApi(async () => {});
    downloads();
    const s = open(week1());
    button(s).focus();
    button(s).click();
    await flush();
    expect(button(s).getAttribute('aria-busy')).toBe('true');
    expect(button(s).disabled).toBe(false);
    expect(document.activeElement).toBe(button(s));
    button(s).click();
    await flush();
    expect(render.fn).toHaveBeenCalledTimes(1);
    done(png());
    await flush();
    expect(share).toHaveBeenCalledTimes(1);
  });

  it('says that the picture is being drawn, and the button reads as busy until the sheet closes', async () => {
    let drawn!: (b: Blob) => void;
    let sent!: () => void;
    render.fn.mockReturnValue(new Promise<Blob>((r) => (drawn = r)));
    const share = shareApi(() => new Promise<void>((r) => (sent = r)));
    downloads();
    const s = open(week1());
    const busy = () => [button(s).getAttribute('aria-busy'), button(s).getAttribute('aria-disabled')];
    button(s).click();
    await flush();
    expect(noteText(s)).toBe('Đang tạo ảnh…');
    expect(busy()).toEqual(['true', 'true']);
    drawn(png());
    await flush();
    // The sheet is open: another click must not open a second one.
    expect(busy()).toEqual(['true', 'true']);
    button(s).click();
    await flush();
    expect(share).toHaveBeenCalledTimes(1);
    expect(render.fn).toHaveBeenCalledTimes(1);
    sent();
    await flush();
    expect(busy()).toEqual([null, null]);
  });

  it('does nothing without a scored week', async () => {
    const s = open(week1());
    delete game.week!.result;
    button(s).click();
    await flush();
    expect(render.fn).not.toHaveBeenCalled();
    expect(noteText(s)).toBe('');
  });

  it('downloads where canShare throws, and says so where nothing can be downloaded', async () => {
    render.fn.mockResolvedValue(png());
    const share = shareApi(async () => {});
    (navigator as unknown as { canShare: () => boolean }).canShare = () => {
      throw new TypeError('files');
    };
    const names = downloads();
    const s = open(week1());
    button(s).click();
    await flush();
    expect(names).toEqual(['tuan-1-quan-cuoi-tuan.png']);
    (URL as unknown as { createObjectURL: () => string }).createObjectURL = () => {
      throw new Error('blocked');
    };
    button(s).click();
    await flush();
    expect(names).toHaveLength(1);
    expect(noteText(s)).toBe('Trình duyệt này chưa tải được ảnh.');
    expect(q(s.el, '[data-line="share"]').classList.contains('is-error')).toBe(true);
    expect(share).not.toHaveBeenCalled();
  });

  it('a card shared twice is drawn twice: a kept one is used once', async () => {
    render.fn.mockResolvedValue(png());
    let calls = 0;
    shareApi(async () => {
      if (++calls === 1) throw new DOMException('no activation', 'NotAllowedError');
    });
    downloads();
    const s = open(week1());
    for (const drawn of [1, 1, 2]) {
      button(s).click();
      await flush();
      expect(render.fn).toHaveBeenCalledTimes(drawn);
    }
  });

  it('a card of last week that finishes after the next week opened is dropped', async () => {
    let drawn!: (b: Blob) => void;
    render.fn.mockReturnValue(new Promise<Blob>((r) => (drawn = r)));
    const share = shareApi(async () => {});
    const names = downloads();
    const s = open(week1());
    button(s).click();
    await flush();
    game = week2();
    s.onShow!();
    drawn(png());
    await flush();
    expect(share).not.toHaveBeenCalled();
    expect(names).toEqual([]);
    expect(noteText(s)).toBe('');
  });

  for (const error of ['NotAllowedError', 'TypeError', 'AbortError']) {
    it(`a share that ends with ${error} after the screen closed says nothing and downloads nothing`, async () => {
      render.fn.mockResolvedValue(png());
      let fail!: (e: unknown) => void;
      shareApi(() => new Promise<void>((_, reject) => (fail = reject)));
      const names = downloads();
      const s = open(week1());
      button(s).click();
      await flush();
      const before = noteText(s);
      s.el.hidden = true;
      fail(new DOMException('late', error));
      await flush();
      expect(names).toEqual([]);
      expect(noteText(s)).toBe(before);
    });
  }

  for (const [how, leave] of [
    ['Sang tuần', (s: WeekEndScreen) => q<HTMLButtonElement>(s.el, '[data-action="next-week"]').click()],
    ['Esc', (s: WeekEndScreen) => s.onEscape!()],
  ] as const) {
    it(`a card that finishes after the screen closed (${how}) is neither shared nor downloaded`, async () => {
      let done!: (b: Blob) => void;
      render.fn.mockReturnValue(new Promise<Blob>((r) => (done = r)));
      const share = shareApi(async () => {});
      const names = downloads();
      const s = open(week1());
      button(s).click();
      await flush();
      leave(s);
      // The screen manager hides the layer when the shell moves on.
      s.el.hidden = true;
      done(png());
      await flush();
      expect(share).not.toHaveBeenCalled();
      expect(names).toEqual([]);
    });
  }
});
