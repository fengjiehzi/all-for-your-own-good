import { NodeId, Role, TIMELINE } from '../core/contracts';
import type { ProjectedView } from '../core/projection/projectedViews';
import { artUrl, atlasEntryFor, characterPath } from '../art/artCatalog';
import { audioDirector } from '../audio/audioDirector';
import { el } from '../screens/dom';
import {
  CITY_BUILDINGS,
  evaluateAllBuildings,
  findBuildingForScene,
  type BuildingUnlockState,
  type CityBuildingDef,
} from './unlockRules';

export { CITY_BUILDINGS as CITY_LOCATIONS };
export type { CityBuildingDef as CityMapLocation };

export interface WalkPoint {
  x: number;
  y: number;
}

const MAP_W = 1000;
const MAP_H = 560;
const ROAD_Y = 296;
const WALK_SPEED = 245; // 逻辑像素/秒

/**
 * 为 2.5D 街区计算自然不穿楼的折线寻路点：
 * 若起点与终点分处主干道南北两侧或相距较远，自动经由中央林荫大道（y ≈ 296）绕行。
 */
export function computeWalkWaypoints(from: WalkPoint, to: WalkPoint): WalkPoint[] {
  const clampedTo = clampWalkPoint(to);
  const crossRoad = (from.y < 252 && clampedTo.y > 335) || (from.y > 335 && clampedTo.y < 252);
  const farHorizontal = Math.abs(from.x - clampedTo.x) > 190 && (from.y < 255 || from.y > 340);

  if (crossRoad || farHorizontal) {
    return [
      { x: from.x, y: ROAD_Y },
      { x: clampedTo.x, y: ROAD_Y },
      clampedTo,
    ];
  }
  return [clampedTo];
}

function clampWalkPoint(p: WalkPoint): WalkPoint {
  return {
    x: Math.max(46, Math.min(MAP_W - 46, p.x)),
    y: Math.max(198, Math.min(MAP_H - 36, p.y)),
  };
}

export interface CityMapOptions {
  view: ProjectedView;
  viewRole: Role;
  storySceneKey: string;
  currentSceneKey: string;
  completedChallenges: ReadonlySet<string>;
  roundChallengeCount: number;
  previouslyUnlocked: ReadonlySet<string>;
  initialPos?: WalkPoint | null;
  lowStimulation: boolean;
  onSelectScene: (sceneKey: string, isStoryReturn: boolean, lastPos: WalkPoint) => void;
  onClose?: (lastPos: WalkPoint) => void;
}

/**
 * 2.5D 斜俯视可走动「重点高中小城街区」地图 + 2D 角色移动交互组件。
 * - 左键点地面：2D 角色沿道路平滑走过去
 * - 左键点已解锁 2.5D 建筑：2D 角色自动走到该楼门口并进入室内场景
 * - WASD / 方向键：实时操控 2D 角色漫步，走到门口按 Enter 或点击进入
 * - 未解锁建筑呈灰纸线稿+锁徽，悬停显示剧情解锁条件
 */
export function openCityMap(options: CityMapOptions): { close: () => void } {
  const unlockStates = evaluateAllBuildings(options.view, options.storySceneKey, options.previouslyUnlocked);
  const unlockedCount = [...unlockStates.values()].filter((s) => s.unlocked).length;
  const graded = options.view.phase === 'ExamAndRanking' || options.view.phase === 'Aftermath';
  const practice = graded || options.roundChallengeCount >= 2;

  const currentBuilding = findBuildingForScene(options.currentSceneKey);
  const playerPos: WalkPoint = options.initialPos
    ? clampWalkPoint({ ...options.initialPos })
    : { x: currentBuilding.doorX, y: currentBuilding.doorY };

  let waypoints: WalkPoint[] = [];
  let targetBuilding: CityBuildingDef | null = null;
  let hoveredBuilding: CityBuildingDef | null = null;
  let nearbyBuilding: CityBuildingDef | null = null;
  let facing: 1 | -1 = 1;
  let walkPhase = 0;
  let isMoving = false;

  const ripples: Array<{ x: number; y: number; age: number }> = [];
  const dusts: Array<{ x: number; y: number; age: number }> = [];
  const pressedKeys = new Set<string>();

  // 加载 2D 主角手绘立绘（优先兼容打包后的 ART_ATLAS 雪碧图集，缺失时回退单文件）
  const actorKey = options.viewRole === Role.Child ? 'child' : options.viewRole === Role.Parent ? 'parent' : 'teacher';
  const actorRelPath = characterPath(actorKey, options.view.round, 'calm', options.view.round === NodeId.R13);
  const actorAtlas = atlasEntryFor(actorRelPath);
  const spriteUrl = actorAtlas !== null ? `./art/${actorAtlas.sheet}` : artUrl(actorRelPath);
  const actorImage = new Image();
  let actorLoaded = false;
  if (spriteUrl !== null) {
    actorImage.onload = () => {
      actorLoaded = true;
    };
    actorImage.src = spriteUrl;
  }

  const timeTheme: 'day' | 'dusk' | 'night' = options.currentSceneKey.includes('night')
    ? 'night'
    : options.currentSceneKey.includes('dusk')
      ? 'dusk'
      : 'day';

  // ---------------- DOM 结构 ----------------

  const overlay = el('div', 'explore-modal-overlay citymap-overlay');
  const panel = el('section', 'citymap-panel is-25d');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', '小城 2.5D 街区地图');

  const header = el('header', 'citymap-head');
  const titleWrap = el('div', 'citymap-title-wrap');
  titleWrap.append(
    el('h2', 'citymap-title', '小城地图'),
    el(
      'span',
      'citymap-sub',
      `${TIMELINE.standardName(options.view.round)} · 开放 ${unlockedCount} 处${options.viewRole === Role.Child ? (graded ? ' · 考后练习' : ' · 挑战 ' + options.roundChallengeCount + '/2') : ''}`,
    ),
  );
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'citymap-close';
  closeBtn.textContent = '×';
  closeBtn.setAttribute('aria-label', '关闭小城地图');
  header.append(titleWrap, closeBtn);

  const stageWrap = el('div', 'citymap-canvas-wrap');
  const canvas = document.createElement('canvas');
  canvas.className = 'citymap-canvas';
  canvas.width = MAP_W;
  canvas.height = MAP_H;

  // 底部浮层提示（悬停建筑解锁说明 / 走到门口提示进入）
  const hoverBanner = el('div', 'citymap-hover-banner');
  hoverBanner.textContent = '点一处地方走过去，也可以用 WASD 或方向键';

  const enterPromptBtn = document.createElement('button');
  enterPromptBtn.type = 'button';
  enterPromptBtn.className = 'citymap-enter-btn hidden';

  stageWrap.append(canvas, hoverBanner, enterPromptBtn);

  const footer = el('footer', 'citymap-foot');
  footer.append(
    el('span', 'citymap-tip', '操作：左键点地面/建筑自动寻路 · WASD 键自由行走 · 未解锁建筑随高中三年剧情逐步亮起'),
  );
  if (options.currentSceneKey !== options.storySceneKey) {
    const returnBtn = document.createElement('button');
    returnBtn.type = 'button';
    returnBtn.className = 'citymap-return';
    returnBtn.textContent = '直接回到本幕主线现场';
    returnBtn.addEventListener('click', () => {
      const storyBuilding = findBuildingForScene(options.storySceneKey);
      close(false);
      options.onSelectScene(options.storySceneKey, true, { x: storyBuilding.doorX, y: storyBuilding.doorY });
    });
    footer.append(returnBtn);
  }

  panel.append(header, stageWrap, footer);
  overlay.append(panel);

  let closed = false;
  let rafId = 0;
  let lastNow = performance.now();
  let dustAccum = 0;

  const enterBuilding = (b: CityBuildingDef): void => {
    const isStoryHere = b.sceneKey === options.storySceneKey;
    const savedPos = { x: b.doorX, y: b.doorY };
    close(false);
    options.onSelectScene(b.sceneKey, isStoryHere, savedPos);
  };

  const close = (notifyClose = true): void => {
    if (closed) {
      return;
    }
    closed = true;
    cancelAnimationFrame(rafId);
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('keyup', onKeyUp);
    overlay.remove();
    if (notifyClose) {
      options.onClose?.({ ...playerPos });
    }
  };

  enterPromptBtn.addEventListener('click', () => {
    if (nearbyBuilding !== null) {
      enterBuilding(nearbyBuilding);
    }
  });

  // ---------------- 坐标换算与命中检测 ----------------

  const toMapCoord = (event: PointerEvent | MouseEvent): WalkPoint => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = MAP_W / Math.max(1, rect.width);
    const scaleY = MAP_H / Math.max(1, rect.height);
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  };

  const hitBuildingAt = (pt: WalkPoint): CityBuildingDef | null => {
    // 从前到后（y 大的在前）检测命中
    const ordered = [...CITY_BUILDINGS].sort((a, b) => b.y - a.y);
    for (const b of ordered) {
      const roofH = b.floors * 22 + 16;
      const left = b.x - b.width / 2 - 8;
      const right = b.x + b.width / 2 + 24;
      const top = b.y - roofH - 12;
      const bottom = b.y + b.depth / 2 + 14;
      if (pt.x >= left && pt.x <= right && pt.y >= top && pt.y <= bottom) {
        return b;
      }
    }
    return null;
  };

  const updateHoverBanner = (): void => {
    if (hoveredBuilding !== null) {
      const st = unlockStates.get(hoveredBuilding.id);
      if (st?.unlocked !== true) {
        hoverBanner.textContent = `【未解锁】${hoveredBuilding.name} — ${st?.reason ?? '随剧情推进开放'}`;
        hoverBanner.className = 'citymap-hover-banner is-locked';
        return;
      }
      const isStoryHere = hoveredBuilding.matchesKeys.includes(options.storySceneKey);
      const pending =
        options.viewRole === Role.Child
          ? hoveredBuilding.challenges.find((c) => !options.completedChallenges.has(c.id))
          : undefined;
      const extra = [
        isStoryHere ? '★ 主线现场' : '',
        pending !== undefined ? (practice ? '可练习' : '可挑战') + ' · ' + pending.label : '',
        hoveredBuilding.subtitle,
      ]
        .filter((s) => s.length > 0)
        .join(' · ');
      hoverBanner.textContent = `前往【${hoveredBuilding.name}】— ${extra}`;
      hoverBanner.className = 'citymap-hover-banner is-ready';
      return;
    }
    if (targetBuilding !== null) {
      hoverBanner.textContent = `正走往【${targetBuilding.name}】门口……`;
      hoverBanner.className = 'citymap-hover-banner is-walking';
      return;
    }
    hoverBanner.textContent = '左键点击地面或已解锁建筑走过去（WASD / 方向键可自由漫步）';
    hoverBanner.className = 'citymap-hover-banner';
  };

  canvas.addEventListener('pointermove', (event) => {
    const pt = toMapCoord(event);
    hoveredBuilding = hitBuildingAt(pt);
    if (hoveredBuilding !== null) {
      const unlocked = unlockStates.get(hoveredBuilding.id)?.unlocked === true;
      canvas.style.cursor = unlocked ? 'pointer' : 'not-allowed';
    } else {
      canvas.style.cursor = 'crosshair';
    }
    updateHoverBanner();
  });

  canvas.addEventListener('pointerleave', () => {
    hoveredBuilding = null;
    updateHoverBanner();
  });

  canvas.addEventListener('click', (event) => {
    const pt = toMapCoord(event);
    const hit = hitBuildingAt(pt);
    if (hit !== null) {
      const state = unlockStates.get(hit.id);
      if (state?.unlocked !== true) {
        audioDirector.play('sfx_redpen_cross');
        hoverBanner.textContent = `尚不可进入【${hit.name}】：${state?.reason ?? '需推进剧情解锁'}`;
        hoverBanner.className = 'citymap-hover-banner is-locked';
        return;
      }
      const dist = Math.hypot(playerPos.x - hit.doorX, playerPos.y - hit.doorY);
      if (dist <= 30) {
        enterBuilding(hit);
        return;
      }
      targetBuilding = hit;
      waypoints = computeWalkWaypoints(playerPos, { x: hit.doorX, y: hit.doorY });
      ripples.push({ x: hit.doorX, y: hit.doorY, age: 0 });
      audioDirector.play('sfx_paper_flip_card');
      updateHoverBanner();
      return;
    }

    // 点选空地：沿路走到点击处
    targetBuilding = null;
    const dest = clampWalkPoint(pt);
    waypoints = computeWalkWaypoints(playerPos, dest);
    ripples.push({ x: dest.x, y: dest.y, age: 0 });
    updateHoverBanner();
  });

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' || event.key === 'm' || event.key === 'M') {
      event.preventDefault();
      close(true);
      return;
    }
    if ((event.key === 'Enter' || event.key === ' ') && nearbyBuilding !== null) {
      event.preventDefault();
      enterBuilding(nearbyBuilding);
      return;
    }
    const lower = event.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(lower)) {
      event.preventDefault();
      pressedKeys.add(lower);
      // 玩家手动按方向键时中断自动寻路
      waypoints = [];
      targetBuilding = null;
    }
  };

  const onKeyUp = (event: KeyboardEvent): void => {
    pressedKeys.delete(event.key.toLowerCase());
  };

  closeBtn.addEventListener('click', () => close(true));
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) {
      close(true);
    }
  });
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);
  document.body.append(overlay);

  // ---------------- 主循环：更新 2D 角色行走 + 绘制 2.5D 场景 ----------------

  const ctx = canvas.getContext('2d');

  const syncCanvasDpr = (): void => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.round(MAP_W * dpr);
    const targetH = Math.round(MAP_H * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  const updateSimulation = (dt: number): void => {
    let vx = 0;
    let vy = 0;
    if (pressedKeys.has('w') || pressedKeys.has('arrowup')) vy -= 1;
    if (pressedKeys.has('s') || pressedKeys.has('arrowdown')) vy += 1;
    if (pressedKeys.has('a') || pressedKeys.has('arrowleft')) vx -= 1;
    if (pressedKeys.has('d') || pressedKeys.has('arrowright')) vx += 1;

    isMoving = false;
    if (vx !== 0 || vy !== 0) {
      const len = Math.hypot(vx, vy);
      const next = clampWalkPoint({
        x: playerPos.x + (vx / len) * WALK_SPEED * dt,
        y: playerPos.y + (vy / len) * WALK_SPEED * dt,
      });
      if (vx !== 0) facing = vx > 0 ? 1 : -1;
      playerPos.x = next.x;
      playerPos.y = next.y;
      isMoving = true;
    } else if (waypoints.length > 0) {
      const nextWp = waypoints[0]!;
      const dx = nextWp.x - playerPos.x;
      const dy = nextWp.y - playerPos.y;
      const dist = Math.hypot(dx, dy);
      const step = WALK_SPEED * dt;
      if (Math.abs(dx) > 1) {
        facing = dx > 0 ? 1 : -1;
      }
      if (dist <= step) {
        playerPos.x = nextWp.x;
        playerPos.y = nextWp.y;
        waypoints.shift();
        if (waypoints.length === 0 && targetBuilding !== null) {
          const dest = targetBuilding;
          targetBuilding = null;
          enterBuilding(dest);
          return;
        }
      } else {
        playerPos.x += (dx / dist) * step;
        playerPos.y += (dy / dist) * step;
      }
      isMoving = true;
    }

    if (isMoving) {
      walkPhase += dt * 11;
      dustAccum += dt;
      if (dustAccum >= 0.12 && !options.lowStimulation) {
        dustAccum = 0;
        dusts.push({ x: playerPos.x, y: playerPos.y + 4, age: 0 });
      }
    } else {
      walkPhase = 0;
    }

    for (let i = ripples.length - 1; i >= 0; i -= 1) {
      ripples[i]!.age += dt;
      if (ripples[i]!.age > 0.7) ripples.splice(i, 1);
    }
    for (let i = dusts.length - 1; i >= 0; i -= 1) {
      dusts[i]!.age += dt;
      if (dusts[i]!.age > 0.5) dusts.splice(i, 1);
    }

    // 检测是否站在某个已解锁建筑门口
    let foundNear: CityBuildingDef | null = null;
    for (const b of CITY_BUILDINGS) {
      if (unlockStates.get(b.id)?.unlocked !== true) continue;
      if (Math.hypot(playerPos.x - b.doorX, playerPos.y - b.doorY) <= 42) {
        foundNear = b;
        break;
      }
    }
    nearbyBuilding = foundNear;
    if (nearbyBuilding !== null && targetBuilding === null) {
      enterPromptBtn.textContent = `进入【${nearbyBuilding.name}】（Enter）`;
      enterPromptBtn.classList.remove('hidden');
    } else {
      enterPromptBtn.classList.add('hidden');
    }
  };

  const renderFrame = (now: number): void => {
    if (closed || ctx === null) return;
    const dt = Math.min(0.05, (now - lastNow) / 1000);
    lastNow = now;

    updateSimulation(dt);
    if (closed) return;

    syncCanvasDpr();
    drawGround25D(ctx, timeTheme, now);
    drawPathPreview(ctx, playerPos, waypoints);
    drawRipplesAndDust(ctx, ripples, dusts);

    // 2.5D 深度排序：按底部 Y 坐标把建筑和 2D 角色统一排序，产生真实前后遮挡感
    type DrawItem = { sortY: number; draw: () => void };
    const queue: DrawItem[] = [];

    for (const b of CITY_BUILDINGS) {
      const state = unlockStates.get(b.id) ?? { unlocked: false, reason: '' };
      const isHovered = hoveredBuilding?.id === b.id;
      const isStoryHere = b.matchesKeys.includes(options.storySceneKey);
      const hasChallenge =
        options.viewRole === Role.Child &&
        state.unlocked &&
        b.challenges.some((c) => !options.completedChallenges.has(c.id));

      queue.push({
        sortY: b.y + b.depth * 0.45,
        draw: () =>
          drawBuilding25D(ctx, b, state, {
            timeTheme,
            isHovered,
            isStoryHere,
            hasChallenge,
            roundChallengeCapped: practice,
          }),
      });
    }

    queue.push({
      sortY: playerPos.y,
      draw: () =>
        drawPlayer2D(ctx, playerPos, {
          facing,
          walkPhase,
          isMoving,
          actorImage: actorLoaded ? actorImage : null,
          actorCrop: actorAtlas !== null ? { x: actorAtlas.x, y: actorAtlas.y, w: actorAtlas.w, h: actorAtlas.h } : null,
          roleLabel: options.viewRole === Role.Child ? '你' : options.viewRole === Role.Parent ? '家长' : '老师',
          lowStimulation: options.lowStimulation,
        }),
    });

    queue.sort((a, b) => a.sortY - b.sortY);
    for (const item of queue) {
      item.draw();
    }

    // 夜间路灯光池前景柔和叠层
    if (timeTheme === 'night') {
      drawNightStreetLamps(ctx);
    }

    rafId = requestAnimationFrame(renderFrame);
  };

  rafId = requestAnimationFrame(renderFrame);
  return { close: () => close(true) };
}

// =========================================================================
// 2.5D 斜俯视渲染器（宣纸 / 水彩 / 胡桃手绘质感）
// =========================================================================

function drawGround25D(ctx: CanvasRenderingContext2D, theme: 'day' | 'dusk' | 'night', now: number): void {
  const palette =
    theme === 'night'
      ? {
          bgTop: '#2a3342',
          bgBottom: '#222a37',
          campus: '#323c4c',
          residential: '#2f3644',
          road: '#3b4352',
          sidewalk: '#495264',
          line: 'rgba(232, 224, 200, 0.28)',
          tree: '#2c4740',
          treeLight: '#3c5d54',
          track: 'rgba(138, 78, 68, 0.35)',
        }
      : theme === 'dusk'
        ? {
            bgTop: '#e7d6be',
            bgBottom: '#dcc6aa',
            campus: '#dfcca9',
            residential: '#d8c2a5',
            road: '#8a8278',
            sidewalk: '#c7b8a0',
            line: 'rgba(255, 248, 232, 0.65)',
            tree: '#6a7d5c',
            treeLight: '#85986e',
            track: 'rgba(176, 98, 78, 0.34)',
          }
        : {
            bgTop: '#efe8d8',
            bgBottom: '#e4dac5',
            campus: '#e8e0cd',
            residential: '#e5dcc8',
            road: '#9a9387',
            sidewalk: '#d5cbb8',
            line: 'rgba(255, 252, 244, 0.72)',
            tree: '#6e8a6b',
            treeLight: '#88a581',
            track: 'rgba(182, 108, 86, 0.28)',
          };

  // 基础纸面渐变
  const grad = ctx.createLinearGradient(0, 0, 0, MAP_H);
  grad.addColorStop(0, palette.bgTop);
  grad.addColorStop(1, palette.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, MAP_W, MAP_H);

  // 2.5D 等距斜网格淡线（营造俯视地面透视感）
  ctx.save();
  ctx.strokeStyle = theme === 'night' ? 'rgba(255,255,255,0.035)' : 'rgba(92,75,59,0.06)';
  ctx.lineWidth = 1;
  for (let i = -MAP_H; i < MAP_W + MAP_H; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + MAP_H * 0.75, MAP_H);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i - MAP_H * 0.75, MAP_H);
    ctx.stroke();
  }
  ctx.restore();

  // 北侧重点高中校园地面区块
  ctx.fillStyle = palette.campus;
  roundRectPath(ctx, 24, 38, 952, 212, 16);
  ctx.fill();

  // 校园左上红土操场一角
  ctx.fillStyle = palette.track;
  ctx.beginPath();
  ctx.ellipse(95, 118, 66, 38, -0.18, 0, Math.PI * 2);
  ctx.fill();

  // 南侧老小区与商街区块
  ctx.fillStyle = palette.residential;
  roundRectPath(ctx, 24, 342, 952, 194, 16);
  ctx.fill();

  // 东西向主干道 + 人行道（2.5D 透视街道）
  ctx.fillStyle = palette.sidewalk;
  ctx.fillRect(0, 254, MAP_W, 84);
  ctx.fillStyle = palette.road;
  ctx.fillRect(0, 266, MAP_W, 60);

  // 道路中央虚线 + 校门口斑马线
  ctx.save();
  ctx.strokeStyle = palette.line;
  ctx.lineWidth = 3;
  ctx.setLineDash([18, 16]);
  ctx.beginPath();
  ctx.moveTo(0, ROAD_Y);
  ctx.lineTo(MAP_W, ROAD_Y);
  ctx.stroke();
  ctx.setLineDash([]);

  // 斑马线
  ctx.fillStyle = palette.line;
  for (let z = 0; z < 5; z += 1) {
    ctx.fillRect(326, 271 + z * 11, 30, 5);
    ctx.fillRect(584, 271 + z * 11, 30, 5);
  }
  ctx.restore();

  // 片区手绘地名水印
  ctx.save();
  ctx.font = '700 13px "Noto Sans SC", sans-serif';
  ctx.fillStyle = theme === 'night' ? 'rgba(232,226,210,0.34)' : 'rgba(92,75,59,0.42)';
  ctx.fillText('▲ 重点高中片区', 38, 62);
  ctx.fillText('▼ 老小区与校外街道', 38, 524);
  ctx.restore();

  // 点缀 2.5D 立体行道树
  const trees = [
    [66, 232],
    [352, 234],
    [612, 234],
    [912, 230],
    [84, 362],
    [340, 366],
    [568, 366],
    [945, 480],
  ] as const;
  const sway = Math.sin(now / 1400) * 1.2;
  for (const [tx, ty] of trees) {
    ctx.fillStyle = 'rgba(28, 24, 20, 0.16)';
    ctx.beginPath();
    ctx.ellipse(tx + 8, ty + 5, 16, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#6e5239';
    ctx.fillRect(tx - 3, ty - 14, 6, 17);

    ctx.fillStyle = palette.tree;
    ctx.beginPath();
    ctx.arc(tx + sway, ty - 22, 16, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = palette.treeLight;
    ctx.beginPath();
    ctx.arc(tx - 4 + sway, ty - 26, 10, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBuilding25D(
  ctx: CanvasRenderingContext2D,
  b: CityBuildingDef,
  unlock: BuildingUnlockState,
  flags: {
    timeTheme: 'day' | 'dusk' | 'night';
    isHovered: boolean;
    isStoryHere: boolean;
    hasChallenge: boolean;
    roundChallengeCapped: boolean;
  },
): void {
  const halfW = b.width / 2;
  const halfD = b.depth / 2;
  const wallH = b.floors * 22;
  const isoX = 20; // 2.5D 右侧面斜透视偏移
  const isoY = -14;
  const lift = flags.isHovered && unlock.unlocked ? -4 : 0;

  const baseX = b.x - halfW;
  const baseY = b.y + halfD + lift;
  const topY = baseY - wallH;

  ctx.save();

  // 1. 地面斜投影
  ctx.fillStyle = flags.timeTheme === 'night' ? 'rgba(8, 12, 18, 0.44)' : 'rgba(56, 44, 34, 0.18)';
  ctx.beginPath();
  ctx.moveTo(baseX + 12, baseY + 4);
  ctx.lineTo(baseX + b.width + isoX + 18, baseY + isoY + 12);
  ctx.lineTo(baseX + b.width + isoX + 26, baseY + 10);
  ctx.lineTo(baseX + 20, baseY + 14);
  ctx.closePath();
  ctx.fill();

  // 2. 已解锁门前踏板光圈
  if (unlock.unlocked) {
    ctx.fillStyle = flags.isHovered
      ? 'rgba(245, 183, 0, 0.36)'
      : flags.isStoryHere
        ? 'rgba(201, 59, 59, 0.28)'
        : 'rgba(74, 107, 93, 0.22)';
    ctx.beginPath();
    ctx.ellipse(b.doorX, b.doorY, 24, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = flags.isHovered
      ? '#f5b700'
      : flags.isStoryHere
        ? 'rgba(201, 59, 59, 0.72)'
        : 'rgba(74, 107, 93, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // 3. 配色：未解锁为半透明淡铅笔线稿，已解锁为手绘暖色水彩
  const colors = buildingColors(b.style, unlock.unlocked, flags.timeTheme);

  if (!unlock.unlocked) {
    ctx.globalAlpha = 0.62;
  }

  // 正面墙体
  ctx.fillStyle = colors.front;
  ctx.fillRect(baseX, topY, b.width, wallH);

  // 右侧 2.5D 立体侧面
  ctx.fillStyle = colors.side;
  ctx.beginPath();
  ctx.moveTo(baseX + b.width, topY);
  ctx.lineTo(baseX + b.width + isoX, topY + isoY);
  ctx.lineTo(baseX + b.width + isoX, baseY + isoY);
  ctx.lineTo(baseX + b.width, baseY);
  ctx.closePath();
  ctx.fill();

  // 2.5D 立体屋顶
  ctx.fillStyle = colors.roof;
  ctx.beginPath();
  ctx.moveTo(baseX - 3, topY);
  ctx.lineTo(baseX + isoX - 3, topY + isoY);
  ctx.lineTo(baseX + b.width + isoX + 3, topY + isoY);
  ctx.lineTo(baseX + b.width + 3, topY);
  ctx.closePath();
  ctx.fill();

  // 建筑手绘轮廓线（悬停时亮暖金边）
  ctx.strokeStyle =
    flags.isHovered && unlock.unlocked
      ? '#f5b700'
      : unlock.unlocked
        ? 'rgba(66, 52, 40, 0.68)'
        : 'rgba(110, 98, 86, 0.58)';
  ctx.lineWidth = flags.isHovered && unlock.unlocked ? 2.5 : 1.3;
  if (!unlock.unlocked) {
    ctx.setLineDash([5, 4]);
  }
  ctx.strokeRect(baseX, topY, b.width, wallH);
  ctx.beginPath();
  ctx.moveTo(baseX - 3, topY);
  ctx.lineTo(baseX + isoX - 3, topY + isoY);
  ctx.lineTo(baseX + b.width + isoX + 3, topY + isoY);
  ctx.lineTo(baseX + b.width + 3, topY);
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(baseX + b.width + isoX, topY + isoY);
  ctx.lineTo(baseX + b.width + isoX, baseY + isoY);
  ctx.lineTo(baseX + b.width, baseY);
  ctx.stroke();
  ctx.setLineDash([]);

  // 4. 窗户与建筑细节
  const cols = Math.max(3, Math.floor((b.width - 22) / 26));
  for (let row = 0; row < b.floors; row += 1) {
    const wy = topY + 7 + row * 21;
    for (let col = 0; col < cols; col += 1) {
      // 最底层中央留给门廊
      if (row === b.floors - 1 && col === Math.floor(cols / 2)) continue;
      const wx = baseX + 12 + col * ((b.width - 24) / cols);
      const lit =
        unlock.unlocked &&
        (flags.timeTheme === 'night' || b.style === 'bedroom' || b.style === 'tutoring') &&
        (row + col) % 2 === 0;
      ctx.fillStyle = !unlock.unlocked
        ? 'rgba(140, 132, 120, 0.25)'
        : lit
          ? '#fae09e'
          : flags.timeTheme === 'night'
            ? '#3c4c63'
            : '#8ba4ba';
      ctx.fillRect(wx, wy, 14, 11);
    }
  }

  // 门廊入口
  ctx.fillStyle = unlock.unlocked ? '#594131' : 'rgba(110, 98, 86, 0.35)';
  ctx.fillRect(baseX + b.width / 2 - 11, baseY - 19, 22, 19);

  // 医院红十字标识
  if (b.style === 'hospital') {
    ctx.fillStyle = unlock.unlocked ? '#c93b3b' : 'rgba(150, 110, 110, 0.5)';
    ctx.fillRect(baseX + b.width / 2 - 3, topY - 12, 6, 14);
    ctx.fillRect(baseX + b.width / 2 - 7, topY - 8, 14, 6);
  }

  ctx.globalAlpha = 1;

  // 5. 建筑名牌（简洁纸牌）
  const tagY = topY + isoY - 12;
  const tagText = unlock.unlocked ? b.shortName : `🔒 ${b.shortName}`;
  ctx.font = '700 12.5px "Noto Sans SC", sans-serif';
  const tw = ctx.measureText(tagText).width + 18;
  ctx.fillStyle = unlock.unlocked
    ? flags.isHovered
      ? '#2c2a29'
      : 'rgba(250, 246, 238, 0.94)'
    : 'rgba(84, 78, 72, 0.82)';
  roundRectPath(ctx, b.x + isoX / 2 - tw / 2, tagY - 11, tw, 22, 6);
  ctx.fill();
  ctx.strokeStyle = unlock.unlocked ? 'rgba(92, 75, 59, 0.5)' : 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = unlock.unlocked ? (flags.isHovered ? '#faf6ee' : '#2c2a29') : '#e8e2d8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(tagText, b.x + isoX / 2, tagY);

  // 6. 主线 / 挑战角标（仅已解锁建筑）
  if (unlock.unlocked) {
    let badgeX = b.x + isoX / 2 + tw / 2 + 4;
    if (flags.isStoryHere) {
      drawMiniPill(ctx, badgeX, tagY, '主线', '#c93b3b', '#fff');
      badgeX += 40;
    }
    if (flags.hasChallenge) {
      drawMiniPill(
        ctx,
        badgeX,
        tagY,
        flags.roundChallengeCapped ? '练习' : '挑战',
        flags.roundChallengeCapped ? '#6e5239' : '#3c5f8a',
        '#fff',
      );
    }
  }

  ctx.restore();
}

function drawMiniPill(
  ctx: CanvasRenderingContext2D,
  leftX: number,
  centerY: number,
  text: string,
  bg: string,
  fg: string,
): void {
  ctx.font = '700 10.5px "Noto Sans SC", sans-serif';
  const w = ctx.measureText(text).width + 12;
  ctx.fillStyle = bg;
  roundRectPath(ctx, leftX, centerY - 9, w, 18, 9);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, leftX + w / 2, centerY);
}

function drawPlayer2D(
  ctx: CanvasRenderingContext2D,
  pos: WalkPoint,
  opts: {
    facing: 1 | -1;
    walkPhase: number;
    isMoving: boolean;
    actorImage: HTMLImageElement | null;
    actorCrop: { x: number; y: number; w: number; h: number } | null;
    roleLabel: string;
    lowStimulation: boolean;
  },
): void {
  const bob = opts.isMoving && !opts.lowStimulation ? Math.abs(Math.sin(opts.walkPhase)) * 5 : 0;
  const tilt = opts.isMoving && !opts.lowStimulation ? Math.sin(opts.walkPhase) * 0.045 : 0;

  ctx.save();
  // 2D 角色脚下的地面柔和投影
  ctx.fillStyle = 'rgba(24, 20, 16, 0.34)';
  ctx.beginPath();
  ctx.ellipse(pos.x, pos.y + 3, 20 - bob * 0.5, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // 站立坐标与 2D 纸片人本体（严格保持 2D 垂直朝向，不压扁）
  ctx.translate(pos.x, pos.y - bob);
  ctx.rotate(tilt);

  if (opts.actorImage !== null) {
    const drawH = 74;
    const srcW = opts.actorCrop !== null ? opts.actorCrop.w : opts.actorImage.naturalWidth;
    const srcH = opts.actorCrop !== null ? opts.actorCrop.h : opts.actorImage.naturalHeight;
    const ratio = srcW / Math.max(1, srcH);
    const drawW = Math.min(68, Math.max(42, drawH * ratio));
    ctx.save();
    ctx.scale(opts.facing, 1);
    ctx.shadowColor = 'rgba(255, 248, 226, 0.9)';
    ctx.shadowBlur = 7;
    if (opts.actorCrop !== null) {
      ctx.drawImage(
        opts.actorImage,
        opts.actorCrop.x,
        opts.actorCrop.y,
        opts.actorCrop.w,
        opts.actorCrop.h,
        -drawW / 2,
        -drawH + 6,
        drawW,
        drawH,
      );
    } else {
      ctx.drawImage(opts.actorImage, -drawW / 2, -drawH + 6, drawW, drawH);
    }
    ctx.restore();
  } else {
    // 贴图未加载完成时的优雅 2D 手绘小人兜底
    ctx.fillStyle = '#3c5f8a';
    roundRectPath(ctx, -11, -34, 22, 30, 8);
    ctx.fill();
    ctx.fillStyle = '#f5e1c8';
    ctx.beginPath();
    ctx.arc(0, -42, 11, 0, Math.PI * 2);
    ctx.fill();
  }

  // 头顶精致定位小标
  ctx.rotate(-tilt);
  ctx.font = '700 11px "Noto Sans SC", sans-serif';
  ctx.fillStyle = '#254236';
  roundRectPath(ctx, -18, -88, 36, 17, 8);
  ctx.fill();
  ctx.fillStyle = '#faf6ee';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(opts.roleLabel, 0, -79.5);

  ctx.restore();
}

function drawPathPreview(ctx: CanvasRenderingContext2D, from: WalkPoint, waypoints: readonly WalkPoint[]): void {
  if (waypoints.length === 0) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(60, 95, 138, 0.65)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  for (const wp of waypoints) {
    ctx.lineTo(wp.x, wp.y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawRipplesAndDust(
  ctx: CanvasRenderingContext2D,
  ripples: ReadonlyArray<{ x: number; y: number; age: number }>,
  dusts: ReadonlyArray<{ x: number; y: number; age: number }>,
): void {
  for (const r of ripples) {
    const t = r.age / 0.7;
    ctx.save();
    ctx.strokeStyle = `rgba(60, 95, 138, ${Math.max(0, 0.75 * (1 - t))})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(r.x, r.y, 8 + t * 24, 4 + t * 10, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  for (const d of dusts) {
    const t = d.age / 0.5;
    ctx.save();
    ctx.fillStyle = `rgba(235, 224, 200, ${Math.max(0, 0.55 * (1 - t))})`;
    ctx.beginPath();
    ctx.arc(d.x, d.y - t * 6, 3 + t * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawNightStreetLamps(ctx: CanvasRenderingContext2D): void {
  const lamps = [140, 380, 620, 860];
  for (const lx of lamps) {
    const grad = ctx.createRadialGradient(lx, 260, 6, lx, 260, 82);
    grad.addColorStop(0, 'rgba(255, 222, 148, 0.22)');
    grad.addColorStop(1, 'rgba(255, 222, 148, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(lx, 260, 82, 0, Math.PI * 2);
    ctx.fill();
  }
}

function buildingColors(
  style: CityBuildingDef['style'],
  unlocked: boolean,
  theme: 'day' | 'dusk' | 'night',
): { front: string; side: string; roof: string } {
  if (!unlocked) {
    return theme === 'night'
      ? { front: '#4a5260', side: '#3a414e', roof: '#5a6372' }
      : { front: '#d7cfc1', side: '#c2b9a9', roof: '#cbc2b2' };
  }
  const map: Record<CityBuildingDef['style'], { front: string; side: string; roof: string }> = {
    school: { front: '#e4c9a8', side: '#c6a582', roof: '#a76652' },
    corridor: { front: '#ded2bc', side: '#bfb098', roof: '#8f7d68' },
    exam: { front: '#d9d5c8', side: '#b8b3a5', roof: '#6b7c8a' },
    home: { front: '#e6c8ac', side: '#c5a182', roof: '#9e624c' },
    bedroom: { front: '#e8d4b7', side: '#c8b090', roof: '#8d644c' },
    tutoring: { front: '#d4dfea', side: '#aebfd0', roof: '#4e6f8f' },
    hospital: { front: '#eef1ee', side: '#ccd4ce', roof: '#74948a' },
  };
  return map[style];
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}
