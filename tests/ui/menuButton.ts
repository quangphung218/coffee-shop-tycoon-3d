/**
 * A button of the Main Menu by its first name (Tiếp tục, Ván mới, Tải game,
 * Cài đặt), whatever the card calls it now: a new player's card has "Chọn độ
 * khó" on the way to Ván mới, and that of a return visit "Vào quán" (#263).
 */
const ACTIONS: Record<string, readonly string[]> = {
  'Tiếp tục': ['continue'],
  'Ván mới': ['new-game', 'difficulty'],
  'Tải game': ['load'],
  'Cài đặt': ['settings'],
};

export function menuButton(root: ParentNode, text: string): HTMLButtonElement | undefined {
  const card = [...root.querySelectorAll<HTMLElement>('.w-menu')].find((c) => !c.closest('[hidden]'));
  const all = (ACTIONS[text] ?? []).flatMap((a) => [...(card?.querySelectorAll<HTMLButtonElement>(`[data-action="${a}"]`) ?? [])]);
  return all.find((b) => !b.closest('[hidden]')) ?? all[0];
}
