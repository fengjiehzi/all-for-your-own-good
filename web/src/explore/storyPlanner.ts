import { actionCardPath, applyArt } from '../art/artCatalog';
import { Role } from '../core/contracts';
import type { StageChoice } from '../drama/dramaModels';
import { button, el } from '../screens/dom';

// 同一件东西，三个人能想到不同的做法。列序为家长、孩子、老师。
const places: [RegExp, number[], number[], number[]][] = [
  [/drawer|hide_check/, [2, 5], [2, 11, 3], [3, 9]],
  [/desk_study|bedroom_lamp/, [1, 4], [1, 4, 10], [5, 11]],
  [/board|gate_notice/, [6, 8, 10], [5, 7], [2, 8, 9]],
  [/classroom|exam_|sheet_review|rally/, [6, 7], [5, 1, 9], [1, 6, 3]],
  [/office/, [6, 7], [7, 5], [11, 4, 12]],
  [/bill|coffee_table|day_table|tutoring/, [3, 11], [10, 1], [5, 10]],
  [/hospital/, [12, 9], [7, 10], [7, 9]],
  [/living|banquet|admissions/, [4, 9, 10], [7, 10, 11], [7, 3]],
];

export function actionsHere(spot: string, role: Role, actions: StageChoice[]): StageChoice[] {
  const place = places.find(([pattern]) => pattern.test(spot));
  if (!place) return [];
  const numbers = [place[1], place[2], place[3]][role]!;
  return numbers.flatMap(n => actions.filter(a => a.artId === 'ACT-' + ['P','C','T'][role] + String(n).padStart(2, '0')));
}

export function actionPoints(choice: StageChoice): number {
  return choice.intent.intent === 'lockActions' ? choice.intent.slots[0]!.apCost : 0;
}

// 保留快捷键对应的位置，优先让玩家核对所有已安排的行动。
export function nightChoices(actions: StageChoice[], selected: Set<string>): StageChoice[] {
  const shown = actions.slice(0, 3);
  let index = shown.length - 1;
  for (const choice of actions.slice(3)) {
    if (!selected.has(choice.artId!)) continue;
    while (index >= 0 && selected.has(shown[index]!.artId!)) index--;
    if (index >= 0) shown[index--] = choice;
  }
  return shown;
}

export function actionSheet(
  choices: StageChoice[], selected: Set<string>, budget: number,
  planned: () => StageChoice[], toggle: (choice: StageChoice) => void, compact = false,
): HTMLElement {
  const sheet = el('div', compact ? 'action-sheet is-compact' : 'action-sheet');
  const status = el('div', 'action-balance');
  status.setAttribute('aria-live', 'polite');
  const list = el('div', 'action-list');
  const rows = choices.map((choice, index) => {
    const row = button('', 'action-row', () => {
      toggle(choice);
      refresh();
    });
    const art = el('span', 'action-thumb');
    applyArt(art, actionCardPath(choice.artId!), { fit: 'cover' });
    const copy = el('span', 'action-copy');
    const detail = el('small', '');
    copy.append(el('strong', '', choice.label), detail);
    row.append(art, copy);
    list.append(row);
    return { row, choice, detail, recommended: !compact && index < 3 };
  });
  const refresh = () => {
    const items = planned();
    const spent = items.reduce((sum, c) => sum + actionPoints(c), 0);
    const cost = items.reduce((sum, c) => sum + (c.expenseK ?? 0), 0);
    status.textContent = '今晚剩 ' + (budget - spent) + ' / ' + budget + ' 格' +
      (cost ? ' · 支出 ' + cost * 1000 + ' 元' : '') + '　再点可撤销，晚上确认';
    for (const { row, choice, detail, recommended } of rows) {
      const picked = selected.has(choice.artId!);
      row.setAttribute('aria-pressed', String(picked));
      row.disabled = !picked && actionPoints(choice) + spent > budget;
      const state = picked ? '✓ 已安排' : row.disabled ? '剩余不足' : recommended ? '推荐' : '可安排';
      detail.textContent = state + ' · ' + actionPoints(choice) + ' 格 · ' + choice.hint;
    }
  };
  refresh();
  sheet.append(status, list);
  return sheet;
}
