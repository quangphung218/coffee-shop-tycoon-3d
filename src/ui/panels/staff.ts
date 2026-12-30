import { isOpen } from '../../sim/clock';
import { baristaCrewSpeed, crewSpeedMult } from '../../sim/crew';
import { totalWages } from '../../sim/economy';
import { canChangePolicy, HIGH_WAGE_DAYS, highWageJustEnded, policyLevel, WAGE_POLICY, wageMult } from '../../sim/policies';
import { STAFF_TRAITS } from '../../sim/data/staffTraits';
import { UNIFORMS, uniformOf, type Uniform } from '../../sim/data/uniforms';
import { tipHireRole } from '../../sim/report';
import { rolePlan } from '../../sim/staff';
import { LEVEL_SPEED_STEP, MAX_STAFF_LEVEL, maxStaff, PROMOTION_WAGE_MULT, STAFF_LEVEL_EXP, staffExp, staffLevel, staffTraitOf, trainBlockedMessage, trainCost } from '../../sim/staffGrowth';
import type { GameState, PolicyLevel, Staff, StaffRole, StaffTaskKind } from '../../sim/types';
import { h, isAriaDisabled, setAriaDisabled, setChildren, uid, Watcher } from '../core/dom';
import { formatMessage } from '../../i18n/format';
import { currentLocale, t } from '../core/i18n';
import { roleName, traitDesc, traitName, uniformName } from '../core/names';
import { money } from '../core/l10n';
import { personName } from '../core/personName';
import { avatarIcon, ROLE_ICONS } from '../core/iconMap';
import { icon } from '../core/icons';
import type { PanelContext, PanelHandle } from '../hud/panels';
import { lockPolicyChoice, messageText } from './menu';
import { highDaysLeft, wayRow } from './street';
import { dropdown, inlineConfirm, keepFocus, reasonLine, segmented, sender, setIconText, setReason, toggle, withIcon, type DropdownOption } from './widgets';

export const ROLE_ORDER: readonly StaffRole[] = ['barista', 'server', 'cleaner', 'marketer', 'none'];

const WAGE_LEVELS: readonly PolicyLevel[] = ['low', 'standard', 'high'];

/** The Mức lương choices, labelled in the current locale. */
const wageOptions = (): { value: PolicyLevel; label: string }[] => WAGE_LEVELS.map((value) => ({ value, label: t(`panels.staff.wage.${value}`) }));

/** "Cao: tổng lương 600.000đ/ngày, làm nhanh hơn 12%." for the current team. */
export function wagePolicyHint(state: GameState, level: PolicyLevel): string {
  const p = WAGE_POLICY[level];
  const total = Math.round(state.staff.reduce((a, m) => a + m.wagePerDay, 0) * p.wageMult);
  const pct = Math.round(Math.abs(p.speedMult - 1) * 100);
  const speed = p.speedMult > 1 ? t('panels.staff.faster', { pct }) : p.speedMult < 1 ? t('panels.staff.slower', { pct }) : t('panels.staff.baseSpeed');
  return t('panels.staff.wageHint', { name: t(`panels.staff.wage.${level}`), total, speed });
}

/** "Lương Cao còn N ngày." under Mức lương while the High wage runs (today counted); mirrors highPriceLeftText. */
export function highWageLeftText(days: number): string {
  return t('panels.staff.highLeft', { days });
}

/** The notice the day the High wage ran out: only what the player can do. */
export const highWageEndedText = (): string => t('panels.staff.highEnded', { days: HIGH_WAGE_DAYS });

/** The notice's button. */
export const highWageResetText = (): string => t('panels.staff.highReset');

/** highWageEndedText and highWageResetText in Vietnamese, for tests and callers outside the panels area. */
export const HIGH_WAGE_ENDED_TEXT = formatMessage('vi', 'panels.staff.highEnded', { days: HIGH_WAGE_DAYS });
export const HIGH_WAGE_RESET_TEXT = formatMessage('vi', 'panels.staff.highReset');

/** A daily wage at the chosen Mức lương. */
const paid = (s: GameState, wage: number): number => Math.round(wage * wageMult(s));
/** The role choices, labelled in the current locale. */
const roleOptions = (): DropdownOption<StaffRole>[] => ROLE_ORDER.map((r) => ({ value: r, label: roleName(r), icon: ROLE_ICONS[r] }));

/** What a busy member is doing ("đang pha"). */
const taskText = (kind: StaffTaskKind): string => t(`panels.staff.task.${kind}`);

/** Avatar in the row's icon slot; the sim's `look` picks one of the drawn skin/hair pairs. */
function avatar(look: number): HTMLElement {
  return h('span', { class: 'item-icon' }, avatarIcon(look, { size: 32 }));
}

/** "Lương 200.000đ/ngày · tốc độ ×1,15": the meta line of a staff or candidate row. */
function staffMeta(wage: number, speed: number): string {
  // Two decimals always ("×1,10"), with the locale's decimal mark.
  const fixed = speed.toFixed(2);
  return t('panels.staff.meta', { wage, speed: currentLocale() === 'vi' ? fixed.replace('.', ',') : fixed });
}

/** " · chung máy nên còn 50%" (the space before the dot does not break, so no line starts with it) after a barista's speed when faster ones share the machines; empty at full speed. */
function crewShareText(state: GameState, member: Staff): string {
  const share = crewSpeedMult(state, member);
  return share < 1 ? `\u00a0· ${t('panels.staff.crewShare', { pct: Math.round(share * 100) })}` : '';
}

/** Shown above the candidates once someone brews, so it is read before a second barista is hired. */
export const crewRuleText = (): string => t('panels.staff.crewRule', { second: Math.round(baristaCrewSpeed(1) * 100), more: Math.round(baristaCrewSpeed(2) * 100) });

/** Trait chip: the name, with what it does as the tooltip. */
function traitChip(state: GameState, member: Staff): HTMLElement {
  const id = STAFF_TRAITS[staffTraitOf(state, member)].id;
  return h('span', { class: 'badge badge-neutral', attrs: { 'data-trait': id, title: traitDesc(id) }, text: traitName(id) });
}

/** Why the member cannot be trained, or null. Reads a copy when the save has no retention yet, so the panel never writes state. */
export function trainBlock(state: GameState, staffId: number): string | null {
  return messageText(trainBlockedMessage(state.retention ? state : { ...state }, staffId));
}

/** Experience toward the next level: whole minutes, the next threshold (null at the top level) and the 0..100 fill. */
export function expView(member: Staff): { exp: number; next: number | null; pct: number } {
  const level = staffLevel(member);
  const exp = Math.floor(staffExp(member));
  if (level >= MAX_STAFF_LEVEL) return { exp, next: null, pct: 100 };
  const next = STAFF_LEVEL_EXP[level]!;
  return { exp, next, pct: next > 0 ? Math.min(100, Math.round((exp / next) * 100)) : 100 };
}

/** "Đào tạo · 400.000đ · 3 Tem": the price of the next level on the button (no Tem in Chơi tự do). */
export function trainLabel(member: Staff, state?: Pick<GameState, 'mode'>): string {
  if (staffLevel(member) >= MAX_STAFF_LEVEL) return t('panels.staff.train');
  return t('panels.staff.trainLabel', { price: trainPriceText(member, state) });
}

/** "400.000đ · 3 Tem": the price of the next level, as trainLabel shows it. */
function trainPriceText(member: Staff, state?: Pick<GameState, 'mode'>): string {
  const cost = trainCost(member, state);
  return cost.tickets > 0 ? t('panels.staff.trainPriceTem', { money: cost.money, tickets: cost.tickets }) : t('panels.staff.trainPrice', { money: cost.money });
}

const WAGE_STEP_PCT = Math.round((PROMOTION_WAGE_MULT - 1) * 100);
const SPEED_STEP_PCT = Math.round(LEVEL_SPEED_STEP * 100);

const hex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;

/** CSS block figure of a uniform: hat, then the shirt with the apron on it. */
function uniformSwatch(u: Uniform): HTMLElement {
  const el = h(
    'span',
    { class: 'uniform-swatch', attrs: { 'aria-hidden': 'true', 'data-hat': u.hat } },
    h('span', { class: 'uni-hat' }),
    h('span', { class: 'uni-head' }),
    h('span', { class: 'uni-shirt' }, h('span', { class: 'uni-apron' })),
  );
  el.style.setProperty('--uni-shirt', hex(u.shirt));
  el.style.setProperty('--uni-hat', hex(u.hatColor));
  return el;
}

/**
 * Shows the candidates at the top of an open Nhân viên panel, focus on the
 * first Tuyển (#239, the tip's "Xem ứng viên"). On a phone held landscape with
 * large text that button can still lie under the sticky foot: the list then
 * moves up by what is missing, past the title.
 */
export function focusCandidates(container: ParentNode): void {
  container.querySelector('[data-section="candidates"]')?.scrollIntoView?.({ block: 'start' });
  const hire = container.querySelector<HTMLElement>('[data-candidate] [data-action="hire"]');
  const body = container.querySelector('.panel-body');
  const foot = body?.querySelector('.panel-foot');
  if (hire && body && foot) body.scrollTop += Math.max(0, Math.ceil(hire.getBoundingClientRect().bottom - foot.getBoundingClientRect().top));
  hire?.focus({ preventScroll: true });
}

/**
 * Brings the newest member's row to the top of an open Nhân viên panel (#239).
 * Where `toast` would then lie over a Tuyển button, the list moves down until
 * that button is clear of it (a phone held upright: the toast is over the panel).
 */
export function revealHired(container: ParentNode, toast: Element | null): void {
  [...container.querySelectorAll('li[data-staff]')].at(-1)?.scrollIntoView?.({ block: 'start' });
  const body = container.querySelector('.panel-body');
  if (!body || !toast) return;
  const t = toast.getBoundingClientRect();
  // Moving one button clear can bring the one above it under the toast: a few rounds at most.
  for (let i = 0; i < 4; i++) {
    const under = [...container.querySelectorAll('[data-action="hire"]')]
      .map((b) => b.getBoundingClientRect())
      .find((b) => b.bottom > t.top && b.top < t.bottom && b.right > t.left && b.left < t.right);
    if (!under) return;
    body.scrollTop -= Math.ceil(t.bottom - under.top);
  }
}

/** Role a new hire starts in: the one last night's tip asks for (tipHireRole), else the next free slot of the default plan. */
export function roleForHire(state: GameState): StaffRole {
  return tipHireRole(state) ?? rolePlan(null, state.staff.length + 1)[state.staff.length] ?? 'none';
}

/**
 * Nhân viên: staff with trait, level, experience bar, wage, speed, busy/free
 * badge, a role dropdown and in-place "Đào tạo" and "Cho nghỉ" confirms;
 * today's candidates with their trait and "Tuyển"; the
 * Auto-assign switch, the Mức lương choice and the Đồng phục grid. Wages are shown at the chosen
 * Mức lương. Usable in every phase; Mức lương changes only while preparing.
 */
export function renderStaffPanel(body: HTMLElement, ctx: PanelContext): PanelHandle {
  const w = new Watcher<GameState>();
  let rowsW = new Watcher<GameState>();
  const refresh = (s: GameState): void => {
    w.run(s);
    rowsW.run(s);
  };
  const send = sender(ctx, refresh);

  const autoId = 'staff-auto-label';
  const auto = toggle(t('panels.staff.autoAssign'), t('panels.staff.autoOn'), t('panels.staff.autoOff'), (next) => send({ type: 'set_auto_assign', enabled: next }));
  auto.el.removeAttribute('aria-label');
  auto.el.setAttribute('aria-labelledby', autoId);
  w.watch(
    (s) => !!s.autoAssign,
    (on) => auto.set(on),
  );

  const staffList = h('ul', { class: 'stack', attrs: { 'aria-label': t('panels.staff.working') } });
  const candList = h('ul', { class: 'stack', attrs: { 'aria-label': t('panels.staff.candidates') } });
  const wages = h('b');
  // Includes the wages still owed to staff fired after opening (settleDay pays both).
  w.text(wages, (s) => money(totalWages(s) + (s.today.firedWages ?? 0)));

  // Mức lương: a trade-off set in place; the hint gives the day's wage bill and work speed.
  const wageTitleId = uid('wage-policy');
  // Set while preparing only; once open the choice is locked with the reason under it.
  const wageSeg = segmented(t('panels.staff.wageTitle'), 'wage', wageOptions(), (level) => {
    const s = ctx.getState();
    if (s && canChangePolicy(s)) send({ type: 'set_policy', policy: 'wage', level });
    else if (s) wageSeg.set(policyLevel(s, 'wage'));
  });
  wageSeg.el.removeAttribute('aria-label');
  wageSeg.el.setAttribute('aria-labelledby', wageTitleId);
  const wageHint = h('p', { class: 'item-meta', attrs: { 'data-hint': 'wage' } });
  const wageWhy = reasonLine(false);
  // E-29: days of High wage left while it runs; the day it ran out, a notice with a button that sets it again (as Mức giá, E-28).
  const wageLeft = h('p', { class: 'item-meta', hidden: true, attrs: { 'data-hint': 'wage-left' } });
  const wageResetBtn = h('button', {
    class: 'btn btn-secondary btn-sm',
    attrs: { type: 'button', 'data-action': 'wage-high-again' },
    text: highWageResetText(),
    on: { click: () => send({ type: 'set_policy', policy: 'wage', level: 'high' }) },
  });
  const wageEnded = h('div', { class: 'reason', hidden: true, attrs: { 'data-notice': 'wage-ended', role: 'status' } }, h('p', { text: highWageEndedText() }), wageResetBtn);
  w.watch(
    (s) => `${highDaysLeft(s, 'wage') ?? ''}|${highWageJustEnded(s)}|${canChangePolicy(s)}`,
    (_, s) => {
      const left = highDaysLeft(s, 'wage');
      wageLeft.hidden = left === null;
      wageLeft.textContent = left === null ? '' : highWageLeftText(left);
      // Setting a wage only works while preparing, so the notice shows then.
      wageEnded.hidden = !(highWageJustEnded(s) && canChangePolicy(s));
    },
  );
  w.watch(
    (s) => canChangePolicy(s),
    (_, s) => lockPolicyChoice(wageSeg.el, wageWhy, s, 'wage'),
  );
  w.watch(
    (s) => `${policyLevel(s, 'wage')}|${s.staff.map((m) => m.wagePerDay).join()}`,
    (_, s) => {
      const level = policyLevel(s, 'wage');
      wageSeg.set(level);
      wageHint.textContent = wagePolicyHint(s, level);
    },
  );
  const wageRow = h(
    'div',
    { class: 'setting', attrs: { 'data-policy': 'wage' } },
    h('div', { class: 'setting-text' }, h('p', { class: 'item-title', id: wageTitleId }, ...withIcon('i-coin', t('panels.staff.wageTitle'), 24)), wageHint, wageLeft, wageEnded, wageWhy),
    wageSeg.el,
  );
  const teamCount = h('span');
  w.text(teamCount, (s) => t('panels.staff.team', { n: s.staff.length, max: maxStaff(s) }));

  // The barista crew rule: read before a second barista is hired, so it sits right above the candidates.
  const crewRule = h('p', { class: 'intro', hidden: true, attrs: { 'data-hint': 'crew' }, text: crewRuleText() });
  w.watch(
    (s) => s.staff.some((m) => m.role === 'barista'),
    (brewing) => (crewRule.hidden = !brewing),
  );

  // #239: a hire while the shop is open still costs the whole day (settleDay); said before Tuyển, not after.
  const fullWage = h('p', { class: 'intro', hidden: true, attrs: { 'data-hint': 'full-wage' }, text: t('panels.staff.fullWage') });
  w.watch(
    (s) => isOpen(s),
    (open) => (fullWage.hidden = !open),
  );

  function staffRow(member: Staff, state: GameState): HTMLElement {
    const badge = h('span');
    const meta = h('p', { class: 'item-meta' });
    const levelText = h('span');
    const why = reasonLine(false);
    const trainWhy = reasonLine(false);
    const dd = dropdown<StaffRole>(t('panels.staff.roleOf', { name: personName(member.name) }), roleOptions(), (role) => send({ type: 'assign_role', staffId: member.id, role }));
    dd.el.setAttribute('data-staff', String(member.id));
    const fireBtn = h('button', { class: 'btn btn-danger btn-sm', attrs: { type: 'button', 'data-action': 'fire', 'aria-label': t('panels.staff.fireAria', { name: personName(member.name) }) }, text: t('panels.staff.fire') });
    const trainBtn = h('button', { class: 'btn btn-secondary btn-sm', attrs: { type: 'button', 'data-action': 'train' } });
    const barFill = h('span');
    const bar = h('div', { class: 'progress', attrs: { role: 'progressbar', 'aria-label': t('panels.staff.expOf', { name: personName(member.name) }), 'aria-valuemin': '0', 'aria-valuemax': '100' } }, barFill);
    const li = h(
      'li',
      { class: 'item item-row', attrs: { 'data-staff': member.id } },
      avatar(member.look),
      h('div', { class: 'item-text' }, h('p', { class: 'item-title', text: personName(member.name) }), meta),
      h('span', { class: 'item-status' }, badge),
      h('div', { class: 'item-control' }, dd.el, fireBtn),
      // Third line: trait, level and experience, then Đào tạo, the bar and the reasons.
      h('div', { class: 'item-actions' }, h('p', { class: 'item-meta' }, traitChip(state, member), ' ', levelText), trainBtn, bar, why, trainWhy),
    );
    trainBtn.addEventListener('click', () => {
      const s = ctx.getState();
      const m = s?.staff.find((x) => x.id === member.id);
      if (!s || !m || isAriaDisabled(trainBtn)) return;
      trainBtn.hidden = true;
      li.append(
        inlineConfirm(
          t('panels.staff.trainConfirm', { name: personName(m.name), level: staffLevel(m) + 1, wage: WAGE_STEP_PCT, speed: SPEED_STEP_PCT }),
          t('panels.staff.train'),
          'btn-primary',
          () => {
            // The row is not rebuilt on training, so bring Đào tạo back for the next level.
            trainBtn.hidden = false;
            trainBtn.focus();
            keepFocus(li, body, () => send({ type: 'train_staff', staffId: member.id }));
          },
          () => {
            trainBtn.hidden = false;
            trainBtn.focus();
          },
        ),
      );
    });
    rowsW.watch(
      (s) => {
        const m = s.staff.find((x) => x.id === member.id);
        return m ? `${staffLevel(m)}|${Math.floor(staffExp(m))}|${m.wagePerDay}|${trainBlock(s, m.id) ?? ''}|${s.phase === 'preparation' ? 1 : 0}` : '';
      },
      (_, s) => {
        const m = s.staff.find((x) => x.id === member.id);
        if (!m) return;
        const level = staffLevel(m);
        const { exp, next, pct } = expView(m);
        // Enough XP for the next level: say training is open (only while preparing, as train_staff) and
        // lift Đào tạo to the main button (UX-607).
        const ready = next !== null && exp >= next;
        const readyKey = s.phase === 'preparation' ? 'panels.staff.expReady' : 'panels.staff.expReadyPrep';
        const expText = next === null ? t('panels.staff.expMax') : ready ? t(readyKey, { level: level + 1 }) : t('panels.staff.exp', { exp, next });
        levelText.textContent = t('panels.staff.level', { level, max: MAX_STAFF_LEVEL, exp: expText });
        barFill.style.width = `${pct}%`;
        bar.setAttribute('aria-valuenow', String(pct));
        bar.setAttribute('aria-valuetext', t('panels.staff.levelAria', { level, max: MAX_STAFF_LEVEL, exp: expText }));
        trainBtn.textContent = trainLabel(m, s);
        trainBtn.setAttribute(
          'aria-label',
          level >= MAX_STAFF_LEVEL ? t('panels.staff.trainAria', { name: personName(m.name) }) : t('panels.staff.trainAriaNext', { name: personName(m.name), level: level + 1, price: trainPriceText(m, s) }),
        );
        const block = trainBlock(s, m.id);
        trainBtn.classList.toggle('btn-primary', ready && !block);
        trainBtn.classList.toggle('btn-secondary', !(ready && !block));
        setAriaDisabled(trainBtn, !!block);
        setReason(trainWhy, trainBtn, block ? `${block}.` : null);
      },
    );
    fireBtn.addEventListener('click', () => {
      fireBtn.hidden = true;
      // Once the doors opened the wage is owed for today (fireStaff).
      const phase = ctx.getState()?.phase;
      const wage = t(phase === 'preparation' || phase === 'report' ? 'panels.staff.noWageToday' : 'panels.staff.wageToday');
      li.append(
        inlineConfirm(
          t('panels.staff.fireConfirm', { name: personName(member.name), wage }),
          t('panels.staff.fire'),
          'btn-danger',
          () => keepFocus(li, body, () => send({ type: 'fire_staff', staffId: member.id })),
          () => {
            fireBtn.hidden = false;
            fireBtn.focus();
          },
        ),
      );
    });
    rowsW.watch(
      (s) => {
        const m = s.staff.find((x) => x.id === member.id);
        return m ? `${m.role}|${m.busy ? 1 : 0}|${m.task?.kind ?? ''}|${s.autoAssign ? 1 : 0}|${s.staff.map((x) => x.role).join()}|${paid(s, m.wagePerDay)}|${crewSpeedMult(s, m)}` : '';
      },
      (_, s) => {
        const m = s.staff.find((x) => x.id === member.id);
        if (!m) return;
        badge.className = m.busy ? 'badge badge-warn' : 'badge badge-ok';
        setIconText(badge, m.busy ? 'i-busy' : 'i-free', t(m.busy ? 'panels.staff.busy' : 'panels.staff.free'));
        meta.textContent = `${staffMeta(paid(s, m.wagePerDay), m.speed)}${crewShareText(s, m)}${m.busy && m.task ? `\u00a0· ${taskText(m.task.kind)}` : ''}`;
        const others: Partial<Record<StaffRole, string>> = {};
        for (const r of ROLE_ORDER) {
          const names = s.staff.filter((x) => x.id !== m.id && x.role === r).map((x) => personName(x.name));
          others[r] = names.length > 0 ? t(r === 'barista' ? 'panels.staff.othersBrew' : 'panels.staff.othersOn', { names: names.join(', ') }) : t(r === 'none' ? 'panels.staff.noneDoes' : 'panels.staff.roleOpen');
        }
        dd.setNotes(others);
        const autoOn = !!s.autoAssign;
        dd.set(m.role, {
          disabled: autoOn,
          warn: !autoOn && m.role === 'none',
          display: autoOn
            ? { icon: 'i-auto', text: t('panels.staff.autoRole', { role: roleName(m.role) }) }
            : m.role === 'none'
              ? { icon: 'i-warning', text: t('panels.staff.noRole') }
              : undefined,
        });
        setReason(why, dd.button, autoOn ? t('panels.staff.autoWhy') : null);
      },
    );
    return li;
  }

  function candidateRow(c: Staff, state: GameState): HTMLElement {
    const hire = h('button', { class: 'btn btn-primary btn-sm', attrs: { type: 'button', 'data-action': 'hire', 'aria-label': t('panels.staff.hireAria', { name: personName(c.name) }) }, text: t('panels.staff.hire') });
    const why = reasonLine(false);
    hire.addEventListener('click', () => {
      const s = ctx.getState();
      if (!s || isAriaDisabled(hire)) return;
      keepFocus(li, body, () => send({ type: 'hire_staff', candidateId: c.id, role: roleForHire(s) }));
    });
    rowsW.watch(
      (s) => (s.staff.length >= maxStaff(s) ? maxStaff(s) : 0),
      (cap) => {
        setAriaDisabled(hire, cap > 0);
        setReason(why, hire, cap > 0 ? t('panels.staff.full', { cap }) : null);
      },
    );
    const meta = h('p', { class: 'item-meta' });
    rowsW.text(meta, (s) => staffMeta(paid(s, c.wagePerDay), c.speed));
    const li = h(
      'li',
      { class: 'item item-row', attrs: { 'data-candidate': c.id } },
      avatar(c.look),
      h('div', { class: 'item-text' }, h('p', { class: 'item-title', text: personName(c.name) }), meta),
      hire,
      h('div', { class: 'item-actions' }, h('p', { class: 'item-meta' }, traitChip(state, c)), why),
    );
    return li;
  }

  // Đồng phục: one in-place button per uniform. Worn = bold border + aria-pressed,
  // locked = disabled with "Cấp N" in place of the name; the cells are never rebuilt.
  const uniformTitleId = uid('uniform-title');
  const uniformGrid = h(
    'div',
    { class: 'uniform-grid', attrs: { role: 'group', 'aria-labelledby': uniformTitleId } },
    ...UNIFORMS.map((u) => {
      const label = h('span', { class: 'uniform-name' });
      const btn = h('button', { class: 'uniform-opt', attrs: { type: 'button', 'data-uniform': u.id, 'aria-pressed': 'false' } }, uniformSwatch(u), label);
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        send({ type: 'set_uniform', uniformId: u.id });
      });
      w.watch(
        (s) => `${uniformOf(s).id === u.id ? 1 : 0}|${s.shopLevel >= u.unlockLevel ? 1 : 0}`,
        (_, s) => {
          const open = s.shopLevel >= u.unlockLevel;
          btn.setAttribute('aria-pressed', String(open && uniformOf(s).id === u.id));
          btn.disabled = !open;
          label.textContent = open ? uniformName(u.id) : t('panels.staff.uniformLevel', { level: u.unlockLevel });
          if (open) btn.removeAttribute('aria-label');
          else btn.setAttribute('aria-label', t('panels.staff.uniformLocked', { level: u.unlockLevel, name: uniformName(u.id) }));
        },
      );
      return btn;
    }),
  );

  // Rows are rebuilt only when someone joins or leaves, so an open dropdown survives frame updates.
  w.watch(
    (s) => `${s.staff.map((m) => m.id).join()}|${s.candidates.map((c) => c.id).join()}`,
    (_, s) => {
      rowsW = new Watcher<GameState>();
      if (s.staff.length === 0) {
        setChildren(
          staffList,
          h(
            'li',
            { class: 'empty' },
            icon('i-chef', { size: 48 }),
            h('p', { class: 'item-title', text: t('panels.staff.emptyTitle') }),
            h('p', { class: 'item-meta', text: t('panels.staff.emptyText') }),
          ),
        );
      } else setChildren(staffList, ...s.staff.map((m) => staffRow(m, s)));
      if (s.candidates.length === 0) setChildren(candList, h('li', { class: 'item-meta', text: t('panels.staff.noCandidates') }));
      else setChildren(candList, ...s.candidates.map((c) => candidateRow(c, s)));
      rowsW.run(s);
    },
  );

  body.append(
    h(
      'div',
      { class: 'prep' },
      h(
        'div',
        { class: 'setting' },
        h('div', { class: 'setting-text' }, h('p', { class: 'item-title', id: autoId }, ...withIcon('i-auto', t('panels.staff.autoAssign'), 24)), h('p', { class: 'item-meta', text: t('panels.staff.autoHint') })),
        auto.el,
      ),
      wageRow,
      wayRow(w, wageRow),
      h('p', { class: 'intro intro-icon' }, icon('i-people', { size: 16 }), teamCount),
      staffList,
      h('h3', { class: 'section-title', attrs: { 'data-section': 'candidates' }, text: t('panels.staff.candidates') }),
      fullWage,
      crewRule,
      candList,
      h('h3', { class: 'section-title', id: uniformTitleId, text: t('panels.staff.uniforms') }),
      h('p', { class: 'intro', text: t('panels.staff.uniformIntro') }),
      uniformGrid,
      h('div', { class: 'panel-foot' }, h('div', { class: 'foot-sum' }, h('span', { text: t('panels.staff.wagesPerDay') }), wages)),
    ),
  );
  const state = ctx.getState();
  if (state) refresh(state);
  return { update: refresh };
}
