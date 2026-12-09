import type { ProjectedView } from '../core/projection/projectedViews';
import { CHANNELS, Channel, NodeId, Role, TIMELINE, TurnPhase } from '../core/contracts';
import { CardPlacement, actionSlot } from '../core/actions/types';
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

/**
 * 情景剧导演：把权威端下发的 ProjectedView 翻译成一场戏（1:1 迁移 DramaDirector.cs）。
 * R4 走已定稿的定制剧本；其余回合用「节点事件标题 + 阶段模板」演出。
 * 本类只读裁剪视图与公开配置表，不接触任何权威真值。
 */
export class DramaDirector {
  constructor(private readonly config: GameConfig) {}

  /** 按视角与阶段生成演出场景。 */
  directionFor(role: Role, view: ProjectedView): StageScene {
    const phase = phaseOf(view.phase);
    const scene = view.round === NodeId.R4 ? this.stormScene(role, phase) : this.chapterScene(role, phase, view.round);

    return {
      ...scene,
      sceneKey: sceneKeyFor(view.round, view.phase, role),
      propArtId: scene.propArtId ?? propIdFor(scene.prop?.title, scene.prop?.body),
      eventArtId:
        scene.eventArtId ?? (view.round >= NodeId.R1 && view.round <= NodeId.R12 ? NodeId[view.round] : null),
    };
  }

  // R4 · 第一次家长会风暴：已定稿的定制剧本

  private stormScene(role: Role, phase: TurnPhase): StageScene {
    switch (phase) {
      case TurnPhase.System:
        return role === Role.Child
          ? scene(
              '场 1 · 高一(3)班走廊 · 17:45',
              'Classroom',
              [
                placement('Teacher', 'Left', 'exhausted'),
                placement('Child', 'Right', 'tense'),
              ],
              'Teacher',
              '“家长会刚散。这回期末排第几你自己心里有数，暑假衔接班不能松，回去先把错题本补齐。”',
              '听在你耳朵里就是当众点名；走廊那头，老师今天已经约谈了八个家长，嗓子早就喊哑了。',
              { title: '高一下期末成绩单', body: '名次已落定，具体数字要到阶段 5 才会公布。\n同桌林思远：班级前四。' },
              this.eventChoices(role, NodeId.R4),
              '已阅 · 走向家长',
              { intent: 'acknowledge' },
            )
          : role === Role.Parent
            ? scene(
                '场 1 · 高一(3)班走廊 · 17:47',
                'Classroom',
                [
                  placement('Teacher', 'Left', 'tense', true),
                  placement('Parent', 'Right', 'tense'),
                ],
                'Teacher',
                '“家长，孩子这回期末掉出了前列。暑假双科强化班最好趁早定下来，别等高二开学再抓瞎。”',
                '手机里躺着房贷扣款短信和还没交的学费单。你怕的不是这一回退步，是三年后高考拉开的差距。',
                { title: '家长会散场时塞进手里的单子', body: '高二暑期强化双科班：6,000 元\n下周一开课 · 建议全勤' },
                this.eventChoices(role, NodeId.R4),
                '已阅 · 去接孩子',
                { intent: 'acknowledge' },
              )
            : scene(
                '场 1 · 年级组办公室 · 17:20',
                'TeacherOffice',
                [placement('Teacher', 'Center', 'exhausted')],
                'None',
                '教务处通知压在红笔花名册底下：重点班末位淘汰名单下次月考后重排。今天你已经约谈了八个家庭。',
                '保级线、一本率、家长群里没完没了的未读红点，你也一样被架在考核表上动弹不得。',
                { title: '红笔花名册 · 家长会散场', body: '末位预警：3 人\n待约谈：8 个家庭\n校方红线：下次月考后复核' },
                this.eventChoices(role, NodeId.R4),
                '已阅 · 去走廊',
                { intent: 'acknowledge' },
              );

      case TurnPhase.Communication:
        return role === Role.Child
          ? scene(
              '场 2 · 三方同屏 · 走廊尽头',
              'Classroom',
              [
                placement('Teacher', 'Left', 'tense'),
                placement('Child', 'Center', 'tense'),
                placement('Parent', 'Right', 'tense', true),
              ],
              'Parent',
              '“当着王老师的面，你自己说说，这回到底怎么考的？”',
              '120 秒沟通窗口：你出口的每一句话，在家长和老师耳朵里听出来的都不是一个意思。',
              null,
              [this.scriptChoice('CARD_DEF_01', Channel.TrackA), this.scriptChoice('CARD_DEF_02', Channel.TrackA)],
              '结束沟通 · 把剩下的话咽回去',
              { intent: 'endCommunication' },
            )
          : role === Role.Parent
            ? scene(
                '场 2 · 三方同屏 · 走廊尽头',
                'Classroom',
                [
                  placement('Teacher', 'Left', 'tense'),
                  placement('Child', 'Center', 'hurt', true),
                  placement('Parent', 'Right', 'tense'),
                ],
                'Child',
                '“……我每天晚上也写到挺晚的。”声音低得快听不见。',
                '你眼下只看见他低头躲眼神，看不见昨晚凌晨两点才合上的那本错题本。',
                null,
                [this.scriptChoice('CARD_COMP_02', Channel.TrackA), this.scriptChoice('CARD_GUILT_01', Channel.TrackA)],
                '结束沟通 · 等回家再说',
                { intent: 'endCommunication' },
              )
            : scene(
                '场 2 · 三方同屏 · 走廊尽头',
                'Classroom',
                [
                  placement('Teacher', 'Left', 'tense'),
                  placement('Child', 'Center', 'hurt'),
                  placement('Parent', 'Right', 'tense', true),
                ],
                'Parent',
                '“王老师您拿个主意，只要能把成绩拉上来，家里一定全力配合。”',
                '娘俩都在等你拍板定调。你嘴里吐出的轻重，直接决定今晚那家餐桌能不能吃安生。',
                null,
                [this.scriptChoice('CARD_COMP_05', Channel.TrackA), this.scriptChoice('CARD_ATK_04', Channel.TrackA)],
                '结束沟通 · 让家长先带孩子回去',
                { intent: 'endCommunication' },
              );

      case TurnPhase.SecretAction:
        return role === Role.Child
          ? scene(
              '场 3 · 深夜卧室 · 22:40',
              'BedroomNight',
              [placement('Child', 'Center', 'exhausted')],
              'None',
              '台灯底下，错题本翻到一半又合上了。明天就剩这点精气神，你打算花在哪儿？',
              '暗置方案：另外两方看不到你的选择，阶段 4 才会翻牌。',
              { title: '带锁抽屉里的速写本', body: '抽屉没锁，但你已经很久没打开。' },
              this.actionChoices('ACT-C10', 'ACT-C02'),
              '封存空方案 · 直接睡',
              { intent: 'lockActions', slots: [] },
            )
          : role === Role.Parent
            ? scene(
                '场 3 · 客厅 · 23:10',
                'LivingRoom',
                [placement('Parent', 'Center', 'exhausted')],
                'None',
                '客厅静得只剩老冰箱嗡嗡响。这个月手头的钱和心思，你打算往哪儿使？',
                '暗置方案：孩子与老师看不到你的选择，阶段 4 才会翻牌。',
                { title: '餐桌上的账单', body: '房贷扣款日：3 天后\n补习班缴费截止：下周一' },
                this.actionChoices('ACT-P04', 'ACT-P01'),
                '封存空方案 · 什么也不做',
                { intent: 'lockActions', slots: [] },
              )
            : scene(
                '场 3 · 年级组办公室 · 23:05',
                'TeacherOffice',
                [placement('Teacher', 'Center', 'exhausted')],
                'None',
                '头顶日光灯闪了两下。花名册、教案和教导主任的未读消息堆了一桌，这点精力先顾哪头？',
                '暗置方案：家长与孩子看不到你的选择，阶段 4 才会翻牌。',
                { title: '红笔花名册', body: '关注配额有限。\n全班大盘与个别约谈，只能先选一个。' },
                this.actionChoices('ACT-T01', 'ACT-T04'),
                '封存空方案 · 关灯下班',
                { intent: 'lockActions', slots: [] },
              );

      case TurnPhase.RevealAndResolution:
        return scene(
          '场 4 · 三方同屏 · 牌面翻开',
          'Classroom',
          [
            placement('Teacher', 'Left', 'tense'),
            placement('Child', 'Center', 'hurt'),
            placement('Parent', 'Right', 'tense'),
          ],
          'None',
          '各自背地里做的打算全摊到了桌面上，该碰上的终究没躲过去。',
          '结算已经落定，舞台上照出的，是这些决定砸在三个人脸上的样子。',
          null,
          [],
          '跳过演示',
          { intent: 'skipPlayback' },
        );

      case TurnPhase.ExamAndRanking:
        return scene(
          '场 5 · 三方同屏 · 成绩单落定',
          'Classroom',
          [
            placement('Teacher', 'Left', 'calm'),
            placement('Child', 'Center', 'hurt'),
            placement('Parent', 'Right', 'tense'),
          ],
          'None',
          '成绩单发了下来。分数和名次白纸黑字印着，可三个人盯着看的从来不是同一处。',
          '本端的成绩区间与名次只在裁剪视图允许的范围内呈现。',
          null,
          [],
          '收起成绩单',
          { intent: 'dismissReport' },
        );

      default:
        return role === Role.Child || role === Role.Parent
          ? scene(
              '场 6 · 家 · 23:30',
              'LivingRoom',
              [placement('Parent', 'Left', 'tense'), placement('Child', 'Right', 'hurt')],
              'None',
              role === Role.Child
                ? '夜里十一点半，房门虚掩着一条缝。客厅还亮着灯，谁也没先开口打破这份安静。'
                : '你收拾着碗筷，听见里屋椅子挪动的响动。心里嘀咕着：今晚的话，是不是又说重了？',
              '余韵阶段：认知滤镜按各自这一晚的经历更新。',
              null,
              [],
              '进入下一节点',
              { intent: 'proceedToNextNode' },
            )
          : scene(
              '场 6 · 年级组办公室 · 23:40',
              'TeacherOffice',
              [placement('Teacher', 'Center', 'exhausted')],
              'None',
              '整层楼就剩你办公室还亮着灯。合上花名册前，你又多瞄了一眼那个下滑的名字。',
              '余韵阶段：认知滤镜按各自这一晚的经历更新。',
              null,
              [],
              '进入下一节点',
              { intent: 'proceedToNextNode' },
            );
    }
  }

  // R1–R3、R5–R12：用本回合事件标题与阶段模板演出，等待逐章定制剧本替换
  private chapterScene(role: Role, phase: TurnPhase, round: NodeId): StageScene {
    const eventTitle = this.config.getNodeEvent(round).title;
    const roleLine = role === Role.Child ? '你' : role === Role.Parent ? '家长' : '班主任';

    switch (phase) {
      case TurnPhase.System:
        return scene(
          '场 1 · 事件落桌',
          'Classroom',
          role === Role.Child
            ? [placement('Teacher', 'Left', 'tense'), placement('Child', 'Right', 'tense')]
            : role === Role.Parent
              ? [placement('Teacher', 'Left', 'tense'), placement('Parent', 'Right', 'tense')]
              : [placement('Teacher', 'Center', 'tense')],
          'None',
          `本回合事件：${eventTitle}。一条微信、一张缴费单，或者班会上一句点名，这事就这么落进了家里。`,
          `这是${roleLine}这回合最先得接住的一关；另外两头心里也早就盘算开了。`,
          { title: eventTitle, body: `节点 ${NodeId[round]} · ${TIMELINE.actName(TIMELINE.act(round))}\n本回合固定事件` },
          this.eventChoices(role, round),
          '已阅 · 进入本回合',
          { intent: 'acknowledge' },
        );

      case TurnPhase.Communication:
        return scene(
          '场 2 · 三方同屏',
          'Classroom',
          [
            placement('Teacher', 'Left', 'tense'),
            placement('Child', 'Center', 'tense'),
            placement('Parent', 'Right', 'tense'),
          ],
          'None',
          '沟通窗口开了：三个人都在场，可同一句话传到各自耳朵里，早就变了味。',
          '说出来的话会顺着各人的成见拐弯，闷头不吭声也照样会被多想。',
          null,
          this.communicationChoices(role),
          '结束沟通',
          { intent: 'endCommunication' },
        );

      case TurnPhase.SecretAction:
        return scene(
          '场 3 · 关灯之后',
          role === Role.Child ? 'BedroomNight' : role === Role.Parent ? 'LivingRoom' : 'TeacherOffice',
          [placement(role === Role.Child ? 'Child' : role === Role.Parent ? 'Parent' : 'Teacher', 'Center', 'exhausted')],
          'None',
          '关了灯以后，三个人背着彼此，各自做了一个没摆上台面的决定。',
          '暗置方案：另外两方看不到你的选择，阶段 4 才会翻牌。',
          null,
          role === Role.Child
            ? this.actionChoices('ACT-C10', 'ACT-C02')
            : role === Role.Parent
              ? this.actionChoices('ACT-P04', 'ACT-P01')
              : this.actionChoices('ACT-T01', 'ACT-T04'),
          '封存空方案 · 什么都不做',
          { intent: 'lockActions', slots: [] },
        );

      case TurnPhase.RevealAndResolution:
        return scene(
          '场 4 · 牌面翻开',
          'Classroom',
          [
            placement('Teacher', 'Left', 'tense'),
            placement('Child', 'Center', 'hurt'),
            placement('Parent', 'Right', 'tense'),
          ],
          'None',
          '暗地里的打算一张张翻到台面上，撞在一块儿的账当场结清。',
          '结算已经在权威端完成；舞台上看到的是它留在三个人脸上的痕迹。',
          null,
          [],
          '跳过演示',
          { intent: 'skipPlayback' },
        );

      case TurnPhase.ExamAndRanking:
        return scene(
          '场 5 · 成绩落定',
          'Classroom',
          [
            placement('Teacher', 'Left', 'calm'),
            placement('Child', 'Center', 'hurt'),
            placement('Parent', 'Right', 'tense'),
          ],
          'None',
          '这一回大考的分数和名次出来了，三个人盯着看的从来不是同一个数。',
          '本端的成绩区间与名次只在裁剪视图允许的范围内呈现。',
          null,
          [],
          '收起成绩',
          { intent: 'dismissReport' },
        );

      default:
        return scene(
          '场 6 · 余韵',
          role === Role.Teacher ? 'TeacherOffice' : 'LivingRoom',
          role === Role.Teacher
            ? [placement('Teacher', 'Center', 'exhausted')]
            : [placement('Parent', 'Left', 'tense'), placement('Child', 'Right', 'hurt')],
          'None',
          '夜深了，屋里或办公室只留着一盏灯。这回合过去了，彼此心里的成见还没散。',
          '余韵阶段：认知滤镜按各自这一回合的经历更新。',
          null,
          [],
          '进入下一节点',
          { intent: 'proceedToNextNode' },
        );
    }
  }

  // 固定事件的 A/B 盲选（文案来自配置表，提交为 ChooseEventOption）
  private eventChoices(role: Role, round: NodeId): StageChoice[] {
    const nodeEvent = this.config.getNodeEvent(round);
    return nodeEvent.options
      .filter((option) => option.role === role)
      .map((option) => ({
        label: option.label,
        hint: '事件盲选 · 阶段 4 才结算',
        intent: { intent: 'chooseEventOption', eventId: nodeEvent.id, optionId: option.id },
        sfxId: 'sfx_paper_flip_card',
        artId: nodeEvent.id,
        artKind: 'Event',
      }));
  }

  private communicationChoices(role: Role): StageChoice[] {
    return role === Role.Child
      ? [this.scriptChoice('CARD_DEF_01', Channel.TrackA), this.scriptChoice('CARD_DEF_02', Channel.TrackA)]
      : role === Role.Parent
        ? [this.scriptChoice('CARD_COMP_02', Channel.TrackA), this.scriptChoice('CARD_GUILT_01', Channel.TrackA)]
        : [this.scriptChoice('CARD_COMP_05', Channel.TrackA), this.scriptChoice('CARD_ATK_04', Channel.TrackA)];
  }

  private actionChoices(firstId: string, secondId: string): StageChoice[] {
    return [this.actionChoice(firstId), this.actionChoice(secondId)];
  }

  private scriptChoice(cardId: string, channel: Channel): StageChoice {
    const card = this.config.getScriptCard(cardId);
    return {
      label: card.line,
      hint: `话术卡 · ${card.overtIntent} · ${CHANNELS.chineseName(channel)}`,
      intent: { intent: 'playScriptCard', cardId: card.id, channel, phraseParts: [card.line] },
      sfxId: 'sfx_wechat_send',
      artId: card.id,
      artKind: 'ScriptCard',
    };
  }

  private actionChoice(cardId: string): StageChoice {
    const card = this.config.getActionCard(cardId);
    const placement = card.placement === CardPlacement.Open ? '明置' : '暗置';
    return {
      label: card.name,
      hint: `行动牌 · ${placement} · ${card.apCost} AP`,
      intent: {
        intent: 'lockActions',
        slots: [actionSlot(card.id, card.placement, card.apCost)],
      },
      sfxId: 'sfx_stamp_seal',
      artId: card.id,
      artKind: 'ActionCard',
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

function phaseOf(phase: string): TurnPhase {
  switch (phase) {
    case 'Communication':
      return TurnPhase.Communication;
    case 'SecretAction':
      return TurnPhase.SecretAction;
    case 'RevealAndResolution':
      return TurnPhase.RevealAndResolution;
    case 'ExamAndRanking':
      return TurnPhase.ExamAndRanking;
    case 'Aftermath':
      return TurnPhase.Aftermath;
    default:
      return TurnPhase.System;
  }
}
