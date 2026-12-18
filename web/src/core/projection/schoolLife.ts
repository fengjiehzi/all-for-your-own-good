import { Channel, NodeId, Role } from '../contracts';
import type { AuthoritativeGameState } from '../state/authoritativeGameState';
import type { PlayerTruthState } from '../state/playerTruthState';
import { indicatorChanges, type TurnLedger } from '../state/turnLedger';
import type { ProjectedView, SchoolReport } from './projectedViews';

const majorExams = [NodeId.R4, NodeId.R8, NodeId.R10, NodeId.R11, NodeId.R12];

export function reportFor(turn: TurnLedger, family: number, role: Role, previousRank?: number): SchoolReport | undefined {
  const exam = turn.examReports.get(family);
  if (!exam) return;
  const total = Math.min(750, Math.max(0, exam.aca + exam.mod));
  const low = Math.min(725, Math.floor(total / 25) * 25);
  const score = role === Role.Teacher || majorExams.includes(turn.node)
    ? total + ' 分' : low + '–' + (low === 725 ? 750 : low + 24) + ' 分（估）';
  const comment = previousRank === undefined ? '先把这张卷子留好，下次对着看。'
    : exam.rank < previousRank ? '比上次往前挪了。把管用的办法记下来。'
    : exam.rank > previousRank ? '放学别急着走，带着两张卷子来找我。'
    : '名次没变。上次不会的题，这回会了几道？';
  return { round: turn.node, score, rank: exam.rank, peerRank: exam.linSiyuanRank, previousRank, comment };
}

/** 仅将本人做过、收到或亲历的事投影到个人记录。 */
export function projectSchoolLife(state: AuthoritativeGameState, view: ProjectedView): void {
  const id = view.playerId;
  const { role, family } = state.getPlayer(id);
  const reportFamily = role === Role.Teacher ? state.primaryFamily : family;
  const reports: SchoolReport[] = [];
  const memories: NonNullable<ProjectedView['memories']> = [];
  const messages: NonNullable<ProjectedView['messages']> = [];
  function include(turn: TurnLedger, player: PlayerTruthState, actions: string[] = []): void {
    const report = reportFor(turn, reportFamily, role, reports.at(-1)?.rank);
    if (report) reports.push(report);
    const incidents: string[] = [];
    for (const conflict of turn.conflicts) {
      if (role === Role.Teacher || state.getPlayer(conflict.actor).family !== family) continue;
      // 未被识破的伪装、备用机及偷听不进入家长视图。
      if (role === Role.Parent && ['伪装成功', '收起画本', '瞒天过海', '截获合谋'].includes(conflict.outcome)) continue;
      incidents.push(conflict.outcome);
    }
    const before = turn.before.get(id);
    const changes = before && turn.childBaselines.size ? indicatorChanges(before, player) : [];
    memories.push({
      round: turn.node,
      option: turn.getChoice(turn.nodeEventId ?? '', id) ?? undefined,
      speech: turn.messages.find(m => m.sender === id)?.scriptCardId ?? undefined,
      action: actions[0], actions, incidents, changes,
    });
    for (const m of turn.messages) {
      if (m.sender !== id && !m.recipients.includes(id)) continue;
      const distortion = m.distortion.get(id) ?? 0;
      const text = m.phraseParts.join('');
      messages.push({
        round: turn.node, sender: state.getPlayer(m.sender).role, private: m.channel === Channel.TrackB, distortion,
        changes: m.changes?.get(id),
        text: distortion === 3 ? text.slice(0, 5) + '……' : text,
      });
    }
  }
  for (const row of state.truthTimeline) {
    if (row.turn) include(row.turn, row.players.get(id)!, row.actions?.get(id));
  }
  if (state.currentTurn) include(state.currentTurn, state.getPlayer(id), state.secretPlans.get(id)?.entries.map(e => e.cardId));
  view.reports = reports;
  view.memories = memories;
  view.messages = messages;
  const last = reports.at(-1);
  if (last && view.role === 'Child') {
    view.selfState.ACA_Range = last.score;
    view.selfState.RANK = last.rank;
    const mod = state.currentTurn?.examReports.get(family)?.mod;
    if (mod !== undefined) view.selfState.ACA_FeelTag = mod < -5 ? '有点慌' : mod > 5 ? '很顺手' : '平常';
    view.topFiveBoard = last.peerRank <= 5 ? [{ name: '林思远', RANK: last.peerRank }] : [];
  }
  if (last && view.role === 'Parent') view.childObserved = { ACA_Range: last.score, RANK: last.rank };
  if (view.role === 'Teacher') {
    const child = state.findFamilyMember(reportFamily, Role.Child)?.child;
    const exam = state.currentTurn?.examReports.get(reportFamily);
    if (child?.academic.rank != null) {
      view.classRoster = {
        protagonist: { ACA: child.academic.aca, RANK: child.academic.rank },
        linSiyuan: exam ? { ACA: exam.linSiyuanAca, RANK: exam.linSiyuanRank } : undefined,
      };
    }
  }
  if (state.node === NodeId.R13) {
    const submitted = role === Role.Child ? state.volunteerDraftSelf !== null :
      role === Role.Teacher ? state.teacherEndorsedRespect !== null : state.volunteerForceLocked;
    const receipt = !submitted ? '' : role === Role.Child
      ? state.volunteerDraftSelf ? '草稿已保存。第一志愿填的是你自己挑的方向。'
        : state.requestedSelf ? '你想起选科那天。光标闪了好久，最后还是填了家里说的方向。' : '你照着家里给的单子填完了。'
      : role === Role.Parent ? '你改掉了第一志愿，提交键已经变灰了。'
      : state.teacherEndorsedRespect ? '你在意见栏里写下了“尊重学生志向”。' : '你把升学建议交给了家长。';
    view.admission = {
      absent: state.earlyCollapse, score: state.scoreGaokao ?? 0, submitted, receipt,
      canOverride: role === Role.Parent && state.volunteerDraftSelf === true && !state.volunteerForceLocked,
    };
  }
}
