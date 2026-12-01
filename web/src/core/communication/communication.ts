import { Channel, FAMILY_NONE, MatchMode, NodeId, Role } from '../contracts';
import type { AuthoritativeGameState } from '../state/authoritativeGameState';
import type { PlayerTruthState } from '../state/playerTruthState';
import type { FilterEngine } from '../projection/filterEngine';
import { DistortionGrade } from './types';

export type { ChatMessage } from './types';
export { DistortionGrade } from './types';

/** 轨道收发权限：这是「双轨通道物理隔离」的唯一依据。 */
export class ChannelPolicy {
  static canSend(sender: PlayerTruthState, channel: Channel, mode: MatchMode): boolean {
    const isParentOrTeacher = sender.role === Role.Parent || sender.role === Role.Teacher;
    const isParentOrChild = sender.role === Role.Parent || sender.role === Role.Child;
    switch (channel) {
      case Channel.TrackA:
        return true;
      case Channel.TrackB:
        return mode === MatchMode.Standard3 && isParentOrTeacher;
      case Channel.TrackC:
        return sender.role === Role.Child;
      case Channel.TrackAHome:
        return mode === MatchMode.Extended5 && isParentOrChild;
      case Channel.TrackAExt:
      case Channel.TrackBDual:
        return mode === MatchMode.Extended5 && isParentOrTeacher;
      case Channel.TrackCPeer:
        return mode === MatchMode.Extended5 && sender.role === Role.Child;
      default:
        return false;
    }
  }

  /** 一条消息的全部收件人（不含发话方本人）。 */
  static getRecipients(sender: PlayerTruthState, channel: Channel, state: AuthoritativeGameState): number[] {
    if (!ChannelPolicy.canSend(sender, channel, state.mode)) {
      return [];
    }
    switch (channel) {
      case Channel.TrackA:
        return trackAParticipants(sender, state);
      case Channel.TrackB:
        return adults(state, sender);
      case Channel.TrackC:
        return [sender.id];
      case Channel.TrackAHome:
        return familyMembers(sender, state);
      case Channel.TrackAExt:
        return adults(state, sender);
      case Channel.TrackBDual:
        return sender.role === Role.Parent ? teachers(state) : [];
      case Channel.TrackCPeer:
        return children(state).filter((player) => player !== sender.id);
      default:
        return [];
    }
  }

  /** 轨道 A 是否三方同屏。 */
  static isThreeWayNode(node: NodeId): boolean {
    return node === NodeId.R4 || node === NodeId.R8 || node === NodeId.R10 || node === NodeId.R13;
  }
}

function trackAParticipants(sender: PlayerTruthState, state: AuthoritativeGameState): number[] {
  if (ChannelPolicy.isThreeWayNode(state.node)) {
    return [...state.players.values()].filter((player) => player.id !== sender.id).map((player) => player.id);
  }
  if (sender.role === Role.Teacher) {
    return [...state.players.values()]
      .filter((player) => player.role !== Role.Teacher && player.id !== sender.id)
      .map((player) => player.id);
  }
  return familyMembers(sender, state);
}

function familyMembers(sender: PlayerTruthState, state: AuthoritativeGameState): number[] {
  return [...state.players.values()]
    .filter((player) => player.family === sender.family && player.id !== sender.id)
    .map((player) => player.id);
}

function adults(state: AuthoritativeGameState, sender: PlayerTruthState): number[] {
  return [...state.players.values()]
    .filter((player) => (player.role === Role.Parent || player.role === Role.Teacher) && player.id !== sender.id)
    .map((player) => player.id);
}

function teachers(state: AuthoritativeGameState): number[] {
  return [...state.players.values()].filter((player) => player.role === Role.Teacher).map((player) => player.id);
}

function children(state: AuthoritativeGameState): number[] {
  return [...state.players.values()].filter((player) => player.role === Role.Child).map((player) => player.id);
}

/** 话术失真转译（只读取收发双方自身透明指标）。 */
export class RedPenDistortion {
  static readonly distrustBelow = 50;

  static evaluate(
    sender: PlayerTruthState,
    receiver: PlayerTruthState,
    state: AuthoritativeGameState,
    filter: FilterEngine,
    filterPiercingActive: boolean,
  ): DistortionGrade {
    if (filterPiercingActive) {
      return DistortionGrade.None;
    }
    const receiverStage = filter.evaluateVisualStage(receiver);
    if (receiverStage >= 3) {
      return DistortionGrade.CorrectionFluid;
    }
    if (receiverStage >= 2) {
      return DistortionGrade.RedPen;
    }
    return filter.evaluateVisualStage(sender) >= 2 && resolveTrust(sender, receiver, state) < RedPenDistortion.distrustBelow
      ? DistortionGrade.RedPen
      : DistortionGrade.None;
  }
}

function resolveTrust(sender: PlayerTruthState, receiver: PlayerTruthState, state: AuthoritativeGameState): number {
  if (sender.role === Role.Child && sender.child !== undefined) {
    return receiver.role === Role.Teacher ? sender.child.trustT : sender.child.trustP;
  }
  if (receiver.role === Role.Child && receiver.child !== undefined) {
    return sender.role === Role.Teacher ? receiver.child.trustT : receiver.child.trustP;
  }
  const family = sender.role === Role.Parent ? sender.family : receiver.family;
  if (family === FAMILY_NONE) {
    return 0;
  }
  return state.findFamilyMember(family, Role.Child)?.child?.trustP ?? 0;
}
