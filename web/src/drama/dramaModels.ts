import type { PlayerIntent } from '../core/authority/types';
import { Role } from '../core/contracts';

/** 情景剧生活场景地点（对齐 DramaModels.cs）。 */
export type DramaLocation = 'Classroom' | 'LivingRoom' | 'BedroomNight' | 'TeacherOffice';

/** 在场说话或站位角色。 */
export type ActorId = 'None' | 'Parent' | 'Child' | 'Teacher';

/** 人物情绪神态。 */
export type ActorMood = 'calm' | 'tense' | 'hurt' | 'exhausted' | 'warm';

/** 舞台站位槽位。 */
export type StageSlot = 'Left' | 'Center' | 'Right';

/** 舞台上单个角色的出场配置。 */
export interface ActorPlacement {
  actor: ActorId;
  slot: StageSlot;
  mood: ActorMood;
  isSpeaking?: boolean;
}

/** 舞台道具卡：只呈现本端当下合法可见的信息。 */
export interface StageProp {
  title: string;
  body: string;
}

/** 选项对应的卡面类型：行动牌 / 话术卡 / 事件插画。 */
export type StageChoiceArt = 'None' | 'ActionCard' | 'ScriptCard' | 'Event';

/** 舞台选项：文案只用于演出，提交时走真实 PlayerIntent。 */
export interface StageChoice {
  label: string;
  hint: string;
  expenseK?: number;
  intent: PlayerIntent;
  sfxId: string;
  artId?: string | null;
  artKind: StageChoiceArt;
}

/** 某一视角在某一阶段的完整演出场景。 */
export interface StageScene {
  sceneTitle: string;
  location: DramaLocation;
  actors: ActorPlacement[];
  speaker: ActorId;
  line: string;
  pages?: string[];
  /** 按原始台词页标记本人能感受到的变化。 */
  feedback?: string[];
  subtext: string;
  prop: StageProp | null;
  choices: StageChoice[];
  readyText: string;
  readyIntent: PlayerIntent;
  sceneKey: string;
  propArtId: string | null;
  eventArtId: string | null;
}

/** 阵营 → 立绘角色键（与 ArtCatalog 的 ActorKey 一致）。 */
export function actorKeyOf(actor: ActorId): 'child' | 'parent' | 'teacher' | null {
  if (actor === 'Child') {
    return 'child';
  }
  if (actor === 'Parent') {
    return 'parent';
  }
  return actor === 'Teacher' ? 'teacher' : null;
}

/** 阵营 → 舞台角色。 */
export function actorOfRole(role: Role): ActorId {
  if (role === Role.Child) {
    return 'Child';
  }
  return role === Role.Parent ? 'Parent' : 'Teacher';
}

/** 舞台角色 → 阵营。 */
export function roleOfActor(actor: ActorId): Role | null {
  if (actor === 'Child') {
    return Role.Child;
  }
  if (actor === 'Parent') {
    return Role.Parent;
  }
  return actor === 'Teacher' ? Role.Teacher : null;
}

/** 阵营中文名。 */
export function roleName(role: Role): string {
  if (role === Role.Parent) {
    return '家长';
  }
  return role === Role.Child ? '孩子' : '老师';
}

/** 说话人中文名。 */
export function actorDisplayName(actor: ActorId): string {
  if (actor === 'Child') {
    return '孩子';
  }
  if (actor === 'Parent') {
    return '家长';
  }
  return actor === 'Teacher' ? '老师' : '旁白';
}
