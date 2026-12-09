import { EndingId, NodeId, Role, TurnPhase } from '../core/contracts';
import { ART_MANIFEST } from './artManifest.generated';
import { ART_ATLAS, type AtlasEntry } from './artAtlas.generated';

/**
 * 美术素材目录（对齐 client/scripts/art/ArtCatalog.cs 的路径规则）。
 * 清单在构建时由 scripts/optimize-art.mjs 生成；运行时按需加载 WebP，不一次性拉取。
 * 体积较小的素材在构建期合并为图集（scripts/build-art-atlas.mjs），运行时按矩形裁剪。
 */

const ART_ROOT = './art/';

const manifestSet = new Set(ART_MANIFEST);

const preloaded = new Set<string>();

export type ArtFit = 'fill' | 'contain' | 'cover';

export interface ArtOptions {
  fit?: ArtFit;
  anchor?: 'center' | 'bottom';
  className?: string;
  alt?: string;
}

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
    const atlas = atlasEntryFor(relativePath);
    const url = atlas === null ? artUrl(relativePath) : `${ART_ROOT}${atlas.sheet}`;
    if (url === null || preloaded.has(url)) {
      continue;
    }
    preloaded.add(url);
    const image = new Image();
    image.decoding = 'async';
    image.src = url;
  }
}

/** 图集条目；未打包素材返回 null。 */
export function atlasEntryFor(relativePath: string | null | undefined): AtlasEntry | null {
  if (relativePath === null || relativePath === undefined || relativePath.length === 0) {
    return null;
  }
  return ART_ATLAS[relativePath.replace(/\.webp$/i, '.png')] ?? null;
}

function applyAtlasCell(cell: HTMLElement, entry: AtlasEntry): void {
  cell.style.backgroundImage = `url("${ART_ROOT}${entry.sheet}")`;
  cell.style.backgroundSize = `${entry.sizeX}% ${entry.sizeY}%`;
  cell.style.backgroundPosition = `${entry.posX}% ${entry.posY}%`;
  cell.style.setProperty('--cell-w', String(entry.w));
  cell.style.setProperty('--cell-h', String(entry.h));
  cell.style.setProperty('--cell-ratio', String(entry.w / entry.h));
}

/**
 * 创建一个素材节点：图集素材返回可裁剪的精灵，未打包素材返回懒加载 <img>。
 * 尺寸由调用方 CSS 决定；素材缺失返回 null。
 */
export function createArtNode(
  relativePath: string | null | undefined,
  options: ArtOptions = {},
): HTMLElement | null {
  if (relativePath === null || relativePath === undefined || relativePath.length === 0) {
    return null;
  }
  const png = relativePath.replace(/\.webp$/i, '.png');
  const entry = ART_ATLAS[png];
  const className = options.className ?? '';
  if (entry !== undefined) {
    const sprite = document.createElement('div');
    sprite.className = [
      'art-sprite',
      `fit-${options.fit ?? 'contain'}`,
      options.anchor === 'bottom' ? 'anchor-bottom' : '',
      className,
    ]
      .filter((part) => part.length > 0)
      .join(' ');
    sprite.setAttribute('role', 'img');
    sprite.setAttribute('aria-label', options.alt ?? '');
    sprite.dataset.sheet = entry.sheet;
    const cell = document.createElement('div');
    cell.className = 'art-cell';
    applyAtlasCell(cell, entry);
    sprite.append(cell);
    return sprite;
  }
  const url = artUrl(png);
  if (url === null) {
    return null;
  }
  const img = document.createElement('img');
  img.src = url;
  img.alt = options.alt ?? '';
  img.loading = 'lazy';
  img.decoding = 'async';
  img.style.objectFit = options.fit === 'cover' ? 'cover' : options.fit === 'fill' ? 'fill' : 'contain';
  if (options.anchor === 'bottom') {
    img.style.objectPosition = 'bottom center';
  }
  if (className.length > 0) {
    img.className = className;
  }
  return img;
}

/**
 * 把素材挂到固定尺寸的宿主元素上；同一张图集内切换帧时只更新裁剪位置。
 * 宿主负责宽高与溢出裁剪，节点铺满宿主。
 */
export function applyArt(
  host: HTMLElement,
  relativePath: string | null | undefined,
  options: ArtOptions = {},
): void {
  if (relativePath === null || relativePath === undefined || relativePath.length === 0) {
    host.replaceChildren();
    return;
  }
  const png = relativePath.replace(/\.webp$/i, '.png');
  const entry = ART_ATLAS[png];
  if (entry !== undefined) {
    const existing = host.firstElementChild;
    if (existing instanceof HTMLElement && existing.classList.contains('art-sprite') && existing.dataset.sheet === entry.sheet) {
      const cell = existing.firstElementChild;
      if (cell instanceof HTMLElement) {
        applyAtlasCell(cell, entry);
      }
      return;
    }
    host.replaceChildren();
    const node = createArtNode(png, options);
    if (node !== null) {
      node.classList.add('art-fill');
      host.append(node);
    }
    return;
  }
  const url = artUrl(png);
  if (url === null) {
    host.replaceChildren();
    return;
  }
  const existing = host.firstElementChild;
  if (existing instanceof HTMLImageElement && existing.getAttribute('src') === url) {
    return;
  }
  host.replaceChildren();
  const img = document.createElement('img');
  img.src = url;
  img.alt = options.alt ?? '';
  img.loading = 'lazy';
  img.decoding = 'async';
  img.style.objectFit = options.fit === 'cover' ? 'cover' : options.fit === 'fill' ? 'fill' : 'contain';
  if (options.anchor === 'bottom') {
    img.style.objectPosition = 'bottom center';
  }
  img.classList.add('art-fill');
  host.append(img);
}

/** 创建素材元素；素材缺失时返回 null，由调用方回退 CSS 占位。 */
export function artImage(
  relativePath: string | null | undefined,
  alt = '',
  className = '',
  options: ArtOptions = {},
): HTMLElement | null {
  return createArtNode(relativePath, { ...options, className, alt });
}

/** 渲染一张图；缺失时在容器内放入拟物纸片占位。 */
export function renderArt(
  container: HTMLElement,
  relativePath: string | null | undefined,
  fallbackText = '',
  className = '',
  options: ArtOptions = {},
): void {
  container.replaceChildren();
  const node = createArtNode(relativePath, { ...options, className, alt: fallbackText });
  if (node !== null) {
    container.append(node);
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

/** 眨眼 / 口型透明叠图（对齐 ArtCatalog.Motion）。 */
export function characterMotionPath(
  actor: ActorKey,
  round: NodeId,
  motion: 'blink' | 'mouth_a' | 'mouth_b',
  echo = false,
): string {
  const outfit = echo ? (actor === 'teacher' ? 'workwear' : 'alt') : outfitFor(actor, round);
  return `characters/motions/char_${actor}_${gradeFor(round)}_${outfit}_${motion}.png`;
}

export function portraitPath(role: Role, round: NodeId): string {
  return `portraits/portrait_${roleKeyFor(role)}_${gradeFor(round)}.png`;
}

/** 按立绘角色键取胸像（对齐 ArtCatalog.Portrait）。 */
export function portraitPathForActor(actor: ActorKey, round: NodeId): string {
  return `portraits/portrait_${actor}_${gradeFor(round)}.png`;
}

/** 阵营图标（对齐 ArtCatalog.RoleIcon）。 */
export function roleIconPath(role: Role): string {
  return iconPath(role === Role.Child ? 'role_child' : role === Role.Parent ? 'role_parent' : 'role_teacher');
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

/** 直接按场景 key 取全屏背景。 */
export function scenePathForKey(sceneKey: string): string {
  return `scenes/scene_${sceneKey}.png`;
}

/** UI 面板九宫格底图（对齐 ArtCatalog.Panel）。 */
export function panelPath(panel: string): string {
  return `ui/panels/ui_${panel}.png`;
}

/** 12 帧序列转场帧（对齐 ArtCatalog.Transition）。 */
export function transitionPath(kind: 'page_turn' | 'lights_out' | 'corridor' | 'time_passage', frame: number): string {
  const clamped = Math.max(0, Math.min(11, Math.round(frame)));
  return `vfx/transitions/${kind}/vfx_${kind}_${String(clamped).padStart(2, '0')}.png`;
}

/** 按舞台道具文案猜测可用道具图（1:1 迁移 ArtCatalog.PropIdFor 的关键词表）。 */
export function propIdFor(title?: string | null, body?: string | null): string | null {
  const text = `${title ?? ''} ${body ?? ''}`;
  const table: readonly (readonly [readonly string[], string])[] = [
    [['花名册'], 'redpen_roster'],
    [['成绩单', '成绩条'], 'report_card'],
    [['缴费', '强化班'], 'tutoring_receipt'],
    [['速写'], 'sketchbook'],
    [['错题'], 'mistake_notebook'],
    [['房贷', '账单'], 'mortgage_notice'],
    [['志愿'], 'application_form'],
    [['体检'], 'health_form'],
    [['倒计时'], 'countdown_board'],
    [['工作手机', '手机'], 'work_phone'],
    [['教案'], 'lesson_plan'],
    [['家访'], 'home_visit_notebook'],
    [['印章'], 'teacher_stamp'],
    [['热牛奶'], 'hot_milk'],
    [['雨伞', '伞'], 'umbrella'],
    [['日记'], 'encrypted_diary'],
    [['抽屉'], 'locked_drawer'],
    [['台灯'], 'desk_lamp'],
    [['准考证'], 'admission_ticket'],
    [['录取'], 'admission_letter'],
    [['答题卡'], 'barcode_answer_sheet'],
    [['红榜'], 'honor_roll'],
    [['账本'], 'family_ledger'],
    [['聊天'], 'relatives_group_chat'],
    [['电影票'], 'movie_ticket_lyric_book'],
    [['漫画'], 'old_comic'],
    [['收音机'], 'radio'],
    [['备用机'], 'backup_phone'],
    [['保健品', '营养针'], 'supplements'],
    [['茶叶'], 'tea_gift_box'],
    [['排班'], 'care_schedule'],
    [['信物'], 'echo_keepsake'],
    [['保温卷', '套卷'], 'exam_revision_packet'],
    [['门锁'], 'locked_drawer'],
  ];
  for (const [keywords, id] of table) {
    if (keywords.some((keyword) => text.includes(keyword))) {
      return id;
    }
  }
  return null;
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
