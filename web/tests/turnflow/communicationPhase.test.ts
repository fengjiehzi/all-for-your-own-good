import { describe, expect, it } from 'vitest';
import { acknowledgeAll, childOf, createStarted } from '../helpers';
import type { GameAuthority } from '../../src/core/authority/gameAuthority';
import { Channel, FAMILY_A, TurnPhase } from '../../src/core/contracts';
import { DistortionGrade } from '../../src/core/communication/communication';

function createMatch(): GameAuthority {
  const authority = createStarted(7);
  acknowledgeAll(authority);
  acknowledgeAll(authority);
  expect(authority.state.phase).toBe(TurnPhase.Communication);
  return authority;
}

function endCommunicationAll(authority: GameAuthority): void {
  for (const player of authority.players) {
    const result = authority.submit(player, { intent: 'endCommunication' });
    expect(result.isAccepted, result.reason ?? undefined).toBe(true);
  }
}

function readChild(authority: GameAuthority) {
  const child = childOf(authority, FAMILY_A);
  return { san: child.san, self: child.self, sta: child.sta, trustP: child.trustP, trustT: child.trustT, mod: child.academic.mod };
}

describe('阶段 2 · 双轨沟通与试探', () => {
  it('话术卡结算到收件人并写入消息日志', () => {
    const authority = createMatch();
    const before = readChild(authority);
    const parentAnx = authority.state.getPlayer(0).parent!.anxP;

    const result = authority.submit(0, { intent: 'playScriptCard', cardId: 'CARD_ATK_05', channel: Channel.TrackA, phraseParts: [] });
    expect(result.isAccepted, result.reason ?? undefined).toBe(true);
    const after = readChild(authority);
    expect(after.san).toBe(before.san - 12);
    expect(after.self).toBe(before.self - 7);
    expect(after.trustP).toBe(before.trustP - 7);
    expect(authority.state.getPlayer(0).parent!.anxP).toBe(parentAnx + 6);

    const message = authority.state.currentTurn!.messages[0]!;
    expect(message.sender).toBe(0);
    expect(message.channel).toBe(Channel.TrackA);
    expect(message.recipients).toEqual([1]);
    expect(message.scriptCardId).toBe('CARD_ATK_05');
  });

  it('老师话术卡落到全班与老师自身', () => {
    const authority = createMatch();
    const before = readChild(authority);
    const teacher = authority.state.getPlayer(2).teacher!;
    const burnout = teacher.burnoutT;
    const kpi = teacher.kpiT;

    expect(authority.submit(2, { intent: 'playScriptCard', cardId: 'CARD_ATK_04', channel: Channel.TrackA, phraseParts: [] }).isAccepted).toBe(true);
    expect(readChild(authority).san).toBe(before.san - 6);
    expect(readChild(authority).trustT).toBe(before.trustT - 5);
    expect(readChild(authority).mod).toBe(before.mod + 4);
    expect(teacher.burnoutT).toBe(burnout - 2);
    expect(teacher.kpiT).toBe(kpi + 2);
    expect(authority.state.currentTurn!.messages[0]!.recipients).toEqual([0, 1]);
  });

  it('带数值话术卡每阶段限 2 张', () => {
    const authority = createMatch();
    expect(authority.submit(0, { intent: 'playScriptCard', cardId: 'CARD_ATK_01', channel: Channel.TrackA, phraseParts: [] }).isAccepted).toBe(true);
    authority.advance(3000);
    expect(authority.submit(0, { intent: 'playScriptCard', cardId: 'CARD_ATK_01', channel: Channel.TrackA, phraseParts: [] }).isAccepted).toBe(true);
    authority.advance(3000);
    expect(authority.submit(0, { intent: 'playScriptCard', cardId: 'CARD_ATK_01', channel: Channel.TrackA, phraseParts: [] }).isAccepted).toBe(false);
    expect(authority.state.currentTurn!.messages.length).toBe(2);
  });

  it('3 秒冷却内第二条消息被拒', () => {
    const authority = createMatch();
    expect(authority.submit(0, { intent: 'playScriptCard', cardId: 'CARD_ATK_01', channel: Channel.TrackA, phraseParts: [] }).isAccepted).toBe(true);
    expect(authority.submit(0, { intent: 'playScriptCard', cardId: 'CARD_ATK_02', channel: Channel.TrackA, phraseParts: [] }).isAccepted).toBe(false);
    authority.advance(3000);
    expect(authority.submit(0, { intent: 'playScriptCard', cardId: 'CARD_ATK_02', channel: Channel.TrackA, phraseParts: [] }).isAccepted).toBe(true);
  });

  it('越权角色/轨道/未定义卡被拒', () => {
    const authority = createMatch();
    expect(authority.submit(2, { intent: 'playScriptCard', cardId: 'CARD_ATK_01', channel: Channel.TrackA, phraseParts: [] }).isAccepted).toBe(false);
    expect(authority.submit(1, { intent: 'playScriptCard', cardId: 'CARD_DEF_01', channel: Channel.TrackB, phraseParts: [] }).isAccepted).toBe(false);
    expect(authority.submit(0, { intent: 'playScriptCard', cardId: 'CARD_ATK_99', channel: Channel.TrackA, phraseParts: [] }).isAccepted).toBe(false);
    expect(authority.state.currentTurn!.messages.length).toBe(0);
  });

  it('稀有破冰卡受前置条件约束', () => {
    const authority = createMatch();
    expect(authority.submit(0, { intent: 'playScriptCard', cardId: 'CARD_ICE_BREAK_P', channel: Channel.TrackA, phraseParts: [] }).isAccepted).toBe(false);
    authority.state.getPlayer(0).parent!.empP = 55;
    expect(authority.submit(0, { intent: 'playScriptCard', cardId: 'CARD_ICE_BREAK_P', channel: Channel.TrackA, phraseParts: [] }).isAccepted).toBe(true);
  });

  it('轨道 B 未被老师回复时家长焦虑 +3', () => {
    const authority = createMatch();
    const parent = authority.state.getPlayer(0).parent!;
    const before = parent.anxP;
    expect(authority.submit(0, { intent: 'playScriptCard', cardId: 'CARD_COMP_06', channel: Channel.TrackB, phraseParts: [] }).isAccepted).toBe(true);
    expect(parent.anxP).toBe(before);
    endCommunicationAll(authority);
    expect(authority.state.phase).toBe(TurnPhase.SecretAction);
    expect(parent.anxP).toBe(before + 3);
  });

  it('老师轨道 B 回复清除未回复标记', () => {
    const authority = createMatch();
    const parent = authority.state.getPlayer(0).parent!;
    const before = parent.anxP;
    expect(authority.submit(0, { intent: 'playScriptCard', cardId: 'CARD_COMP_06', channel: Channel.TrackB, phraseParts: [] }).isAccepted).toBe(true);
    expect(authority.submit(2, { intent: 'playScriptCard', cardId: 'CARD_GUILT_07', channel: Channel.TrackB, phraseParts: [] }).isAccepted).toBe(true);
    endCommunicationAll(authority);
    expect(parent.anxP).toBe(before + 14);
  });

  it('失真按收件人分别渲染', () => {
    const authority = createMatch();
    childOf(authority, FAMILY_A).san = 40;
    expect(authority.submit(0, { intent: 'playScriptCard', cardId: 'CARD_GUILT_04', channel: Channel.TrackA, phraseParts: [] }).isAccepted).toBe(true);
    expect(authority.state.currentTurn!.messages[0]!.distortion.get(1)).toBe(DistortionGrade.RedPen);
  });

  it('已结束沟通的玩家不能再发言', () => {
    const authority = createMatch();
    expect(authority.submit(0, { intent: 'endCommunication' }).isAccepted).toBe(true);
    expect(authority.submit(0, { intent: 'playScriptCard', cardId: 'CARD_ATK_01', channel: Channel.TrackA, phraseParts: [] }).isAccepted).toBe(false);
    expect(authority.state.currentTurn!.messages.length).toBe(0);
  });
});
