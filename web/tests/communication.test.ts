import { describe, expect, it } from 'vitest';
import { GameAuthority } from '../src/core/authority/gameAuthority';
import { ChannelPolicy, DistortionGrade, RedPenDistortion } from '../src/core/communication/communication';
import { GameConfig } from '../src/core/config/gameConfig';
import { Channel, FAMILY_A, MatchMode, NodeId, Role } from '../src/core/contracts';
import { FilterEngine } from '../src/core/projection/filterEngine';
import { AuthoritativeGameState } from '../src/core/state/authoritativeGameState';
import { createExtended5, createStandard3 } from '../src/core/state/matchSetup';

const PARENT = 0;
const CHILD = 1;
const TEACHER = 2;

function createStartedMatch(): GameAuthority {
  const authority = new GameAuthority(createStandard3(1), GameConfig.loadDefault());
  authority.start();
  for (const player of authority.players) {
    expect(authority.submit(player, { intent: 'acknowledge' }).isAccepted).toBe(true);
  }
  return authority;
}

function createMatchAt(node: NodeId): GameAuthority {
  const authority = createStartedMatch();
  for (let guard = 0; authority.state.node !== node && guard < 200; guard++) {
    authority.state.getChild(FAMILY_A).child!.san = 100;
    authority.advance(30_000);
  }
  expect(authority.state.node).toBe(node);
  return authority;
}

describe('ChannelPolicy 轨道权限与收件人', () => {
  it('只有被允许的阵营能在轨道发言', () => {
    const rows: Array<[Role, Channel, MatchMode, boolean]> = [
      [Role.Parent, Channel.TrackA, MatchMode.Standard3, true],
      [Role.Child, Channel.TrackA, MatchMode.Standard3, true],
      [Role.Teacher, Channel.TrackA, MatchMode.Standard3, true],
      [Role.Parent, Channel.TrackB, MatchMode.Standard3, true],
      [Role.Teacher, Channel.TrackB, MatchMode.Standard3, true],
      [Role.Child, Channel.TrackB, MatchMode.Standard3, false],
      [Role.Child, Channel.TrackC, MatchMode.Standard3, true],
      [Role.Parent, Channel.TrackC, MatchMode.Standard3, false],
      [Role.Teacher, Channel.TrackC, MatchMode.Standard3, false],
      [Role.Child, Channel.TrackC, MatchMode.Extended5, true],
      [Role.Parent, Channel.TrackC, MatchMode.Extended5, false],
      [Role.Teacher, Channel.TrackC, MatchMode.Extended5, false],
      [Role.Parent, Channel.TrackAHome, MatchMode.Standard3, false],
      [Role.Parent, Channel.TrackAHome, MatchMode.Extended5, true],
      [Role.Child, Channel.TrackAHome, MatchMode.Extended5, true],
      [Role.Teacher, Channel.TrackAHome, MatchMode.Extended5, false],
      [Role.Parent, Channel.TrackAExt, MatchMode.Standard3, false],
      [Role.Parent, Channel.TrackAExt, MatchMode.Extended5, true],
      [Role.Child, Channel.TrackAExt, MatchMode.Extended5, false],
      [Role.Parent, Channel.TrackBDual, MatchMode.Extended5, true],
      [Role.Teacher, Channel.TrackBDual, MatchMode.Extended5, true],
      [Role.Child, Channel.TrackBDual, MatchMode.Extended5, false],
      [Role.Child, Channel.TrackCPeer, MatchMode.Extended5, true],
      [Role.Parent, Channel.TrackCPeer, MatchMode.Extended5, false],
    ];
    for (const [role, channel, mode, expected] of rows) {
      const sender = { id: 0, role, family: FAMILY_A, archetypeId: 'X' };
      expect(ChannelPolicy.canSend(sender, channel, mode), `${Role[role]}/${Channel[channel]}`).toBe(expected);
    }
  });

  it('未定义轨道无人可发', () => {
    const sender = { id: 0, role: Role.Parent, family: FAMILY_A, archetypeId: 'X' };
    expect(ChannelPolicy.canSend(sender, 99 as Channel, MatchMode.Standard3)).toBe(false);
  });

  it('常规回合轨道 A 是两人餐桌', () => {
    const state = createStartedMatch().state;
    expect(ChannelPolicy.getRecipients(state.getPlayer(PARENT), Channel.TrackA, state)).toEqual([CHILD]);
  });

  it('R4 家长会轨道 A 变三方同屏', () => {
    const state = createMatchAt(NodeId.R4).state;
    expect(ChannelPolicy.getRecipients(state.getPlayer(CHILD), Channel.TrackA, state)).toEqual([PARENT, TEACHER]);
    expect(ChannelPolicy.getRecipients(state.getPlayer(TEACHER), Channel.TrackA, state)).toEqual([PARENT, CHILD]);
  });

  it('老师常规轨道 A 公告发给全班', () => {
    const state = createStartedMatch().state;
    expect(ChannelPolicy.getRecipients(state.getPlayer(TEACHER), Channel.TrackA, state)).toEqual([PARENT, CHILD]);
  });

  it('轨道 B 只在家校之间', () => {
    const state = createStartedMatch().state;
    expect(ChannelPolicy.getRecipients(state.getPlayer(PARENT), Channel.TrackB, state)).toEqual([TEACHER]);
    expect(ChannelPolicy.getRecipients(state.getPlayer(TEACHER), Channel.TrackB, state)).toEqual([PARENT]);
    expect(ChannelPolicy.getRecipients(state.getPlayer(CHILD), Channel.TrackB, state)).toEqual([]);
  });

  it('5 人局轨道按家庭隔离', () => {
    const state = AuthoritativeGameState.createNew(createExtended5(1), GameConfig.loadDefault());
    const parentA = state.getPlayer(0);
    const childA = state.getPlayer(1);
    const teacher = state.getPlayer(4);

    expect(ChannelPolicy.getRecipients(parentA, Channel.TrackAHome, state)).toEqual([1]);
    expect(ChannelPolicy.getRecipients(childA, Channel.TrackAHome, state)).toEqual([0]);
    expect(ChannelPolicy.getRecipients(childA, Channel.TrackCPeer, state)).toEqual([3]);
    expect(ChannelPolicy.getRecipients(parentA, Channel.TrackAExt, state)).toEqual([2, 4]);
    expect(ChannelPolicy.getRecipients(parentA, Channel.TrackBDual, state)).toEqual([4]);
    expect(ChannelPolicy.getRecipients(teacher, Channel.TrackBDual, state)).toEqual([]);
    expect(ChannelPolicy.getRecipients(teacher, Channel.TrackAHome, state)).toEqual([]);
    expect(ChannelPolicy.getRecipients(parentA, Channel.TrackB, state)).toEqual([]);
  });
});

describe('RedPenDistortion 红笔失真转译', () => {
  const filter = new FilterEngine();

  function createState(): AuthoritativeGameState {
    return AuthoritativeGameState.createNew(createStandard3(1), GameConfig.loadDefault());
  }

  function evaluate(state: AuthoritativeGameState, sender: number, receiver: number): DistortionGrade {
    return RedPenDistortion.evaluate(state.getPlayer(sender), state.getPlayer(receiver), state, filter, false);
  }

  it('健康接收方原样显示', () => {
    expect(evaluate(createState(), PARENT, CHILD)).toBe(DistortionGrade.None);
  });

  it('中度失真接收方收到红笔', () => {
    const state = createState();
    state.getPlayer(CHILD).child!.san = 40;
    expect(evaluate(state, PARENT, CHILD)).toBe(DistortionGrade.RedPen);
  });

  it('重度失真接收方收到涂改液', () => {
    const state = createState();
    state.getPlayer(CHILD).child!.san = 20;
    expect(evaluate(state, PARENT, CHILD)).toBe(DistortionGrade.CorrectionFluid);
  });

  it('焦虑发话方仅在信任低时失真', () => {
    const state = createState();
    state.getPlayer(PARENT).parent!.anxP = 65;
    expect(evaluate(state, PARENT, TEACHER)).toBe(DistortionGrade.None);
    state.getPlayer(CHILD).child!.trustP = 40;
    expect(evaluate(state, PARENT, TEACHER)).toBe(DistortionGrade.RedPen);
  });

  it('滤镜穿透时暂停失真', () => {
    const state = createState();
    state.getPlayer(CHILD).child!.san = 20;
    expect(
      RedPenDistortion.evaluate(state.getPlayer(PARENT), state.getPlayer(CHILD), state, filter, true),
    ).toBe(DistortionGrade.None);
  });
});
