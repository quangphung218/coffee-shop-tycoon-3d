import { DIFFICULTIES } from '../../sim/data/difficulty';
import { MULT_CHOICES, SANDBOX_DIFFICULTY, SEED_MAX, START_MONEY_CHOICES, customFromChoice, multText, parseSeed, type CustomMult } from '../../sim/custom';
import { formatMessage } from '../../i18n/format';
import type { MessageKey } from '../../i18n/vi';
import type { CustomGame, Difficulty } from '../../sim/types';
import { copyText, seedCopyText } from '../core/clipboard';
import { h, setChildren, uid, type Child } from '../core/dom';
import { t } from '../core/i18n';
import { difficultyName } from '../core/names';
import { icon, type IconId } from '../core/icons';
import { money } from '../core/l10n';
import { SceneGate } from '../core/sceneGate';
import { screenLayer, type Screen } from '../core/screens';
import { SHOP_NAME_MAX, SHOP_NAME_MIN, nameError, validateShopName } from '../core/shopName';
import { storageBlockedLine } from './mainMenu';

export { SHOP_NAME_MAX, SHOP_NAME_MIN, validateShopName };

const DIFFICULTY_TEXT: Record<Difficulty, { icon: IconId; note: MessageKey }> = {
  easy: { icon: 'i-easy', note: 'screens.newGame.easyNote' },
  normal: { icon: 'i-cup-hot', note: 'screens.newGame.normalNote' },
  hard: { icon: 'i-flame', note: 'screens.newGame.hardNote' },
};

/** Radio value of the fourth choice, Chơi tự do (#136). */
export const SANDBOX_CHOICE = 'sandbox';
/** The seed error in Vietnamese, for tests; the form calls seedError(). */
export const SEED_ERROR = formatMessage('vi', 'screens.newGame.seedError', { max: String(SEED_MAX) });
const seedError = (): string => t('screens.newGame.seedError', { max: String(SEED_MAX) });

/** How the new game starts besides its name and difficulty (#136). */
export interface NewGameStart {
  seed: number;
  sandbox: boolean;
  custom: CustomGame | null;
}

export interface NewGameActions {
  onStart(shopName: string, difficulty: Difficulty, start: NewGameStart): void;
  onBack(): void;
  /** True when saves live in memory only (storage blocked, #85): the form says the run ends with the tab. */
  storageBlocked?(): boolean;
  /** A fresh random seed for the Tuỳ chỉnh field; Date.now() when omitted. */
  randomSeed?(): number;
  /** The name as it is typed, for the sign on the street (#263). */
  onName?(name: string): void;
}

/**
 * What the player put in the form, kept across a rebuild of it (#134: a
 * language change rebuilds the screens). `name` is null while it is still the
 * default name, so the default follows the new language.
 */
export interface NewGameCarry {
  name: string | null;
  /** The typed seed; null while the field shows the random one. */
  seed: string | null;
  difficulty: string;
  startMoney: string;
  customerMult: string;
  patienceMult: string;
  customOpen: boolean;
}

export interface NewGameScreen extends Screen {
  carry(): NewGameCarry;
  restore(carry: NewGameCarry): void;
  /** Goes on with a name typed on the Main Menu (#263). */
  setName(name: string): void;
  /** The name in the field, the default one too (carry() leaves that out). */
  getName(): string;
}

/**
 * New Game form: shop name with inline validation, Easy/Normal/Hard/Chơi tự do
 * with starting money, and a collapsed Tuỳ chỉnh with the seed, start money and
 * the customer and patience multipliers.
 */
export function createNewGame(actions: NewGameActions, scene: SceneGate = new SceneGate()): NewGameScreen {
  const inputId = uid('shop-name');
  const hintId = uid('shop-hint');
  const countId = uid('shop-count');
  const errId = uid('shop-err');
  const titleId = uid('ng-title');
  /** The default shop name in the language the form is built in. */
  const defaultName = t('screens.newGame.defaultName');

  const input = h('input', {
    class: 'input',
    id: inputId,
    attrs: { type: 'text', name: 'shop-name', maxlength: SHOP_NAME_MAX, autocomplete: 'off', 'aria-describedby': `${hintId} ${countId}` },
    props: { value: defaultName },
  });
  const count = h('span', { class: 'hint', id: countId });
  const errMsg = h('span', { class: 'error-msg', id: errId, hidden: true }, icon('i-error', { size: 16 }), t('screens.newGame.error', { message: nameError() }));
  const field = h(
    'div',
    { class: 'field' },
    h('label', { class: 'label', attrs: { for: inputId }, text: t('screens.newGame.name') }),
    h('span', { class: 'hint', id: hintId, text: t('screens.newGame.nameHint', { min: SHOP_NAME_MIN, max: SHOP_NAME_MAX }) }),
    errMsg,
    input,
    count,
  );
  const summaryTitle = h('h3', {});
  const summaryList = h('ul', {});
  const summary = h('div', { class: 'error-summary', hidden: true, attrs: { role: 'alert', tabindex: -1 } }, summaryTitle, summaryList);
  function summaryLink(text: string, target: HTMLInputElement): HTMLElement {
    return h('li', {}, h('a', { attrs: { href: `#${target.id}` }, text, on: { click: (e) => {
      e.preventDefault();
      if (target === seedInput) custom.open = true;
      target.focus();
    } } }));
  }
  /** Lists the fields still wrong; hidden when none is. */
  function syncSummary(): void {
    const items: HTMLElement[] = [];
    if (field.classList.contains('field-error')) items.push(summaryLink(nameError(), input));
    if (seedField.classList.contains('field-error')) items.push(summaryLink(seedError(), seedInput));
    summary.hidden = items.length === 0;
    setChildren(summaryTitle, icon('i-warning'), t('screens.newGame.fixBefore', { n: items.length }));
    setChildren(summaryList, ...items);
  }

  const radios: HTMLInputElement[] = [];
  const choice = (value: string, title: Child[], meta: Child[]): HTMLElement => {
    const radio = h('input', { attrs: { type: 'radio', name: 'difficulty', value }, props: { checked: value === 'normal' } });
    radios.push(radio);
    return h('label', { class: 'choice' }, radio, h('span', { class: 'choice-title' }, ...title), ...meta, h('span', { class: 'choice-check' }, icon('i-check', { size: 16 }), t('screens.newGame.chosen')));
  };
  const choices = (Object.keys(DIFFICULTIES) as Difficulty[]).map((id) => {
    const def = DIFFICULTIES[id];
    return choice(id, [icon(DIFFICULTY_TEXT[id].icon), difficultyName(id)], [
      h('span', { class: 'choice-meta', attrs: { 'data-start-money': def.startMoney }, text: t('screens.newGame.startMoney', { money: def.startMoney }) }),
      h('span', { class: 'choice-meta', text: t(DIFFICULTY_TEXT[id].note) }),
    ]);
  });
  choices.push(
    choice(SANDBOX_CHOICE, [icon('i-sparkle'), t('screens.newGame.sandbox')], [
      h('span', { class: 'choice-meta', text: t('screens.newGame.sandboxMeta') }),
      h('span', { class: 'choice-meta', text: t('screens.newGame.sandboxNote') }),
    ]),
  );
  /** The chosen radio: a difficulty, or Chơi tự do on SANDBOX_DIFFICULTY's numbers. */
  function chosen(): { difficulty: Difficulty; sandbox: boolean } {
    const value = radios.find((r) => r.checked)?.value ?? 'normal';
    if (value === SANDBOX_CHOICE) return { difficulty: SANDBOX_DIFFICULTY, sandbox: true };
    return { difficulty: value in DIFFICULTIES ? (value as Difficulty) : 'normal', sandbox: false };
  }

  // Tuỳ chỉnh (#136): collapsed; the seed shows the random one the game would use.
  const seedId = uid('seed');
  const seedHintId = uid('seed-hint');
  const seedErrId = uid('seed-err');
  const moneyId = uid('start-money');
  const seedInput = h('input', {
    class: 'input',
    id: seedId,
    attrs: { type: 'text', name: 'seed', inputmode: 'numeric', maxlength: 10, autocomplete: 'off', spellcheck: 'false', 'aria-describedby': seedHintId },
  });
  const seedErr = h('span', { class: 'error-msg', id: seedErrId, hidden: true }, icon('i-error', { size: 16 }), t('screens.newGame.error', { message: seedError() }));
  const copyStatus = h('span', { class: 'hint', attrs: { role: 'status', 'data-seed-status': '' } });
  const copyBtn = h('button', { class: 'btn btn-secondary', attrs: { type: 'button', 'data-action': 'copy-seed' } }, t('screens.newGame.copy'));
  copyBtn.addEventListener('click', () => {
    const seed = parseSeed(seedInput.value);
    if (seed === null) {
      setSeedError(true);
      syncSummary();
      seedInput.focus();
      return;
    }
    void copyText(String(seed)).then((ok) => {
      copyStatus.textContent = seedCopyText(seed, ok);
    });
  });
  const seedField = h(
    'div',
    { class: 'field' },
    h('label', { class: 'label', attrs: { for: seedId }, text: 'Seed' }),
    h('span', { class: 'hint', id: seedHintId, text: t('screens.newGame.seedHint') }),
    seedErr,
    h('div', { class: 'seed-row' }, seedInput, copyBtn),
    copyStatus,
  );
  const moneySelect = h('select', { class: 'input', id: moneyId, attrs: { name: 'start-money' } });
  const moneyDefault = h('option', { attrs: { value: '' } });
  moneySelect.append(moneyDefault, ...START_MONEY_CHOICES.map((m) => h('option', { attrs: { value: String(m) }, text: money(m) })));
  const syncMoneyDefault = (): void => {
    moneyDefault.textContent = t('screens.newGame.moneyDefault', { money: DIFFICULTIES[chosen().difficulty].startMoney });
  };
  for (const r of radios) r.addEventListener('change', syncMoneyDefault);
  const moneyField = h('div', { class: 'field' }, h('label', { class: 'label', attrs: { for: moneyId }, text: t('screens.newGame.money') }), moneySelect);
  /** "Lượng khách", "Kiên nhẫn": ×0,5…×2 on top of the difficulty's own, ×1 first (kept). */
  const multSelect = (key: CustomMult): HTMLSelectElement => {
    const select = h('select', { class: 'input', id: uid(`ng-${key}`), attrs: { name: key } });
    select.append(...MULT_CHOICES.map((m) => h('option', { attrs: { value: String(m) }, text: m === 1 ? t('screens.newGame.multDefault', { mult: multText(m) }) : multText(m) })));
    select.value = '1';
    return select;
  };
  const multSelects: Record<CustomMult, HTMLSelectElement> = { customerMult: multSelect('customerMult'), patienceMult: multSelect('patienceMult') };
  const multField = (key: CustomMult, label: string): HTMLElement =>
    h('div', { class: 'field' }, h('label', { class: 'label', attrs: { for: multSelects[key].id }, text: label }), multSelects[key]);
  const custom = h(
    'details',
    { class: 'keys-details ng-custom' },
    h('summary', {}, icon('i-chevron-down', { size: 16 }), t('screens.newGame.custom')),
    h(
      'div',
      { class: 'stack', attrs: { style: 'margin-top:var(--space-3);gap:var(--space-4)' } },
      seedField,
      moneyField,
      multField('customerMult', t('screens.newGame.customers')),
      multField('patienceMult', t('screens.newGame.patience')),
    ),
  );

  /** True once the player typed in the seed: the field then keeps it across visits until a game starts. */
  let seedEdited = false;
  seedInput.addEventListener('input', () => {
    seedEdited = true;
    copyStatus.textContent = '';
    if (seedField.classList.contains('field-error') && parseSeed(seedInput.value) !== null) {
      setSeedError(false);
      syncSummary();
    }
  });
  function setSeedError(bad: boolean): void {
    seedField.classList.toggle('field-error', bad);
    seedErr.hidden = !bad;
    if (bad) {
      seedInput.setAttribute('aria-invalid', 'true');
      seedInput.setAttribute('aria-describedby', `${seedHintId} ${seedErrId}`);
    } else {
      seedInput.removeAttribute('aria-invalid');
      seedInput.setAttribute('aria-describedby', seedHintId);
    }
  }

  function setError(message: string | null): void {
    const bad = message !== null;
    field.classList.toggle('field-error', bad);
    errMsg.hidden = !bad;
    syncSummary();
    if (bad) {
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', `${hintId} ${errId} ${countId}`);
    } else {
      input.removeAttribute('aria-invalid');
      input.setAttribute('aria-describedby', `${hintId} ${countId}`);
    }
  }

  function updateCount(): void {
    count.textContent = t('screens.newGame.count', { n: [...input.value.trim()].length, max: SHOP_NAME_MAX });
  }

  input.addEventListener('input', () => {
    updateCount();
    actions.onName?.(input.value);
    // Clear the error as soon as the name becomes valid; new errors wait for submit or blur.
    if (!field.classList.contains('field-error')) return;
    if (validateShopName(input.value) === null) setError(null);
  });
  input.addEventListener('blur', () => {
    if (input.value.length > 0) setError(validateShopName(input.value));
  });

  const blocked = storageBlockedLine();
  blocked.hidden = true;

  const startBtn = h('button', { class: 'btn btn-primary', attrs: { type: 'submit' } }, t('screens.newGame.start'), icon('i-forward'));
  // Starting drops straight into the shop, so the tap waits for the 3D scene.
  scene.bind(startBtn);

  const form = h(
    'form',
    { class: 'card w-form', attrs: { 'aria-labelledby': titleId, novalidate: true } },
    h('h2', { id: titleId }, icon('i-sparkle', { size: 32 }), t('screens.menu.newGame')),
    h('p', { class: 'card-sub', text: t('screens.newGame.sub') }),
    h(
      'div',
      { class: 'stack', attrs: { style: 'margin-top:var(--space-6);gap:var(--space-6)' } },
      summary,
      field,
      h('fieldset', {}, h('legend', { text: t('screens.newGame.difficulty') }), h('div', { class: 'choice-grid' }, ...choices)),
      custom,
    ),
    blocked,
    scene.statusLine(),
    h(
      'div',
      { class: 'foot' },
      h('button', { class: 'btn btn-secondary', attrs: { type: 'button' }, on: { click: () => actions.onBack() } }, icon('i-back'), t('screens.common.back')),
      startBtn,
    ),
  );
  /** Starts with what the form holds; false, with the errors shown, when it cannot. `check` only looks. */
  function start(check = false): boolean {
    const error = validateShopName(input.value);
    const seed = parseSeed(seedInput.value);
    setSeedError(seed === null);
    setError(error);
    if (error || seed === null) {
      if (seed === null) custom.open = true;
      summary.focus();
      return false;
    }
    if (check) return true;
    const { difficulty, sandbox } = chosen();
    const startMoney = moneySelect.value === '' ? null : Number(moneySelect.value);
    seedEdited = false;
    const picked = customFromChoice(difficulty, {
      startMoney,
      customerMult: Number(multSelects.customerMult.value),
      patienceMult: Number(multSelects.patienceMult.value),
    });
    actions.onStart(input.value.trim(), difficulty, { seed, sandbox, custom: picked });
    return true;
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    // Enter in the name field submits too. Errors show now; a good form waits for
    // the scene, and is read again then, as the player may have typed on.
    if (scene.state.status !== 'error' && start(true)) scene.enter(startBtn, () => void start());
  });

  const el = screenLayer(form, { label: t('screens.menu.newGame') });
  return {
    el,
    onShow: () => {
      setSeedError(false);
      setError(null);
      updateCount();
      actions.onName?.(input.value);
      syncMoneyDefault();
      copyStatus.textContent = '';
      if (!seedEdited) seedInput.value = String((actions.randomSeed?.() ?? Date.now()) >>> 0);
      blocked.hidden = !(actions.storageBlocked?.() ?? false);
    },
    initialFocus: () => input,
    onEscape: () => {
      actions.onBack();
      return true;
    },
    setName: (name) => {
      input.value = name;
    },
    getName: () => input.value,
    carry: () => ({
      name: input.value === defaultName ? null : input.value,
      seed: seedEdited ? seedInput.value : null,
      difficulty: radios.find((r) => r.checked)?.value ?? 'normal',
      startMoney: moneySelect.value,
      customerMult: multSelects.customerMult.value,
      patienceMult: multSelects.patienceMult.value,
      customOpen: custom.open,
    }),
    restore: (c) => {
      if (c.name !== null) input.value = c.name;
      if (c.seed !== null) {
        seedInput.value = c.seed;
        seedEdited = true;
      }
      for (const r of radios) r.checked = r.value === c.difficulty;
      moneySelect.value = c.startMoney;
      multSelects.customerMult.value = c.customerMult;
      multSelects.patienceMult.value = c.patienceMult;
      custom.open = c.customOpen;
      updateCount();
      syncMoneyDefault();
      syncSummary();
    },
  };
}
