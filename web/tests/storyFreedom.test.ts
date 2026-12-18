import { expect, it } from 'vitest';
import { LocalMatchController } from '../src/app/localMatchController';
import { actionSlot } from '../src/core/actions/types';
import { GameConfig } from '../src/core/config/gameConfig';
import { NodeId, Role } from '../src/core/contracts';
import { storyActions, storyChoices } from '../src/drama/choices';
import { DramaDirector } from '../src/drama/dramaDirector';
import { actionsHere, nightChoices } from '../src/explore/storyPlanner';
import { sketchResult } from '../src/explore/sceneChallenges';
import { CHILD, PARENT, TEACHER, createStarted, step } from './helpers';

const config = GameConfig.loadDefault();

it('首晚约定由玩家决定是否兑现，自动应对查房不会再把日记、休息各算一次', () => {
  const game = createStarted(38);
  game.jumpTo(NodeId.R1);
  step(game);
  const director = new DramaDirector(config);
  const scene = () => director.directionFor(Role.Child, game.projectFor(CHILD));
  const confession = scene().choices.find(c => c.artId === 'CARD_DEF_07')!;
  expect(game.submit(CHILD, confession.intent).isAccepted).toBe(true);
  step(game);
  expect(scene().line).toContain('周六下午');
  expect(scene().choices[0]!.artId).toBe('ACT-C10');
  const slots = (role: Role, ids: string[]) => storyActions(config, role, game.projectFor(role))
    .flatMap(c => c.intent.intent === 'lockActions' && ids.includes(c.artId!) ? c.intent.slots : []);
  const plan = slots(Role.Child, ['ACT-C02', 'ACT-C04', 'ACT-C10']);
  expect(plan).toHaveLength(3);
  plan.find(s => s.cardId === 'ACT-C02')!.sketch = 'auto';
  game.submit(PARENT, { intent: 'lockActions', slots: slots(Role.Parent, ['ACT-P01']) });
  game.submit(TEACHER, { intent: 'lockActions', slots: [] });
  expect(game.submit(CHILD, { intent: 'lockActions', slots: plan }).isAccepted).toBe(true);
  expect(game.projectFor(CHILD).memories?.at(-1)?.incidents).toHaveLength(1);
  step(game, 3);
  expect(scene().pages?.join('')).toContain('约好的那个周六下午');
});

it('各身份能从现场安排推荐以外的事，保留角色限制和夜间快捷项', () => {
  for (const [role, spot, id] of [
    [Role.Child, 'desk_drawer_day', 'ACT-C11'],
    [Role.Parent, 'living_day_table', 'ACT-P11'],
    [Role.Teacher, 'classroom_podium_day', 'ACT-T06'],
  ] as const) {
    const game = LocalMatchController.createStory(role, 38);
    const view = game.projectForRole(role);
    const all = storyActions(config, role, view);
    expect(all.every(c => config.getActionCard(c.artId!).role === role)).toBe(true);
    expect(actionsHere(spot, role, all).map(c => c.artId)).toContain(id);
    const recommended = storyChoices(config, role, { ...view, phase: 'SecretAction' });
    expect(recommended.map(c => c.artId)).not.toContain(id);
    const chosen = new Set([recommended[0]!.artId!, id]);
    const shown = nightChoices(all, chosen);
    expect(shown).toHaveLength(3);
    expect(shown.map(c => c.artId)).toEqual(expect.arrayContaining([...chosen]));
    game.dispose();
  }
});

it('提前选的作品集和日记能读档、跨阶段并共同结算，确认后清空草稿', () => {
  const game = LocalMatchController.createStory(Role.Child, 38);
  game.syncStoryCompanions();
  const ids = ['ACT-C11', 'ACT-C04'];
  game.saveStoryDraft(ids);
  const resumed = LocalMatchController.resume({
    schemaVersion: 1, savedAt: '', playMode: 'solo_ai', experienceMode: 'story',
    humanRoles: [Role.Child], setup: game['setup'], intentLog: game['intentLog'], storyDraft: game['storyDraft'],
  }, 'relaxed');
  game.dispose();
  const event = config.getNodeEvent(NodeId.R1);
  resumed.submit({ intent: 'chooseEventOption', eventId: event.id, optionId: 'B' });
  resumed.submit({ intent: 'acknowledge' });
  resumed.syncStoryCompanions();
  resumed.submit({ intent: 'endCommunication' });
  resumed.syncStoryCompanions();
  expect(resumed.getStoryDraft()).toEqual(ids);
  const choices = storyActions(config, Role.Child, resumed.projectForRole(Role.Child));
  expect(choices.map(c => c.artId)).not.toContain('ACT-C05');
  const slots = ids.flatMap(id => {
    const { intent } = choices.find(c => c.artId === id)!;
    return intent.intent === 'lockActions' ? intent.slots : [];
  });
  expect(resumed.submit({ intent: 'lockActions', slots }).isAccepted).toBe(true);
  expect(resumed.getStoryDraft()).toEqual([]);
  expect(resumed.projectForRole(Role.Child).memories?.at(-1)?.actions).toEqual(ids);
  resumed.dispose();
});

it('查房只判定一次，未画完不算被抓，玩家操作结果决定冲突记录', () => {
  const slot = (id: string) => {
    const card = config.getActionCard(id);
    return actionSlot(id, card.placement, card.apCost);
  };
  for (const [progress, caught, outcome] of [[0, 0, '收起画本'], [55, 0, '伪装成功'], [95, 1, '当场识破']] as const) {
    const game = createStarted(38);
    game.jumpTo(NodeId.R1);
    step(game, 2);
    const sketch = sketchResult(progress, caught);
    expect(game.submit(PARENT, { intent: 'lockActions', slots: [slot('ACT-P01')] }).isAccepted).toBe(true);
    expect(game.submit(TEACHER, { intent: 'lockActions', slots: [] }).isAccepted).toBe(true);
    expect(game.submit(CHILD, { intent: 'lockActions', slots: [slot('ACT-C01'), { ...slot('ACT-C02'), sketch }] }).isAccepted).toBe(true);
    expect(game.projectFor(CHILD).memories?.at(-1)?.incidents).toEqual([outcome]);
    if (!caught) expect(game.projectFor(PARENT).memories?.at(-1)?.incidents).toEqual([]);
  }
});
