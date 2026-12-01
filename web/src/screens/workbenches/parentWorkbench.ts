import type { ParentView } from '../../core/projection/projectedViews';
import { formatNumber } from '../../ui/labels';
import {
  benchChatBubble,
  benchChatHeader,
  benchChip,
  benchNote,
  benchShell,
  benchStat,
} from './common';

/** 家长端主工作台《客厅餐桌与深夜手机》：30 / 40 / 30（docs/engineering/03 §7.2）。 */
export function buildParentWorkbench(view: ParentView): HTMLElement {
  const shell = benchShell('workbench-parent', [
    { key: 'report', title: '冰箱贴成绩区', art: 'report_card', ratio: 30 },
    { key: 'ledger', title: '客厅餐桌账本区', art: 'family_ledger', ratio: 40 },
    { key: 'phone', title: '智能手机微信区', art: 'relatives_group_chat', ratio: 30 },
  ]);

  const observedChild = view.childObserved ?? null;
  const report = shell.panels.report.body;
  report.append(
    benchStat('估分区间', observedChild?.ACA_Range ?? '阶段 5 结算后公布'),
    benchStat('班级排名', rankText(observedChild?.RANK)),
    benchStat('行为标签', observedChild?.behaviorTag ?? '暂无新的行为标签'),
    benchNote('冰箱贴上只贴着你愿意看见的那一面。'),
  );

  const ledger = shell.panels.ledger.body;
  ledger.append(
    benchStat('家庭资金', `${formatNumber(view.selfState.FUND_K)}K`, {
      meter: view.selfState.FUND_K,
    }),
    benchStat('社会体面 / 攀比焦虑', formatNumber(view.selfState.ANX_P), {
      meter: view.selfState.ANX_P,
      tone: view.selfState.ANX_P >= 80 ? 'danger' : '',
    }),
    benchStat('愧疚与共情', formatNumber(view.selfState.EMP_P), {
      meter: view.selfState.EMP_P,
    }),
    benchStat('外部生存压力', formatNumber(view.selfState.EXT_P), {
      meter: view.selfState.EXT_P,
    }),
    benchNote('账本记得清每一笔开销，却记不清上一次一起吃饭。'),
  );

  const observedTeacher = view.teacherObserved ?? null;
  const unread = observedTeacher?.wechatUnreadCount ?? 0;
  const phone = shell.panels.phone.body;
  const notice = observedTeacher?.publicNotice ?? '暂无新的班级公告。';
  phone.append(
    benchChatHeader('班级家长群', unread),
    benchChatBubble('other', notice),
    benchChatBubble('self', '收到，我回去问问孩子。'),
    benchChip('轨道 B 私聊：孩子不可见', 'calm'),
    benchNote('输入框里的字删了又打，最后只发出一句「知道了」。'),
  );

  return shell.root;
}

function rankText(rank: number | null | undefined): string {
  return rank === null || rank === undefined ? '阶段 5 结算后公布' : `第 ${rank} 名`;
}
