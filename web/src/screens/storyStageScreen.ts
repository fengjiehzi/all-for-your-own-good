import { GameConfig } from '../core/config/gameConfig';
import type { SketchResult } from '../core/actions/types';
import { CHALLENGE_META } from '../explore/challengeCatalog';
import { NodeId, Role, RULES, TIMELINE, kpiRedline } from '../core/contracts';
import { storyActions, storyBudget } from '../drama/choices';
import { actionPoints, actionSheet, actionsHere, nightChoices } from '../explore/storyPlanner';
import type { ProjectedView } from '../core/projection/projectedViews';
import { LocalMatchController, type MatchSnapshot } from '../app/localMatchController';
import { DramaDirector } from '../drama/dramaDirector';
import {
  actorDisplayName,
  roleName,
} from '../drama/dramaModels';
import type { ActorMood, StageChoice, StageScene, StageSlot } from '../drama/dramaModels';
import { createStageCanvas } from '../drama/stageCanvas';
import { createStageVfxLayer } from '../drama/stageVfxLayer';
import { createCharacterActor, type CharacterActorHandle } from '../drama/characterActor';
import { audioDirector } from '../audio/audioDirector';
import { SFX_CATALOG, type SfxId } from '../audio/sfxCatalog';
import { mountDistortionOverlay, type DistortionOverlayHandle } from '../visual/distortionOverlay';
import { recollection } from '../drama/chapters';
import { confirmDialog, openModal } from '../ui/modal';
import {
  actionCardPath,
  applyArt,
  artUrl,
  characterPath,
  echoIndexFor,
  echoPath,
  endingPath,
  eventPath,
  iconPath,
  portraitPathForActor,
  propPath,
  rankBadgePath,
  scenePathForKey,
  stickerPath,
  vfxPath,
} from '../art/artCatalog';
import {
  createHotspotsLayer,
  getSceneMeta,
  type SceneChallengeId,
  type SceneHotspot,
} from '../explore/sceneHotspots';
import { openStreetMap } from '../explore/streetMap';
import type { RoomNote } from '../explore/roomNote';
import { openCityMap, type CityMapOptions, type WalkPoint } from '../explore/cityMap';
import { CITY_BUILDINGS, evaluateAllBuildings } from '../explore/unlockRules';
import {
  formatChallengeDeltas,
  openInventoryModal,
  openPhoneOverlay,
  openStatusModal,
  type PhoneTab,
} from '../explore/phoneDrawer';
import { launchSceneChallenge } from '../explore/sceneChallenges';
import { button, el } from './dom';
import type { ScreenDeps, ScreenRender } from './types';

const TYPEWRITER_CPS = 46;
/** 玩家完成情景选择后，自动替其提交就绪意图的短暂停顿（有弹窗打开时自动跳过不打断）。 */
const AUTO_READY_DELAY_MS = 900;

const SPEAKER_COLORS: Record<string, string> = {
  Parent: '#6e5239',
  Child: '#3c5f8a',
  Teacher: '#364a3e',
  None: '#5b544b',
};

const MOOD_CYCLE: readonly ActorMood[] = ['calm', 'tense', 'hurt', 'exhausted', 'warm'];
const SFX_IDS = new Set<string>(SFX_CATALOG.map((sfx) => sfx.id));

/**
 * 单人剧情与现实探索主舞台（100vh 锁屏零滚动）：
 * 参照《中国式网游》现实部分 UI 排版与场景点选/大地图/手机/小游戏挑战，
 * 100% 沿用《都是为你好》写实手绘美术与现有 core/ 权威规则引擎。
 */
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
  /** 非 null 时表示玩家正在通过小城地图自由探索其他场所。 */
  let exploreSceneKey: string | null = null;
  let dialogueCollapsed = false;
  let manualAvatarMood: ActorMood | null = null;
  let lastMapPos: WalkPoint | null = null;
  let streetMap: { close(): void } | undefined;
  let unlockInitialized = false;
  const unlockedBuildings = new Set<string>();

  let lastRound: NodeId | null = null;
  let lastCanvasKey = '';
  let usedChoiceKey = '';
  let autoAdvanceTimer = 0;
  let autoAdvanceKey = '';
  let lastChorusCount = 0;
  let unreadPhoneCount = 0;

  let typingText = '';
  let typedChars = 0;
  let typingDone = true;
  let typeAccum = 0;

  let pageIndex = 0;
  let pages: string[] = [];
  let pageFeedback: string[] = [];
  const selected = new Set<string>();
  let available: StageChoice[] = [];
  const history: string[] = [];
  let wasRead = false;
  let fastReading = false;
  let hintsVisible = false;

  let inEpilogue = false;
  let storyEnded = false;
  let epilogueKey = '';
  let epilogueLine: HTMLElement | null = null;

  let chapterTimer = 0;
  let stageTransitionTimer = 0;
  let thoughtTimer = 0;
  let phoneToastTimer = 0;
  let rafId = 0;
  let lastFrame = performance.now();

  const previousStats = new Map<string, number>();

  // ---------------- DOM 骨架 ----------------

  const screen = el('div', 'story-screen is-explore-layout');
  const distortion: DistortionOverlayHandle = mountDistortionOverlay(screen, {
    stage: 0,
    weight: 0,
    lowStimulation: deps.getSettings().lowStimulation,
  });

  // 1. 中央全屏手绘场景舞台（含背景、纸面 VFX、热区、对手立绘、道具卡、居中对话与选项）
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

  const hotspotsLayer = createHotspotsLayer({
    onInspect: (hotspot) => openInspectCard(hotspot),
    onOpenMap: () => handleOpenCityMap(),
    onOpenBag: () => handleOpenInventory(),
  });
  stage.append(hotspotsLayer.element);

  const propCard = el('div', 'stage-prop hidden');
  const propArt = el('div', 'stage-prop-art');
  const propText = el('div', 'stage-prop-text');
  const propTitle = el('h3', 'stage-prop-title');
  const propBody = el('p', 'stage-prop-body');
  propText.append(propTitle, propBody);
  const propMark = document.createElement('div');
  propMark.className = 'stage-prop-mark';
  const propStamp = el('div', 'stage-prop-stamp hidden');
  const propAction = button('', 'story-mini-button prop-open', () => {
    if (viewRole === Role.Parent) {
      handleOpenPhone('chat');
      return;
    }
    const view = controller.projectForRole(viewRole);
    const teacher = viewRole === Role.Teacher;
    const paper = el('div', 'first-paper');
    paper.append(
      el('strong', '', teacher ? '高一 · 阅卷记录' : '数学 · 最后一题'),
      el('p', '', teacher ? '第 47 份　函数图像画对了，答案栏空白。' : '得分　＿＿　　班级排名　＿＿'),
      el('p', '', teacher ? '待办　班会通报重点线，或在每份卷面留下评语。' : '草稿纸上，函数图像画到了坐标轴边上。答案栏还是空的。'),
    );
    openModal({
      title: teacher ? '翻开花名册' : '展开试卷',
      body: paper,
      actions: [...firstDecision(view).map(d => ({ label: d.label, onClick: d.choose })), { label: '先放下' }],
    });
  });
  propCard.append(propArt, propText, propAction, propMark, propStamp);
  stage.append(propCard);

  const choicesLayer = el('div', 'stage-choices hidden');
  const planHeader = el('div', 'plan-header');
  const planLabel = el('strong', '');
  const planMeter = el('span', 'plan-meter');
  const planSummary = el('span', 'plan-summary');
  planHeader.setAttribute('aria-live', 'polite');
  planHeader.append(planLabel, planMeter, planSummary);
  stage.append(choicesLayer);

  // 底部居中紧凑对话框（不挡左下手机与右下常驻立绘）
  const dialogue = el('section', 'dialogue-box');
  const dialogueHead = el('div', 'dialogue-head');
  const speakerBadge = el('span', 'speaker-badge');
  const chorusIcon = el('div', 'chorus-icon');
  const chorusBar = el('div', 'chorus-bar');
  const chorusText = el('span', 'chorus-text');
  chorusBar.append(chorusText);
  const stickerImg = el('div', 'dialogue-sticker');
  const foldBtn = document.createElement('button');
  foldBtn.type = 'button';
  foldBtn.className = 'dialogue-fold-btn';
  foldBtn.textContent = '收起对话';
  const toggleDialogue = (): void => {
    dialogueCollapsed = !dialogueCollapsed;
    dialogue.classList.toggle('is-collapsed', dialogueCollapsed);
    screen.classList.toggle('is-reading-scene', dialogueCollapsed);
    foldBtn.textContent = dialogueCollapsed ? '展开对话' : '收起对话';
  };
  foldBtn.addEventListener('click', toggleDialogue);
  const historyBtn = button('回看', 'dialogue-fold-btn', () => openHistory());
  const skipBtn = button('快进', 'dialogue-fold-btn', () => { fastReading = !fastReading; });
  skipBtn.title = '快进已读内容，遇到新台词或选择时停下';
  dialogueHead.append(speakerBadge, chorusIcon, chorusBar, stickerImg, skipBtn, historyBtn, foldBtn);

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
    if (dialogueCollapsed) {
      toggleDialogue();
      return;
    }
    if (!typingDone) {
      completeTyping();
      return;
    }
    if (!readyButton.disabled && !(scene?.choices.length && pageIndex + 1 === pages.length)) {
      submitReady();
    }
  });
  stage.append(dialogue);

  // 自由探索其他场景时的底部提示条
  const roamBar = el('div', 'explore-roam-bar hidden');
  const roamText = el('p', 'explore-roam-text');
  const roamReturnBtn = button('回到本幕主线现场', 'explore-return-story', () => returnToStoryScene());
  roamBar.append(roamText, roamReturnBtn);
  stage.append(roamBar);

  const stageTransition = el('div', 'stage-transition hidden');
  stage.append(stageTransition);

  screen.append(stage);

  // 2. 顶部三段浮层状态栏（左上场所牌 / 居中日程阶段 / 右上小城地图与设置）
  const topbar = el('header', 'explore-topbar');

  const placeCard = el('div', 'explore-place-card');
  const placeNameEl = el('h1', 'explore-place-name');
  const placeTimeEl = el('span', 'explore-place-time');
  const placeReturnBtn = button('↩ 回到主线现场', 'explore-return-story hidden', () => returnToStoryScene());
  placeCard.append(placeNameEl, placeTimeEl, placeReturnBtn);

  const clockPill = el('div', 'explore-clock-pill');
  const clockMain = el('div', 'explore-clock-main');
  const roundLabelEl = el('span', '');
  clockMain.append(roundLabelEl);
  const clockSub = el('div', 'explore-clock-sub');
  const phaseIcon = el('div', 'story-phase-icon');
  const phaseText = el('span', '');
  const filterText = el('span', 'explore-clock-filter');
  clockSub.append(phaseIcon, phaseText, filterText);
  clockPill.append(clockMain, clockSub);

  const topRight = el('div', 'explore-top-right');
  const topButtons = el('div', 'explore-top-buttons');
  const mapBtn = document.createElement('button');
  mapBtn.type = 'button';
  mapBtn.className = 'explore-map-btn';
  const mapBtnLabel = el('span', '', '小城地图');
  const mapChallengeBadge = el('span', 'explore-map-dot', '挑战 0/2');
  mapBtn.append(mapBtnLabel, mapChallengeBadge);
  mapBtn.addEventListener('click', () => handleOpenCityMap());

  const setHints = (show: boolean, temporary = false): void => {
    if (!temporary) hintsVisible = show;
    screen.classList.toggle('is-looking', show);
    hints.textContent = show ? '返回剧情' : '找线索';
    hints.setAttribute('aria-pressed', String(show));
    hotspotsLayer.setRevealAll(show);
    if (show) {
      fastReading = false;
      cancelAutoAdvance();
    }
  };
  const hints = button('找线索', 'story-mini-button', () => setHints(!hintsVisible));
  const plannerBtn = button('自由安排', 'story-mini-button story-planner-btn', () => {
    openModal({
      title: ['家里的事', '我想做的事', '班主任手记'][viewRole] + ' · 今晚的安排',
      body: actionSheet(available, selected, storyBudget(controller.projectForRole(viewRole)), planItems, togglePlan),
      actions: [{ label: '回到现场', kind: 'primary' }],
    });
  });
  topButtons.append(plannerBtn, mapBtn, hints, button('暂停', 'story-mini-button', () => openSettings()));
  topRight.append(topButtons);
  topbar.append(placeCard, clockPill, topRight);
  screen.append(topbar);

  // 3. 左下角：按身份切换随身载体（高中生=手绘带锁笔记本，家长/老师=随身手机）+ 状态/物品按钮
  const bottomLeft = el('div', 'explore-bottom-left');

  const phoneToast = el('div', 'phone-toast hidden');
  const phoneToastHead = el('div', 'phone-toast-head');
  const phoneToastTitle = el('span', '', '夹页纸条');
  const phoneToastHint = el('span', '', '点此翻开');
  phoneToastHead.append(phoneToastTitle, phoneToastHint);
  const phoneToastBody = el('p', 'phone-toast-body');
  phoneToast.append(phoneToastHead, phoneToastBody);
  let phoneToastTab: PhoneTab = 'chat';
  phoneToast.addEventListener('click', () => {
    phoneToast.classList.add('hidden');
    handleOpenPhone(phoneToastTab);
  });

  // 高中生专属：透明底手绘带锁笔记本按钮（孩子没有手机）
  const notebookPeekBtn = document.createElement('button');
  notebookPeekBtn.type = 'button';
  notebookPeekBtn.className = 'notebook-peek-btn';
  notebookPeekBtn.title = '翻开随身笔记本（快捷键 P）';
  const notebookArtHost = el('div', 'notebook-peek-art');
  applyArt(notebookArtHost, propPath('encrypted_diary'), { fit: 'contain', alt: '随身笔记本' });
  const notebookCaption = el('span', 'notebook-peek-caption', '随身笔记');
  const notebookBadgeEl = el('span', 'phone-peek-badge', '1');
  notebookPeekBtn.append(notebookArtHost, notebookCaption, notebookBadgeEl);
  notebookPeekBtn.addEventListener('click', () => handleOpenPhone('chat'));

  // 成年人专属（家长/班主任）：随身智能手机按钮
  const phonePeekBtn = document.createElement('button');
  phonePeekBtn.type = 'button';
  phonePeekBtn.className = 'phone-peek-btn hidden';
  phonePeekBtn.title = '查看随身手机（快捷键 P）';
  const phoneClockEl = el('span', 'phone-peek-clock', '22:36');
  const phoneScreenEl = el('div', 'phone-peek-screen');
  phoneScreenEl.append(phoneClockEl, el('span', 'phone-peek-label', '手机 / 微信'));
  const phoneBadgeEl = el('span', 'phone-peek-badge', '1');
  phonePeekBtn.append(el('span', 'phone-peek-speaker'), phoneScreenEl, phoneBadgeEl);
  phonePeekBtn.addEventListener('click', () => handleOpenPhone('chat'));

  const quickButtons = el('div', 'explore-quick-buttons');
  const statusBtn = button('状态', 'explore-corner-btn is-status', () => handleOpenStatus());
  const bagBtn = button('物品', 'explore-corner-btn is-bag', () => handleOpenInventory());
  quickButtons.append(statusBtn, bagBtn);

  bottomLeft.append(phoneToast, notebookPeekBtn, phonePeekBtn, quickButtons);
  screen.append(bottomLeft);

  // 4. 右下角：精简状态栏 + 常驻主角立绘 + 心声气泡
  const bottomRight = el('div', 'explore-bottom-right');
  const hudStatStack = el('div', 'hud-stat-stack');

  const hudAvatarWrap = el('div', 'hud-avatar-wrap');
  hudAvatarWrap.title = '双击可切换神态';
  const hudAvatarArt = el('div', 'hud-avatar-art');
  const hudThoughtBubble = el('div', 'hud-thought-bubble hidden');
  hudAvatarWrap.append(hudThoughtBubble, hudAvatarArt);
  hudAvatarWrap.addEventListener('dblclick', () => {
    const view = controller.projectForRole(viewRole);
    const current = manualAvatarMood ?? deriveAvatarMood(view);
    const nextIdx = (MOOD_CYCLE.indexOf(current) + 1) % MOOD_CYCLE.length;
    manualAvatarMood = MOOD_CYCLE[nextIdx] ?? 'calm';
    refreshCornerHud(view);
    showThoughtBubble('换口气吧，接着往下走。');
  });

  bottomRight.append(hudStatStack, hudAvatarWrap);
  screen.append(bottomRight);

  // 5. R13 终章浮层
  const endingOverlay = el('div', 'ending-overlay hidden');
  screen.append(endingOverlay);

  deps.root.replaceChildren(screen);

  // ---------------- 辅助浮层与气泡 ----------------

  const showThoughtBubble = (text: string): void => {
    hudThoughtBubble.textContent = text;
    hudThoughtBubble.classList.remove('hidden');
    window.clearTimeout(thoughtTimer);
    thoughtTimer = window.setTimeout(() => {
      hudThoughtBubble.classList.add('hidden');
    }, 4200);
  };

  const showPhoneToast = (title: string, body: string, tab: PhoneTab): void => {
    const isChild = viewRole === Role.Child;
    phoneToast.classList.toggle('is-paper-note', isChild);
    phoneToastTitle.textContent = title;
    phoneToastHint.textContent = isChild ? '点此翻开' : '点此查看';
    phoneToastBody.textContent = body;
    phoneToastTab = tab;
    phoneToast.classList.remove('hidden');
    audioDirector.play(isChild ? 'sfx_paper_flip_card' : 'sfx_wechat_ping');
    window.clearTimeout(phoneToastTimer);
    phoneToastTimer = window.setTimeout(() => {
      phoneToast.classList.add('hidden');
    }, 6000);
  };

  const updatePhoneBadge = (): void => {
    const text = unreadPhoneCount > 9 ? '9+' : String(unreadPhoneCount);
    const hide = unreadPhoneCount <= 0;
    phoneBadgeEl.textContent = text;
    phoneBadgeEl.classList.toggle('hidden', hide);
    notebookBadgeEl.textContent = text;
    notebookBadgeEl.classList.toggle('hidden', hide);
  };

  const activeSceneKeyOf = (): string => exploreSceneKey ?? scene?.sceneKey ?? 'classroom_day';

  const isExploringElsewhere = (): boolean =>
    exploreSceneKey !== null && scene !== null && exploreSceneKey !== scene.sceneKey;

  const returnToStoryScene = (): void => {
    setHints(false);
    if (exploreSceneKey === null) {
      return;
    }
    exploreSceneKey = null;
    render(controller.getSnapshotForRole(viewRole), true);
  };

  // ---------------- 渲染 ----------------

  const render = (snapshot: MatchSnapshot, immediate = false): void => {
    if (disposed) {
      return;
    }
    const view = snapshot.view;
    const epilogue = view.round === NodeId.R13;
    const nextScene = epilogue ? null : director.directionFor(viewRole, view);
    storyEnded = snapshot.status === 'ended';
    available = !epilogue && !view.isReady && ['System', 'Communication', 'SecretAction'].includes(view.phase)
      ? storyActions(config, viewRole, view) : [];
    selected.clear();
    if (available.length) {
      const draft = controller.getStoryDraft();
      let left = storyBudget(view);
      for (const id of draft) {
        const choice = available.find(c => c.artId === id);
        if (!choice || selected.has(id) || actionPoints(choice) > left) continue;
        selected.add(id);
        left -= actionPoints(choice);
      }
      if (selected.size !== draft.length) {
        controller.saveStoryDraft([...selected]);
        deps.toast(draft.includes('ACT-C05') && view.round === 1 && view.memories?.at(-1)?.option === 'B'
          ? '白天已经问过林思远，今晚空出了一格。' : '时间或条件变了，已保留仍能执行的安排。');
      }
      if (nextScene && view.phase === 'SecretAction') nextScene.choices = nightChoices(available, selected);
    }
    refreshPlanner(view);

    if (epilogue || nextScene === null) {
      inEpilogue = true;
      exploreSceneKey = null;
      cancelAutoAdvance();
      renderChrome(view, snapshot, 'admissions_desk_day');
      refreshCornerHud(view);
      renderEpilogue(view);
      return;
    }

    inEpilogue = false;
    epilogueKey = '';
    epilogueLine = null;
    hideEpilogue();

    const key = `${viewRole}|${view.round}|${view.phase}|${nextScene.sceneTitle}|${nextScene.line}`;
    const isNewStoryBeat = key !== sceneKey;
    const updatedChoices = !isNewStoryBeat && scene?.choices.map(c => c.artId).join() !== nextScene.choices.map(c => c.artId).join();
    if (isNewStoryBeat) {
      setHints(false);
      scene = nextScene;
      sceneKey = key;
      exploreSceneKey = null;
      const memory = view.memories?.at(-1);
      usedChoiceKey = (view.phase === 'System' && memory?.option) || (view.phase === 'Communication' && memory?.speech) ? key : '';
      cancelAutoAdvance();
    }

    const displaySceneKey = activeSceneKeyOf();
    const roaming = isExploringElsewhere();
    screen.dataset.phase = roaming ? 'Explore' : view.phase;
    canvas.element.dataset.light = displaySceneKey.includes('snow') ? 'snow' :
      displaySceneKey.includes('rain') ? 'rain' : /night|dusk/.test(displaySceneKey) ? 'lamp' : 'sun';

    if (displaySceneKey !== lastCanvasKey) {
      canvas.setScene(displaySceneKey, immediate);
      if (!immediate && !deps.getSettings().lowStimulation && lastCanvasKey !== '') {
        playStageTransition(transitionKindFor(displaySceneKey));
      }
      lastCanvasKey = displaySceneKey;
    }

    if (lastRound !== view.round) {
      lastRound = view.round;
      manualAvatarMood = null;
      showChapterTitle(view.round);
    }

    renderChrome(view, snapshot, displaySceneKey);
    syncBuildingUnlocks(view, nextScene.sceneKey);
    vfx.setStage(visualStageOf(view));
    distortion.update(visualStageOf(view), view.selfState.distortionWeight, deps.getSettings().lowStimulation);
    audioDirector.updateView(view);
    refreshChorus(view);
    const listening = view.phase === 'Communication' && !!nextScene.feedback?.length &&
      (isNewStoryBeat || !typingDone || pageIndex + 1 < pages.length);
    hudStatStack.classList.toggle('hidden', listening && !roaming);
    if (!listening || roaming) refreshCornerHud(view);
    refreshHotspots(view, displaySceneKey);

    if (roaming) {
      const meta = getSceneMeta(displaySceneKey);
      actorsLayer.classList.add('hidden');
      propCard.classList.add('hidden');
      choicesLayer.classList.add('hidden');
      dialogue.classList.add('hidden');
      roamBar.classList.remove('hidden');
      roamText.textContent = `${meta.placeName}：${meta.ambientTip}`;
      return;
    }

    roamBar.classList.add('hidden');
    actorsLayer.classList.remove('hidden');
    dialogue.classList.remove('hidden');

    if (isNewStoryBeat || updatedChoices) {
      scene = nextScene;
      renderStoryBeat(nextScene, view, immediate);
    } else {
      propCard.classList.toggle('hidden', scene === null || scene.prop === null);
      if (immediate && !typingDone) {
        completeTyping();
      } else if (typingDone) {
        revealChoices();
      }
      refreshInteraction();
    }
  };

  const renderChrome = (view: ProjectedView, snapshot: MatchSnapshot, displaySceneKey: string): void => {
    const meta = getSceneMeta(displaySceneKey);
    const roaming = isExploringElsewhere();

    placeNameEl.textContent = meta.placeName;
    placeTimeEl.textContent = roaming ? meta.timeSubtitle + ' · 自由探索' :
      view.phase === 'ExamAndRanking' ? '阅卷结束 · 成绩公布' : meta.timeSubtitle;
    roundLabelEl.textContent = TIMELINE.standardName(view.round);
    hints.disabled = view.round === NodeId.R13;
    if (view.round === NodeId.R13) {
      phaseText.textContent = `终章 · ${epilogueStageName(view.phase)}`;
      applyArt(phaseIcon, iconPath('phase_echo'), { fit: 'contain' });
    } else {
      phaseText.textContent = scene?.sceneTitle ?? '';
      applyArt(phaseIcon, iconPath(phaseIconName(view.phase)), { fit: 'contain' });
    }
    filterText.textContent = ' · ' + roleName(viewRole) + '视角';

    const roundCount = controller.getRoundChallengeCount(view.round);
    mapChallengeBadge.textContent = practiceAfterExam(view) ? '练习' : `挑战 ${roundCount}/2`;
    mapChallengeBadge.classList.toggle('hidden', view.round === NodeId.R13 || viewRole !== Role.Child);
    mapBtn.disabled = view.round === NodeId.R13;

    const isChildView = viewRole === Role.Child;
    notebookPeekBtn.classList.toggle('hidden', !isChildView);
    phonePeekBtn.classList.toggle('hidden', isChildView);
    phoneClockEl.textContent = meta.timeSubtitle.match(/\d{2}:\d{2}/)?.[0] ?? meta.timeSubtitle;
    updatePhoneBadge();

    if (snapshot.clockPaused) {
      audioDirector.setClock(null);
    } else {
      audioDirector.setClock(view.phaseEndsInSeconds);
    }
  };

  const refreshCornerHud = (view: ProjectedView): void => {
    const items = cornerHudStats(view);
    hudStatStack.replaceChildren();
    for (const item of items) {
      const row = el('div', 'hud-stat-row');
      const icon = el('div', 'hud-stat-icon');
      applyArt(icon, iconPath(statIconName(item.code)), { fit: 'contain' });
      row.append(
        icon,
        el('span', 'hud-stat-label', `${item.label}:`),
        el('span', `hud-stat-status${item.warn ? ' is-warn' : ''}`, `${item.moodWord} (${item.value})`),
      );
      const prev = previousStats.get(item.code);
      if (prev !== undefined && prev !== item.raw) {
        const delta = item.raw - prev;
        row.append(el('span', `hud-stat-delta${delta > 0 ? '' : ' down'}`, `刚才 ${delta > 0 ? '+' : ''}${delta}`));
      }
      hudStatStack.append(row);
    }
    previousStats.clear();
    for (const item of items) {
      previousStats.set(item.code, item.raw);
    }

    const mood = manualAvatarMood ?? deriveAvatarMood(view);
    const echo = view.round === NodeId.R13;
    const avatarPath = characterPath(actorKeyOfRole(viewRole), view.round, mood, echo);
    applyArt(hudAvatarArt, avatarPath, { fit: 'contain', anchor: 'bottom', alt: roleName(viewRole) });
  };

  const refreshHotspots = (view: ProjectedView, displaySceneKey: string): void => {
    const completed = new Set<string>(
      controller
        .getChallengeRecords()
        .filter((item) => item.round === view.round)
        .map((item) => item.challengeId),
    );
    hotspotsLayer.render({
      sceneKey: displaySceneKey,
      viewRole,
      humanRole,
      round: view.round,
      completedChallenges: completed,
      roundChallengeCount: practiceAfterExam(view) ? 2 : controller.getRoundChallengeCount(view.round),
      lowStimulation: deps.getSettings().lowStimulation,
    });
  };

  const renderStoryBeat = (nextScene: StageScene, view: ProjectedView, immediate: boolean): void => {
    dialogueCollapsed = false;
    screen.classList.remove('is-reading-scene');
    dialogue.classList.remove('is-collapsed');
    foldBtn.textContent = '收起对话';
    speakerBadge.textContent = actorDisplayName(nextScene.speaker);
    speakerBadge.style.background = SPEAKER_COLORS[nextScene.speaker] ?? SPEAKER_COLORS.None ?? '#5b544b';
    subtextEl.textContent = nextScene.subtext;

    refreshActors(nextScene, view, immediate);
    refreshProp(nextScene, view);
    choicesLayer.classList.toggle('subject-sheet', view.round === NodeId.R3 && view.phase === 'System');
    buildChoices(nextScene);
    if (!immediate && !deps.getSettings().lowStimulation) {
      if (view.phase === 'ExamAndRanking') audioDirector.play('sfx_school_bell_distant');
      if (view.phase === 'SecretAction') audioDirector.play('sfx_lamp_switch_buzz');
      if (view.phase === 'System' && view.round === NodeId.R10) audioDirector.play('sfx_envelope_tear');
    }

    const limit = Math.max(20, Math.floor(lineEl.clientWidth / parseFloat(getComputedStyle(lineEl).fontSize)) * 2 - 4);
    pageFeedback = [];
    pages = [nextScene.line, ...(nextScene.pages ?? [])].flatMap((line, index) => {
      const parts = [];
      while (line.length > limit) {
        const head = line.slice(0, limit);
        const pause = Math.max(head.lastIndexOf('。'), head.lastIndexOf('，'), head.lastIndexOf('？'));
        const end = pause > limit / 2 ? pause + 1 : limit;
        parts.push(line.slice(0, end));
        line = line.slice(end);
      }
      for (const _ of parts) pageFeedback.push('');
      pageFeedback.push(nextScene.feedback?.[index] ?? '');
      return [...parts, line];
    });
    pageIndex = 0;
    typingText = pages[0]!;
    typedChars = immediate ? typingText.length : 0;
    typeAccum = 0;
    typingDone = immediate;
    lineEl.textContent = typingText.slice(0, typedChars);
    beginPage();

    refreshInteraction();
    if (immediate) {
      completeTyping();
    }
  };

  const refreshChorus = (view: ProjectedView): void => {
    const lines = controller.getChorusLines();
    if (lines.length > lastChorusCount) {
      unreadPhoneCount += lines.length - lastChorusCount;
      updatePhoneBadge();
    }
    lastChorusCount = lines.length;

    chorusText.textContent = view.phase === 'Communication' && lines.length
      ? '本轮对话已收录 · 点此翻看' : view.phase === 'ExamAndRanking' ? '班主任批注'
        : matchMedia('(pointer: coarse)').matches ? '点「找线索」查看场景物件' : '点物件探索 · 按住 Alt 找线索';
    chorusText.parentElement!.onclick = event => {
      event.stopPropagation();
      if (view.phase === 'ExamAndRanking') handleOpenPhone('grades');
      else if (view.phase === 'Communication' && lines.length) handleOpenPhone('chat');
      else setHints(true);
    };
    applyArt(chorusIcon, vfxPath(lines.length === 0 ? 'message_typing' : 'message_unread'), { fit: 'contain' });
    const sticker = stickerPath(stickerFor(view.round));
    if (artUrl(sticker) !== null) {
      applyArt(stickerImg, sticker, { fit: 'contain' });
      stickerImg.classList.remove('hidden');
    } else {
      stickerImg.classList.add('hidden');
    }
  };

  /**
   * 舞台对手方立绘：为了不与右下角常驻本人立绘重影，单人独角戏隐藏中央大立绘，
   * 对手戏分列在中央选项两侧。
   */
  const refreshActors = (nextScene: StageScene, view: ProjectedView, immediate: boolean): void => {
    const echo = view.round === NodeId.R13;
    for (const handle of Object.values(actorHandles)) {
      handle.configure('None', 'calm', false, view.round, echo);
    }
    const selfActorId = viewRole === Role.Child ? 'Child' : viewRole === Role.Parent ? 'Parent' : 'Teacher';
    const others = nextScene.actors.filter((item) => item.actor !== selfActorId);

    for (const [i, placement] of others.entries()) {
      const slot: StageSlot = i === 0 ? 'Left' : 'Right';
      const handle = actorHandles[slot];
      handle.setSlot(slot);
      handle.configure(placement.actor, placement.mood, placement.isSpeaking === true, view.round, echo);
    }
    actorsLayer.classList.toggle('no-choices', nextScene.choices.length === 0);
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
    propAction.classList.toggle('hidden', view.round !== 1 || view.phase !== 'System');
    propAction.textContent = ['打开家长群', '展开试卷', '翻开花名册'][viewRole]!;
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

  const planItems = () => [...selected].map(id => available.find(c => c.artId === id)!);
  const planSlots = () => planItems().flatMap(c => c.intent.intent === 'lockActions' ? c.intent.slots : []);
  const planCost = () => planItems().reduce((sum, item) => sum + (item.expenseK ?? 0), 0);
  const refreshPlanner = (view: ProjectedView): void => {
    plannerBtn.classList.toggle('hidden', !available.length);
    const spent = planItems().reduce((sum, c) => sum + actionPoints(c), 0);
    plannerBtn.textContent = '自由安排 ' + spent + '/' + storyBudget(view);
  };
  const togglePlan = (choice: StageChoice): void => {
    const id = choice.artId!;
    if (!selected.delete(id)) selected.add(id);
    controller.saveStoryDraft([...selected]);
    playSfx('sfx_paper_flip_card');
    refreshPlanner(controller.projectForRole(humanRole));
    if (scene?.readyIntent.intent === 'lockActions') {
      const shown = nightChoices(available, selected);
      if (shown.some((item, i) => item.artId !== scene?.choices[i]?.artId)) {
        scene.choices = shown;
        buildChoices(scene);
        revealChoices();
      }
      refreshInteraction();
    }
  };

  const openHistory = (): void => {
    if (hasBlockingModal() || inEpilogue || isExploringElsewhere()) return;
    fastReading = false;
    const entries = el('div', 'story-history');
    for (const text of history.slice().reverse()) entries.append(el('p', '', text));
    if (!history.length) entries.append(el('p', '', '读完的台词会留在这里。'));
    openModal({ title: '本次阅读 · 最近的在前', body: entries, actions: [{ label: '返回' }] });
  };

  const readKey = () => 'afyg_read_' + viewRole + '|' + lastRound + '|' + scene?.sceneTitle + '|' +
    pages[pageIndex] + '|' + pageFeedback[pageIndex];

  const beginPage = (): void => {
    try { wasRead = localStorage.getItem(readKey()) === '1'; } catch { wasRead = false; }
    if (!wasRead) fastReading = false;
    skipBtn.hidden = !wasRead;
    subtextEl.textContent = scene!.subtext;
    subtextEl.classList.remove('has-effect');
  };

  const buildChoices = (nextScene: StageScene): void => {
    choicesLayer.replaceChildren();
    choiceButtons.length = 0;
    choicesLayer.classList.add('hidden');
    const planning = nextScene.readyIntent.intent === 'lockActions';
    choicesLayer.classList.toggle('is-planning', planning);
    if (planning) {
      choicesLayer.append(planHeader);
    }
    for (let index = 0; index < nextScene.choices.length; index += 1) {
      const choice = nextScene.choices[index];
      if (choice === undefined) {
        continue;
      }
      const choiceButton = el('button', 'stage-choice');
      choiceButton.type = 'button';
      const indexBadge = el('span', 'choice-index', `[${index + 1}]`);
      if (choice.hint === '家校私聊') choiceButton.classList.add('is-private');
      const textWrap = el('div', 'choice-text');
      textWrap.append(el('span', 'choice-label', choice.label));
      if (choice.hint) textWrap.append(el('span', 'choice-hint', choice.hint));
      choiceButton.append(indexBadge);
      if (choice.artKind === 'ActionCard') {
        const thumb = el('div', 'choice-thumb');
        applyArt(thumb, actionCardPath(choice.artId!), { fit: 'cover' });
        choiceButton.append(thumb);
      }
      choiceButton.append(textWrap);
      if (choice.intent.intent === 'lockActions') {
        choiceButton.append(el('strong', 'plan-cost', choice.intent.slots[0]!.apCost + ' 格'));
      }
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

    const more = pageIndex + 1 < pages.length;
    const planning = current.readyIntent.intent === 'lockActions';
    const budget = storyBudget(humanView);
    const spent = planSlots().reduce((sum, slot) => sum + slot.apCost, 0);
    readyLabel.textContent = !typingDone ? '展开' : more ? '接着读' : current.readyText;
    readyButton.disabled = !canAct || humanReady || (typingDone && !more && current.readyIntent.intent === 'acknowledge');
    readyButton.hidden = typingDone && !more && current.readyIntent.intent === 'acknowledge';
    readyButton.classList.toggle('is-disabled', readyButton.disabled);

    const choiceUsed = usedChoiceKey === sceneKey;
    const blocked = !canAct || humanReady || choiceUsed;
    if (planning) {
      planLabel.textContent = humanView.role === 'Teacher' ? '今晚的关注' : '今晚的时间';
      planMeter.replaceChildren();
      for (let i = 0; i < budget; i++) planMeter.append(el('i', i < spent ? 'used' : ''));
      const cost = planCost();
      planSummary.textContent = `已用 ${spent}/${budget} 格` + (cost ? ` · 支出 ${cost * 1000} 元` : '');
      if (!more && typingDone && selected.size) readyLabel.textContent = '确认安排';
      readyButton.classList.toggle('is-confirm', selected.size > 0);
    } else {
      readyButton.classList.remove('is-confirm');
    }
    for (const [index, choiceButton] of choiceButtons.entries()) {
      const intent = current.choices[index]!.intent;
      let overBudget = false;
      if (intent.intent === 'lockActions') {
        const picked = selected.has(intent.slots[0]!.cardId);
        overBudget = !picked && spent + intent.slots[0]!.apCost > budget;
        choiceButton.setAttribute('aria-pressed', String(picked));
        choiceButton.querySelector('.choice-index')!.textContent = picked ? '✓' : String(index + 1);
        choiceButton.title = overBudget ? '剩余格数不足，可先取消一项' : '';
      }
      if (intent.intent === 'chooseEventOption' && humanView.round === NodeId.R3) {
        const signed = humanView.memories?.at(-1)?.option === intent.optionId;
        choiceButton.setAttribute('aria-pressed', String(signed));
        choiceButton.querySelector('.choice-index')!.textContent = signed ? '☑' : '☐';
      }
      choiceButton.disabled = blocked || overBudget;
      choiceButton.classList.toggle('is-disabled', blocked || overBudget);
    }

    if (current.prop !== null) {
      propStamp.classList.toggle('hidden', !(humanReady || choiceUsed));
      applyArt(propStamp, vfxPath(humanReady ? 'stamp_read' : 'stamp_locked'), { fit: 'contain' });
    } else {
      propStamp.classList.add('hidden');
    }

    hintEl.textContent = choiceUsed ? '已选' : '';
    maybeScheduleChoiceAutoReady();
  };

  const cancelAutoAdvance = (): void => {
    window.clearTimeout(autoAdvanceTimer);
    autoAdvanceTimer = 0;
    autoAdvanceKey = '';
  };

  const autoAdvanceToken = (): string =>
    scene === null || sceneKey === '' ? '' : `${sceneKey}|${usedChoiceKey === sceneKey ? 1 : 0}`;

  /**
   * 仅在「有选项的幕且玩家明确选中选项后」自动推进；
   * 无选项的幕完全交给玩家自由点击场景热区、打开地图或手动推进，绝不打断探索。
   */
  const maybeScheduleChoiceAutoReady = (): void => {
    if (disposed || inEpilogue || storyEnded || scene === null || !typingDone || screen.classList.contains('is-looking')) {
      return;
    }
    if (pageIndex + 1 < pages.length || viewRole !== humanRole || scene.choices.length === 0 || usedChoiceKey !== sceneKey) {
      return;
    }
    if (controller.projectForRole(humanRole).isReady) {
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
      if (hasBlockingModal() || isExploringElsewhere()) {
        autoAdvanceKey = '';
        return;
      }
      if (disposed || inEpilogue || storyEnded || scene === null || viewRole !== humanRole) {
        return;
      }
      if (autoAdvanceToken() !== token || controller.projectForRole(humanRole).isReady) {
        return;
      }
      controller.submit(scene.readyIntent);
    }, AUTO_READY_DELAY_MS);
  };

  const revealChoices = (): void => {
    const hasChoices = typingDone && pageIndex + 1 === pages.length && (scene?.choices.length ?? 0) > 0 && !isExploringElsewhere();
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
    const feedback = pageFeedback[pageIndex];
    if (feedback) {
      subtextEl.textContent = feedback;
      subtextEl.classList.add('has-effect');
    }
    if (scene.feedback?.length && pageIndex + 1 === pages.length) {
      hudStatStack.classList.remove('hidden');
      previousStats.clear();
      refreshCornerHud(controller.projectForRole(viewRole));
    }
    const entry = roundLabelEl.textContent + ' · ' + speakerBadge.textContent + '　' + typingText + (feedback ? '　' + feedback : '');
    if (history.at(-1) !== entry) history.push(entry);
    try { localStorage.setItem(readKey(), '1'); } catch { /* 隐私模式仍可阅读 */ }
    revealChoices();
    refreshInteraction();
  };

  // ---------------- 探索弹窗动作（大地图 / 手机 / 状态 / 物品 / 观察 / 挑战） ----------------

  /** 随剧情节点与状态追踪新解锁的 2.5D 小城建筑，首次解锁时通过手机弹提醒。 */
  const syncBuildingUnlocks = (view: ProjectedView, storyKey: string): void => {
    const states = evaluateAllBuildings(view, storyKey, unlockedBuildings);
    const newlyOpened: string[] = [];
    for (const b of CITY_BUILDINGS) {
      if (states.get(b.id)?.unlocked === true && !unlockedBuildings.has(b.id)) {
        unlockedBuildings.add(b.id);
        if (unlockInitialized) {
          newlyOpened.push(b.name);
        }
      }
    }
    unlockInitialized = true;
    if (newlyOpened.length > 0) {
      unreadPhoneCount += 1;
      updatePhoneBadge();
      showPhoneToast(
        viewRole === Role.Child ? '手账记录 · 新地点开放' : '小城地图 · 新地点开放',
        `【${newlyOpened.join('、')}】已开放，点小城地图就能过去。`,
        'schedule',
      );
    }
  };

  const drawingPlanned = () => selected.has('ACT-C02') || selected.has('ACT-C11');
  const handleOpenCityMap = (): void => {
    if (inEpilogue || scene === null) {
      return;
    }
    const view = controller.projectForRole(viewRole);
    const completed = new Set<string>(
      controller
        .getChallengeRecords()
        .filter((item) => item.round === view.round)
        .map((item) => item.challengeId),
    );
    const options: CityMapOptions = {
      view,
      viewRole,
      storySceneKey: scene.sceneKey,
      currentSceneKey: activeSceneKeyOf(),
      completedChallenges: completed,
      roundChallengeCount: controller.getRoundChallengeCount(view.round),
      previouslyUnlocked: unlockedBuildings,
      initialPos: lastMapPos,
      lowStimulation: deps.getSettings().lowStimulation,
      onSelectScene: (targetKey, isStoryReturn, lastPos) => {
        lastMapPos = lastPos;
        exploreSceneKey = isStoryReturn ? null : targetKey;
        audioDirector.play('sfx_paper_flip_card');
        render(controller.getSnapshotForRole(viewRole), false);
      },
      onClose: (lastPos) => {
        lastMapPos = lastPos;
      },
    };
    streetMap = new URLSearchParams(location.search).get('walk') === '0'
      ? openCityMap(options) : openStreetMap(options, openInspectCard, drawingPlanned());
  };

  // 从物件和手机做出的首轮决定，和对话框走同一条提交路径。
  const firstDecision = (view: ProjectedView) => {
    if (view.round !== 1 || view.phase !== 'System' || usedChoiceKey === sceneKey || view.isReady || !scene) return [];
    return scene.choices.map(choice => ({
      label: choice.label,
      choose: () => {
        if (isExploringElsewhere()) returnToStoryScene();
        setHints(false);
        if (dialogueCollapsed) toggleDialogue();
        if (!typingDone) completeTyping();
        submitChoice(choice);
      },
    }));
  };

  const handleOpenPhone = (tab: PhoneTab): void => {
    unreadPhoneCount = 0;
    updatePhoneBadge();
    phoneToast.classList.add('hidden');
    const view = controller.projectForRole(viewRole);
    openPhoneOverlay({
      view,
      viewRole,
      challengeRecords: controller.getChallengeRecords(),
      roundChallengeCount: controller.getRoundChallengeCount(view.round),
      initialTab: tab,
      time: phoneClockEl.textContent ?? '',
      decisions: viewRole === Role.Parent ? firstDecision(view) : [],
      onPlan: available.length ? () => plannerBtn.click() : undefined,
      sceneProp: scene?.prop
        ? { title: scene.prop.title, body: scene.prop.body, propArtId: scene.propArtId }
        : null,
    });
  };

  const handleOpenStatus = (): void => {
    const view = controller.projectForRole(viewRole);
    openStatusModal(view, controller.getChallengeRecords(), controller.getRoundChallengeCount(view.round));
  };

  const handleOpenInventory = (): void => {
    const view = controller.projectForRole(viewRole);
    openInventoryModal(
      view,
      scene?.prop ? { title: scene.prop.title, body: scene.prop.body, propArtId: scene.propArtId } : null,
    );
  };

  const openInspectCard = (hotspot: SceneHotspot, room?: RoomNote): void => {
    const overlay = el('div', 'explore-modal-overlay inspect-card-overlay');
    const card = el('section', 'inspect-paper-card');
    card.setAttribute('role', room ? 'region' : 'dialog');
    card.setAttribute('aria-label', hotspot.inspectTitle ?? hotspot.label);
    if (!room) card.setAttribute('aria-modal', 'true');

    const top = el('div', 'inspect-top');
    if (hotspot.propArtId !== undefined) {
      const path = propPath(hotspot.propArtId);
      if (artUrl(path) !== null) {
        const art = el('div', 'inspect-art');
        applyArt(art, path, { fit: 'contain', alt: hotspot.label });
        top.append(art);
      }
    }
    const textWrap = el('div', '');
    textWrap.append(
      el('h3', 'inspect-title', hotspot.inspectTitle ?? hotspot.label),
      el('p', 'inspect-body', hotspot.inspectBody ?? hotspot.actionHint),
    );
    if (hotspot.id.includes('_board_')) {
      const report = controller.projectForRole(viewRole).reports?.at(-1);
      textWrap.append(el('p', 'inspect-body', report
        ? TIMELINE.standardName(report.round) + ' · ' + report.score + ' · 班级第 ' + report.rank + ' 名，林思远第 ' + report.peerRank + ' 名。'
        : '新学期第一次考试的名次还没贴出来。'));
    }
    top.append(textWrap);
    card.append(top);

    const thought = viewRole === Role.Teacher && hotspot.id.startsWith('office_desk')
      ? '这几个红三角里，有两个上周就说要找来谈。' : hotspot.thoughtBubble;
    if (thought !== undefined) {
      card.append(el('p', 'inspect-thought', '“' + thought + '”'));
      if (!room) showThoughtBubble(thought);
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'inspect-close-btn';
    closeBtn.textContent = '放回原处';
    const close = (): void => {
      if (room) return room.dismiss();
      document.removeEventListener('keydown', onEsc);
      overlay.remove();
    };
    const leave = room?.leave ?? close;
    const onEsc = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        close();
      }
    };
    closeBtn.addEventListener('click', close);
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) {
        close();
      }
    });
    if (!room) document.addEventListener('keydown', onEsc);
    const view = controller.projectForRole(viewRole);
    if ((viewRole === Role.Teacher && hotspot.id === 'office_desk_day') ||
        (viewRole === Role.Child && hotspot.id === 'gate_notice_clear')) {
      for (const decision of firstDecision(view)) {
        card.append(button('现在就做 · ' + decision.label, 'btn btn-ghost', () => { leave(); decision.choose(); }));
      }
    }
    const footer = el('div', 'inspect-footer');
    const here = actionsHere(hotspot.id, viewRole, available);
    const budget = storyBudget(view);
    const updateNote = (message?: string) => room?.update(
      available.length ? budget - planItems().reduce((sum, c) => sum + actionPoints(c), 0) : null,
      drawingPlanned(), message,
    );
    updateNote();
    if (here.length) {
      const toggle = (choice: StageChoice) => {
        togglePlan(choice);
        updateNote(selected.has(choice.artId!) ? '已记下，再点可撤销' : '已撤销');
      };
      card.append(actionSheet(here, selected, budget, planItems, toggle, true));
      footer.append(button('全部安排', 'btn btn-ghost fd-see-all', () => {
        if (room) return room.showAll(actionSheet(available, selected, budget, planItems, toggle));
        close();
        plannerBtn.click();
      }));
    }
    const challenge = hotspot.challengeId;
    if (challenge) {
      const reason = challenge === 'bedroom_hide_check' ? '画到 55% 且不被发现。正式查房只在今晚偷画时可能发生。'
        : practiceAfterExam(view) ? '成绩已经公布，本轮只可练习'
        : controller.hasCompletedChallenge(view.round, challenge) ? '本回合已经完成过该挑战'
        : controller.getRoundChallengeCount(view.round) >= 2 ? '本回合 2 次挑战检定额度已用满' : '';
      card.append(el('p', 'inspect-body', CHALLENGE_META[challenge]!.ruleTip));
      footer.append(button(reason ? '自由练习' : '开始挑战', 'btn btn-primary', () => { leave(); handleOpenChallenge(challenge, reason); }));
    }
    footer.append(closeBtn);
    card.append(footer);
    if (room) room.host.append(card);
    else {
      overlay.append(card);
      document.body.append(overlay);
    }
    audioDirector.play('sfx_paper_flip_card');
  };

  const handleOpenChallenge = (challengeId: SceneChallengeId, practiceReason: string): void => {
    if (viewRole !== humanRole || inEpilogue) {
      return;
    }
    launchSceneChallenge({
      challengeId,
      practiceOnly: !!practiceReason,
      practiceReason,
      lowStimulation: deps.getSettings().lowStimulation,
      onFinish: (outcome, isPractice) => {
        showThoughtBubble(outcome.thought);
        if (isPractice) {
          return;
        }
        const res = controller.submitSceneChallenge(challengeId, outcome.grade, outcome.headline, outcome.deltas);
        if (res.isAccepted) {
          unreadPhoneCount += 1;
          updatePhoneBadge();
          showPhoneToast('场景检定已生效', `${outcome.headline}（${formatChallengeDeltas(outcome.deltas)}）`, 'schedule');
        }
      },
    });
  };

  // ---------------- 倒计时 / 章节卡 / 转场 ----------------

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
    stageTransitionTimer = window.setInterval(() => {
      applyArt(stageTransition, transitionFrame(kind, frame), { fit: 'fill' });
      frame += 1;
      if (frame >= 12) {
        window.clearInterval(stageTransitionTimer);
        stageTransition.classList.add('hidden');
      }
    }, 30);
  };

  // ---------------- 主线交互 ----------------

  const submitChoice = (choice: StageChoice): void => {
    if (disposed || viewRole !== humanRole || usedChoiceKey === sceneKey || dialogueCollapsed || !scene) {
      return;
    }
    const view = controller.projectForRole(humanRole);
    if (view.isReady || choiceButtons[scene.choices.indexOf(choice)]?.disabled) return;
    if (choice.intent.intent === 'lockActions') {
      togglePlan(choice);
      return;
    }
    if (choice.intent.intent === 'chooseEventOption' && (view.round === NodeId.R3 || choice.expenseK)) {
      confirmDialog(view.round === NodeId.R3 ? '签下这份选科表？' : '确认这笔开支？',
        choice.label + (choice.expenseK ? ' · 支出 ' + choice.expenseK * 1000 + ' 元' : ''),
        () => commitChoice(choice), view.round === NodeId.R3 ? '签字' : '确认支出');
      return;
    }
    commitChoice(choice);
  };

  const commitChoice = (choice: StageChoice): void => {
    usedChoiceKey = sceneKey;
    const result = controller.submit(choice.intent);
    if (!result.isAccepted) {
      usedChoiceKey = '';
      refreshInteraction();
      hintEl.textContent = '条件变了，请重新选择。';
      return;
    }
    playSfx(choice.sfxId);
    history.push(roundLabelEl.textContent + ' · 我　' + choice.label);
    if (choice.intent.intent === 'playScriptCard') {
      const own = controller.projectForRole(humanRole).messages?.at(-1);
      if (own?.sender === humanRole && own.changes?.length) {
        subtextEl.textContent = own.changes.join(' · ');
        subtextEl.classList.add('has-effect');
        history[history.length - 1] += '　' + subtextEl.textContent;
      }
    }
    refreshInteraction();
  };

  const submitReady = (): void => {
    if (disposed || viewRole !== humanRole || scene === null || readyButton.disabled || dialogueCollapsed) {
      return;
    }
    if (!typingDone) {
      completeTyping();
      return;
    }
    if (pageIndex + 1 < pages.length) {
      typingText = pages[++pageIndex]!;
      beginPage();
      const speaker = typingText.replace(/^私信 · /, '').split('：')[0];
      const actor = speaker === '家长' ? 'Parent' : speaker === '老师' ? 'Teacher' : speaker === '孩子' ? 'Child' : 'None';
      speakerBadge.textContent = (typingText.startsWith('私信 · ') ? '私信 · ' : '') + actorDisplayName(actor);
      speakerBadge.style.background = SPEAKER_COLORS[actor]!;
      if (actor !== 'None') typingText = typingText.slice(typingText.indexOf('：') + 1);
      for (const placement of scene.actors) placement.isSpeaking = placement.actor === actor;
      refreshActors(scene, controller.projectForRole(viewRole), false);
      typedChars = 0;
      typeAccum = 0;
      typingDone = false;
      lineEl.textContent = '';
      refreshInteraction();
      return;
    }
    if (scene.readyIntent.intent === 'lockActions') {
      const slots = planSlots();
      const cost = planCost();
      const entry = roundLabelEl.textContent + ' · 今晚　' + (planItems().map(c => c.label).join('、') || '不再安排');
      const lock = (sketch?: SketchResult) => {
        const entries = sketch ? slots.map(s => s.cardId === 'ACT-C02' ? { ...s, sketch } : s) : slots;
        const result = controller.submit({ intent: 'lockActions', slots: entries });
        if (!result.isAccepted) {
          deps.toast(result.reason ?? '请重新安排。');
          return;
        }
        history.push(entry);
        playSfx('sfx_stamp_seal');
      };
      if (slots.some(s => s.cardId === 'ACT-C02') && controller.hasSketchEncounter()) {
        launchSceneChallenge({
          challengeId: 'bedroom_hide_check', lowStimulation: deps.getSettings().lowStimulation,
          practiceOnly: false, practiceReason: '', onSketch: lock,
        });
      } else if (cost) {
        const view = controller.projectForRole(humanRole);
        const balance = view.role === 'Parent' ? (view.selfState.FUND_K - cost) * 1000 : 0;
        confirmDialog('确认今晚的安排？', `合计支出 ${cost * 1000} 元。按目前余额，扣除后剩 ${balance} 元。` +
          (balance < 0 ? '这会让家里负债。' : ''), lock, '确认支出');
      } else lock();
      return;
    }
    const result = controller.submit(scene.readyIntent);
    if (!result.isAccepted) {
      hintEl.textContent = '这一步暂时无法继续。';
      return;
    }
    if (!deps.getSettings().lowStimulation) audioDirector.play('sfx_paper_flip_card');
  };

  const replayAs = (role: Role): void => {
    cancelAutoAdvance();
    unsubscribe();
    const next = controller.replayStory(role);
    next.beginMatch();
    deps.setController(next);
    controller = next;
    humanRole = next.getHumanRole();
    viewRole = role;
    scene = null;
    sceneKey = '';
    exploreSceneKey = null;
    manualAvatarMood = null;
    lastMapPos = null;
    unlockInitialized = false;
    unlockedBuildings.clear();
    lastRound = null;
    lastCanvasKey = '';
    usedChoiceKey = '';
    lastChorusCount = 0;
    unreadPhoneCount = 0;
    previousStats.clear();
    history.length = 0;
    fastReading = false;
    inEpilogue = false;
    storyEnded = false;
    epilogueKey = '';
    epilogueLine = null;
    hideEpilogue();
    next.syncStoryCompanions();
    unsubscribe = next.subscribe((snapshot) => onSnapshot(snapshot));
  };

  const openSettings = (): void => {
    const settings = deps.getSettings();
    const body = el('div', 'story-settings');
    body.append(
      el('p', 'story-controls', '空格 / 回车推进 · 1–3 选择 · M 地图 · P 消息 · S 状态 · Alt 线索 · Esc 暂停\n滚轮向上回看 · 右键收起对话 · 按住 Ctrl 快进已读内容'),
      toggleRow('低刺激模式（关闭抖动、脉冲与耳鸣）', settings.lowStimulation, (checked) => {
        deps.patchSettings({ lowStimulation: checked });
        render(controller.getSnapshotForRole(viewRole), true);
      }),
      toggleRow('低焦虑色彩缓和', settings.lowAnxietyColor, (checked) => {
        deps.patchSettings({ lowAnxietyColor: checked });
      }),
    );
    openModal({
      title: '暂停 · ' + roleName(viewRole) + '视角',
      body,
      actions: [
        { label: '重新开始', kind: 'ghost', onClick: () => openModal({
          title: '重新开始？', body: '将覆盖本局进度，保留已经收集的结局。',
          actions: [{ label: '取消' }, { label: '重新开始', kind: 'danger', onClick: () => replayAs(viewRole) }],
        }) },
        { label: '返回主菜单', kind: 'ghost', onClick: () => deps.router.navigate('menu') },
        { label: '继续游玩', kind: 'primary' },
      ],
    });
  };

  const epilogueStatusText = (view: ProjectedView, unlocked: boolean): string => {
    const a = view.admission!;
    if (unlocked) return controller.getSnapshot().truthReveal?.outcome ?? '';
    if (a.absent) return '准考证没有派上用场。先把这一年收好，慢慢来。';
    const score = '高考 ' + a.score + ' 分。';
    if (view.phase === 'ScoreReveal') {
      return score + (a.score >= RULES.scoreLines.top2 ? '过了 685 分线。' : a.score >= RULES.scoreLines.c985 ? '过了 635 分线。' :
        a.score >= RULES.scoreLines.firstTier ? '过了一本线。' : '离一本线还差 ' + (RULES.scoreLines.firstTier - a.score) + ' 分。') + recollection(view);
    }
    if (a.receipt) return score + a.receipt;
    if (view.role === 'Teacher' && view.selfState.IDEAL_T < RULES.teacher.endorseRespectIdealAt) {
      return score + '你几次提笔，最终还是没能写下支持学生的那句话。';
    }
    if (view.role === 'Parent') return score + (a.canOverride ? '孩子已经填了自己的方向。你要改掉它吗？' : '孩子填了家里建议的方向。');
    return score + (view.role === 'Teacher' ? '意见栏还空着。你想怎么写？' : '光标停在第一志愿。你想怎么填？');
  };

  const renderEpilogue = (view: ProjectedView): void => {
    const verdict = view.epilogueSettlement;
    const unlocked = controller.isTruthTimelineUnlocked();
    const key = `${view.revision}|${viewRole}|${view.phase}|${unlocked ? 1 : 0}|${verdict === null ? 'none' : verdict.endingId}`;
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
    roamBar.classList.add('hidden');
    hotspotsLayer.element.classList.add('hidden');
    canvas.setScene('admissions_desk_day', false);

    endingOverlay.classList.remove('hidden');
    const dim = el('div', 'ending-dim');
    const backdrop = el('div', 'ending-backdrop');
    const backdropUrl =
      verdict === null ? artUrl(scenePathForKey('admissions_desk_day')) : artUrl(endingPath(verdict.endingId));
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
        const id = controller.getSnapshot().truthReveal?.echoIds[[Role.Child, Role.Parent, Role.Teacher].indexOf(role)];
        const index = id ? Number(id.slice(-1)) : echoIndexFor(role, verdict.endingId, verdict.verdicts.winChild, verdict.verdicts.winTeacher);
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
    const admission = view.admission!;
    if (unlocked) {
      actions.append(button('查看三方真相', 'ending-action-button is-primary', () => deps.router.navigate('review')));
      for (const role of [Role.Child, Role.Parent, Role.Teacher]) {
        actions.append(button('以' + roleName(role) + '视角重演', 'ending-action-button', () => replayAs(role)));
      }
      actions.append(button('结局图鉴', 'ending-action-button', () => deps.router.navigate('endings')));
    } else if (view.phase === 'ScoreReveal' && !admission.absent) {
      actions.append(button('填写志愿', 'ending-action-button is-primary', () => controller.forceAdvance()));
    } else if (view.phase === 'VolunteerLockIn' && !admission.absent && !admission.submitted) {
      for (const option of volunteerChoices(humanRole)) {
        if (humanRole === Role.Parent && !admission.canOverride) continue;
        if (view.role === 'Teacher' && option.intent.intent === 'endorseVolunteer' && option.intent.respectStudent &&
            view.selfState.IDEAL_T < RULES.teacher.endorseRespectIdealAt) {
          continue;
        }
        actions.append(button(option.label, 'ending-action-button', () => confirmDialog('确认提交志愿意见？', option.label, () => {
          const result = controller.submit(option.intent);
          if (!result.isAccepted) deps.toast('现在还不能这样填写，请再看看另一项建议。');
        }, '提交')));
      }
      if (humanRole === Role.Parent) actions.append(button(admission.canOverride ? '保留孩子的草稿' : '确认志愿',
        'ending-action-button is-primary', () => controller.fastForwardEpilogue()));
    } else {
      actions.append(button('看看最后的结果', 'ending-action-button is-primary', () => controller.fastForwardEpilogue()));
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
      hotspotsLayer.element.classList.remove('hidden');
    }
    epilogueLine = null;
  };

  // ---------------- 生命周期与全局快捷键 ----------------

  const hasBlockingModal = (): boolean =>
    document.querySelector('.modal-overlay, .explore-modal-overlay') !== null;

  let syncing = false;
  const onSnapshot = (_snapshot: MatchSnapshot): void => {
    if (disposed || syncing) {
      return;
    }
    syncing = true;
    try {
      controller.syncStoryCompanions();
    } finally {
      syncing = false;
    }
    render(controller.getSnapshotForRole(viewRole), false);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && !event.repeat) {
      const modal = Array.from(document.querySelectorAll<HTMLElement>('.modal-overlay')).at(-1);
      if (modal) {
        modal.click();
        return;
      }
    }
    if (disposed || hasBlockingModal()) {
      return;
    }
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
    ) {
      return;
    }

    if (event.key === 'Control' && !event.repeat && wasRead) fastReading = true;
    if (event.ctrlKey || event.metaKey || event.repeat) return;
    if (event.key === 'Escape') {
      if (screen.classList.contains('is-looking')) setHints(false);
      else if (dialogueCollapsed) toggleDialogue();
      else if (isExploringElsewhere()) returnToStoryScene();
      else openSettings();
      return;
    }
    if (event.key === 's' || event.key === 'S') {
      handleOpenStatus();
      return;
    }
    if (event.key === 'Alt' && !inEpilogue) {
      event.preventDefault();
      setHints(true, true);
      return;
    }

    if (event.key === 'm' || event.key === 'M') {
      event.preventDefault();
      handleOpenCityMap();
      return;
    }
    if (event.key === 'p' || event.key === 'P') {
      event.preventDefault();
      handleOpenPhone('chat');
      return;
    }

    if (isExploringElsewhere() || inEpilogue || screen.classList.contains('is-looking')) {
      return;
    }

    const onButton = target instanceof HTMLElement && target.closest('button') !== null;
    if (event.key === ' ' || event.key === 'Enter') {
      if (onButton && (event.key === ' ' || !target.matches('.is-planning .stage-choice'))) {
        return;
      }
      event.preventDefault();
      if (dialogueCollapsed) {
        toggleDialogue();
        return;
      }
      if (!typingDone) {
        completeTyping();
        return;
      }
      if (!readyButton.disabled) {
        submitReady();
      }
      return;
    }

    if (!typingDone || pageIndex + 1 < pages.length || scene === null || scene.choices.length === 0) {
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

  let nextSkip = 0;
  const onTypewriterFrame = (now: number): void => {
    if (disposed) {
      return;
    }
    const delta = Math.min(0.2, (now - lastFrame) / 1000);
    lastFrame = now;
    if (fastReading && now >= nextSkip) {
      nextSkip = now + 150;
      if (!wasRead || hasBlockingModal() || dialogueCollapsed || inEpilogue || isExploringElsewhere()) fastReading = false;
      else if (!typingDone) completeTyping();
      else if (pageIndex + 1 < pages.length) submitReady();
      else if (!scene?.choices.length && scene?.readyIntent.intent === 'skipPlayback') submitReady();
      else fastReading = false;
    }
    if (!typingDone && !hasBlockingModal() && !inEpilogue && !isExploringElsewhere() && !screen.classList.contains('is-looking')) {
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
    if (typingDone && autoAdvanceKey === '' && usedChoiceKey && !hasBlockingModal() && !isExploringElsewhere()) maybeScheduleChoiceAutoReady();
    rafId = requestAnimationFrame(onTypewriterFrame);
  };

  const onKeyUp = (event: KeyboardEvent): void => {
    if (event.key === 'Control') fastReading = false;
    if (event.key === 'Alt') {
      setHints(hintsVisible);
    }
  };

  const onWindowBlur = (): void => {
    fastReading = false;
    setHints(hintsVisible);
  };

  screen.addEventListener('contextmenu', event => {
    if (inEpilogue || isExploringElsewhere() || hasBlockingModal()) return;
    event.preventDefault();
    if (screen.classList.contains('is-looking')) setHints(false);
    else toggleDialogue();
  });
  screen.addEventListener('wheel', event => {
    if (event.deltaY < -10 && !event.ctrlKey) openHistory();
  });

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
  document.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);
  lastFrame = performance.now();
  rafId = requestAnimationFrame(onTypewriterFrame);

  return () => {
    disposed = true;
    streetMap?.close();
    unsubscribe();
    cancelAnimationFrame(rafId);
    window.clearTimeout(chapterTimer);
    window.clearTimeout(autoAdvanceTimer);
    window.clearTimeout(thoughtTimer);
    window.clearTimeout(phoneToastTimer);
    window.clearInterval(stageTransitionTimer);
    document.removeEventListener('pointerdown', activateAudio);
    document.removeEventListener('keydown', activateAudio);
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onWindowBlur);
    for (const handle of Object.values(actorHandles)) {
      handle.destroy();
    }
    hotspotsLayer.destroy();
    canvas.destroy();
    vfx.destroy();
    distortion.destroy();
    audioDirector.stopScene();
  };
};

// ---------------- 纯函数 ----------------

function practiceAfterExam(view: ProjectedView): boolean {
  return view.phase === 'ExamAndRanking' || view.phase === 'Aftermath';
}

function visualStageOf(view: ProjectedView): number {
  return view.selfState.visualStage;
}

function actorKeyOfRole(role: Role): 'child' | 'parent' | 'teacher' {
  return role === Role.Child ? 'child' : role === Role.Parent ? 'parent' : 'teacher';
}

function deriveAvatarMood(view: ProjectedView): ActorMood {
  if (view.role === 'Child') {
    if (view.selfState.SAN < 30) {
      return 'hurt';
    }
    if (view.selfState.STA < 35) {
      return 'exhausted';
    }
    if (view.selfState.SAN < 55) {
      return 'tense';
    }
    return view.selfState.SAN >= 75 && view.selfState.SELF >= 60 ? 'warm' : 'calm';
  }
  if (view.role === 'Parent') {
    if (view.selfState.ANX_P >= 75) {
      return 'tense';
    }
    if (view.selfState.EXT_P >= 70) {
      return 'exhausted';
    }
    return view.selfState.EMP_P >= 60 ? 'warm' : 'calm';
  }
  if (view.selfState.BURNOUT_T >= 70) {
    return 'exhausted';
  }
  return view.selfState.IDEAL_T >= 60 ? 'warm' : 'calm';
}

interface CornerStat {
  code: string;
  label: string;
  moodWord: string;
  value: string;
  raw: number;
  warn: boolean;
}

function cornerHudStats(view: ProjectedView): CornerStat[] {
  if (view.role === 'Child') {
    const s = view.selfState;
    return [
      {
        code: 'STA',
        label: '精力',
        moodWord: s.STA >= 70 ? '精力旺盛' : s.STA >= 40 ? '精力一般' : '无精打采',
        value: String(s.STA),
        raw: s.STA,
        warn: s.STA < RULES.actionPoints.childExhaustedBelow,
      },
      {
        code: 'SAN',
        label: '防线',
        moodWord: s.SAN >= RULES.child.sanTenseBelow ? '还算平稳' : s.SAN >= RULES.child.sanNumbBelow ? '有些紧绷'
          : s.SAN >= RULES.child.sanAphasiaBelow ? '需要喘息' : '过载失语',
        value: String(s.SAN),
        raw: s.SAN,
        warn: s.SAN < RULES.child.sanNumbBelow,
      },
      {
        code: 'SELF',
        label: '认同',
        moodWord: s.SELF >= RULES.winConditions.childWinSelfAt ? '有主见' : s.SELF >= 35 ? '迷茫' : s.SELF ? '动摇' : '空心',
        value: String(s.SELF),
        raw: s.SELF,
        warn: s.SELF < 35,
      },
    ];
  }
  if (view.role === 'Parent') {
    const s = view.selfState;
    return [
      {
        code: 'FUND',
        label: '资金',
        moodWord: s.FUND_K >= 30 ? '尚可周转' : s.FUND_K >= 0 ? '手头偏紧' : '透支负债',
        value: `${s.FUND_K}K`,
        raw: s.FUND_K,
        warn: s.FUND_K < 0,
      },
      {
        code: 'ANX_P',
        label: '焦虑',
        moodWord: s.ANX_P >= 70 ? '坐立难安' : s.ANX_P >= 45 ? '隐隐发紧' : '还算克制',
        value: String(s.ANX_P),
        raw: s.ANX_P,
        warn: s.ANX_P >= 70,
      },
      {
        code: 'EMP_P',
        label: '共情',
        moodWord: s.EMP_P >= 60 ? '愿意倾听' : '各执一词',
        value: String(s.EMP_P),
        raw: s.EMP_P,
        warn: false,
      },
    ];
  }
  const s = view.selfState;
  return [
    {
      code: 'KPI_T',
      label: '绩效',
      moodWord: s.KPI_T >= kpiRedline(view.round) ? '学年达标' : '承压',
      value: String(s.KPI_T),
      raw: s.KPI_T,
      warn: s.KPI_T < kpiRedline(view.round),
    },
    {
      code: 'BURNOUT_T',
      label: '倦怠',
      moodWord: s.BURNOUT_T >= 70 ? '精疲力竭' : '尚能支撑',
      value: String(s.BURNOUT_T),
      raw: s.BURNOUT_T,
      warn: s.BURNOUT_T >= 70,
    },
    {
      code: 'IDEAL_T',
      label: '初心',
      moodWord: s.IDEAL_T <= 25 ? '几近枯竭' : '仍有余温',
      value: String(s.IDEAL_T),
      raw: s.IDEAL_T,
      warn: s.IDEAL_T <= 25,
    },
  ];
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
      return '填报志愿';
    case 'Settlement':
    case 'Epilogue_Settlement':
      return '尘埃落定';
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
    return [{ label: '改成家里选的方向', intent: { intent: 'forceLockVolunteer' } }];
  }
  return [
    { label: '背书尊重学生志向', intent: { intent: 'endorseVolunteer', respectStudent: true } },
    { label: '建议优先考虑升学', intent: { intent: 'endorseVolunteer', respectStudent: false } },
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
