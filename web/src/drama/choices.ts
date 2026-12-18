import { Channel, Role, RULES, StatCode } from '../core/contracts';
import { requirementsAllMatch, type GameConfig, type RequirementGroup } from '../core/config/gameConfig';
import type { ProjectedView } from '../core/projection/projectedViews';
import { ChannelPolicy } from '../core/communication/communication';
import { actionSlot, CardPlacement, type StatDelta } from '../core/actions/types';
import type { StageChoice } from './dramaModels';

// 每一行按家长、孩子、班主任排列。候选顺序同时决定该章的重心。
const actions = [
  [[1,4,8],[1,2,5],[1,3,11]], [[3,11,4],[5,10,7],[10,5,4]],
  [[5,9,10],[11,7,9],[6,3,7]], [[1,4,9],[10,2,7],[2,11,4]],
  [[7,3,10],[1,5,8],[9,6,2]], [[5,9,1],[4,11,12],[7,3,4]],
  [[11,6,9],[6,8,2],[4,5,10]], [[3,4,10],[10,11,9],[12,8,5]],
  [[12,2,4],[3,4,7],[3,5,2]], [[8,9,10],[11,7,6],[8,11,7]],
  [[3,6,12],[1,10,8],[9,4,12]], [[4,10,9],[5,2,7],[11,1,5]],
];

const speeches = [
  ['C2 A1 IP','D1 D2 D7','A6 C3 IT'], ['G3 C4 IP','D6 D3 D4','G7 A7 IT'],
  ['G4 C6 IP','D2 D5 D7','C7 A3 IT'], ['C2 G1 IP','D1 D2 D7','C5 A4 IT'],
  ['A3 C4 G4','D3 D6 D5','C5 C3 IT'], ['A2 G6 IP','D2 D4 D7','A7 C7 IT'],
  ['G2 G3 IP','D6 D1 D5','G7 A6 IT'], ['C7 C6 IP','D2 D3 D4','C5 G5 IT'],
  ['C3 A6 IP','D7 D1 D4','A6 A3 IT'], ['G1 G4 IP','D3 D6 D7','C3 A4 IT'],
  ['A7 C6 IP','D7 D5 D1','G5 C5 IT'], ['G4 G2 IP','D1 D4 D6','A3 G5 IT'],
];

// 保留原话术的渠道、门槛和结算，只为当前一幕换一句当事人会说的话。
const lines: Record<string, string>[] = [
  { C2: '林思远这回错了几道？你俩上课不就隔一张桌子吗？', D1: '嗯。卷子等我吃完再拿。', A6: '最后那道送分题，我在黑板上讲了几遍？' },
  { G3: '为这两门课，我们连回老家的票都没买。', C4: '你同桌年初三就去上课了，我们还多歇一天呢。', G7: '寒假在家这十几天，总不能也让我挨个打电话催吧。' },
  { G4: '只要以后能上个好大学，学哪科我都供你。', C6: '老师，麻烦您也劝劝他。画画的时间先腾出来吧。', D2: '你们连我喜欢哪科都没问过。', D5: '那你们签吧，反正表在你们手里。', D7: '我怕选错。也怕你们替我选了，我连后悔都没处说。', C7: '别人都把兴趣班停了，你还想拿几节晚自习画画？', A3: '不能因为物理难就躲，别人怎么学得下来？' },
  { C2: '同样的卷子，林思远家长怎么不用留下谈话？', G1: '这三年我就盼着你争口气。今天你让我怎么走出这扇门？', D1: '回去我再订正一遍。', D2: '你能等走出学校再说吗？', D7: '我站在楼梯口，想了半天都不敢过来。', C5: '下学期的分班线就在屏幕上。各位自己对照一下。', A4: '一个个书包装得挺沉，心思用在学习上的有几个？' },
  { A3: '一张分班卷就把你难住了？到底下没下功夫？', D3: '我按新课表来。这个月不请假了。', D6: '为了留在这个班，还要花多少钱？', C5: '普通班的座位已经排好了，你们还想坐在这里吗？' },
  { A2: '老师夸你两句画得好，你就真打算靠这个吃饭了？', D2: '写在纸上的话，就不能只给我自己看吗？', D4: '把纸折好，放进口袋。', D7: '我一直没敢说。我怕你们看完就把它扔了。', C7: '别人的抽屉装的都是卷子，你这里装的什么？' },
  { G2: '我连晚班都接了，你还要买画册？', D6: '别再续费了。画册我也能自己想办法。', D1: '嗯，画册的事先算了。', G7: '您得在家盯着。学校不可能再单独给他补一轮。' },
  { C7: '同学都进营了，你还惦记着暑假那点事？', C6: '老师，麻烦您把他也算上。请假的事我回家跟他说。', D2: '都说是自愿的，怎么没人问我愿不愿意？', D3: '好，我明天自己带被子来。', D4: '把协议推回桌子中间，低下头。', G5: '我暑假一天也没给自己留，你们还要请一星期？' },
  { C3: '再撑半小时，能多做多少题？', D7: '我看得见字。可读到下一行，上一行就忘了。', D4: '用书挡住脸，没接话。', A6: '这道题刚才才讲过，你连题干都没听进去？' },
  { G1: '这封信上就一句话。咱们家往后全指望你了。', D3: '还剩一百天。我会照着计划把题刷完。', D7: '我最怕考完那天，不知道该怎么给家里打电话。', A4: '还有一百天，喊口号的声音都这么小？', IT: '最后一排的同学也听我说。睡不着的时候，来找我。' },
  { A7: '才二模就看不进去字，高考那天你怎么办？', D7: '我怕又看串行。能不能先把今天的量减一点？', D1: '嗯，我会一行一行看。', C5: '还有最后一次模拟考，排名靠后的别松劲。' },
  { G4: '准考证拿好了。只要考上，学费再贵我都认。', IP: '别的都不说了。回来吃火锅，你挑地方。', D1: '嗯，都带了。', D4: '把文具袋拉好，轻轻带上门。', D6: '钱的事能不能等我考完再提？', G5: '老师陪了你们三年，就看明天了。', IT: '今晚早点睡。明天我就在考场门口，找不着路就来问我。' },
];

const verbs: Record<string, string[]> = {
  P: ['推开房门，看看他到底在干什么','把他的手机收进我的抽屉','报三千元的辅导课','添置这个月的夜宵，今晚先热杯牛奶','把闲书和画册收走','私下问班主任，能不能管严些','托人换个座位','把表哥的成绩转到家里群','放下手机，听他把话说完','答应他，没考好也有别的路','接下晚班，今天不回去吃饭','约个号，带他去看看'],
  C: ['再做两套卷子，哪怕今晚睡晚点','把画本压在练习册底下，偷偷画一会儿','把旧手机从盒子底下翻出来','写进日记，给这一页上锁','拿着错题去找林思远','贴近门缝，听听他们在说什么','敲开门，说我真的撑不住了','按他们说的做，别的都不想了','老师点到我时，低头不说话','商量一下，给我半天歇歇','留一晚给自己的作品集','把门反锁，今晚谁也不想见'],
  T: ['照原计划给全班讲完这套题','在班会上点名说说排名','放学后留他聊十分钟','私信家长，请家里盯紧些','把重复抄写的作业划掉','给他调个座位','下班后去家里坐坐','把升学倒计时贴上墙','去教研组替他争取一次机会','照家委会的意思加印一套卷子','在卷子背面给他写几句话','请半天假，回家吃顿饭'],
};

export function storyBudget(view: ProjectedView): number {
  return view.role === 'Child' ? view.selfState.MAX_AP
    : view.role === 'Teacher' ? view.selfState.ATTN_T : RULES.actionPoints.base;
}

export function expenseK(deltas: StatDelta[]): number {
  return deltas.reduce((sum, item) => item.code === StatCode.FUND && item.delta.lt(0) ? sum - item.delta.toNumber() : sum, 0);
}

function meets(view: ProjectedView, requirements: RequirementGroup[]): boolean {
  return requirementsAllMatch(requirements, code => {
    const value = Reflect.get(view.selfState, StatCode[code]);
    return typeof value === 'number' ? value : NaN;
  });
}

function scriptId(code: string): string {
  if (code.startsWith('I')) return 'CARD_ICE_BREAK_' + code[1];
  const names: Record<string, string> = { C: 'COMP', A: 'ATK', G: 'GUILT', D: 'DEF' };
  return 'CARD_' + names[code.charAt(0)] + '_0' + code[1];
}

export function storyChoices(config: GameConfig, role: Role, view: ProjectedView): StageChoice[] {
  if (view.phase !== 'Communication') return storyActions(config, role, view).slice(0, 3);
  const last = view.memories?.find(m => m.round === view.round - 1);
  const result: StageChoice[] = [];
  const audience = ChannelPolicy.isThreeWayNode(view.round) ? '当着两人的面说'
    : ['说给孩子听','说给家长听','告诉家长和孩子'][role]!;
  const codes = speeches[view.round - 1]![role]!.split(' ');
  if (last?.incidents.length || last?.actions?.includes('ACT-C07') || last?.action === 'ACT-C07') codes.unshift(['IP','D7','IT'][role]!);
  const available = [...new Set(codes)].filter(code => {
    const card = config.getScriptCard(scriptId(code));
    return card.applicableRoles.includes(role) && meets(view, card.requirements);
  });
  // 只有两句可选时仍保留上次的说法，另给沉默的余地。
  for (const code of available) {
    const id = scriptId(code);
    const card = config.getScriptCard(id);
    if (available.length > 2 && id === last?.speech) continue;
    const line = lines[view.round - 1]![code] ?? card.line;
    const channel = card.channels.includes(Channel.TrackA) ? Channel.TrackA : Channel.TrackB;
    result.push({
      label: line, hint: channel === Channel.TrackB ? '家校私聊' : audience,
      intent: { intent: 'playScriptCard', cardId: id, channel, phraseParts: [line] },
      artId: id, artKind: 'ScriptCard', sfxId: 'sfx_wechat_send',
    });
    if (result.length === 3) break;
  }
  return result;
}

/** 同一份合法行动清单，前三项供剧情推荐，其余可在场景里主动安排。 */
export function storyActions(config: GameConfig, role: Role, view: ProjectedView): StageChoice[] {
  const last = view.memories?.find(m => m.round === view.round - 1);
  const previous = view.memories?.filter(m => m.round < view.round) ?? [];
  const own = view.memories?.find(m => m.round === view.round);
  const result: StageChoice[] = [];
  const prefix = ['P','C','T'][role]!;
  const pool = [...actions[view.round - 1]![role]!];
  // 白天已经请教过同桌，当晚留出休整的选项，避免同一件事重复提分。
  if (view.role === 'Child' && view.round === 1 && own?.option === 'B') pool[2] = 10;
  const saturday = role === Role.Child && view.round === 1 && own?.speech === 'CARD_DEF_07';
  if (saturday) pool.unshift(10);
  if (view.role === 'Child' && view.selfState.STA < RULES.actionPoints.childExhaustedBelow) pool.unshift(10);
  if (view.role === 'Child' && view.selfState.SAN < 30) pool.unshift(view.round % 2 ? 7 : 10);
  if (view.role === 'Parent' && view.selfState.FUND_K < 6) pool.unshift(11);
  if (view.role === 'Teacher' && view.selfState.BURNOUT_T >= 75) pool.unshift(12);
  if (own?.option === 'B' && view.round === 3 && role === Role.Child) pool.unshift(11);
  if (view.round === 6 && previous.find(m => m.round === 3)?.option === 'B') pool.unshift([9,11,7][role]!);
  const budget = storyBudget(view);
  const deferred: StageChoice[] = [];
  const candidates = new Set([...pool, ...Array.from({length: 12}, (_, i) => (i + view.round) % 12 + 1)]);
  for (const n of candidates) {
    const id = 'ACT-' + prefix + String(n).padStart(2, '0');
    if (id === 'ACT-C05' && view.round === 1 && own?.option === 'B') continue;
    const card = config.getActionCard(id);
    if (card.apCost > budget || !meets(view, card.requirements)) continue;
    const cost = expenseK(card.deltas) + card.tutorTierK + card.rentK;
    if (view.role === 'Parent' && view.selfState.FUND_K < 0 && cost > 0) continue;
    const restNeeded = id === 'ACT-C10' && view.role === 'Child' && view.selfState.STA < RULES.actionPoints.childExhaustedBelow;
    const repeated = !restNeeded && !result.length && (last?.action === id || last?.actions?.includes(id));
    const visibility = card.placement === CardPlacement.Open ? '公开' : '保密';
    (repeated ? deferred : result).push({
      label: saturday && id === 'ACT-C10' ? '和妈妈约好，周六下午留给自己' : verbs[prefix]![n-1]!,
      hint: visibility + (cost ? ' · ' + cost * 1000 + ' 元' : ''),
      expenseK: cost,
      intent: { intent: 'lockActions', slots: [actionSlot(id, card.placement, card.apCost, card.tutorTierK || null)] },
      artId: id, artKind: 'ActionCard', sfxId: 'sfx_stamp_seal',
    });
  }
  return [...result, ...deferred];
}
