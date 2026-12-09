import { GameConfig } from '../core/config/gameConfig';
import { NodeId, Role, TIMELINE } from '../core/contracts';
import type { ProjectedView } from '../core/projection/projectedViews';
import { LocalMatchController, type MatchSnapshot } from '../app/localMatchController';
import { DramaDirector } from '../drama/dramaDirector';
import {
  actorDisplayName,
  roleName,
} from '../drama/dramaModels';
import type { StageChoice, StageScene, StageSlot } from '../drama/dramaModels';
import { createStageCanvas } from '../drama/stageCanvas';
import { createStageVfxLayer } from '../drama/stageVfxLayer';
import { createCharacterActor, type CharacterActorHandle } from '../drama/characterActor';
import { audioDirector } from '../audio/audioDirector';
import { SFX_CATALOG, type SfxId } from '../audio/sfxCatalog';
import { mountDistortionOverlay, type DistortionOverlayHandle } from '../visual/distortionOverlay';
import { tryGetCountdownDuration } from '../ui/countdownPolicy';
import { formatSeconds } from '../ui/countdown';
import { openModal } from '../ui/modal';
import { phaseLabel, phaseOrdinal } from '../ui/labels';
import {
  actionCardPath,
  applyArt,
  artUrl,
  echoIndexFor,
  echoPath,
  endingPath,
  eventPath,
  iconPath,
  portraitPathForActor,
  propPath,
  rankBadgePath,
  roleIconPath,
  scenePathForKey,
  scriptCardPath,
  stickerPath,
  vfxPath,
} from '../art/artCatalog';
import { button, el } from './dom';
import type { ScreenDeps, ScreenRender } from './types';

const TYPEWRITER_CPS = 46;
/** 玩家完成选择后，自动替其提交就绪意图的短暂停顿（留出选择反馈）。 */
const AUTO_READY_DELAY_MS = 600;
/** 无选项的推进幕，待打字机播完后自动进入下一幕的停留时长。 */
const AUTO_ADVANCE_DELAY_MS = 1800;

const SPEAKER_COLORS: Record<string, string> = {
  Parent: '#6e5239',
  Child: '#3c5f8a',
  Teacher: '#364a3e',
  None: '#5b544b',
};

const SFX_IDS = new Set<string>(SFX_CATALOG.map((sfx) => sfx.id));

/** 单人剧情模式主舞台：100vh 零滚动、只消费 ProjectedView 的纯情景剧。 */
export const renderStoryStageScreen: ScreenRender = (deps: ScreenDeps) => {
  const initial = deps.getController();
  if (initial === null) {
    deps.router.navigate('menu', true);
    return;
  }
  let controller: LocalMatchController = initial;

  const config = GameConfig.loadDefault();
  const director = new DramaDirector(config);

  let humanRole = controller.getHumanRole();
  let viewRole = humanRole;
  let disposed = false;
  let unsubscribe: () => void = () => undefined;

  let scene: StageScene | null = null;
  let sceneKey = '';
  let lastRound: NodeId | null = null;
  let lastLocation: string | null = null;
  let lastSceneKeyValue = '';
  let usedChoiceKey = '';
  let autoAdvanceTimer = 0;
  let autoAdvanceKey = '';

  let typingText = '';
  let typedChars = 0;
  let typingDone = true;
  let typeAccum = 0;

  let countdownKey = '';
  let countdownEndsAt = 0;
  let countdownFired = false;

  let inEpilogue = false;
  let storyEnded = false;
  let epilogueAccum = 0;
  let epilogueKey = '';
  let epilogueLine: HTMLElement | null = null;
  let epilogueUnlocked = false;

  let chapterTimer = 0;
  let stageTransitionTimer = 0;
  let rafId = 0;
  let lastFrame = performance.now();

  const previousStats = new Map<string, number>();

  // ---------------- DOM 骨架 ----------------

  const screen = el('div', 'story-screen');
  const distortion: DistortionOverlayHandle = mountDistortionOverlay(screen, {
    stage: 0,
    weight: 0,
    lowStimulation: deps.getSettings().lowStimulation,
  });

  const header = el('header', 'story-topbar');
  const topRow = el('div', 'story-top-row');
  const sceneLabel = el('div', 'story-scene-label');
  topRow.append(sceneLabel);

  const phaseWrap = el('div', 'story-phase');
  const phaseIcon = el('div', 'story-phase-icon');
  const phaseText = el('span', 'story-phase-text');
  phaseWrap.append(phaseIcon, phaseText);
  topRow.append(phaseWrap);

  const countdownEl = el('div', 'story-countdown hidden');
  const countdownIcon = el('div', 'story-countdown-icon');
  const countdownText = el('span', 'story-countdown-text');
  countdownEl.append(countdownIcon, countdownText);
  topRow.append(countdownEl);

  const filterWrap = el('div', 'story-filter');
  const filterIcon = el('div', 'story-filter-icon');
  const filterText = el('span', 'story-filter-text');
  filterWrap.append(filterIcon, filterText);
  topRow.append(filterWrap);

  const eventThumb = el('div', 'story-event-thumb');
  const eventThumbImg = document.createElement('img');
  eventThumbImg.alt = '';
  eventThumb.append(eventThumbImg);
  topRow.append(eventThumb);

  const bottomRow = el('div', 'story-bottom-row');
  const roleSwitch = el('div', 'story-role-switch');
  const roleButtons = new Map<Role, HTMLButtonElement>();
  for (const role of [Role.Child, Role.Parent, Role.Teacher]) {
    const roleButton = el('button', 'story-role-button');
    roleButton.type = 'button';
    const icon = el('div', 'story-role-icon');
    const label = el('span', 'story-role-label', `${roleName(role)}视角`);
    roleButton.append(icon, label);
    roleButton.addEventListener('click', () => switchPerspective(role));
    roleSwitch.append(roleButton);
    roleButtons.set(role, roleButton);
  }
  const managedIcon = el('div', 'story-managed-icon');
  applyArt(managedIcon, iconPath('solo_managed'), { fit: 'contain', alt: '另外两席剧情托管' });
  roleSwitch.append(managedIcon);
  bottomRow.append(roleSwitch);

  const statsRow = el('div', 'story-stats');
  bottomRow.append(statsRow);

  const topActions = el('div', 'story-top-actions');
  topActions.append(
    button('以当前视角重演', 'story-mini-button', () => replayAs(viewRole)),
    button('设置', 'story-mini-button', () => openSettings()),
    button('主菜单', 'story-mini-button', () => deps.router.navigate('menu')),
  );
  bottomRow.append(topActions);

  header.append(topRow, bottomRow);
  screen.append(header);

  const stage = el('main', 'story-stage');

  const canvas = createStageCanvas();
  stage.append(canvas.element);

  const vfx = createStageVfxLayer();
  stage.append(vfx.element);

  const chapterOverlay = el('div', 'stage-chapter hidden');
  stage.append(chapterOverlay);

  const actorsLayer = el('div', 'stage-actors');
  const actorHandles: Record<StageSlot, CharacterActorHandle> = {
    Left: createCharacterActor(deps.getSettings().lowStimulation),
    Center: createCharacterActor(deps.getSettings().lowStimulation),
    Right: createCharacterActor(deps.getSettings().lowStimulation),
  };
  for (const slot of ['Left', 'Center', 'Right'] as const) {
    const handle = actorHandles[slot];
    handle.setSlot(slot);
    actorsLayer.append(handle.element);
  }
  stage.append(actorsLayer);

  const propCard = el('div', 'stage-prop hidden');
  const propArt = el('div', 'stage-prop-art');
  const propText = el('div', 'stage-prop-text');
  const propTitle = el('h3', 'stage-prop-title');
  const propBody = el('p', 'stage-prop-body');
  propText.append(propTitle, propBody);
  const propMark = document.createElement('div');
  propMark.className = 'stage-prop-mark';
  const propStamp = el('div', 'stage-prop-stamp hidden');
  propCard.append(propArt, propText, propMark, propStamp);
  stage.append(propCard);

  const choicesLayer = el('div', 'stage-choices hidden');
  stage.append(choicesLayer);

  const dialogue = el('section', 'dialogue-box');
  const dialogueHead = el('div', 'dialogue-head');
  const speakerBadge = el('span', 'speaker-badge');
  const chorusIcon = el('div', 'chorus-icon');
  const chorusBar = el('div', 'chorus-bar');
  const chorusText = el('span', 'chorus-text');
  chorusBar.append(chorusText);
  const stickerImg = el('div', 'dialogue-sticker');
  dialogueHead.append(speakerBadge, chorusIcon, chorusBar, stickerImg);

  const lineEl = el('p', 'dialogue-line');

  const dialogueFoot = el('div', 'dialogue-foot');
  const subtextEl = el('p', 'dialogue-subtext');
  const hintEl = el('span', 'dialogue-hint');
  const readyButton = el('button', 'dialogue-ready');
  readyButton.type = 'button';
  readyButton.addEventListener('click', () => submitReady());
  const readyIcon = el('div', 'dialogue-ready-icon');
  applyArt(readyIcon, iconPath('status_ready'), { fit: 'contain' });
  const readyLabel = el('span', 'dialogue-ready-label');
  readyButton.append(readyIcon, readyLabel);
  const footRight = el('div', 'dialogue-foot-right');
  footRight.append(hintEl, readyButton);
  dialogueFoot.append(subtextEl, footRight);

  dialogue.append(dialogueHead, lineEl, dialogueFoot);
  dialogue.addEventListener('click', (event) => {
    const target = event.target;
    if (target instanceof HTMLElement && target.closest('button') !== null) {
      return;
    }
    if (!typingDone) {
      completeTyping();
      return;
    }
    if (!readyButton.disabled) {
      submitReady();
    }
  });
  stage.append(dialogue);

  const stageTransition = el('div', 'stage-transition hidden');
  stage.append(stageTransition);

  screen.append(stage);

  const endingOverlay = el('div', 'ending-overlay hidden');
  screen.append(endingOverlay);

  deps.root.replaceChildren(screen);

  // ---------------- 渲染 ----------------

  const render = (snapshot: MatchSnapshot, immediate = false): void => {
    if (disposed) {
      return;
    }
    const view = controller.projectForRole(viewRole);
    const epilogue = view.round === NodeId.R13;
    const nextScene = epilogue ? null : director.directionFor(viewRole, view);
    storyEnded = snapshot.status === 'ended';

    renderChrome(view, snapshot, nextScene?.sceneTitle ?? '');
    vfx.setStage(visualStageOf(view));
    distortion.update(visualStageOf(view), view.selfState.distortionWeight, deps.getSettings().lowStimulation);
    audioDirector.updateView(view);
    refreshChorus(view);

    if (nextScene === null) {
      inEpilogue = true;
      cancelAutoAdvance();
      renderEpilogue(view);
      return;
    }

    inEpilogue = false;
    epilogueAccum = 0;
    epilogueKey = '';
    epilogueLine = null;
    hideEpilogue();

    const key = `${viewRole}|${view.round}|${view.phase}|${nextScene.sceneTitle}|${nextScene.line}`;
    if (key === sceneKey) {
      if (immediate && !typingDone) {
        completeTyping();
      }
      refreshInteraction();
      return;
    }

    scene = nextScene;
    sceneKey = key;
    usedChoiceKey = '';
    cancelAutoAdvance();
    renderScene(nextScene, view, immediate);
  };

  const renderChrome = (view: ProjectedView, snapshot: MatchSnapshot, sceneTitle: string): void => {
    sceneLabel.textContent = `${NodeId[view.round]} · ${TIMELINE.standardName(view.round)}　｜　${sceneTitle}`;

    if (view.round === NodeId.R13) {
      phaseText.textContent = `终章 · ${epilogueStageName(view.phase)}`;
      applyArt(phaseIcon, iconPath('phase_echo'), { fit: 'contain' });
    } else {
      phaseText.textContent = `阶段 ${phaseOrdinal(view.phase)}/6 · ${phaseLabel(view.phase)}`;
      applyArt(phaseIcon, iconPath(phaseIconName(view.phase)), { fit: 'contain' });
    }

    const stageLevel = visualStageOf(view);
    const biasName = view.biasLevel === 2 ? '中度失真' : view.biasLevel === 3 ? '重度失真' : '轻度滤镜';
    filterText.textContent = `认知滤镜 ${biasName} · 视觉异化 Lv.${stageLevel}`;
    applyArt(filterIcon, iconPath(`status_filter_l${Math.min(3, Math.max(0, stageLevel))}`), { fit: 'contain' });

    refreshCountdown(view);

    const eventId = view.round === NodeId.R13 ? null : NodeId[view.round];
    const eventUrl = eventId === null ? null : artUrl(eventPath(eventId));
    eventThumb.classList.toggle('hidden', eventUrl === null);
    if (eventUrl !== null) {
      eventThumbImg.src = eventUrl;
    }

    for (const [role, roleButton] of roleButtons) {
      const active = role === viewRole;
      roleButton.classList.toggle('is-active', active);
      const icon = roleButton.querySelector<HTMLElement>('.story-role-icon');
      if (icon !== null) {
        const portrait = active
          ? portraitPathForActor(actorKeyOfRole(role), view.round)
          : roleIconPath(role);
        applyArt(icon, portrait, { fit: 'contain' });
      }
    }

    refreshStats(view);
    if (snapshot.clockPaused) {
      audioDirector.setClock(null);
    } else {
      audioDirector.setClock(view.phaseEndsInSeconds);
    }
  };

  const refreshStats = (view: ProjectedView): void => {
    statsRow.replaceChildren();
    for (const item of visibleStats(view)) {
      const pill = el('div', 'story-stat-pill');
      const icon = el('div', 'story-stat-icon');
      applyArt(icon, iconPath(statIconName(item.code)), { fit: 'contain' });
      const text = el('span', 'story-stat-text', `${item.label} ${item.value}`);
      pill.append(icon, text);

      const previous = previousStats.get(item.code);
      if (previous !== undefined && previous !== item.raw) {
        const delta = item.raw - previous;
        const badge = el('span', `story-stat-delta${delta > 0 ? ' up' : ' down'}`, `${delta > 0 ? '+' : ''}${delta}`);
        pill.append(badge);
      }
      statsRow.append(pill);
    }
    previousStats.clear();
    for (const item of visibleStats(view)) {
      previousStats.set(item.code, item.raw);
    }
  };

  const renderScene = (nextScene: StageScene, view: ProjectedView, immediate: boolean): void => {
    const sceneChanged = lastLocation !== nextScene.location || lastSceneKeyValue !== nextScene.sceneKey;
    if (sceneChanged) {
      canvas.setScene(nextScene.sceneKey, immediate);
      if (!immediate && !deps.getSettings().lowStimulation) {
        playStageTransition(transitionKindFor(nextScene.sceneKey));
      }
      lastLocation = nextScene.location;
      lastSceneKeyValue = nextScene.sceneKey;
    }

    if (lastRound !== view.round) {
      lastRound = view.round;
      showChapterTitle(view.round);
    }

    speakerBadge.textContent = actorDisplayName(nextScene.speaker);
    speakerBadge.style.background = SPEAKER_COLORS[nextScene.speaker] ?? SPEAKER_COLORS.None ?? '#5b544b';
    subtextEl.textContent = nextScene.subtext;

    refreshActors(nextScene, view, immediate);
    refreshProp(nextScene, view);
    buildChoices(nextScene);

    typingText = nextScene.line;
    typedChars = immediate ? typingText.length : 0;
    typeAccum = 0;
    typingDone = immediate;
    lineEl.textContent = typingText.slice(0, typedChars);

    if (immediate) {
      revealChoices();
    }
    refreshInteraction();
    if (immediate) {
      completeTyping();
    }
  };

  const refreshChorus = (view: ProjectedView): void => {
    const lines = controller.getChorusLines();
    chorusText.textContent = lines.length === 0
      ? '拖动立绘可调整站位 · 双击立绘可切换神态'
      : lines.join('　｜　');
    applyArt(chorusIcon, vfxPath(lines.length === 0 ? 'message_typing' : 'message_unread'), { fit: 'contain' });
    const sticker = stickerPath(stickerFor(view.round));
    if (artUrl(sticker) !== null) {
      applyArt(stickerImg, sticker, { fit: 'contain' });
      stickerImg.classList.remove('hidden');
    } else {
      stickerImg.classList.add('hidden');
    }
  };

  const refreshActors = (nextScene: StageScene, view: ProjectedView, immediate: boolean): void => {
    const echo = view.round === NodeId.R13;
    for (const handle of Object.values(actorHandles)) {
      handle.configure('None', 'calm', false, view.round, echo);
    }
    const hasChoices = nextScene.choices.length > 0;
    const firstActor = nextScene.actors[0];
    const soloCenter = hasChoices && nextScene.actors.length === 1 && firstActor?.slot === 'Center';
    for (const placement of nextScene.actors) {
      const slot: StageSlot = soloCenter ? 'Left' : placement.slot;
      const handle = actorHandles[slot];
      handle.setSlot(slot);
      handle.configure(placement.actor, placement.mood, placement.isSpeaking === true, view.round, echo);
    }
    actorsLayer.classList.toggle('no-choices', !hasChoices);
    if (immediate) {
      actorsLayer.classList.add('is-immediate');
      window.setTimeout(() => actorsLayer.classList.remove('is-immediate'), 40);
    }
  };

  const refreshProp = (nextScene: StageScene, view: ProjectedView): void => {
    if (nextScene.prop === null) {
      propCard.classList.add('hidden');
      return;
    }
    propCard.classList.remove('hidden');
    propTitle.textContent = nextScene.prop.title;
    propBody.textContent = nextScene.prop.body;
    const propArtPath = nextScene.propArtId === null ? null : propPath(nextScene.propArtId);
    const fallbackPath = nextScene.eventArtId === null ? null : eventPath(nextScene.eventArtId);
    const resolvedPath = propArtPath !== null && artUrl(propArtPath) !== null ? propArtPath : fallbackPath;
    if (resolvedPath === null || artUrl(resolvedPath) === null) {
      propArt.classList.add('hidden');
    } else {
      propArt.classList.remove('hidden');
      applyArt(propArt, resolvedPath, { fit: 'contain' });
    }
    const markIndex = ((view.round + view.phase.length) % 8) + 1;
    applyArt(propMark, vfxPath(`paper_mark_${String(markIndex).padStart(2, '0')}`), { fit: 'contain' });
  };

  const choiceButtons: HTMLButtonElement[] = [];

  const buildChoices = (nextScene: StageScene): void => {
    choicesLayer.replaceChildren();
    choiceButtons.length = 0;
    choicesLayer.classList.add('hidden');
    for (let index = 0; index < nextScene.choices.length; index += 1) {
      const choice = nextScene.choices[index];
      if (choice === undefined) {
        continue;
      }
      const choiceButton = el('button', 'stage-choice');
      choiceButton.type = 'button';
      const indexBadge = el('span', 'choice-index', `[${index + 1}]`);
      const thumb = el('div', 'choice-thumb');
      const thumbPath = choiceArtPath(choice);
      if (thumbPath !== null && artUrl(thumbPath) !== null) {
        applyArt(thumb, thumbPath, { fit: 'cover' });
      }
      const textWrap = el('div', 'choice-text');
      textWrap.append(el('span', 'choice-label', choice.label), el('span', 'choice-hint', choice.hint));
      choiceButton.append(indexBadge, thumb, textWrap);
      choiceButton.addEventListener('click', () => submitChoice(choice));
      choicesLayer.append(choiceButton);
      choiceButtons.push(choiceButton);
    }
  };

  const refreshInteraction = (): void => {
    const canAct = viewRole === humanRole;
    const humanView = controller.projectForRole(humanRole);
    const humanReady = humanView.isReady;
    const current = scene;
    if (current === null) {
      return;
    }

    readyLabel.textContent = current.readyText;
    readyButton.disabled = !canAct || humanReady;
    readyButton.classList.toggle('is-disabled', readyButton.disabled);

    const choiceUsed = usedChoiceKey === sceneKey;
    const blocked = !canAct || humanReady || choiceUsed;
    for (const choiceButton of choiceButtons) {
      choiceButton.disabled = blocked;
      choiceButton.classList.toggle('is-disabled', blocked);
    }

    if (current.prop !== null) {
      propStamp.classList.toggle('hidden', !(humanReady || choiceUsed));
      applyArt(propStamp, vfxPath(humanReady ? 'stamp_read' : 'stamp_locked'), { fit: 'contain' });
    } else {
      propStamp.classList.add('hidden');
    }

    hintEl.textContent = !canAct
      ? `正在观看${roleName(viewRole)}视角；切回${roleName(humanRole)}才能操作。`
      : humanReady
        ? '本阶段你已就绪；另外两席由剧情托管推进。'
        : choiceUsed
          ? '选择已提交，正在自动进入下一幕。'
          : '';

    maybeScheduleAutoAdvance();
  };

  /** 取消待执行的自动跳幕，避免场景或视角变化后误触发。 */
  const cancelAutoAdvance = (): void => {
    window.clearTimeout(autoAdvanceTimer);
    autoAdvanceTimer = 0;
    autoAdvanceKey = '';
  };

  /** 当前场景的自动跳幕令牌：场景或选择状态一变，旧计时器即失效。 */
  const autoAdvanceToken = (): string =>
    scene === null || sceneKey === ''
      ? ''
      : `${sceneKey}|${usedChoiceKey === sceneKey ? 1 : 0}`;

  /**
   * 玩家完成本幕选择（或进入无选项的推进幕）后，自动替玩家提交就绪意图。
   * 有选项的幕必须等玩家真正选中后才开始计时，避免跳过选择。
   */
  const maybeScheduleAutoAdvance = (): void => {
    if (disposed || inEpilogue || storyEnded || scene === null || !typingDone) {
      return;
    }
    if (viewRole !== humanRole) {
      return;
    }
    if (controller.projectForRole(humanRole).isReady) {
      return;
    }
    const hasChoices = scene.choices.length > 0;
    if (hasChoices && usedChoiceKey !== sceneKey) {
      return;
    }
    const token = autoAdvanceToken();
    if (token === '' || token === autoAdvanceKey) {
      return;
    }
    autoAdvanceKey = token;
    window.clearTimeout(autoAdvanceTimer);
    autoAdvanceTimer = window.setTimeout(() => {
      autoAdvanceTimer = 0;
      runAutoAdvance(token);
    }, hasChoices ? AUTO_READY_DELAY_MS : AUTO_ADVANCE_DELAY_MS);
  };

  const runAutoAdvance = (token: string): void => {
    if (disposed || inEpilogue || storyEnded || scene === null || !typingDone) {
      return;
    }
    if (viewRole !== humanRole || autoAdvanceToken() !== token) {
      return;
    }
    if (controller.projectForRole(humanRole).isReady) {
      return;
    }
    if (scene.choices.length > 0 && usedChoiceKey !== sceneKey) {
      return;
    }
    const result = controller.submit(scene.readyIntent);
    if (!result.isAccepted) {
      hintEl.textContent = result.reason ?? '该操作被权威端拒绝。';
      return;
    }
    audioDirector.play('sfx_stamp_seal');
  };

  const revealChoices = (): void => {
    const hasChoices = (scene?.choices.length ?? 0) > 0;
    choicesLayer.classList.toggle('hidden', !hasChoices);
  };

  const completeTyping = (): void => {
    if (scene === null) {
      return;
    }
    typingDone = true;
    typedChars = typingText.length;
    typeAccum = typingText.length;
    lineEl.textContent = typingText;
    revealChoices();
    refreshInteraction();
  };

  // ---------------- 倒计时 / 章节卡 / 转场 ----------------

  const refreshCountdown = (view: ProjectedView): void => {
    const duration = tryGetCountdownDuration(view);
    if (duration === null) {
      countdownKey = '';
      countdownEl.classList.add('hidden');
      return;
    }
    countdownEl.classList.remove('hidden');
    applyArt(countdownIcon, iconPath('status_countdown'), { fit: 'contain' });
    // 终章由权威时钟真实推进，直接展示权威剩余时间，避免与浮层文案不一致。
    if (view.round === NodeId.R13) {
      countdownKey = '';
      countdownFired = false;
      const remaining = view.phaseEndsInSeconds ?? 0;
      countdownText.textContent = formatSeconds(remaining);
      countdownEl.classList.toggle('is-urgent', remaining <= 10);
      return;
    }
    const key = `${view.round}|${view.phase}`;
    if (key !== countdownKey) {
      countdownKey = key;
      countdownEndsAt = performance.now() + duration * 1000;
      countdownFired = false;
    }
  };

  const tickCountdown = (now: number): void => {
    if (countdownKey === '') {
      return;
    }
    const remaining = Math.max(0, (countdownEndsAt - now) / 1000);
    countdownText.textContent = formatSeconds(remaining);
    countdownEl.classList.toggle('is-urgent', remaining <= 10);
    if (remaining <= 0 && !countdownFired) {
      countdownFired = true;
      hintEl.textContent = '限时已到：请立即做出这一轮选择。';
      audioDirector.play('sfx_clock_tick_urgent');
    }
  };

  const showChapterTitle = (round: NodeId): void => {
    const titlePath = round >= NodeId.R1 && round <= NodeId.R12
      ? `ui/chapter_titles/ui_chapter_${NodeId[round]}.png`
      : null;
    if (titlePath === null || artUrl(titlePath) === null) {
      return;
    }
    applyArt(chapterOverlay, titlePath, { fit: 'cover' });
    chapterOverlay.classList.remove('hidden');
    chapterOverlay.classList.add('is-visible');
    window.clearTimeout(chapterTimer);
    chapterTimer = window.setTimeout(() => {
      chapterOverlay.classList.remove('is-visible');
      window.setTimeout(() => chapterOverlay.classList.add('hidden'), 500);
    }, 1100);
  };

  const playStageTransition = (kind: 'page_turn' | 'lights_out' | 'corridor' | 'time_passage'): void => {
    let frame = 0;
    window.clearInterval(stageTransitionTimer);
    stageTransition.classList.remove('hidden');
    const frameMs = 30;
    stageTransitionTimer = window.setInterval(() => {
      applyArt(stageTransition, transitionFrame(kind, frame), { fit: 'fill' });
      frame += 1;
      if (frame >= 12) {
        window.clearInterval(stageTransitionTimer);
        stageTransition.classList.add('hidden');
      }
    }, frameMs);
  };

  // ---------------- 交互 ----------------

  const submitChoice = (choice: StageChoice): void => {
    if (disposed || viewRole !== humanRole) {
      return;
    }
    if (usedChoiceKey === sceneKey) {
      return;
    }
    const humanView = controller.projectForRole(humanRole);
    if (humanView.isReady) {
      return;
    }
    usedChoiceKey = sceneKey;
    const result = controller.submit(choice.intent);
    if (!result.isAccepted) {
      usedChoiceKey = '';
      hintEl.textContent = result.reason ?? '该选择被权威端拒绝。';
      refreshInteraction();
      return;
    }
    playSfx(choice.sfxId);
    hintEl.textContent = '已提交，等待该阶段结算。';
    refreshInteraction();
  };

  const submitReady = (): void => {
    if (disposed || viewRole !== humanRole || scene === null || readyButton.disabled) {
      return;
    }
    const result = controller.submit(scene.readyIntent);
    if (!result.isAccepted) {
      hintEl.textContent = result.reason ?? '该操作被权威端拒绝。';
      return;
    }
    audioDirector.play('sfx_stamp_seal');
  };

  const switchPerspective = (role: Role): void => {
    if (viewRole === role) {
      return;
    }
    cancelAutoAdvance();
    viewRole = role;
    sceneKey = '';
    usedChoiceKey = '';
    previousStats.clear();
    render(controller.getSnapshotForRole(viewRole), false);
  };

  const replayAs = (role: Role): void => {
    cancelAutoAdvance();
    unsubscribe();
    const next = LocalMatchController.createStory(role, Date.now() % 1_000_000);
    deps.setController(next);
    controller = next;
    humanRole = next.getHumanRole();
    viewRole = role;
    scene = null;
    sceneKey = '';
    lastRound = null;
    lastLocation = null;
    lastSceneKeyValue = '';
    usedChoiceKey = '';
    previousStats.clear();
    countdownKey = '';
    inEpilogue = false;
    storyEnded = false;
    epilogueAccum = 0;
    epilogueKey = '';
    epilogueLine = null;
    epilogueUnlocked = false;
    hideEpilogue();
    next.syncStoryCompanions();
    unsubscribe = next.subscribe((snapshot) => onSnapshot(snapshot));
  };

  const openSettings = (): void => {
    const settings = deps.getSettings();
    const body = el('div', 'story-settings');
    body.append(
      toggleRow('低刺激模式（关闭抖动、频闪与耳鸣）', settings.lowStimulation, (checked) => {
        deps.patchSettings({ lowStimulation: checked });
      }),
      toggleRow('低焦虑色彩缓和', settings.lowAnxietyColor, (checked) => {
        deps.patchSettings({ lowAnxietyColor: checked });
      }),
    );
    const handle = openModal({
      title: '局内设置',
      body,
      actions: [
        { label: '返回主菜单', kind: 'ghost', onClick: () => deps.router.navigate('menu') },
        { label: '继续观看', kind: 'primary' },
      ],
    });
    const onEscape = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') {
        return;
      }
      document.removeEventListener('keydown', onEscape);
      handle.close();
    };
    document.addEventListener('keydown', onEscape);
  };

  // ---------------- R13 终章 ----------------

  const epilogueStatusText = (view: ProjectedView, unlocked: boolean): string =>
    unlocked
      ? '结算完成，真相时间轴已解锁：同一回合里，三个人各自承受的不是同一件事。'
      : `${epilogueStageName(view.phase)} · 剩余 ${formatSeconds(view.phaseEndsInSeconds)}。终章按规则结算，也可以快进。`;

  const renderEpilogue = (view: ProjectedView): void => {
    const verdict = view.epilogueSettlement;
    const unlocked = controller.isTruthTimelineUnlocked();
    epilogueUnlocked = unlocked;
    const key = `${viewRole}|${view.phase}|${unlocked ? 1 : 0}|${verdict === null ? 'none' : verdict.endingId}`;
    if (key === epilogueKey && epilogueLine !== null) {
      epilogueLine.textContent = epilogueStatusText(view, unlocked);
      return;
    }
    epilogueKey = key;

    scene = null;
    sceneKey = '';
    choicesLayer.classList.add('hidden');
    propCard.classList.add('hidden');
    actorsLayer.classList.add('hidden');
    dialogue.classList.add('hidden');
    canvas.setScene('admissions_desk_day', false);

    endingOverlay.classList.remove('hidden');
    const dim = el('div', 'ending-dim');
    const backdrop = el('div', 'ending-backdrop');
    const backdropUrl = verdict === null ? artUrl(scenePathForKey('admissions_desk_day')) : artUrl(endingPath(verdict.endingId));
    if (backdropUrl !== null) {
      backdrop.style.backgroundImage = `url("${backdropUrl}")`;
    }

    const card = el('div', 'ending-card');
    const titleRow = el('div', 'ending-title-row');
    titleRow.append(el('h2', 'ending-title', `终章 · ${epilogueStageName(view.phase)}`));
    if (verdict !== null) {
      const rank = el('div', 'ending-rank');
      const rankPath = rankBadgePath(spectrumName(verdict.endingSpectrum));
      if (artUrl(rankPath) !== null) {
        applyArt(rank, rankPath, { fit: 'contain' });
        titleRow.append(rank);
      }
      const stamp = el('div', 'ending-stamp');
      const stampPath = vfxPath('stamp_ending');
      if (artUrl(stampPath) !== null) {
        applyArt(stamp, stampPath, { fit: 'contain' });
        titleRow.append(stamp);
      }
    }
    card.append(titleRow);

    const lineNode = el('p', 'ending-line', epilogueStatusText(view, unlocked));
    epilogueLine = lineNode;
    card.append(lineNode);

    if (verdict !== null) {
      const echoRow = el('div', 'ending-echo-row');
      for (const role of [Role.Child, Role.Parent, Role.Teacher]) {
        const index = echoIndexFor(role, verdict.endingId, verdict.verdicts.winChild, verdict.verdicts.winTeacher);
        const cell = el('div', 'ending-echo-cell');
        const image = document.createElement('img');
        image.alt = '';
        const url = artUrl(echoPath(role, index));
        if (url !== null) {
          image.src = url;
        }
        cell.append(image, el('span', 'ending-echo-label', `${roleName(role)} · 十年后回响`));
        echoRow.append(cell);
      }
      card.append(echoRow);
    }

    const actions = el('div', 'ending-actions');
    if (!unlocked) {
      if (view.phase.includes('Volunteer')) {
        for (const option of volunteerChoices(humanRole)) {
          const optionButton = button(option.label, 'ending-action-button', () => {
            if (viewRole !== humanRole) {
              hintEl.textContent = `正在观看${roleName(viewRole)}视角；切回${roleName(humanRole)}才能操作。`;
              return;
            }
            const result = controller.submit(option.intent);
            if (!result.isAccepted) {
              hintEl.textContent = result.reason ?? '该操作被权威端拒绝。';
            }
          });
          optionButton.disabled = viewRole !== humanRole;
          actions.append(optionButton);
        }
      }
      actions.append(
        button('快进结算', 'ending-action-button', () => controller.fastForwardEpilogue()),
      );
    } else {
      actions.append(
        button('查看真相复盘', 'ending-action-button is-primary', () => deps.router.navigate('review')),
      );
    }
    for (const role of [Role.Child, Role.Parent, Role.Teacher]) {
      actions.append(button(`以${roleName(role)}视角重演`, 'ending-action-button', () => replayAs(role)));
    }
    actions.append(button('返回主菜单', 'ending-action-button', () => deps.router.navigate('menu')));
    card.append(actions);

    endingOverlay.replaceChildren(dim, backdrop, card);
  };

  const hideEpilogue = (): void => {
    if (!endingOverlay.classList.contains('hidden')) {
      endingOverlay.classList.add('hidden');
      endingOverlay.replaceChildren();
      actorsLayer.classList.remove('hidden');
      dialogue.classList.remove('hidden');
    }
    epilogueLine = null;
  };

  /**
   * 终章时钟由权威端真实推进，但进程内的剩余秒数变化不会触发修订号变化，
   * 因此这里按节拍直接把权威剩余时间写回浮层文案，并在真相解锁瞬间重建按钮区。
   */
  const refreshEpilogueClock = (): void => {
    if (!inEpilogue || epilogueLine === null) {
      return;
    }
    const view = controller.projectForRole(viewRole);
    if (view.round !== NodeId.R13) {
      return;
    }
    const unlocked = controller.isTruthTimelineUnlocked();
    if (unlocked !== epilogueUnlocked) {
      epilogueKey = '';
      render(controller.getSnapshotForRole(viewRole), true);
      return;
    }
    epilogueLine.textContent = epilogueStatusText(view, unlocked);
    if (!countdownEl.classList.contains('hidden')) {
      const remaining = view.phaseEndsInSeconds ?? 0;
      countdownText.textContent = formatSeconds(remaining);
      countdownEl.classList.toggle('is-urgent', remaining <= 10);
    }
  };

  // ---------------- 生命周期 ----------------

  const onSnapshot = (snapshot: MatchSnapshot): void => {
    if (disposed) {
      return;
    }
    controller.syncStoryCompanions();
    render(controller.getSnapshotForRole(viewRole), false);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (disposed) {
      return;
    }
    if (document.querySelector('.modal-overlay') !== null) {
      return;
    }
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
    ) {
      return;
    }
    const onButton = target instanceof HTMLElement && target.closest('button') !== null;

    if (event.key === ' ' || event.key === 'Enter') {
      if (onButton) {
        return;
      }
      event.preventDefault();
      if (!typingDone) {
        completeTyping();
        return;
      }
      if (!readyButton.disabled) {
        submitReady();
      }
      return;
    }

    if (!typingDone || scene === null || scene.choices.length === 0) {
      return;
    }
    const index = event.key === '1' ? 0 : event.key === '2' ? 1 : event.key === '3' ? 2 : -1;
    if (index < 0) {
      return;
    }
    const choice = scene.choices[index];
    if (choice !== undefined) {
      event.preventDefault();
      submitChoice(choice);
    }
  };

  const onTypewriterFrame = (now: number): void => {
    if (disposed) {
      return;
    }
    const delta = Math.min(0.2, (now - lastFrame) / 1000);
    lastFrame = now;
    if (!typingDone) {
      typeAccum += delta * TYPEWRITER_CPS;
      const next = Math.min(typingText.length, Math.floor(typeAccum));
      if (next !== typedChars) {
        typedChars = next;
        lineEl.textContent = typingText.slice(0, typedChars);
      }
      if (typedChars >= typingText.length) {
        completeTyping();
      }
    }
    tickCountdown(now);
    if (inEpilogue && !storyEnded) {
      epilogueAccum += delta * 1000;
      if (epilogueAccum >= 500) {
        const chunk = epilogueAccum;
        epilogueAccum = 0;
        controller.advanceEpilogue(chunk);
        refreshEpilogueClock();
      }
    }
    rafId = requestAnimationFrame(onTypewriterFrame);
  };

  const activateAudio = (): void => {
    audioDirector.unlock();
    audioDirector.startScene();
    audioDirector.updateView(controller.projectForRole(viewRole));
  };

  controller.syncStoryCompanions();
  unsubscribe = controller.subscribe(onSnapshot);
  audioDirector.startScene();
  audioDirector.updateView(controller.projectForRole(viewRole));
  document.addEventListener('pointerdown', activateAudio);
  document.addEventListener('keydown', activateAudio);
  document.addEventListener('keydown', onKeyDown);
  lastFrame = performance.now();
  rafId = requestAnimationFrame(onTypewriterFrame);

  return () => {
    disposed = true;
    unsubscribe();
    cancelAnimationFrame(rafId);
    window.clearTimeout(chapterTimer);
    window.clearTimeout(autoAdvanceTimer);
    window.clearInterval(stageTransitionTimer);
    document.removeEventListener('pointerdown', activateAudio);
    document.removeEventListener('keydown', activateAudio);
    document.removeEventListener('keydown', onKeyDown);
    for (const handle of Object.values(actorHandles)) {
      handle.destroy();
    }
    canvas.destroy();
    vfx.destroy();
    distortion.destroy();
    audioDirector.stopScene();
  };
};

// ---------------- 纯函数 ----------------

function visualStageOf(view: ProjectedView): number {
  return view.selfState.visualStage;
}

function actorKeyOfRole(role: Role): 'child' | 'parent' | 'teacher' {
  return role === Role.Child ? 'child' : role === Role.Parent ? 'parent' : 'teacher';
}

interface StatItem {
  code: string;
  label: string;
  value: string;
  raw: number;
}

function visibleStats(view: ProjectedView): StatItem[] {
  if (view.role === 'Child') {
    return [
      { code: 'SAN', label: '心理防线', value: String(view.selfState.SAN), raw: view.selfState.SAN },
      { code: 'SELF', label: '自我认同', value: String(view.selfState.SELF), raw: view.selfState.SELF },
      { code: 'STA', label: '精力值', value: String(view.selfState.STA), raw: view.selfState.STA },
      { code: 'TRUST_P', label: '亲子信任', value: String(view.selfState.TRUST_P), raw: view.selfState.TRUST_P },
      { code: 'TRUST_T', label: '师生信任', value: String(view.selfState.TRUST_T), raw: view.selfState.TRUST_T },
    ];
  }
  if (view.role === 'Parent') {
    return [
      { code: 'FUND', label: '家庭资金', value: `${view.selfState.FUND_K}K`, raw: view.selfState.FUND_K },
      { code: 'ANX_P', label: '攀比焦虑', value: String(view.selfState.ANX_P), raw: view.selfState.ANX_P },
      { code: 'EMP_P', label: '愧疚共情', value: String(view.selfState.EMP_P), raw: view.selfState.EMP_P },
      { code: 'EXT_P', label: '外部压力', value: String(view.selfState.EXT_P), raw: view.selfState.EXT_P },
    ];
  }
  return [
    { code: 'KPI_T', label: '教学绩效', value: String(view.selfState.KPI_T), raw: view.selfState.KPI_T },
    { code: 'BURNOUT_T', label: '职业倦怠', value: String(view.selfState.BURNOUT_T), raw: view.selfState.BURNOUT_T },
    { code: 'IDEAL_T', label: '教育初心', value: String(view.selfState.IDEAL_T), raw: view.selfState.IDEAL_T },
    { code: 'ATTN_T', label: '关注配额', value: String(view.selfState.ATTN_T), raw: view.selfState.ATTN_T },
  ];
}

function choiceArtPath(choice: StageChoice): string | null {
  if (choice.artId === null || choice.artId === undefined) {
    return null;
  }
  if (choice.artKind === 'ActionCard') {
    return actionCardPath(choice.artId);
  }
  if (choice.artKind === 'ScriptCard') {
    return scriptCardPath(choice.artId);
  }
  return choice.artKind === 'Event' ? eventPath(choice.artId) : null;
}

function statIconName(code: string): string {
  const known = new Set([
    'SAN',
    'SELF',
    'STA',
    'TRUST_P',
    'TRUST_T',
    'FUND',
    'ANX_P',
    'EMP_P',
    'EXT_P',
    'KPI_T',
    'BURNOUT_T',
    'IDEAL_T',
    'ATTN_T',
  ]);
  return known.has(code) ? `stat_${code.toLowerCase()}` : 'status_locked';
}

function phaseIconName(phase: string): string {
  switch (phase) {
    case 'Communication':
      return 'phase_talk';
    case 'SecretAction':
      return 'phase_commit';
    case 'RevealAndResolution':
      return 'phase_reveal';
    case 'ExamAndRanking':
      return 'phase_exam';
    case 'Aftermath':
      return 'phase_echo';
    default:
      return 'phase_notice';
  }
}

function transitionKindFor(sceneKey: string): 'page_turn' | 'lights_out' | 'corridor' | 'time_passage' {
  if (sceneKey.includes('night')) {
    return 'lights_out';
  }
  if (sceneKey.includes('corridor')) {
    return 'corridor';
  }
  return sceneKey.includes('rally') || sceneKey.includes('banquet') ? 'time_passage' : 'page_turn';
}

function transitionFrame(
  kind: 'page_turn' | 'lights_out' | 'corridor' | 'time_passage',
  frame: number,
): string {
  const clamped = Math.max(0, Math.min(11, Math.round(frame)));
  return `vfx/transitions/${kind}/vfx_${kind}_${String(clamped).padStart(2, '0')}.png`;
}

function epilogueStageName(phase: string): string {
  switch (phase) {
    case 'ScoreReveal':
      return '成绩放榜';
    case 'VolunteerLockIn':
      return '志愿填报锁死博弈';
    case 'Settlement':
    case 'Epilogue_Settlement':
      return '双层结局判定';
    case 'TruthReview':
    case 'R13_Epilogue_Review':
      return '真相揭晓复盘';
    case 'Echo':
      return '十年后回响';
    default:
      return phase;
  }
}

function spectrumName(spectrum: number): string {
  return spectrum === 0 ? 'S' : spectrum === 1 ? 'A' : spectrum === 2 ? 'B' : 'C';
}

function volunteerChoices(role: Role): { label: string; intent: Parameters<LocalMatchController['submit']>[0] }[] {
  if (role === Role.Child) {
    return [
      { label: '填自己真正想去的', intent: { intent: 'submitVolunteerOption', optionSelf: true } },
      { label: '按家长的意思来', intent: { intent: 'submitVolunteerOption', optionSelf: false } },
    ];
  }
  if (role === Role.Parent) {
    return [{ label: '强改锁死志愿', intent: { intent: 'forceLockVolunteer' } }];
  }
  return [
    { label: '背书尊重学生志向', intent: { intent: 'endorseVolunteer', respectStudent: true } },
    { label: '不背书', intent: { intent: 'endorseVolunteer', respectStudent: false } },
  ];
}

function playSfx(id: string): void {
  if (SFX_IDS.has(id)) {
    audioDirector.play(id as SfxId);
  }
}

function toggleRow(label: string, checked: boolean, onChange: (checked: boolean) => void): HTMLElement {
  const row = el('label', 'toggle-row');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = checked;
  input.addEventListener('change', () => onChange(input.checked));
  row.append(input, el('span', '', label));
  return row;
}

function stickerFor(round: NodeId): string {
  switch (round) {
    case NodeId.R1:
      return 'listen';
    case NodeId.R2:
      return 'tense';
    case NodeId.R3:
      return 'thinking';
    case NodeId.R4:
      return 'sad';
    case NodeId.R5:
      return 'tired';
    case NodeId.R6:
      return 'wait';
    case NodeId.R7:
      return 'surprised';
    case NodeId.R8:
      return 'thanks';
    case NodeId.R9:
      return 'breathe';
    case NodeId.R10:
      return 'okay';
    case NodeId.R11:
      return 'apology';
    default:
      return 'warm';
  }
}
