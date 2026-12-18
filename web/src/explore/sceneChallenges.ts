import { audioDirector } from '../audio/audioDirector';
import { el } from '../screens/dom';
import type { ChallengeGrade } from '../app/saveStorage';
import type { SketchResult } from '../core/actions/types';
import { CHALLENGE_META, type ChallengeOutcomeSpec } from './challengeCatalog';
import { formatChallengeDeltas } from './phoneDrawer';
import type { SceneChallengeId } from './sceneHotspots';

export interface LaunchChallengeOptions {
  challengeId: SceneChallengeId;
  practiceOnly: boolean;
  practiceReason: string;
  lowStimulation: boolean;
  onFinish?: (outcome: ChallengeOutcomeSpec, practiceOnly: boolean) => void;
  onSketch?: (result: SketchResult) => void;
}

/** 启动对应场景的短平快挑战弹窗（10–20 秒），结束后展示红笔检定印章。 */
export function launchSceneChallenge(options: LaunchChallengeOptions): { close: () => void } {
  const def = CHALLENGE_META[options.challengeId];
  if (def === undefined) {
    return { close: () => undefined };
  }

  const overlay = el('div', 'explore-modal-overlay challenge-overlay');
  const modal = el('section', 'challenge-modal');
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', def.title);

  const head = el('header', 'challenge-head');
  const headText = el('div', 'challenge-head-text');
  headText.append(
    el('span', 'challenge-loc', def.locationLabel),
    el('h2', 'challenge-title', def.title),
    el('p', 'challenge-sub', def.subtitle),
  );
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'challenge-close';
  closeBtn.textContent = options.onSketch ? '交给角色应对' : '放弃返回';
  head.append(headText, closeBtn);

  const modeBanner = el(
    'div',
    `challenge-banner${options.practiceOnly ? ' is-practice' : ''}`,
    options.onSketch ? '按住空格或下方按钮画到 55%，听到脚步就松开。被撞见一次就会暴露，结果计入今晚。'
    : options.practiceOnly
      ? `自由练习模式：${options.practiceReason}`
      : `${def.ruleTip}　结束即结算，失误可能造成 ${formatChallengeDeltas(def.outcomes.miss.deltas)}。`,
  );

  const stage = el('div', 'challenge-stage');
  modal.append(head, modeBanner, stage);
  overlay.append(modal);

  let cleanupGame: () => void = () => undefined;
  let closed = false;

  const close = (): void => {
    if (closed) {
      return;
    }
    closed = true;
    cleanupGame();
    document.removeEventListener('keydown', onEscape);
    overlay.remove();
  };

  const leave = (): void => {
    if (closed) return;
    close();
    options.onSketch?.('auto');
  };
  const onEscape = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      leave();
    }
  };

  const finishWithGrade = (grade: ChallengeGrade, statDetail: string, sketch?: SketchResult): void => {
    if (closed) {
      return;
    }
    if (options.onSketch && sketch) {
      close();
      options.onSketch(sketch);
      return;
    }
    cleanupGame();
    const outcome = sketch === 'unfinished'
      ? { ...def.outcomes.miss, stampText: '未完', headline: '没被撞见，这一页还没画完', thought: '等安静一点再接着画吧。', deltas: [] }
      : def.outcomes[grade];
    audioDirector.play(grade === 'miss' ? 'sfx_redpen_cross' : 'sfx_stamp_seal');
    closeBtn.textContent = '关闭';
    options.onFinish?.(outcome, options.practiceOnly);
    renderResultView(stage, outcome, statDetail, options.practiceOnly, close);
  };

  closeBtn.addEventListener('click', leave);
  document.addEventListener('keydown', onEscape);
  document.body.append(overlay);

  if (options.challengeId === 'bedroom_study_focus') {
    cleanupGame = mountStudyFocusGame(stage, options.lowStimulation, finishWithGrade);
  } else if (options.challengeId === 'bedroom_hide_check') {
    cleanupGame = mountHideCheckGame(stage, options.lowStimulation, finishWithGrade);
  } else if (options.challengeId === 'classroom_catch_drift') {
    cleanupGame = mountCatchDriftGame(stage, finishWithGrade);
  } else {
    cleanupGame = mountAnswerSheetGame(stage, finishWithGrade);
  }

  return { close };
}

function renderResultView(
  stage: HTMLElement,
  outcome: ChallengeOutcomeSpec,
  statDetail: string,
  practiceOnly: boolean,
  onConfirm: () => void,
): void {
  stage.replaceChildren();
  const box = el('div', `challenge-result grade-${outcome.grade}`);
  const stamp = el('div', 'challenge-stamp', outcome.stampText);
  const info = el('div', 'challenge-result-info');
  info.append(
    el('h3', 'challenge-result-headline', outcome.headline),
    el('p', 'challenge-result-detail', statDetail),
    el(
      'div',
      'challenge-result-deltas',
      practiceOnly ? '本次为自由练习，未改动对局数值' : `检定结果：${formatChallengeDeltas(outcome.deltas)}`,
    ),
    el('p', 'challenge-result-thought', `“${outcome.thought}”`),
  );
  const okBtn = document.createElement('button');
  okBtn.type = 'button';
  okBtn.className = 'challenge-confirm-btn';
  okBtn.textContent = practiceOnly ? '结束练习' : '已记入本轮 · 返回';
  okBtn.addEventListener('click', onConfirm);

  box.append(stamp, info, okBtn);
  stage.append(box);
  okBtn.focus();
}

// =========================================================================
// 挑战 1：熬夜刷题 · 稳住神（5 轮专注游标抓时机）
// =========================================================================

function mountStudyFocusGame(
  stage: HTMLElement,
  lowStimulation: boolean,
  onFinish: (grade: ChallengeGrade, detail: string) => void,
): () => void {
  const TOTAL_QUESTIONS = 5;
  let roundIndex = 0;
  let hits = 0;
  let perfects = 0;
  let pos = 8;
  let dir = 1;
  let speed = lowStimulation ? 68 : 88;
  let zoneStart = 36;
  let zoneWidth = 28;
  let locked = false;
  let rafId = 0;
  let lastNow = performance.now();

  const hud = el('div', 'mini-hud');
  const progressEl = el('span', 'mini-hud-item', `第 1 / ${TOTAL_QUESTIONS} 题`);
  const scoreEl = el('span', 'mini-hud-item', '已解出：0 题');
  hud.append(progressEl, scoreEl);

  const promptEl = el('div', 'study-prompt', '压轴题 1/5：二次函数与导数分类讨论');
  const track = el('div', 'study-track');
  const zone = el('div', 'study-zone');
  const bullseye = el('div', 'study-bullseye');
  const cursor = el('div', 'study-cursor');
  track.append(zone, bullseye, cursor);

  const feedback = el('div', 'study-feedback', '游标进入蓝色专注区时，点击下方按钮或按空格落笔！');
  const strikeBtn = document.createElement('button');
  strikeBtn.type = 'button';
  strikeBtn.className = 'challenge-action-btn';
  strikeBtn.textContent = '落笔解题（Space）';

  stage.replaceChildren(hud, promptEl, track, feedback, strikeBtn);

  const QUESTION_TITLES = [
    '压轴题 1/5：导数单调区间分类讨论',
    '压轴题 2/5：电磁复合场粒子轨迹计算',
    '压轴题 3/5：数列错位相减求前 n 项和',
    '压轴题 4/5：有机化学推断与同分异构体',
    '压轴题 5/5：圆锥曲线联立韦达定理',
  ];

  const setupRound = (): void => {
    zoneWidth = Math.max(20, 30 - roundIndex * 2);
    zoneStart = 20 + ((roundIndex * 19 + 11) % (62 - zoneWidth));
    speed = (lowStimulation ? 64 : 84) + roundIndex * 11;
    zone.style.left = `${zoneStart}%`;
    zone.style.width = `${zoneWidth}%`;
    const center = zoneStart + zoneWidth / 2;
    bullseye.style.left = `${center - 4}%`;
    bullseye.style.width = '8%';
    progressEl.textContent = `第 ${roundIndex + 1} / ${TOTAL_QUESTIONS} 题`;
    promptEl.textContent = QUESTION_TITLES[roundIndex] ?? `压轴题 ${roundIndex + 1}/${TOTAL_QUESTIONS}`;
  };

  const commitStrike = (): void => {
    if (locked) {
      return;
    }
    locked = true;
    const center = zoneStart + zoneWidth / 2;
    const inBullseye = Math.abs(pos - center) <= 4.5;
    const inZone = pos >= zoneStart && pos <= zoneStart + zoneWidth;

    if (inBullseye) {
      hits += 1;
      perfects += 1;
      feedback.textContent = '✓ 正中题眼！红笔批注“思路漂亮”';
      feedback.className = 'study-feedback is-good';
      audioDirector.play('sfx_redpen_scratch');
    } else if (inZone) {
      hits += 1;
      feedback.textContent = '✓ 算对了，稳稳拿下这一步';
      feedback.className = 'study-feedback is-good';
      audioDirector.play('sfx_paper_flip_card');
    } else {
      feedback.textContent = '× 走神算错符号，赶紧翻下一页……';
      feedback.className = 'study-feedback is-bad';
      audioDirector.play('sfx_redpen_cross');
    }

    scoreEl.textContent = `已解出：${hits} 题`;
    roundIndex += 1;

    if (roundIndex >= TOTAL_QUESTIONS) {
      const grade: ChallengeGrade = hits >= 4 ? 'great' : hits >= 2 ? 'ok' : 'miss';
      onFinish(grade, `共 5 题解出 ${hits} 题（其中 ${perfects} 题精准命中题眼）。`);
      return;
    }

    window.setTimeout(() => {
      locked = false;
      setupRound();
    }, 320);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.code === 'Space' || event.key === 'Enter') {
      event.preventDefault();
      commitStrike();
    }
  };

  const loop = (now: number): void => {
    const dt = Math.min(0.05, (now - lastNow) / 1000);
    lastNow = now;
    if (!locked) {
      pos += dir * speed * dt;
      if (pos >= 96) {
        pos = 96;
        dir = -1;
      } else if (pos <= 4) {
        pos = 4;
        dir = 1;
      }
      cursor.style.left = `${pos}%`;
    }
    rafId = requestAnimationFrame(loop);
  };

  strikeBtn.addEventListener('click', commitStrike);
  document.addEventListener('keydown', onKeyDown);
  setupRound();
  rafId = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(rafId);
    document.removeEventListener('keydown', onKeyDown);
  };
}

// =========================================================================
// 挑战 2：门外脚步 · 躲查房（长按推进暗箱进度 + 门缝预警松手）
// =========================================================================

export function sketchResult(progress: number, caught: number): SketchResult {
  return caught > 0 ? 'caught' : progress >= 55 ? 'hidden' : 'unfinished';
}

function mountHideCheckGame(
  stage: HTMLElement,
  lowStimulation: boolean,
  onFinish: (grade: ChallengeGrade, detail: string, result: SketchResult) => void,
): () => void {
  const DURATION_SEC = 15;
  let elapsed = 0;
  let progress = 0;
  let drawing = false;
  let caughtCount = 0;
  let phase: 'safe' | 'warn' | 'open' = 'safe';
  let phaseTimer = 2.6;
  let rafId = 0;
  let lastNow = performance.now();

  const hud = el('div', 'mini-hud');
  const timeEl = el('span', 'mini-hud-item', `剩余：${DURATION_SEC}s`);
  const progEl = el('span', 'mini-hud-item', '速写进度：0%');
  const caughtEl = el('span', 'mini-hud-item', '被撞见：0 次');
  hud.append(timeEl, progEl, caughtEl);

  const doorBanner = el('div', 'hide-door-banner state-safe', '门外安静，台灯下只听见钟表走字声……');
  const progTrack = el('div', 'hide-progress-track');
  const progFill = el('div', 'hide-progress-fill');
  progTrack.append(progFill);

  const deskVisual = el('div', 'hide-desk-card', '当前桌面：摊开的数学练习册（安全伪装中）');
  const holdBtn = document.createElement('button');
  holdBtn.type = 'button';
  holdBtn.className = 'challenge-action-btn hide-hold-btn';
  holdBtn.textContent = '按住画速写（也可按住空格）';

  stage.replaceChildren(hud, doorBanner, progTrack, deskVisual, holdBtn);

  const setDrawing = (active: boolean): void => {
    drawing = active;
    holdBtn.classList.toggle('is-holding', active);
    deskVisual.classList.toggle('is-secret', active);
    deskVisual.textContent = active
      ? '当前桌面：已拿出速写本（正在悄悄创作……）'
      : '当前桌面：已切回摊开的数学练习册（安全伪装中）';
  };

  const onPointerDown = (): void => setDrawing(true);
  const onPointerUp = (): void => setDrawing(false);
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.code === 'Space' && !event.repeat) {
      event.preventDefault();
      setDrawing(true);
    }
  };
  const onKeyUp = (event: KeyboardEvent): void => {
    if (event.code === 'Space') {
      event.preventDefault();
      setDrawing(false);
    }
  };

  const finishNow = (): void => {
    const result = sketchResult(progress, caughtCount);
    const grade = result !== 'hidden' ? 'miss' : progress >= 95 ? 'great' : 'ok';
    onFinish(grade, `速写进度 ${Math.floor(progress)}%，被撞见 ${caughtCount} 次。`, result);
  };

  const loop = (now: number): void => {
    const dt = Math.min(0.05, (now - lastNow) / 1000);
    lastNow = now;
    elapsed += dt;
    phaseTimer -= dt;

    if (drawing) {
      progress = Math.min(100, progress + dt * 13.5);
    }

    if (phaseTimer <= 0) {
      if (phase === 'safe') {
        phase = 'warn';
        phaseTimer = lowStimulation ? 1.2 : 0.95;
        doorBanner.className = 'hide-door-banner state-warn';
        doorBanner.textContent = '！门外拖鞋声停在门口，门缝灯光变亮了！快松手！';
        audioDirector.play('sfx_door_handle_rattle');
      } else if (phase === 'warn') {
        phase = 'open';
        phaseTimer = 1.4;
        doorBanner.className = 'hide-door-banner state-open';
        doorBanner.textContent = '房门推开了一条缝：“这么晚了还在写数学啊？”';
        audioDirector.play('sfx_door_creak_peek');
      } else {
        phase = 'safe';
        phaseTimer = 2.1 + Math.random() * 1.4;
        doorBanner.className = 'hide-door-banner state-safe';
        doorBanner.textContent = '脚步声走远了，门又轻轻带上……';
      }
    }

    if (phase === 'open' && drawing) {
      caughtCount += 1;
      caughtEl.textContent = `被撞见：${caughtCount} 次`;
      doorBanner.textContent = '！被撞见在画速写！对方沉默地盯着桌角……';
      audioDirector.play('sfx_redpen_cross');
      finishNow();
      return;
    }

    timeEl.textContent = `剩余：${Math.max(0, Math.ceil(DURATION_SEC - elapsed))}s`;
    progEl.textContent = `速写进度：${Math.floor(progress)}%`;
    progFill.style.width = `${progress}%`;

    if (progress >= 100 || elapsed >= DURATION_SEC) {
      finishNow();
      return;
    }
    rafId = requestAnimationFrame(loop);
  };

  holdBtn.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);
  rafId = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(rafId);
    holdBtn.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('keyup', onKeyUp);
  };
}

// =========================================================================
// 挑战 3：自习走神 · 抓回神（3×3 练习册方格快点，类打地鼠）
// =========================================================================

function mountCatchDriftGame(
  stage: HTMLElement,
  onFinish: (grade: ChallengeGrade, detail: string) => void,
): () => void {
  const DURATION_SEC = 14;
  let remaining = DURATION_SEC;
  let score = 0;
  let mistakes = 0;

  type CellKind = 'empty' | 'drift' | 'keypoint' | 'teacher';
  const DRIFT_LABELS = ['窗外球声', '眼皮打架', '桌兜漫画', '数日光灯', '发呆走神'];

  const hud = el('div', 'mini-hud');
  const timeEl = el('span', 'mini-hud-item', `剩余：${remaining}s`);
  const scoreEl = el('span', 'mini-hud-item', '专注得分：0');
  hud.append(timeEl, scoreEl);

  const grid = el('div', 'drift-grid');
  const cells: Array<{ btn: HTMLButtonElement; kind: CellKind; timer: number }> = [];

  const clearCell = (index: number): void => {
    const cell = cells[index];
    if (cell === undefined) {
      return;
    }
    window.clearTimeout(cell.timer);
    cell.kind = 'empty';
    cell.btn.className = 'drift-cell';
    cell.btn.textContent = '';
  };

  for (let i = 0; i < 9; i += 1) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'drift-cell';
    const record = { btn, kind: 'empty' as CellKind, timer: 0 };
    btn.addEventListener('click', () => {
      if (record.kind === 'empty') {
        return;
      }
      if (record.kind === 'drift') {
        score += 2;
        audioDirector.play('sfx_paper_flip_card');
      } else if (record.kind === 'keypoint') {
        score += 3;
        audioDirector.play('sfx_redpen_scratch');
      } else {
        score = Math.max(0, score - 2);
        mistakes += 1;
        audioDirector.play('sfx_redpen_cross');
      }
      scoreEl.textContent = `专注得分：${score}`;
      clearCell(i);
    });
    cells.push(record);
    grid.append(btn);
  }

  stage.replaceChildren(hud, grid);

  const spawn = (): void => {
    const empties = cells.map((c, idx) => (c.kind === 'empty' ? idx : -1)).filter((idx) => idx >= 0);
    if (empties.length === 0) {
      return;
    }
    const idx = empties[Math.floor(Math.random() * empties.length)];
    if (idx === undefined) {
      return;
    }
    const cell = cells[idx];
    if (cell === undefined) {
      return;
    }
    const roll = Math.random();
    if (roll < 0.56) {
      cell.kind = 'drift';
      cell.btn.className = 'drift-cell is-drift';
      cell.btn.textContent = DRIFT_LABELS[Math.floor(Math.random() * DRIFT_LABELS.length)] ?? '走神';
    } else if (roll < 0.8) {
      cell.kind = 'keypoint';
      cell.btn.className = 'drift-cell is-keypoint';
      cell.btn.textContent = '压轴考点 +3';
    } else {
      cell.kind = 'teacher';
      cell.btn.className = 'drift-cell is-teacher';
      cell.btn.textContent = '后门巡视 勿动';
    }
    cell.timer = window.setTimeout(() => clearCell(idx), 1250);
  };

  spawn();
  const spawnInterval = window.setInterval(spawn, 620);
  const countdownInterval = window.setInterval(() => {
    remaining -= 1;
    timeEl.textContent = `剩余：${Math.max(0, remaining)}s`;
    if (remaining <= 0) {
      const grade: ChallengeGrade = score >= 14 ? 'great' : score >= 7 ? 'ok' : 'miss';
      onFinish(grade, `14 秒自习专注得分 ${score} 分（误触巡视 ${mistakes} 次）。`);
    }
  }, 1000);

  return () => {
    window.clearInterval(spawnInterval);
    window.clearInterval(countdownInterval);
    for (let i = 0; i < cells.length; i += 1) {
      clearCell(i);
    }
  };
}

// =========================================================================
// 挑战 4：考场限时 · 填答题卡（20 秒找并修正 4 处涂错题行）
// =========================================================================

function mountAnswerSheetGame(
  stage: HTMLElement,
  onFinish: (grade: ChallengeGrade, detail: string) => void,
): () => void {
  const OPTIONS = ['A', 'B', 'C', 'D'] as const;
  const TOTAL_ROWS = 8;
  const TARGET_BUGS = 4;
  let remaining = 20;
  let fixed = 0;
  let wrongClicks = 0;

  interface SheetRow {
    num: number;
    draft: (typeof OPTIONS)[number];
    marked: (typeof OPTIONS)[number];
    isBug: boolean;
    resolved: boolean;
  }

  // 生成 8 道题并随机挑 4 道埋入涂错项
  const bugIndices = new Set<number>();
  while (bugIndices.size < TARGET_BUGS) {
    bugIndices.add(Math.floor(Math.random() * TOTAL_ROWS));
  }
  const rows: SheetRow[] = [];
  for (let i = 0; i < TOTAL_ROWS; i += 1) {
    const draftIdx = Math.floor(Math.random() * 4);
    const draft = OPTIONS[draftIdx] ?? 'A';
    const isBug = bugIndices.has(i);
    const marked = isBug ? (OPTIONS[(draftIdx + 1 + Math.floor(Math.random() * 3)) % 4] ?? 'B') : draft;
    rows.push({ num: i + 1, draft, marked, isBug, resolved: !isBug });
  }

  const hud = el('div', 'mini-hud');
  const timeEl = el('span', 'mini-hud-item', `交卷倒计时：${remaining}s`);
  const fixEl = el('span', 'mini-hud-item', `已改对错涂：0 / ${TARGET_BUGS}`);
  hud.append(timeEl, fixEl);

  const sheet = el('div', 'answer-sheet');
  const header = el('div', 'sheet-row sheet-header');
  header.append(
    el('span', 'sheet-col-num', '题号'),
    el('span', 'sheet-col-draft', '草稿答案'),
    el('span', 'sheet-col-bubbles', '机读卡填涂区（点正确字母改涂）'),
  );
  sheet.append(header);

  const renderRows = (): void => {
    sheet.replaceChildren(header);
    for (const row of rows) {
      const rowEl = el('div', `sheet-row${row.isBug && row.resolved ? ' is-fixed' : ''}`);
      rowEl.append(
        el('span', 'sheet-col-num', `0${row.num}`),
        el('span', 'sheet-col-draft', row.draft),
      );
      const bubbles = el('div', 'sheet-col-bubbles');
      for (const opt of OPTIONS) {
        const bubble = document.createElement('button');
        bubble.type = 'button';
        bubble.className = `sheet-bubble${row.marked === opt ? ' is-filled' : ''}`;
        bubble.textContent = opt;
        bubble.addEventListener('click', () => {
          if (row.resolved) {
            wrongClicks += 1;
            audioDirector.play('sfx_redpen_cross');
            return;
          }
          if (opt === row.draft) {
            row.marked = opt;
            row.resolved = true;
            fixed += 1;
            fixEl.textContent = `已改对错涂：${fixed} / ${TARGET_BUGS}`;
            audioDirector.play('sfx_correction_tape');
            renderRows();
            if (fixed >= TARGET_BUGS) {
              const grade: ChallengeGrade = wrongClicks === 0 ? 'great' : 'ok';
              onFinish(grade, `20 秒内成功找回全部 ${fixed} 处涂错（误点 ${wrongClicks} 次）。`);
            }
          } else {
            wrongClicks += 1;
            audioDirector.play('sfx_redpen_cross');
          }
        });
        bubbles.append(bubble);
      }
      rowEl.append(bubbles);
      sheet.append(rowEl);
    }
  };

  renderRows();
  stage.replaceChildren(hud, sheet);

  const timer = window.setInterval(() => {
    remaining -= 1;
    timeEl.textContent = `交卷倒计时：${Math.max(0, remaining)}s`;
    if (remaining <= 0) {
      const grade: ChallengeGrade = fixed >= 4 && wrongClicks === 0 ? 'great' : fixed >= 2 ? 'ok' : 'miss';
      onFinish(grade, `铃响前修正了 ${fixed} / ${TARGET_BUGS} 处错涂（误点 ${wrongClicks} 次）。`);
    }
  }, 1000);

  return () => {
    window.clearInterval(timer);
  };
}
