import { describe, expect, it } from 'vitest';
import { LocalMatchController } from '../src/app/localMatchController';
import { GameConfig } from '../src/core/config/gameConfig';
import { NodeId, Role, Channel } from '../src/core/contracts';
import { DramaDirector } from '../src/drama/dramaDirector';
import { acknowledgeAll, createStarted, step, CHILD, PARENT, TEACHER } from './helpers';

describe('单人剧情 · 个人记录', () => {
  it('家校私聊只给收发双方，成绩在公布后出现，下一轮保留旧榜', () => {
    const match = createStarted(38);
    match.jumpTo(NodeId.R4);
    acknowledgeAll(match);
    const result = match.submit(PARENT, { intent: 'playScriptCard', channel: Channel.TrackB,
      cardId: 'CARD_COMP_06', phraseParts: ['请保密'] });
    expect(result.isAccepted).toBe(true);
    expect(match.projectFor(CHILD).messages).toEqual([]);
    expect(match.projectFor(TEACHER).messages?.[0]?.private).toBe(true);
    step(match, 2);
    expect(match.projectFor(CHILD).reports).toEqual([]);
    step(match);
    const report = match.projectFor(CHILD).reports![0]!;
    expect(report.score).toMatch(/^\d+ 分$/);
    expect(match.projectFor(PARENT).reports?.[0]).toEqual(report);
    expect(match.projectFor(TEACHER).reports?.[0]).toEqual(report);
    step(match, 2);
    expect(match.projectFor(CHILD).reports).toEqual([report]);
    expect(match.tryGetTruthTimeline()).toBeNull();
  });

  it('孩子有权看到伪装成功，家长只知道自己查过房', () => {
    const match = createStarted(2);
    match.jumpTo(NodeId.R1);
    step(match, 3);
    match.state.currentTurn!.conflicts.push({ conflict: 1, actor: PARENT, cardId: 'ACT-P01', outcome: '伪装成功' });
    expect(match.projectFor(CHILD).memories?.[0]?.incidents).toContain('伪装成功');
    expect(JSON.stringify(match.projectFor(PARENT))).not.toContain('伪装成功');
  });

  it('单人视角锁定，志愿草稿后再托管，复盘按实际选择生成，续档不重复行动', () => {
    const game = LocalMatchController.createStory(Role.Child, 87);
    const director = new DramaDirector(GameConfig.loadDefault());
    expect(() => game.projectForRole(Role.Parent)).toThrow();
    game.syncStoryCompanions();
    let count = 0;
    while (game.getSnapshot().view.round !== NodeId.R13 && count++ < 74) {
      const view = game.getSnapshot().view;
      expect(game.getSnapshot().truthReveal).toBeNull();
      const scene = director.directionFor(Role.Child, view);
      const pick = scene.choices.find(c => ['ACT-C10','ACT-C02','ACT-C07','CARD_DEF_07'].includes(c.artId!))
        ?? scene.choices.at(-1);
      if (pick) expect(game.submit(pick.intent).isAccepted).toBe(true);
      if (pick?.intent.intent !== 'lockActions') expect(game.submit(scene.readyIntent).isAccepted).toBe(true);
      game.syncStoryCompanions();
    }
    expect(game.getSnapshot().view.phase).toBe('ScoreReveal');
    expect(game.getSnapshot().view.admission?.absent).toBe(false);
    game.forceAdvance();
    game.syncStoryCompanions();
    expect(game.getSnapshot().view.admission?.submitted).toBe(false);
    expect(game.submit({ intent: 'submitVolunteerOption', optionSelf: true }).isAccepted).toBe(true);
    game.syncStoryCompanions();
    const history = game['intentLog'];
    const draft = history.findIndex(row => row.intent?.intent === 'submitVolunteerOption');
    expect(history.findIndex(row => row.intent?.intent === 'endorseVolunteer')).toBeGreaterThan(draft);
    const parent = history.findIndex(row => row.intent?.intent === 'forceLockVolunteer');
    if (parent >= 0) expect(parent).toBeGreaterThan(draft);
    game.fastForwardEpilogue();
    const truth = game.getSnapshot().truthReveal!;
    expect(truth.rows).toHaveLength(12);
    expect(truth.rows[0]?.experiences.find(e => e.role === Role.Child)?.event).toContain('林思远');
    expect(truth.echoIds).toHaveLength(3);
    const resumed = LocalMatchController.resume({ schemaVersion: 1, savedAt: '', playMode: 'solo_ai',
      experienceMode: 'story', setup: game['setup'], humanRoles: [Role.Child], intentLog: history, endingRecorded: true }, 'relaxed');
    resumed.syncStoryCompanions();
    expect(resumed.getSnapshot().truthReveal).toEqual(truth);
    expect(resumed['intentLog']).toHaveLength(history.length);
  });
});
