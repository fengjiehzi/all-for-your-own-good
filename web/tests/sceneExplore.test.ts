import { describe, expect, it } from 'vitest';
import { MatchMode, NodeId, Role, StatCode } from '../src/core/contracts';
import { LocalMatchController } from '../src/app/localMatchController';
import { hasArt, propPath, scenePathForKey } from '../src/art/artCatalog';
import { SCENE_META } from '../src/explore/sceneHotspots';
import { CITY_LOCATIONS, computeWalkWaypoints } from '../src/explore/cityMap';
import { evaluateAllBuildings } from '../src/explore/unlockRules';
import { CHALLENGE_META } from '../src/explore/challengeCatalog';
import type { SaveData } from '../src/app/saveStorage';

describe('场景探索热区、大地图与挑战检定系统', () => {
  it('全部大地图地点与场景热区引用的场景图和道具图均存在于美术清单', () => {
    for (const loc of CITY_LOCATIONS) {
      expect(hasArt(scenePathForKey(loc.sceneKey)), `缺失地图场景 ${loc.sceneKey}`).toBe(true);
    }
    for (const meta of Object.values(SCENE_META)) {
      expect(hasArt(scenePathForKey(meta.sceneKey)), `缺失热区场景 ${meta.sceneKey}`).toBe(true);
      for (const spot of meta.hotspots) {
        if (spot.propArtId !== undefined) {
          expect(hasArt(propPath(spot.propArtId)), `缺失热区道具 ${spot.propArtId}`).toBe(true);
        }
        if (spot.objectArtId !== undefined) {
          expect(hasArt(propPath(spot.objectArtId)), `缺失物体实体贴图 ${spot.objectArtId}`).toBe(true);
        }
        if (spot.challengeId !== undefined) {
          expect(CHALLENGE_META[spot.challengeId], `未定义挑战 ${spot.challengeId}`).toBeDefined();
        }
      }
    }
  });

  it('孩子视角场景挑战检定通过权威端真实生效，并严格限制同回合防刷与次数上限', () => {
    const controller = LocalMatchController.createStory(Role.Child, 202604);
    const beforeView = controller.projectForRole(Role.Child);
    expect(beforeView.role).toBe('Child');
    if (beforeView.role !== 'Child') {
      return;
    }
    const beforeSan = beforeView.selfState.SAN;
    const beforeSelf = beforeView.selfState.SELF;

    // 1. 完成「躲查房」优秀检定：SELF +5, SAN +5
    const hideGreat = CHALLENGE_META.bedroom_hide_check!.outcomes.great;
    const first = controller.submitSceneChallenge(
      'bedroom_hide_check',
      'great',
      hideGreat.headline,
      hideGreat.deltas,
    );
    expect(first.isAccepted).toBe(true);

    const afterFirst = controller.projectForRole(Role.Child);
    expect(afterFirst.role).toBe('Child');
    if (afterFirst.role !== 'Child') {
      return;
    }
    expect(afterFirst.selfState.SELF).toBe(Math.min(100, beforeSelf + 5));
    expect(afterFirst.selfState.SAN).toBe(Math.min(100, beforeSan + 5));
    expect(controller.hasCompletedChallenge(NodeId.R1, 'bedroom_hide_check')).toBe(true);
    expect(controller.getRoundChallengeCount(NodeId.R1)).toBe(1);

    // 2. 同回合重复提交同一项挑战应被权威端拒绝
    const duplicate = controller.submitSceneChallenge(
      'bedroom_hide_check',
      'great',
      hideGreat.headline,
      hideGreat.deltas,
    );
    expect(duplicate.isAccepted).toBe(false);

    // 3. 同回合完成第 2 项不同挑战（自习抓回神）：TRUST_T +4
    const beforeTrustT = afterFirst.selfState.TRUST_T;
    const driftGreat = CHALLENGE_META.classroom_catch_drift!.outcomes.great;
    const second = controller.submitSceneChallenge(
      'classroom_catch_drift',
      'great',
      driftGreat.headline,
      driftGreat.deltas,
    );
    expect(second.isAccepted).toBe(true);
    expect(controller.getRoundChallengeCount(NodeId.R1)).toBe(2);

    const afterSecond = controller.projectForRole(Role.Child);
    if (afterSecond.role === 'Child') {
      expect(afterSecond.selfState.TRUST_T).toBe(Math.min(100, beforeTrustT + 4));
    }

    // 4. 同回合第 3 项不同挑战超过 2 次上限应被拒绝（只允许自由练习）
    const studyGreat = CHALLENGE_META.bedroom_study_focus!.outcomes.great;
    const third = controller.submitSceneChallenge(
      'bedroom_study_focus',
      'great',
      studyGreat.headline,
      studyGreat.deltas,
    );
    expect(third.isAccepted).toBe(false);
    expect(controller.getRoundChallengeCount(NodeId.R1)).toBe(2);
    controller.dispose();
  });

  it('包含场景挑战检定的存档可确定性重放恢复一致数值', () => {
    const original = LocalMatchController.createStory(Role.Child, 88421);
    const outcome = CHALLENGE_META.bedroom_hide_check!.outcomes.miss;
    const res = original.submitSceneChallenge('bedroom_hide_check', 'miss', outcome.headline, outcome.deltas);
    expect(res.isAccepted).toBe(true);

    const viewAfter = original.projectForRole(Role.Child);
    const snapshot = original.getSnapshot();
    const save: SaveData = {
      schemaVersion: 1,
      savedAt: new Date().toISOString(),
      playMode: 'solo_ai',
      humanRoles: [Role.Child],
      setup: {
        mode: MatchMode.Standard3,
        seed: 88421,
        players: snapshot.players.map((p) => ({
          id: p.id,
          role: p.role,
          family: p.role === Role.Teacher ? 0 : 1,
          archetypeId: p.role === Role.Parent ? 'P-01' : p.role === Role.Child ? 'C-01' : 'T-01',
        })),
      },
      intentLog: [
        ...snapshot.players.map((p) => ({ playerId: p.id, intent: { intent: 'acknowledge' as const } })),
        {
          playerId: snapshot.activePlayerId,
          intent: null,
          challenge: {
            challengeId: 'bedroom_hide_check',
            grade: 'miss',
            summary: outcome.headline,
            deltas: [{ code: StatCode.TRUST_P, delta: -4 }, { code: StatCode.SAN, delta: -5 }],
          },
        },
      ],
      experienceMode: 'story',
    };

    const resumed = LocalMatchController.resume(save, 'relaxed');
    const resumedView = resumed.projectForRole(Role.Child);
    expect(viewAfter.role).toBe('Child');
    expect(resumedView.role).toBe('Child');
    if (viewAfter.role === 'Child' && resumedView.role === 'Child') {
      expect(resumedView.selfState.SAN).toBe(viewAfter.selfState.SAN);
      expect(resumedView.selfState.TRUST_P).toBe(viewAfter.selfState.TRUST_P);
    }
    expect(resumed.getRoundChallengeCount(NodeId.R1)).toBe(1);

    original.dispose();
    resumed.dispose();
  });

  it('2.5D 小城建筑按剧情节点与身心状态渐进解锁，开局不全部开放', () => {
    const controller = LocalMatchController.createStory(Role.Child, 12345);
    const r1View = controller.projectForRole(Role.Child);

    // R1 阶段 1 开局（校门口）：仅教学楼与客厅开放，卧室/考场/连廊/补习/医院均锁住
    const initialStates = evaluateAllBuildings(r1View, 'school_gate_day_clear');
    expect(initialStates.get('classroom')?.unlocked).toBe(true);
    expect(initialStates.get('livingroom')?.unlocked).toBe(true);
    expect(initialStates.get('bedroom')?.unlocked).toBe(false);
    expect(initialStates.get('exam')?.unlocked).toBe(false);
    expect(initialStates.get('corridor')?.unlocked).toBe(false);
    expect(initialStates.get('tutoring')?.unlocked).toBe(false);
    expect(initialStates.get('hospital')?.unlocked).toBe(false);

    // 模拟推进到 R1 阶段 3（暗置规划夜晚）→ 解锁二楼卧室
    const nightView = { ...r1View, phase: 'SecretAction' };
    const nightStates = evaluateAllBuildings(nightView, 'child_bedroom_desk_night');
    expect(nightStates.get('bedroom')?.unlocked).toBe(true);
    expect(nightStates.get('tutoring')?.unlocked).toBe(false);

    // 模拟到达 R4（家长会风暴）→ 补习楼与红榜连廊、考场解锁
    const r4View = { ...r1View, round: NodeId.R4, phase: 'System' };
    const r4States = evaluateAllBuildings(r4View, 'school_corridor_dusk');
    expect(r4States.get('corridor')?.unlocked).toBe(true);
    expect(r4States.get('exam')?.unlocked).toBe(true);
    expect(r4States.get('tutoring')?.unlocked).toBe(true);

    // 模拟孩子精力跌破 45 → 医院急诊楼立刻解锁
    if (r1View.role === 'Child') {
      const tiredView = {
        ...r1View,
        selfState: { ...r1View.selfState, STA: 40 },
      };
      const tiredStates = evaluateAllBuildings(tiredView, 'classroom_day');
      expect(tiredStates.get('hospital')?.unlocked).toBe(true);
    }

    controller.dispose();
  });

  it('2.5D 街区南北跨街寻路会自动沿中央主干道拐点绕行', () => {
    const path = computeWalkWaypoints({ x: 225, y: 235 }, { x: 675, y: 360 });
    expect(path.length).toBe(3);
    expect(path[0]?.y).toBe(296);
    expect(path[1]?.y).toBe(296);
    expect(path[2]).toEqual({ x: 675, y: 360 });
  });
});
