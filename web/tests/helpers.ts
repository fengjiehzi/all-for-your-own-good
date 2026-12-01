import { expect } from 'vitest';
import { GameAuthority } from '../src/core/authority/gameAuthority';
import { GameConfig } from '../src/core/config/gameConfig';
import { FAMILY_A, Role } from '../src/core/contracts';
import type { ChildTruth, ParentTruth, TeacherTruth } from '../src/core/state/playerTruthState';
import { createStandard3 } from '../src/core/state/matchSetup';

export const PARENT = 0;
export const CHILD = 1;
export const TEACHER = 2;

export function createStarted(seed: number, parent = 'P-01', child = 'C-01', teacher = 'T-01'): GameAuthority {
  const authority = new GameAuthority(createStandard3(seed, parent, child, teacher), GameConfig.loadDefault());
  authority.start();
  return authority;
}

export function acknowledgeAll(authority: GameAuthority): void {
  for (const player of authority.players) {
    const result = authority.submit(player, { intent: 'acknowledge' });
    expect(result.isAccepted, result.reason ?? undefined).toBe(true);
  }
}

export function step(authority: GameAuthority, count = 1, deltaMs = 3_600_000): void {
  for (let index = 0; index < count; index++) {
    authority.advance(deltaMs);
  }
}

export function childOf(authority: GameAuthority, family = FAMILY_A): ChildTruth {
  return authority.state.getChild(family).child as ChildTruth;
}

export function parentOf(authority: GameAuthority, family = FAMILY_A): ParentTruth {
  return authority.state.findFamilyMember(family, Role.Parent)!.parent as ParentTruth;
}

export function teacherOf(authority: GameAuthority): TeacherTruth {
  return authority.state.getTeacher().teacher as TeacherTruth;
}
