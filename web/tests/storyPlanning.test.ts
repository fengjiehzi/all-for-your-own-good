import { expect, it } from 'vitest';
import { LocalMatchController } from '../src/app/localMatchController';
import { GameConfig } from '../src/core/config/gameConfig';
import { FAMILY_A, NodeId, Role } from '../src/core/contracts';
import { Dec } from '../src/core/numerics/decimalMath';
import { DramaDirector } from '../src/drama/dramaDirector';
import { CHALLENGE_META } from '../src/explore/challengeCatalog';
import { CHILD, createStarted, step } from './helpers';

it('答题卡的发挥加成进入本次成绩，不会被重新计算的发挥覆盖', () => {
  function exam(play: boolean) {
    const game = createStarted(38);
    game.jumpTo(NodeId.R2);
    if (play) {
      const challenge = CHALLENGE_META.exam_answer_sheet!;
      const deltas = challenge.outcomes.ok.deltas.map(d => ({ code: d.code, delta: Dec(d.delta) }));
      expect(game.applySceneChallenge(CHILD, challenge.id, deltas).isAccepted).toBe(true);
    }
    step(game, 4);
    return game.state.currentTurn!.examReports.get(FAMILY_A)!;
  }
  const before = exam(false);
  const after = exam(true);
  expect(after.aca).toBe(before.aca);
  expect(after.mod - before.mod).toBe(3);
});

it('个人反馈按发言区分，组合安排拒绝超支、完整结算并可读档', () => {
  const game = LocalMatchController.createStory(Role.Child, 38);
  const director = new DramaDirector(GameConfig.loadDefault());
  const scene = () => director.directionFor(Role.Child, game.projectForRole(Role.Child));
  game.syncStoryCompanions();
  game.submit(scene().choices[1]!.intent);
  game.submit({ intent: 'acknowledge' });
  game.syncStoryCompanions();
  expect(scene().feedback).toContain('防线 -8 · 认同 -6 · 亲子信任 -5');
  expect(scene().feedback).toContain('防线 -9 · 认同 -6');
  game.submit({ intent: 'endCommunication' });
  game.syncStoryCompanions();
  const slots = scene().choices.flatMap(c => c.intent.intent === 'lockActions' ? c.intent.slots : []);
  expect(game.submit({ intent: 'lockActions', slots }).isAccepted).toBe(false);
  expect(game.submit({ intent: 'lockActions', slots: slots.slice(0, 2) }).isAccepted).toBe(true);
  game.syncStoryCompanions();
  const view = game.projectForRole(Role.Child);
  expect(view.memories?.at(-1)?.actions).toEqual(['ACT-C01', 'ACT-C02']);
  expect(scene().pages?.join('')).toContain('画里那个人');
  const resumed = LocalMatchController.resume({
    schemaVersion: 1, savedAt: '', playMode: 'solo_ai', experienceMode: 'story',
    humanRoles: [Role.Child], setup: game['setup'], intentLog: game['intentLog'],
  }, 'relaxed');
  expect(resumed.projectForRole(Role.Child).memories).toEqual(view.memories);
  const result = game.submit({ intent: 'skipPlayback' });
  expect(result.isAccepted).toBe(true);
  expect(game.submitSceneChallenge('exam_answer_sheet', 'ok', '', []).isAccepted).toBe(false);
  game.dispose();
  resumed.dispose();
});
