import type { TeacherView } from '../../core/projection/projectedViews';
import { formatNumber } from '../../ui/labels';
import { benchChatBubble, benchChatHeader, benchNote, benchRosterRow, benchShell, benchStat } from './common';

/** 老师端主工作台《讲台教案、红笔花名册与校领导备忘录》：28 / 44 / 28（docs/engineering/03 §7.2）。 */
export function buildTeacherWorkbench(view: TeacherView): HTMLElement {
  const shell = benchShell('workbench-teacher', [
    { key: 'memo', title: '校领导备忘录与日程', art: 'lesson_plan', ratio: 28 },
    { key: 'roster', title: '讲台红笔花名册', art: 'redpen_roster', ratio: 44 },
    { key: 'phone', title: '工作手机与家委会', art: 'work_phone', ratio: 28 },
  ]);

  const memo = shell.panels.memo.body;
  memo.append(
    benchStat('教学绩效', formatNumber(view.selfState.KPI_T), { meter: view.selfState.KPI_T }),
    benchStat('职业倦怠 / 外部压迫', formatNumber(view.selfState.BURNOUT_T), {
      meter: view.selfState.BURNOUT_T,
      tone: view.selfState.BURNOUT_T >= 75 ? 'danger' : '',
    }),
    benchStat('教育初心', formatNumber(view.selfState.IDEAL_T), { meter: view.selfState.IDEAL_T }),
    benchNote('红头文件只写缺口，不写人。'),
  );

  const roster = shell.panels.roster.body;
  roster.append(benchStat('关注配额', `${view.selfState.ATTN_T} AP`));
  const rows = document.createElement('div');
  rows.className = 'bench-roster';
  const classRoster = view.classRoster ?? null;
  const protagonist = classRoster?.protagonist ?? null;
  if (protagonist !== null) {
    rows.append(benchRosterRow(protagonist.family ?? '主角', protagonist.ACA, protagonist.RANK));
  }
  for (const entry of (classRoster?.protagonists ?? []).slice(0, 4)) {
    rows.append(benchRosterRow(entry.family ?? '学生', entry.ACA, entry.RANK));
  }
  const linSiyuan = classRoster?.linSiyuan ?? null;
  if (linSiyuan !== null) {
    rows.append(benchRosterRow('林思远', linSiyuan.ACA, linSiyuan.RANK));
  }
  if (rows.childElementCount === 0) {
    rows.append(benchNote('花名册将在阶段 5 结算后更新。'));
  }
  roster.append(rows);
  roster.append(benchNote('红笔圈住的是分数，也是你放不下的责任。'));

  const phone = shell.panels.phone.body;
  phone.append(
    benchChatHeader('工作号 · 家长私聊', 0),
    benchChatBubble('other', '老师，孩子最近在家不太说话。'),
    benchChatBubble('self', '我这边会多留意，您先别急。'),
    benchNote('家委会群的风向，会在阶段 2 的轨道 B 沟通中出现。'),
  );

  return shell.root;
}
