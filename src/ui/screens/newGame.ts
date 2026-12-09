import { DIFFICULTIES } from '../../sim/data/difficulty';
import { MULT_CHOICES, SANDBOX_DIFFICULTY, SEED_MAX, START_MONEY_CHOICES, customFromChoice, multText, parseSeed, type CustomMult } from '../../sim/custom';
import type { CustomGame, Difficulty } from '../../sim/types';
import { copyText, seedCopyText } from '../core/clipboard';
import { h, isAriaDisabled, setChildren, uid, type Child } from '../core/dom';
import { formatMoney } from '../core/format';
import { icon, type IconId } from '../core/icons';
import { SceneGate } from '../core/sceneGate';
import { screenLayer, type Screen } from '../core/screens';
import { storageBlockedLine } from './mainMenu';

export const SHOP_NAME_MIN = 1;
export const SHOP_NAME_MAX = 24;

const NAME_ERROR = `Nhập tên quán, từ ${SHOP_NAME_MIN} đến ${SHOP_NAME_MAX} ký tự`;

/** Returns the error message for a shop name, or null when it is fine. Spaces at the ends do not count. */
export function validateShopName(name: string): string | null {
  const length = [...name.trim()].length;
  return length < SHOP_NAME_MIN || length > SHOP_NAME_MAX ? NAME_ERROR : null;
}

const DIFFICULTY_TEXT: Record<Difficulty, { icon: IconId; note: string }> = {
  easy: { icon: 'i-easy', note: 'Khách đông và kiên nhẫn hơn, giá nhập rẻ' },
  normal: { icon: 'i-cup-hot', note: 'Cân bằng, nên chọn lần đầu' },
  hard: { icon: 'i-flame', note: 'Khách khó tính, giá nhập cao hơn' },
};

/** Radio value of the fourth choice, Chơi tự do (#136). */
export const SANDBOX_CHOICE = 'sandbox';
export const SANDBOX_TITLE = 'Chơi tự do';
export const SANDBOX_META = 'Mở hết món, nâng cấp, dụng cụ. Không phá sản';
export const SANDBOX_NOTE = 'Không có mục tiêu tuần, thử thách, thành tích, Tem';
export const SEED_ERROR = `Seed là số nguyên từ 0 đến ${SEED_MAX}`;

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
}

/**
 * New Game form: shop name with inline validation, Easy/Normal/Hard/Chơi tự do
 * with starting money, and a collapsed Tuỳ chỉnh with the seed, start money and
 * the customer and patience multipliers.
 */
export function createNewGame(actions: NewGameActions, scene: SceneGate = new SceneGate()): Screen {
  const inputId = uid('shop-name');
  const hintId = uid('shop-hint');
  const countId = uid('shop-count');
  const errId = uid('shop-err');
  const titleId = uid('ng-title');

  const input = h('input', {
    class: 'input',
    id: inputId,
    attrs: { type: 'text', name: 'shop-name', maxlength: SHOP_NAME_MAX, autocomplete: 'off', 'aria-describedby': `${hintId} ${countId}` },
    props: { value: 'Cà Phê Gió Mùa' },
  });
  const count = h('span', { class: 'hint', id: countId });
  const errMsg = h('span', { class: 'error-msg', id: errId, hidden: true }, icon('i-error', { size: 16 }), `Lỗi: ${NAME_ERROR}`);
  const field = h(
    'div',
    { class: 'field' },
    h('label', { class: 'label', attrs: { for: inputId }, text: 'Tên quán' }),
    h('span', { class: 'hint', id: hintId, text: `${SHOP_NAME_MIN}–${SHOP_NAME_MAX} ký tự. Hiện trên biển hiệu, báo cáo và bản lưu.` }),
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
    if (field.classList.contains('field-error')) items.push(summaryLink(NAME_ERROR, input));
    if (seedField.classList.contains('field-error')) items.push(summaryLink(SEED_ERROR, seedInput));
    summary.hidden = items.length === 0;
    setChildren(summaryTitle, icon('i-warning'), `Cần sửa ${items.length} mục trước khi bắt đầu`);
    setChildren(summaryList, ...items);
  }

  const radios: HTMLInputElement[] = [];
  const choice = (value: string, title: Child[], meta: Child[]): HTMLElement => {
    const radio = h('input', { attrs: { type: 'radio', name: 'difficulty', value }, props: { checked: value === 'normal' } });
    radios.push(radio);
    return h('label', { class: 'choice' }, radio, h('span', { class: 'choice-title' }, ...title), ...meta, h('span', { class: 'choice-check' }, icon('i-check', { size: 16 }), 'Đang chọn'));
  };
  const choices = (Object.keys(DIFFICULTIES) as Difficulty[]).map((id) => {
    const def = DIFFICULTIES[id];
    return choice(id, [icon(DIFFICULTY_TEXT[id].icon), def.name], [
      h('span', { class: 'choice-meta', attrs: { 'data-start-money': def.startMoney }, text: `Vốn ${formatMoney(def.startMoney)}` }),
      h('span', { class: 'choice-meta', text: DIFFICULTY_TEXT[id].note }),
    ]);
  });
  choices.push(
    choice(SANDBOX_CHOICE, [icon('i-sparkle'), SANDBOX_TITLE], [
      h('span', { class: 'choice-meta', text: SANDBOX_META }),
      h('span', { class: 'choice-meta', text: SANDBOX_NOTE }),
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
  const seedErr = h('span', { class: 'error-msg', id: seedErrId, hidden: true }, icon('i-error', { size: 16 }), `Lỗi: ${SEED_ERROR}`);
  const copyStatus = h('span', { class: 'hint', attrs: { role: 'status', 'data-seed-status': '' } });
  const copyBtn = h('button', { class: 'btn btn-secondary', attrs: { type: 'button', 'data-action': 'copy-seed' } }, 'Chép');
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
    h('span', { class: 'hint', id: seedHintId, text: 'Cùng seed, độ khó, vốn đầu và hệ số thì ván chơi giống hệt. Chép để gửi bạn bè.' }),
    seedErr,
    h('div', { class: 'seed-row' }, seedInput, copyBtn),
    copyStatus,
  );
  const moneySelect = h('select', { class: 'input', id: moneyId, attrs: { name: 'start-money' } });
  const moneyDefault = h('option', { attrs: { value: '' } });
  moneySelect.append(moneyDefault, ...START_MONEY_CHOICES.map((m) => h('option', { attrs: { value: String(m) }, text: formatMoney(m) })));
  const syncMoneyDefault = (): void => {
    moneyDefault.textContent = `Theo độ khó (${formatMoney(DIFFICULTIES[chosen().difficulty].startMoney)})`;
  };
  for (const r of radios) r.addEventListener('change', syncMoneyDefault);
  const moneyField = h('div', { class: 'field' }, h('label', { class: 'label', attrs: { for: moneyId }, text: 'Vốn đầu' }), moneySelect);
  /** "Lượng khách", "Kiên nhẫn": ×0,5…×2 on top of the difficulty's own, ×1 first (kept). */
  const multSelect = (key: CustomMult): HTMLSelectElement => {
    const select = h('select', { class: 'input', id: uid(`ng-${key}`), attrs: { name: key } });
    select.append(...MULT_CHOICES.map((m) => h('option', { attrs: { value: String(m) }, text: m === 1 ? `${multText(m)} (theo độ khó)` : multText(m) })));
    select.value = '1';
    return select;
  };
  const multSelects: Record<CustomMult, HTMLSelectElement> = { customerMult: multSelect('customerMult'), patienceMult: multSelect('patienceMult') };
  const multField = (key: CustomMult, label: string): HTMLElement =>
    h('div', { class: 'field' }, h('label', { class: 'label', attrs: { for: multSelects[key].id }, text: label }), multSelects[key]);
  const custom = h(
    'details',
    { class: 'keys-details ng-custom' },
    h('summary', {}, icon('i-chevron-down', { size: 16 }), 'Tuỳ chỉnh'),
    h(
      'div',
      { class: 'stack', attrs: { style: 'margin-top:var(--space-3);gap:var(--space-4)' } },
      seedField,
      moneyField,
      multField('customerMult', 'Lượng khách'),
      multField('patienceMult', 'Kiên nhẫn của khách'),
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
    count.textContent = `${[...input.value.trim()].length}/${SHOP_NAME_MAX} ký tự`;
  }

  input.addEventListener('input', () => {
    updateCount();
    // Clear the error as soon as the name becomes valid; new errors wait for submit or blur.
    if (!field.classList.contains('field-error')) return;
    if (validateShopName(input.value) === null) setError(null);
  });
  input.addEventListener('blur', () => {
    if (input.value.length > 0) setError(validateShopName(input.value));
  });

  const blocked = storageBlockedLine();
  blocked.hidden = true;

  const startBtn = h('button', { class: 'btn btn-primary', attrs: { type: 'submit' } }, 'Bắt đầu ngày 1', icon('i-forward'));
  // Starting drops straight into the shop, so it waits for the 3D scene.
  scene.bind(startBtn);

  const form = h(
    'form',
    { class: 'card w-form', attrs: { 'aria-labelledby': titleId, novalidate: true } },
    h('h2', { id: titleId }, icon('i-sparkle', { size: 32 }), 'Ván mới'),
    h('p', { class: 'card-sub', text: 'Đặt tên quán và chọn độ khó. Âm lượng, đồ hoạ đổi sau trong Cài đặt.' }),
    h(
      'div',
      { class: 'stack', attrs: { style: 'margin-top:var(--space-6);gap:var(--space-6)' } },
      summary,
      field,
      h('fieldset', {}, h('legend', { text: 'Độ khó' }), h('div', { class: 'choice-grid' }, ...choices)),
      custom,
    ),
    blocked,
    scene.statusLine(),
    h(
      'div',
      { class: 'foot' },
      h('button', { class: 'btn btn-secondary', attrs: { type: 'button' }, on: { click: () => actions.onBack() } }, icon('i-back'), 'Quay lại'),
      startBtn,
    ),
  );
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    // Enter in the name field submits too; the shop opens once the scene is ready.
    if (isAriaDisabled(startBtn)) return;
    const error = validateShopName(input.value);
    const seed = parseSeed(seedInput.value);
    setSeedError(seed === null);
    setError(error);
    if (error || seed === null) {
      if (seed === null) custom.open = true;
      summary.focus();
      return;
    }
    const { difficulty, sandbox } = chosen();
    const money = moneySelect.value === '' ? null : Number(moneySelect.value);
    seedEdited = false;
    const picked = customFromChoice(difficulty, {
      startMoney: money,
      customerMult: Number(multSelects.customerMult.value),
      patienceMult: Number(multSelects.patienceMult.value),
    });
    actions.onStart(input.value.trim(), difficulty, { seed, sandbox, custom: picked });
  });

  const el = screenLayer(form, { label: 'Ván mới' });
  return {
    el,
    onShow: () => {
      setSeedError(false);
      setError(null);
      updateCount();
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
  };
}
