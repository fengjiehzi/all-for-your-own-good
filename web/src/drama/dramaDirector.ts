import type { ProjectedView } from '../core/projection/projectedViews';
import { NodeId, Role } from '../core/contracts';
import { chapters, incidentLines, privateAftermath, recollection } from './chapters';
import { expenseK, storyChoices } from './choices';
import { decisionDetail, firstReplies } from './decisions';
import { actorOfRole, roleName } from './dramaModels';
import type { GameConfig } from '../core/config/gameConfig';
import { propIdFor, sceneKeyFor } from '../art/artCatalog';
import type {
  ActorMood,
  ActorPlacement,
  DramaLocation,
  StageChoice,
  StageProp,
  StageScene,
} from './dramaModels';

export class DramaDirector {
  constructor(private readonly config: GameConfig) {}

  directionFor(role: Role, view: ProjectedView): StageScene {
    const { round, phase } = view;
    const chapter = chapters[round - 1]!;
    const event = this.config.getNodeEvent(round);
    const current = view.memories?.find(m => m.round === round);
    const option = event.options.find(o => o.role === role && o.id === current?.option);
    const home: DramaLocation = role === Role.Teacher ? 'TeacherOffice' : 'LivingRoom';
    const self = actorOfRole(role);
    const people = [placement('Teacher', 'Left', 'tense'), placement('Parent', 'Right', 'tense'), placement('Child', 'Center', 'hurt')];
    const alone = [placement(self, 'Center', 'exhausted')];
    let beat: StageScene;
    const pages: string[] = [];
    if (phase === 'System') {
      const prop = round === NodeId.R1 && role === Role.Parent
        ? { title: '家长群 · 林思远妈妈', body: '发来一张成绩条，附了最后一题的订正。' }
        : round === NodeId.R1 && role === Role.Teacher
          ? { title: '班主任花名册 · 第 47 份', body: '函数题错解，评语栏还空着。' }
        : round === NodeId.R4 && role === Role.Parent
        ? { title: '家长会散场时塞进手里的单子', body: '高二暑期强化双科班 · 6,000 元\n下周一开课，建议全勤' }
        : round === NodeId.R4 && role === Role.Teacher
          ? { title: '红笔花名册', body: '末位预警 3 人 · 待约谈 8 个家庭' }
          : { title: event.title, body: chapter.paper };
      const choices = event.options.filter(o => o.role === role).map((o): StageChoice => ({
        label: o.label, hint: expenseK(o.deltas) ? expenseK(o.deltas) * 1000 + ' 元' : round === NodeId.R3 ? '在确认表上签字' : '',
        expenseK: expenseK(o.deltas),
        intent: { intent: 'chooseEventOption', eventId: event.id, optionId: o.id },
        sfxId: round === NodeId.R3 ? 'sfx_redpen_scratch' : 'sfx_paper_flip_card', artId: event.id, artKind: 'Event',
      }));
      beat = scene('今天发生的事', 'Classroom', round === 4 ? people : alone, 'None',
        chapter.opening[role], round === 1 ? '点「找线索」查看物件，也能用「自由安排」提前计划今晚。' : chapter.paper,
        prop, choices, '想一想', { intent: 'acknowledge' });
      pages.push(recollection(view));
    } else if (phase === 'Communication') {
      const detail = decisionDetail(round, role, current?.option);
      const other = role === Role.Parent ? 'Child' : 'Parent';
      const together = [4,8,10].includes(round);
      const atTable = [1,2,6,7,12].includes(round);
      const present = together ? people : role === Role.Teacher ? alone :
        people.filter(actor => actor.actor !== (atTable || role === Role.Parent ? 'Teacher' : 'Parent'));
      for (const actor of people) actor.isSpeaking = round === 4 && actor.actor === other;
      beat = scene('有些话得说清楚', 'Classroom', present, round === 4 ? other : 'None',
        chapter.question[role], option ? '刚才，你选择了' + option.label + '。' : '你可以听完再开口。',
        null, storyChoices(this.config, role, view), '先不说了', { intent: 'endCommunication' });
      if (detail) {
        pages.push(beat.line);
        beat.line = detail;
        beat.speaker = 'None';
      }
      beat.feedback = [];
      for (const message of view.messages ?? []) {
        if (message.round !== round || message.sender === role) continue;
        const from = round === 1 && role === Role.Child && message.sender === Role.Teacher && !message.private
          ? '你想起老师发卷子时说' : (message.private ? '私信 · ' : '') + roleName(message.sender);
        pages.push(from + '：“' + message.text + '”');
        beat.feedback[pages.length] = message.changes?.join(' · ') ?? '';
      }
    } else if (phase === 'SecretAction') {
      const room = role === Role.Child ? 'BedroomNight' : home;
      const answer = round === 1 && current?.speech ? firstReplies[current.speech] : '';
      beat = scene('今晚的打算', room, alone, 'None', answer || chapter.night,
        '可多选，再点取消。右上角「自由安排」可换其他事。', null, storyChoices(this.config, role, view), '不再安排', { intent: 'lockActions', slots: [] });
      if (answer) pages.push(chapter.night);
      if (round === 4) pages.push(['你翻开账本，房贷和补习费挤在同一页。','错题本下露出速写本的一角。','你翻到花名册的最后一页，茶已经凉了。'][role]!);
    } else if (phase === 'RevealAndResolution') {
      const known = current?.incidents ?? [];
      const gentle = known.includes('替孩子关灯（微光）');
      const actors = known.length ? [placement('Child','Left',gentle ? 'calm' : 'hurt'),
        placement('Parent','Right',gentle ? 'warm' : 'tense')] : alone;
      beat = scene('后来', home, actors, 'None', privateAftermath(role, current),
        current?.changes.length ? '今晚合计　' + current.changes.slice(0, 3).join(' · ') : '这一天，快过去了。',
        null, [], '看看成绩', { intent: 'skipPlayback' });
      pages.push(...known.slice(1).map(key => incidentLines[key]!));
      if (current && !known.length) {
        for (const action of current.actions?.slice(1) ?? []) pages.push(privateAftermath(role, { ...current, action }));
      }
      if (current?.actions && current.actions.length > 1 && known.length) {
        pages.push('今晚的安排　' + current.actions.map(id => this.config.getActionCard(id).name).join('、'));
      }
      if (round === 1 && role === Role.Child && !known.length) {
        pages.push(current?.actions?.includes('ACT-C07') ? '你把没说完的话又讲了一遍。这回没有低下头。'
          : current?.option === 'A' ? '书包夹层里那张卷子的边角卷起来了。' : '书包里多了一张林思远写的草稿纸。');
      }
    } else if (phase === 'ExamAndRanking') {
      const report = view.reports?.find(r => r.round === round);
      const change = report && report.previousRank !== undefined ? report.previousRank - report.rank : null;
      const trend = change === null ? '首次记录' : change === 0 ? '和上次一样' : (change > 0 ? '上升 ' : '下降 ') + Math.abs(change) + ' 名';
      const prop = report ? { title: '市第一中学 · 成绩通知单', body:
        report.score + '　班级第 ' + report.rank + ' / 50 名\n' +
        (report.previousRank ? '上次第 ' + report.previousRank + ' 名 · ' : '') + trend + '　林思远第 ' + report.peerRank + ' 名' } : null;
      beat = scene('成绩公布', 'Classroom', [placement('Teacher','Left','calm',true)], 'Teacher',
        report?.comment ?? '成绩还没有送来。', role === Role.Child ? '这张成绩条夹进了随身笔记。' : '历次成绩已存入手机。',
        prop, [], '收好成绩单', { intent: 'dismissReport' });
    } else {
      const reports = view.reports ?? [];
      const prop = round === 4 ? { title: '高一 · 学年小结', body: reports.map(r => '第 ' + r.rank + ' 名').join(' → ') } : null;
      beat = scene('夜深了', home, alone, 'None', chapter.close[role],
        current?.changes.length ? '详细变化已记入' + (role === Role.Child ? '随身笔记。' : '手机。') : '窗外渐渐安静下来。',
        prop, [], round === 12 ? '等放榜' : round === 4 ? '进入高二' : '翻过这一页', { intent: 'proceedToNextNode' });
      if (round === 4) pages.push(recollection(view, true));
      if (view.role === 'Child' && view.selfState.SELF === 0) pages.push('你试着说一句“我想”。话到嘴边，又变成了“都行”。');
      else if (view.role === 'Child' && view.selfState.SAN < 25) pages.push('同一行字看了好几遍。你用手指压住下一行，慢慢往下读。');
      else if (view.role === 'Parent' && view.selfState.ANX_P >= 75) pages.push('明知道群里没有新消息，你还是又划了一遍屏幕。');
      else if (view.role === 'Teacher' && view.selfState.BURNOUT_T >= 75) pages.push('你拔下笔帽，盯着评语栏，半天只写出了一个“阅”。');
    }
    let key = sceneKeyFor(round, phase, role);
    if (phase === 'RevealAndResolution' || (phase === 'Aftermath' && role === Role.Teacher)) {
      key = sceneKeyFor(round, 'SecretAction', role);
    }
    if (phase === 'System') {
      if (role === Role.Parent && ![4,8,10,12].includes(round)) key = 'livingroom_table_day';
      if (role === Role.Teacher && ![4,8,10,12].includes(round)) key = 'teachers_office_day';
      if (role === Role.Child && round === 11) key = 'exam_classroom_day';
      if (role === Role.Child && round === 5) key = 'school_corridor_day';
    }
    if (phase === 'Communication' && ![4,8,10].includes(round)) {
      if (role === Role.Teacher) key = 'teachers_office_day';
      else if (role === Role.Parent || [1,2,6,7,12].includes(round)) key = 'livingroom_table_night';
      else if (round === 11) key = 'teachers_office_day';
    }
    if (phase === 'Aftermath' && role !== Role.Teacher && [8,9,10,12].includes(round)) key = 'livingroom_table_night';
    if (role === Role.Teacher && /bedroom|livingroom/.test(key)) key = 'teachers_office_night';
    if (role === Role.Parent && key.includes('bedroom')) key = 'livingroom_sofa_night';
    return {
      ...beat, pages: pages.filter(Boolean), sceneKey: key,
      propArtId: phase === 'ExamAndRanking' ? 'report_card' : propIdFor(beat.prop?.title, beat.prop?.body),
      eventArtId: NodeId[round],
    };
  }
}

function placement(
  actor: ActorPlacement['actor'],
  slot: ActorPlacement['slot'],
  mood: ActorMood,
  isSpeaking = false,
): ActorPlacement {
  return { actor, slot, mood, isSpeaking };
}

function scene(
  sceneTitle: string,
  location: DramaLocation,
  actors: ActorPlacement[],
  speaker: ActorPlacement['actor'],
  line: string,
  subtext: string,
  prop: StageProp | null,
  choices: StageChoice[],
  readyText: string,
  readyIntent: StageScene['readyIntent'],
): StageScene {
  return {
    sceneTitle,
    location,
    actors,
    speaker,
    line,
    subtext,
    prop,
    choices,
    readyText,
    readyIntent,
    sceneKey: '',
    propArtId: null,
    eventArtId: null,
  };
}
