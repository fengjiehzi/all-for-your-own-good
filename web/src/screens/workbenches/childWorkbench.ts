import type { ChildView } from '../../core/projection/projectedViews';
import { formatNumber } from '../../ui/labels';
import { benchChip, benchNote, benchShell, benchStat } from './common';

/** 孩子端主工作台《台灯下的书桌与带锁抽屉》：25 / 47 / 28（docs/engineering/03 §7.2）。 */
export function buildChildWorkbench(view: ChildView): HTMLElement {
  const shell = benchShell('workbench-child', [
    { key: 'door', title: '房门与门缝听音区', art: 'door_lock', ratio: 25 },
    { key: 'desk', title: '台灯照明书桌主区', art: 'desk_lamp', ratio: 47 },
    { key: 'drawer', title: '带锁抽屉与日记', art: 'locked_drawer', ratio: 28 },
  ]);

  const observedParent = view.parentObserved ?? null;
  const door = shell.panels.door.body;
  door.append(
    benchStat('心理防线', formatNumber(view.selfState.SAN), {
      meter: view.selfState.SAN,
      tone: view.selfState.SAN < 25 ? 'danger' : '',
    }),
    benchStat('自我认同', formatNumber(view.selfState.SELF), { meter: view.selfState.SELF }),
    benchStat('亲子信任', formatNumber(view.selfState.TRUST_P), { meter: view.selfState.TRUST_P }),
    benchStat('师生信任', formatNumber(view.selfState.TRUST_T), { meter: view.selfState.TRUST_T }),
  );
  if (observedParent?.doorKnockWarning === true) {
    door.append(benchChip('门外有脚步声靠近', 'warn'));
  }
  door.append(benchNote(observedParent?.perceivedTone ?? '门缝外暂时安静。'));

  const observedTeacher = view.teacherObserved ?? null;
  const desk = shell.panels.desk.body;
  desk.append(
    benchStat('精力值', formatNumber(view.selfState.STA), { meter: view.selfState.STA }),
    benchStat('本回合行动点', `${view.selfState.MAX_AP} AP`),
    benchStat('创伤烙印', `${view.selfState.TRAUMA} 层`, {
      meter: view.selfState.TRAUMA * 10,
      tone: view.selfState.TRAUMA > 0 ? 'danger' : '',
    }),
    benchStat('估分区间', view.selfState.ACA_Range ?? '还看不清'),
    benchNote(observedTeacher?.attentionFeelTag ?? '台灯照着摊开的卷子，影子比字还长。'),
  );

  const drawer = shell.panels.drawer.body;
  const items = view.secretDrawer?.items ?? [];
  if (items.length === 0) {
    drawer.append(benchNote('抽屉里还没有新的东西。'));
  } else {
    const list = document.createElement('ul');
    list.className = 'bench-drawer-list';
    for (const item of items) {
      const entry = document.createElement('li');
      entry.textContent = item;
      list.append(entry);
    }
    drawer.append(list);
  }
  drawer.append(
    benchChip('轨道 C 暗箱：家长与老师不可见', 'calm'),
    benchNote(`日记本锁扣上有 ${Math.max(0, view.selfState.TRAUMA)} 道新划痕。`),
  );

  return shell.root;
}
