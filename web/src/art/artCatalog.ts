import { EndingId, NodeId, Role, TurnPhase } from '../core/contracts';
import { ART_MANIFEST } from './artManifest.generated';

/**
 * 美术素材目录（对齐 client/scripts/art/ArtCatalog.cs 的路径规则）。
 * 清单在构建时由 scripts/optimize-art.mjs 生成；运行时按需加载 WebP，不一次性拉取。
 */

const ART_ROOT = './art/';

const manifestSet = new Set(ART_MANIFEST);

const preloaded = new Set<string>();

export type ActorKey = 'child' | 'parent' | 'teacher';

export type ActorMood = 'calm' | 'tense' | 'hurt' | 'exhausted' | 'warm';

/** 把清单里的 PNG 相对路径统一映射成 WebP 相对路径。 */
export function toWebp(relativePath: string): string {
  return relativePath.replace(/\.png$/i, '.webp');
}

/** 清单中是否存在该素材（接受 PNG 或 WebP 相对路径）。 */
export function hasArt(relativePath: string): boolean {
  return manifestSet.has(relativePath) || manifestSet.has(relativePath.replace(/\.webp$/i, '.png'));
}

/** 解析为可直接放进 <img src> / CSS url() 的相对地址；缺失返回 null。 */
export function artUrl(relativePath: string | null | undefined): string | null {
  if (relativePath === null || relativePath === undefined || relativePath.length === 0) {
    return null;
  }
  const png = relativePath.replace(/\.webp$/i, '.png');
  return manifestSet.has(png) ? `${ART_ROOT}${toWebp(png)}` : null;
}

/** 批量预加载（仅在需要提前升温时调用；默认走原生 loading="lazy"）。 */
export function preloadArt(relativePaths: Iterable<string>): void {
  for (const relativePath of relativePaths) {
    const url = artUrl(relativePath);
    if (url === null || preloaded.has(url)) {
      continue;
    }
    preloaded.add(url);
    const image = new Image();
    image.decoding = 'async';
    image.src = url;
  }
}

/** 创建懒加载 <img>；素材缺失时返回 null，由调用方回退 CSS 占位。 */
export function artImage(relativePath: string | null | undefined, alt = '', className = ''): HTMLImageElement | null {
  const url = artUrl(relativePath);
  if (url === null) {
    return null;
  }
  const img = document.createElement('img');
  img.src = url;
  img.alt = alt;
  img.loading = 'lazy';
  img.decoding = 'async';
  if (className.length > 0) {
    img.className = className;
  }
  return img;
}

/** 渲染一张图；缺失时在容器内放入拟物纸片占位。 */
export function renderArt(
  container: HTMLElement,
  relativePath: string | null | undefined,
  fallbackText = '',
  className = '',
): void {
  container.replaceChildren();
  const img = artImage(relativePath, fallbackText, className);
  if (img !== null) {
    container.append(img);
    return;
  }
  const fallback = document.createElement('div');
  fallback.className = `art-fallback ${className}`.trim();
  fallback.textContent = fallbackText;
  container.append(fallback);
}

// ---------------- 路径解析 ----------------

/** 回合所属年龄段目录：g1 / g2 / g3 / r13。 */
export function gradeFor(round: NodeId): 'g1' | 'g2' | 'g3' | 'r13' {
  if (round === NodeId.R13) {
    return 'r13';
  }
  if (round >= NodeId.R9) {
    return 'g3';
  }
  if (round >= NodeId.R5) {
    return 'g2';
  }
  return 'g1';
}

export function outfitFor(actor: ActorKey, round: NodeId): string {
  const grade = gradeFor(round);
  if (actor === 'child') {
    if (grade === 'g1') {
      return round === NodeId.R2 ? 'winter' : 'summer';
    }
    return grade === 'r13' ? 'casual' : 'jacket';
  }
  if (actor === 'parent') {
    if (grade === 'g1') {
      return 'cardigan';
    }
    return grade === 'r13' ? 'casual' : 'knit';
  }
  if (grade === 'g1') {
    return 'shirt';
  }
  if (grade === 'g2') {
    return 'cardigan';
  }
  return grade === 'r13' ? 'workwear' : 'coat';
}

export function roleKeyFor(role: Role): ActorKey {
  if (role === Role.Child) {
    return 'child';
  }
  if (role === Role.Parent) {
    return 'parent';
  }
  return 'teacher';
}

export function characterPath(actor: ActorKey, round: NodeId, mood: ActorMood, echo = false): string {
  const outfit = echo ? (actor === 'teacher' ? 'workwear' : 'alt') : outfitFor(actor, round);
  return `characters/char_${actor}_${gradeFor(round)}_${outfit}_${mood}.png`;
}

export function portraitPath(role: Role, round: NodeId): string {
  return `portraits/portrait_${roleKeyFor(role)}_${gradeFor(round)}.png`;
}

export function actionCardPath(cardId: string): string {
  return `cards/card_action_${cardId}.png`;
}

export function scriptCardPath(cardId: string): string {
  return `cards/script/${cardId}.png`;
}

export function eventPath(eventId: string): string {
  return `events/event_${eventId}.png`;
}

/** 拟物道具（冰箱成绩单、账本、红笔花名册、台灯等）路径。 */
export function propPath(name: string): string {
  return `props/prop_${name}.png`;
}

export function endingPath(endingId: EndingId): string {
  return `endings/ending_${EndingId[endingId]}.png`;
}

export function echoPath(role: Role, index: number): string {
  const key = roleKeyFor(role);
  return `endings/echo_${key}_${Math.min(3, Math.max(1, index))}.png`;
}

export function chapterTitlePath(round: NodeId): string | null {
  return round >= NodeId.R1 && round <= NodeId.R12 ? `ui/chapter_titles/ui_chapter_${NodeId[round]}.png` : null;
}

export function uiImagePath(name: string): string {
  return `ui/${name}.png`;
}

export function iconPath(name: string): string {
  return `ui/icons/ui_${name}.png`;
}

export function rankBadgePath(rank: string): string {
  return `ui/badges/ui_rank_${rank}.png`;
}

export function stickerPath(sticker: string): string {
  return `ui/stickers/ui_sticker_${sticker}.png`;
}

export function lobbySeatPath(role: Role, state: string): string {
  return `ui/lobby_seats/ui_seat_${roleKeyFor(role)}_${state}.png`;
}

export function vfxPath(name: string): string {
  return `vfx/vfx_${name}.png`;
}

/** 指标代号图标名（对齐 ArtCatalog.StatIcon）。 */
export function statIconName(code: string): string {
  switch (code) {
    case 'SAN':
    case 'SELF':
    case 'STA':
    case 'TRUST_P':
    case 'TRUST_T':
    case 'FUND':
    case 'ANX_P':
    case 'EMP_P':
    case 'EXT_P':
    case 'KPI_T':
    case 'BURNOUT_T':
    case 'IDEAL_T':
    case 'ATTN_T':
      return `stat_${code.toLowerCase()}`;
    default:
      return 'status_locked';
  }
}

/** 阶段名 → 图标名。 */
export function phaseIconName(phase: string): string {
  switch (phase) {
    case 'System':
      return 'phase_notice';
    case 'Communication':
      return 'phase_talk';
    case 'SecretAction':
      return 'phase_commit';
    case 'RevealAndResolution':
      return 'phase_reveal';
    case 'ExamAndRanking':
      return 'phase_exam';
    default:
      return 'phase_echo';
  }
}

export function phaseIconPath(phase: string): string {
  return iconPath(phaseIconName(phase));
}

/** 回合 / 阶段 / 视角 → 场景素材 key（对齐 ArtCatalog.SceneKeyFor）。 */
export function sceneKeyFor(round: NodeId, phase: string, role: Role): string {
  if (round === NodeId.R13) {
    return 'admissions_desk_day';
  }
  const numericPhase = phase === 'System'
    ? TurnPhase.System
    : phase === 'Communication'
      ? TurnPhase.Communication
      : phase === 'SecretAction'
        ? TurnPhase.SecretAction
        : phase === 'RevealAndResolution'
          ? TurnPhase.RevealAndResolution
          : phase === 'ExamAndRanking'
            ? TurnPhase.ExamAndRanking
            : TurnPhase.Aftermath;
  if (numericPhase === TurnPhase.SecretAction) {
    if (role === Role.Child) {
      return 'child_bedroom_desk_night';
    }
    return role === Role.Parent ? 'livingroom_sofa_night' : 'teachers_office_night';
  }
  const key = `${NodeId[round]}/${numericPhase}`;
  const table: Record<string, string> = {
    'R1/1': 'school_gate_day_clear',
    'R1/2': 'classroom_day',
    'R1/4': 'classroom_day',
    'R1/5': 'exam_classroom_day',
    'R1/6': 'livingroom_table_night',
    'R2/1': 'school_gate_day_snow',
    'R2/2': 'classroom_night',
    'R2/5': 'exam_classroom_day',
    'R2/6': 'child_bedroom_door_night',
    'R3/2': 'school_corridor_day',
    'R3/5': 'classroom_dusk',
    'R3/6': 'livingroom_table_night',
    'R3/1': 'classroom_day',
    'R3/4': 'classroom_day',
    'R4/1': 'school_corridor_dusk',
    'R4/2': 'school_corridor_dusk',
    'R4/6': role === Role.Teacher ? 'teachers_office_night' : 'livingroom_table_night',
    'R4/4': 'classroom_dusk',
    'R4/5': 'classroom_dusk',
    'R5/1': 'teachers_office_day',
    'R5/5': 'exam_classroom_day',
    'R5/6': 'livingroom_table_night',
    'R5/2': 'classroom_day',
    'R5/4': 'classroom_day',
    'R6/1': 'child_bedroom_door_night',
    'R6/2': 'livingroom_table_night',
    'R6/4': 'livingroom_table_night',
    'R6/5': 'classroom_night',
    'R6/6': 'child_bedroom_door_night',
    'R7/1': 'neighborhood_carlane_night_rain',
    'R7/2': 'school_corridor_night',
    'R7/6': 'livingroom_table_night',
    'R7/4': 'classroom_night',
    'R7/5': 'classroom_night',
    'R8/1': 'school_gate_day_rain',
    'R8/6': 'tutoring_corridor_night',
    'R8/4': 'classroom_dusk',
    'R8/5': 'exam_classroom_day',
    'R8/2': 'classroom_day',
    'R9/1': 'exam_classroom_day',
    'R9/6': 'hospital_corridor_night',
    'R9/2': 'classroom_night',
    'R9/4': 'classroom_night',
    'R9/5': 'classroom_night',
    'R10/1': 'rally_auditorium_day',
    'R10/2': 'school_corridor_day',
    'R10/5': 'exam_classroom_day',
    'R10/4': 'classroom_day',
    'R10/6': 'classroom_day',
    'R11/1': 'family_banquet_night',
    'R11/6': 'child_bedroom_door_night',
    'R11/2': 'livingroom_table_night',
    'R11/4': 'livingroom_table_night',
    'R11/5': 'livingroom_table_night',
    'R12/1': 'school_gate_day_clear',
    'R12/5': 'exam_classroom_day',
    'R12/6': 'admissions_desk_day',
    'R12/4': 'classroom_dusk',
    'R12/2': 'classroom_day',
  };
  return table[key] ?? 'classroom_day';
}

export function scenePathFor(round: NodeId, phase: string, role: Role): string {
  return `scenes/scene_${sceneKeyFor(round, phase, role)}.png`;
}

/** 回响卡序号：按结局与胜负近似复现 EchoCardPicker 的选择（对齐 ArtCatalog.EchoIndex）。 */
export function echoIndexFor(role: Role, ending: EndingId, winChild: boolean, winTeacher: boolean): number {
  if (role === Role.Child) {
    if (ending === EndingId.END_6A || ending === EndingId.END_6B) {
      return 1;
    }
    return winChild ? 3 : 2;
  }
  if (role === Role.Parent) {
    if (ending === EndingId.END_1 || ending === EndingId.END_7) {
      return 3;
    }
    return ending === EndingId.END_4 ||
      ending === EndingId.END_5A ||
      ending === EndingId.END_5B ||
      ending === EndingId.END_6A ||
      ending === EndingId.END_6B
      ? 2
      : 1;
  }
  if (ending === EndingId.END_5A || ending === EndingId.END_6A) {
    return 1;
  }
  if (ending === EndingId.END_1 || ending === EndingId.END_8 || winTeacher) {
    return 3;
  }
  return 2;
}
