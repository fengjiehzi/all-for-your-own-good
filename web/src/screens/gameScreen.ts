import { GameConfig, type ActionCardDefinition, type ScriptCardDefinition } from '../core/config/gameConfig';
import { Channel, CHANNELS, NodeId, Role, STATS, TIMELINE } from '../core/contracts';
import { actionSlot, CardPlacement, type ActionSlotEntry } from '../core/actions/types';
import type { PlayerIntent } from '../core/authority/types';
import { marksReady, type LocalMatchController, type MatchSnapshot } from '../app/localMatchController';
import {
  actionCardPath,
  artImage,
  characterPath,
  eventPath,
  renderArt,
  roleKeyFor,
  scenePathFor,
  scriptCardPath,
} from '../art/artCatalog';
import { audioDirector } from '../audio/audioDirector';
import { mountDistortionOverlay, type DistortionOverlayHandle } from '../visual/distortionOverlay';
import { createCountdown } from '../ui/countdown';
import { confirmDialog, openModal } from '../ui/modal';
import { showPassCurtain } from '../ui/passCurtain';
import { redPenStamp, redPenWarning } from '../ui/redPenText';
import { nodeLabel, phaseLabel, phaseOrdinal, roleFromView, roleLabel } from '../ui/labels';
import { button, el } from './dom';
import { buildWorkbench } from './workbenches';
import type { ScreenDeps, ScreenRender } from './types';

/** 6 阶段的形状编码（用于顶部标尺，形状本身即语义）。 */
const PHASE_SEQUENCE = [
  'System',
  'Communication',
  'SecretAction',
  'RevealAndResolution',
  'ExamAndRanking',
  'Aftermath',
] as const;

const PHASE_SHAPES: Record<(typeof PHASE_SEQUENCE)[number], string> = {
  System: 'circle',
  Communication: 'triangle',
  SecretAction: 'diamond',
  RevealAndResolution: 'square',
  ExamAndRanking: 'hexagon',
  Aftermath: 'ring',
};

/** 4. 对局主界面（R1–R12）。 */
export const renderGameScreen: ScreenRender = (deps: ScreenDeps) => {
  const controller = deps.getController();
  if (controller === null) {
    deps.router.navigate('menu', true);
    return;
  }
  const config = GameConfig.loadDefault();

  let disposed = false;
  let uiPhaseKey = '';
  let selectedCards = new Set<string>();
  let diaryWritten = false;
  let localMessages: string[] = [];
  let updateCountdown: ((seconds: number | null) => void) | null = null;
  let distortion: DistortionOverlayHandle | null = null;

  const submitIntent = (intent: PlayerIntent): boolean => {
    const result = controller.submit(intent);
    if (!result.isAccepted) {
      deps.toast(result.reason ?? '操作未通过校验。');
      return false;
    }
    if (marksReady(intent)) {
      scheduleHandoff(controller, deps);
    }
    return true;
  };

  const render = (snapshot: MatchSnapshot): void => {
    if (disposed) {
      return;
    }
    if (snapshot.view.round === NodeId.R13) {
      deps.router.navigate('review');
      return;
    }

    // 本地 UI 草稿（选卡 / 日记 / 已发消息）按「回合-阶段-席位」隔离，热座换人时不串台。
    const phaseKey = `${snapshot.view.round}:${snapshot.view.phase}:${snapshot.activePlayerId}`;
    if (phaseKey !== uiPhaseKey) {
      uiPhaseKey = phaseKey;
      selectedCards = new Set<string>();
      diaryWritten = false;
      localMessages = [];
    }

    const view = snapshot.view;
    const role = roleFromView(view);
    const screen = el('div', 'screen game-screen');

    distortion?.destroy();
    distortion = mountDistortionOverlay(screen, {
      stage: view.selfState.visualStage,
      weight: view.selfState.distortionWeight,
      lowStimulation: deps.getSettings().lowStimulation,
    });

    const background = el('div', 'scene-background');
    renderArt(background, scenePathFor(view.round, view.phase, role), '', '', { fit: 'cover' });
    screen.append(background);

    screen.append(buildOrderBand(snapshot, deps, controller, (updater) => {
      updateCountdown = updater;
    }, (lowStimulation) => {
      distortion?.update(view.selfState.visualStage, view.selfState.distortionWeight, lowStimulation);
      const current = deps.getSettings();
      audioDirector.setSettings({
        masterVolume: current.masterVolume,
        ambienceVolume: current.ambienceVolume,
        sfxVolume: current.sfxVolume,
        lowStimulation,
      });
    }));

    const main = el('main', 'game-main');
    main.append(buildWorkbench(view));

    const drawer = el('section', 'interaction-drawer paper');
    const drawerHead = el('div', 'drawer-head');
    const portrait = el('div', 'drawer-portrait');
    renderArt(portrait, characterPath(roleKeyFor(role), view.round, moodFor(view)), roleLabel(role), '', { fit: 'cover' });
    drawerHead.append(portrait);
    drawerHead.append(el('span', 'drawer-index', `阶段 ${phaseOrdinal(view.phase)} / 6`));
    drawerHead.append(el('span', 'drawer-hint', phaseHint(view.phase)));
    drawer.append(drawerHead);

    if (view.lockSignals !== null && view.lockSignals.length > 0) {
      const signals = el('div', 'drawer-locks');
      for (const signal of view.lockSignals) {
        signals.append(
          el(
            'span',
            `lock-chip${signal.isLocked ? ' locked' : ''}`,
            `${roleLabel(signal.role)}：${signal.isLocked ? '已锁定' : '思考中'}`,
          ),
        );
      }
      drawer.append(signals);
    }

    const drawerBody = el('div', 'drawer-body');
    drawerBody.append(buildStage(snapshot, config, {
      selectedCards,
      diaryWritten,
      localMessages,
      submitIntent,
      onSelectionChange: (next) => {
        // 原地更新同一个 Set：handlers 里的 selectedCards 与提交闭包必须读到同一份选中状态。
        selectedCards.clear();
        for (const id of next) {
          selectedCards.add(id);
        }
      },
      onDiaryWritten: () => {
        diaryWritten = true;
      },
      onMessageSent: (message) => {
        localMessages = [...localMessages, message];
      },
      onRefresh: () => {
        render(controller.getSnapshot());
      },
    }));
    drawer.append(drawerBody);
    main.append(drawer);
    screen.append(main);

    deps.root.replaceChildren(screen);
    updateCountdown?.(view.phaseEndsInSeconds);

    audioDirector.updateView(view);
    audioDirector.setClock(snapshot.clockPaused ? null : view.phaseEndsInSeconds);
  };

  const activateAudio = (): void => {
    audioDirector.unlock();
    audioDirector.startScene();
    const snapshot = controller.getSnapshot();
    audioDirector.updateView(snapshot.view);
    audioDirector.setClock(snapshot.clockPaused ? null : snapshot.view.phaseEndsInSeconds);
  };

  const onShortcut = (event: KeyboardEvent): void => {
    if (disposed) {
      return;
    }
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
    ) {
      return;
    }
    const phase = controller.getSnapshot().view.phase;
    const selector = phase === 'SecretAction' ? '.action-card' : phase === 'Communication' ? '.script-row' : null;
    if (selector === null) {
      return;
    }
    const items = Array.from(document.querySelectorAll<HTMLElement>(selector));
    if (items.length === 0) {
      return;
    }

    if (event.key === 'Tab') {
      event.preventDefault();
      const active = document.activeElement;
      const current = items.findIndex((item) => item === active || item.contains(active));
      const step = event.shiftKey ? -1 : 1;
      const next = items[(current + step + items.length) % items.length];
      next?.focus();
      return;
    }

    if (/^[1-4]$/.test(event.key)) {
      const item = items[Number.parseInt(event.key, 10) - 1];
      if (item !== undefined) {
        event.preventDefault();
        activateStageItem(item);
      }
      return;
    }

    if (event.key === 'Enter' || event.key === ' ') {
      const active = document.activeElement;
      if (active instanceof HTMLElement) {
        const item = items.find((entry) => entry === active || entry.contains(active));
        if (item !== undefined) {
          event.preventDefault();
          activateStageItem(item);
        }
      }
    }
  };

  const unsubscribe = controller.subscribe(render);
  document.addEventListener('pointerdown', activateAudio);
  document.addEventListener('keydown', activateAudio);
  document.addEventListener('keydown', onShortcut);

  let lastTime = performance.now();
  let frame = 0;
  const loop = (now: number): void => {
    if (disposed) {
      return;
    }
    const delta = now - lastTime;
    lastTime = now;
    controller.tick(delta);
    const live = controller.getSnapshot();
    updateCountdown?.(live.view.phaseEndsInSeconds);
    audioDirector.setClock(live.clockPaused ? null : live.view.phaseEndsInSeconds);
    frame = requestAnimationFrame(loop);
  };
  frame = requestAnimationFrame(loop);

  return () => {
    disposed = true;
    unsubscribe();
    cancelAnimationFrame(frame);
    document.removeEventListener('pointerdown', activateAudio);
    document.removeEventListener('keydown', activateAudio);
    document.removeEventListener('keydown', onShortcut);
    distortion?.destroy();
    distortion = null;
    audioDirector.stopScene();
  };
};

/** 快捷操作：卡牌复选框点选 / 话术卡发送。 */
function activateStageItem(item: HTMLElement): void {
  const input = item.querySelector<HTMLInputElement>('input[type="checkbox"]');
  if (input !== null) {
    input.click();
    return;
  }
  const send = item.querySelector<HTMLButtonElement>('button');
  send?.click();
}

/** 热座交接触发：当前真人就绪后轮转到下一位未就绪真人。 */
function scheduleHandoff(controller: LocalMatchController, deps: ScreenDeps): void {
  const snapshot = controller.getSnapshot();
  if (snapshot.playMode !== 'hotseat') {
    return;
  }
  const nextId = controller.unreadyHumanPlayerIds().find((id) => id !== snapshot.activePlayerId);
  if (nextId === undefined) {
    return;
  }
  if (deps.getSettings().hotseatSkipCurtain) {
    controller.setActivePlayer(nextId);
    return;
  }
  const role = snapshot.players.find((player) => player.id === nextId)?.role ?? Role.Child;
  showPassCurtain(role, nextId, {
    onConfirm: () => controller.setActivePlayer(nextId),
    hint: '上一位玩家已完成本阶段操作，请确认其他人移开视线。',
  });
}

interface StageHandlers {
  selectedCards: Set<string>;
  diaryWritten: boolean;
  localMessages: string[];
  submitIntent(intent: PlayerIntent): boolean;
  onSelectionChange(next: Set<string>): void;
  onDiaryWritten(): void;
  onMessageSent(message: string): void;
  onRefresh(): void;
}

function buildOrderBand(
  snapshot: MatchSnapshot,
  deps: ScreenDeps,
  controller: LocalMatchController,
  registerCountdown: (updater: (seconds: number | null) => void) => void,
  onLowStimChange: (value: boolean) => void,
): HTMLElement {
  const view = snapshot.view;
  const header = el('header', 'order-band');

  const badge = el('div', 'round-badge', nodeLabel(view.round));
  header.append(badge);

  const titles = el('div', 'order-titles');
  const act = view.round === NodeId.R13 ? '终章' : TIMELINE.actName(TIMELINE.act(view.round));
  titles.append(el('span', 'order-act', act));
  titles.append(el('span', 'order-node', view.round === NodeId.R13 ? nodeLabel(view.round) : TIMELINE.standardName(view.round)));
  header.append(titles);

  const phaseBlock = el('div', 'order-phase');
  const dots = el('div', 'phase-dots');
  const ordinal = phaseOrdinal(view.phase);
  for (const [index, phaseName] of PHASE_SEQUENCE.entries()) {
    const cell = el(
      'span',
      `phase-dot${index + 1 <= ordinal ? ' filled' : ''}${index + 1 === ordinal ? ' current' : ''}`,
    );
    cell.dataset.shape = PHASE_SHAPES[phaseName];
    cell.title = `阶段 ${index + 1} · ${phaseLabel(phaseName)}`;
    dots.append(cell);
  }
  phaseBlock.append(dots);
  phaseBlock.append(el('span', 'phase-name', phaseLabel(view.phase)));
  header.append(phaseBlock);

  const clock = el('div', 'order-clock');
  const countdown = el('span', 'countdown-slot');
  clock.append(countdown);
  registerCountdown(createCountdown(countdown));
  if (snapshot.clockPaused) {
    clock.append(el('span', 'clock-tag', '无压力'));
  }
  header.append(clock);

  const seats = el('div', 'seat-tabs');
  for (const player of snapshot.players) {
    const isHuman = snapshot.humanPlayerIds.includes(player.id);
    const tab = el('button', `seat-tab${player.id === snapshot.activePlayerId ? ' active' : ''}${isHuman ? '' : ' ai'}`);
    tab.type = 'button';
    tab.append(el('span', 'seat-role', roleLabel(player.role)));
    tab.append(el('span', 'seat-id', isHuman ? `P${player.id}` : 'AI'));
    if (isHuman) {
      tab.addEventListener('click', () => {
        if (player.id === snapshot.activePlayerId) {
          return;
        }
        if (deps.getSettings().hotseatSkipCurtain) {
          controller.setActivePlayer(player.id);
          return;
        }
        showPassCurtain(player.role, player.id, {
          onConfirm: () => controller.setActivePlayer(player.id),
          hint: '切换后请勿让其他玩家看到你的桌面。',
        });
      });
    }
    seats.append(tab);
  }
  header.append(seats);

  header.append(
    button('设置', 'btn btn-ghost btn-small', () => {
      openModal({
        title: '局内设置',
        body: buildGameSettingsBody(deps, controller, onLowStimChange),
        actions: [
          { label: '关闭', kind: 'ghost' },
          {
            label: '返回主菜单',
            kind: 'danger',
            onClick: () => {
              confirmDialog('返回主菜单', '对局进度已自动保存，可从主菜单继续。', () => {
                deps.router.navigate('menu');
              }, '返回');
            },
          },
        ],
      });
    }),
  );

  return header;
}

function buildGameSettingsBody(
  deps: ScreenDeps,
  controller: LocalMatchController,
  onLowStimChange: (value: boolean) => void,
): HTMLElement {
  const wrap = el('div', 'settings-body');
  const settings = deps.getSettings();

  const lowStim = el('label', 'toggle-row');
  const lowStimInput = document.createElement('input');
  lowStimInput.type = 'checkbox';
  lowStimInput.checked = settings.lowStimulation;
  lowStimInput.addEventListener('change', () => {
    deps.patchSettings({ lowStimulation: lowStimInput.checked });
    onLowStimChange(lowStimInput.checked);
  });
  lowStim.append(lowStimInput, el('span', '', '低刺激模式（关闭抖动、频闪）'));

  const lowAnx = el('label', 'toggle-row');
  const lowAnxInput = document.createElement('input');
  lowAnxInput.type = 'checkbox';
  lowAnxInput.checked = settings.lowAnxietyColor;
  lowAnxInput.addEventListener('change', () => deps.patchSettings({ lowAnxietyColor: lowAnxInput.checked }));
  lowAnx.append(lowAnxInput, el('span', '', '低焦虑色彩缓和'));

  const skipCurtain = el('label', 'toggle-row');
  const skipCurtainInput = document.createElement('input');
  skipCurtainInput.type = 'checkbox';
  skipCurtainInput.checked = settings.hotseatSkipCurtain;
  skipCurtainInput.addEventListener('change', () => deps.patchSettings({ hotseatSkipCurtain: skipCurtainInput.checked }));
  skipCurtain.append(skipCurtainInput, el('span', '', '演示 / 调试直切（跳过热座交接遮罩）'));

  const pause = el('label', 'toggle-row');
  const pauseInput = document.createElement('input');
  pauseInput.type = 'checkbox';
  pauseInput.checked = controller.getSnapshot().clockPaused;
  pauseInput.disabled = settings.timerMode !== 'standard';
  pauseInput.addEventListener('change', () => controller.setClockPaused(pauseInput.checked));
  pause.append(pauseInput, el('span', '', '暂停阶段时钟（仅标准紧张模式）'));

  wrap.append(lowStim, lowAnx, skipCurtain, pause);
  return wrap;
}

/** 立绘表情：只按本端视觉异化等级选择，不读取他方数值。 */
function moodFor(view: MatchSnapshot['view']): 'calm' | 'tense' | 'exhausted' {
  if (view.selfState.visualStage >= 3) {
    return 'exhausted';
  }
  return view.selfState.visualStage === 2 ? 'tense' : 'calm';
}

/** 底部抽屉的操作提示（不含任何他方真实数值）。 */
function phaseHint(phase: string): string {
  switch (phase) {
    case 'System':
      return '选择你愿意让这个家看见的那一面。';
    case 'Communication':
      return '1–4 快速发送 · Tab 切换焦点 · 把话术卡拖到发送槽';
    case 'SecretAction':
      return '1–4 选择卡牌 · Tab 切换焦点 · 把卡牌拖到出牌槽';
    case 'RevealAndResolution':
      return '翻牌正在按顺位结算，这里只会显示你这一侧的进度。';
    case 'ExamAndRanking':
      return '成绩单已经合上，但有些数字还留在桌面上。';
    case 'Aftermath':
      return '把没说完的话，留一小段给自己。';
    default:
      return '等待状态推进。';
  }
}

function buildStage(
  snapshot: MatchSnapshot,
  config: GameConfig,
  handlers: StageHandlers,
): HTMLElement {
  const view = snapshot.view;
  const stage = el('section', 'center-stage');
  const ready = view.isReady;

  switch (view.phase) {
    case 'System':
      stage.append(buildSystemStage(snapshot, config, handlers));
      break;
    case 'Communication':
      stage.append(buildCommunicationStage(snapshot, config, handlers));
      break;
    case 'SecretAction':
      stage.append(buildSecretActionStage(snapshot, config, handlers));
      break;
    case 'RevealAndResolution':
      stage.append(
        buildNoticeStage(
          '明置翻牌与冲突结算',
          '系统正在按翻牌顺位结算本回合的行动牌与冲突。这里只展示你这一侧能看到的进度。',
          ready ? '本阶段已完成' : '跳过演出并继续',
          () => handlers.submitIntent({ intent: 'skipPlayback' }),
          ready,
        ),
      );
      break;
    case 'ExamAndRanking':
      stage.append(
        buildNoticeStage(
          '学业与大考结算',
          '本次考试与班级排名已经结算。成绩单会在复盘时与你自己的选择一起被重新审视。',
          ready ? '成绩单已关闭' : '关闭成绩单',
          () => handlers.submitIntent({ intent: 'dismissReport' }),
          ready,
        ),
      );
      break;
    case 'Aftermath':
      stage.append(buildAftermathStage(snapshot, handlers));
      break;
    default:
      stage.append(buildNoticeStage(phaseLabel(view.phase), '等待状态推进…', '继续', () => handlers.submitIntent({ intent: 'proceedToNextNode' }), ready));
      break;
  }

  if (snapshot.lastRejectedReason !== null) {
    stage.prepend(el('p', 'rejection-note', `未通过：${snapshot.lastRejectedReason}`));
  }
  if (!ready && view.phase !== 'Prologue_CardBuild') {
    stage.append(el('p', 'stage-foot', '本阶段会在所有席位就绪或时钟耗尽后自动推进。'));
  }
  return stage;
}

function buildSystemStage(snapshot: MatchSnapshot, config: GameConfig, handlers: StageHandlers): HTMLElement {
  const view = snapshot.view;
  const role = roleFromView(view);
  const stage = el('div', 'phase-stage');
  stage.append(el('h3', 'stage-title', '阶段 1 · 通报与外部压迫'));

  const event = config.getNodeEvent(view.round);
  const eventCard = el('article', 'event-card paper');
  const art = el('div', 'event-art');
  renderArt(art, eventPath(event.id), event.title, '', { fit: 'cover' });
  eventCard.append(art);
  eventCard.append(el('h4', 'event-title', event.title));

  const options = event.options.filter((option) => option.role === role);
  const optionList = el('div', 'option-list');
  const groupName = `event-${event.id}-${view.playerId}`;
  let selected = options[0]?.id ?? '';
  for (const option of options) {
    const row = el('label', 'option-row');
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = groupName;
    input.value = option.id;
    input.checked = option.id === selected;
    input.addEventListener('change', () => {
      selected = option.id;
    });
    row.append(input, el('span', 'option-label', option.label));
    if (option.note !== null) {
      row.append(el('span', 'option-note', option.note));
    }
    optionList.append(row);
  }
  eventCard.append(optionList);

  const actions = el('div', 'stage-actions');
  actions.append(
    button('提交选择', 'btn btn-secondary', () => {
      if (selected.length === 0) {
        return;
      }
      audioDirector.play('sfx_paper_flip_card');
      handlers.submitIntent({ intent: 'chooseEventOption', eventId: event.id, optionId: selected });
    }),
  );
  actions.append(
    button(view.isReady ? '已就绪，等待其他玩家' : '已阅，进入下一阶段', 'btn btn-primary', () => {
      if (selected.length > 0) {
        handlers.submitIntent({ intent: 'chooseEventOption', eventId: event.id, optionId: selected });
      }
      audioDirector.play('sfx_paper_flip_card');
      handlers.submitIntent({ intent: 'acknowledge' });
    }),
  );
  if (view.isReady) {
    actions.querySelectorAll('button').forEach((item) => {
      item.disabled = true;
    });
  }
  eventCard.append(actions);
  stage.append(eventCard);
  if (view.isReady) {
    stage.append(el('p', 'stage-foot', '你已就绪，其他席位可继续在本阶段操作。'));
  }
  return stage;
}

function buildCommunicationStage(snapshot: MatchSnapshot, config: GameConfig, handlers: StageHandlers): HTMLElement {
  const view = snapshot.view;
  const role = roleFromView(view);
  const stage = el('div', 'phase-stage');
  stage.append(el('h3', 'stage-title', '阶段 2 · 双轨沟通与试探'));

  const channels = allowedChannels(role);
  const channelRow = el('div', 'field-group');
  channelRow.append(el('span', 'field-label', '发送轨道'));
  const channelSelect = document.createElement('select');
  channelSelect.className = 'select-input';
  for (const channel of channels) {
    const option = document.createElement('option');
    option.value = String(channel);
    option.textContent = CHANNELS.chineseName(channel);
    channelSelect.append(option);
  }
  channelRow.append(channelSelect);
  stage.append(channelRow);

  const cards = config.scriptCards.filter((card) => card.applicableRoles.includes(role));
  const list = el('div', 'script-list');
  for (const card of cards) {
    list.append(buildScriptCardRow(card, handlers, channelSelect, view.isReady));
  }
  stage.append(list);

  const sendTray = el('div', 'drop-tray send-tray');
  sendTray.append(el('span', 'tray-label', '把话术卡拖到这里发送'));
  sendTray.addEventListener('dragover', (event) => {
    event.preventDefault();
    sendTray.classList.add('drag-over');
  });
  sendTray.addEventListener('dragleave', () => sendTray.classList.remove('drag-over'));
  sendTray.addEventListener('drop', (event) => {
    event.preventDefault();
    sendTray.classList.remove('drag-over');
    const cardId = event.dataTransfer?.getData('text/afyg-script') ?? '';
    const target = document.querySelector<HTMLButtonElement>(`.script-row[data-card-id="${cardId}"] button`);
    target?.click();
  });
  stage.append(sendTray);

  const penRow = el('div', 'red-pen-row');
  penRow.append(redPenWarning(), redPenStamp('过度解读风险'));
  stage.append(penRow);

  if (handlers.localMessages.length > 0) {
    const log = el('div', 'message-log');
    log.append(el('h4', 'log-title', '本阶段已发消息'));
    for (const message of handlers.localMessages) {
      log.append(el('p', 'log-line', message));
    }
    stage.append(log);
  }

  const actions = el('div', 'stage-actions');
  actions.append(
    button(view.isReady ? '已结束沟通' : '结束沟通', 'btn btn-primary', () => {
      audioDirector.play('sfx_paper_flip_card');
      handlers.submitIntent({ intent: 'endCommunication' });
    }),
  );
  if (view.isReady) {
    actions.querySelectorAll('button').forEach((item) => {
      item.disabled = true;
    });
  }
  stage.append(actions);
  return stage;
}

function buildScriptCardRow(
  card: ScriptCardDefinition,
  handlers: StageHandlers,
  channelSelect: HTMLSelectElement,
  isReady: boolean,
): HTMLElement {
  const row = el('article', 'script-row');
  row.draggable = !isReady;
  row.tabIndex = 0;
  row.dataset.cardId = card.id;
  row.addEventListener('dragstart', (event) => {
    event.dataTransfer?.setData('text/afyg-script', card.id);
    if (event.dataTransfer !== null) {
      event.dataTransfer.effectAllowed = 'copy';
    }
    row.classList.add('dragging');
  });
  row.addEventListener('dragend', () => row.classList.remove('dragging'));

  const art = el('div', 'script-art');
  renderArt(art, scriptCardPath(card.id), card.id, '', { fit: 'cover' });
  row.append(art);

  const body = el('div', 'script-body');
  body.append(el('p', 'script-line', card.line));
  body.append(el('p', 'script-note', `明面意图：${card.overtIntent}`));
  if (card.deltas.length > 0) {
    const deltas = card.deltas
      .map((delta) => `${STATS.get(delta.code).chineseName} ${delta.delta.isNegative() ? '' : '+'}${delta.delta.toString()}`)
      .join(' · ');
    body.append(el('p', 'script-deltas', deltas));
  }
  row.append(body);

  const send = button('发送', 'btn btn-secondary btn-small', () => {
    const channel = Number.parseInt(channelSelect.value, 10) as Channel;
    const accepted = handlers.submitIntent({ intent: 'playScriptCard', cardId: card.id, channel, phraseParts: [card.line] });
    if (accepted) {
      audioDirector.play('sfx_wechat_send');
      handlers.onMessageSent(`${CHANNELS.chineseName(channel)}：${card.line}`);
      handlers.onRefresh();
    }
  });
  send.disabled = isReady;
  row.append(send);
  return row;
}

function buildSecretActionStage(snapshot: MatchSnapshot, config: GameConfig, handlers: StageHandlers): HTMLElement {
  const view = snapshot.view;
  const role = roleFromView(view);
  const stage = el('div', 'phase-stage');
  stage.append(el('h3', 'stage-title', '阶段 3 · 暗置规划'));

  const budget = view.role === 'Child'
    ? view.selfState.MAX_AP
    : view.role === 'Teacher'
      ? view.selfState.ATTN_T
      : 3;
  const cards = config.actionCards.filter((card) => card.role === role);

  // ACT-P03 补习牌按 3K / 6K / 10K 档位计 AP（3K = 1 AP，6K / 10K = 2 AP）。
  let tutorTier = 3;
  const apCostOf = (card: ActionCardDefinition): number =>
    card.id === 'ACT-P03' ? (tutorTier === 3 ? 1 : 2) : card.apCost;

  const header = el('div', 'ap-bar');
  const spent = () => sumCost(cards, handlers.selectedCards, apCostOf);
  const apLabel = el('span', 'ap-value');
  const refreshAp = (): void => {
    apLabel.textContent = `已用 ${spent()} / ${budget} AP`;
    apLabel.classList.toggle('over', spent() > budget);
  };
  header.append(el('span', 'ap-title', '行动点'), apLabel);
  stage.append(header);
  refreshAp();

  const grid = el('div', 'action-card-grid');
  for (const card of cards) {
    grid.append(
      buildActionCard(card, handlers, refreshAp, view.isReady, {
        apCostOf,
        onTutorTierChange: card.id === 'ACT-P03'
          ? (tier) => {
              tutorTier = tier;
            }
          : null,
      }),
    );
  }
  stage.append(grid);

  const playTray = el('div', 'drop-tray play-tray');
  playTray.append(el('span', 'tray-label', '把卡牌拖到这里出牌'));
  playTray.addEventListener('dragover', (event) => {
    event.preventDefault();
    playTray.classList.add('drag-over');
  });
  playTray.addEventListener('dragleave', () => playTray.classList.remove('drag-over'));
  playTray.addEventListener('drop', (event) => {
    event.preventDefault();
    playTray.classList.remove('drag-over');
    const cardId = event.dataTransfer?.getData('text/afyg-action') ?? '';
    const input = document.querySelector<HTMLInputElement>(`.action-card[data-card-id="${cardId}"] input[type="checkbox"]`);
    if (input !== null && !input.checked) {
      input.click();
    }
  });
  stage.append(playTray);

  const actions = el('div', 'stage-actions');
  actions.append(
    button(view.isReady ? '已锁定行动' : '锁定本回合行动', 'btn btn-primary', () => {
      if (spent() > budget) {
        return;
      }
      const slots: ActionSlotEntry[] = [];
      for (const card of cards) {
        if (handlers.selectedCards.has(card.id)) {
          slots.push(actionSlot(card.id, card.placement, apCostOf(card), card.id === 'ACT-P03' ? tutorTier : null));
        }
      }
      const accepted = handlers.submitIntent({ intent: 'lockActions', slots });
      if (accepted) {
        audioDirector.play('sfx_stamp_seal');
        handlers.onRefresh();
      }
    }),
  );
  if (view.isReady) {
    actions.querySelectorAll('button').forEach((item) => {
      item.disabled = true;
    });
  }
  stage.append(actions);
  return stage;
}

function buildActionCard(
  card: ActionCardDefinition,
  handlers: StageHandlers,
  refreshAp: () => void,
  isReady: boolean,
  options: ActionCardCostOptions,
): HTMLElement {
  const wrapper = el('label', 'action-card');
  wrapper.draggable = !isReady;
  wrapper.tabIndex = 0;
  wrapper.dataset.cardId = card.id;
  wrapper.addEventListener('dragstart', (event) => {
    event.dataTransfer?.setData('text/afyg-action', card.id);
    if (event.dataTransfer !== null) {
      event.dataTransfer.effectAllowed = 'copy';
    }
    wrapper.classList.add('dragging');
  });
  wrapper.addEventListener('dragend', () => wrapper.classList.remove('dragging'));

  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = handlers.selectedCards.has(card.id);
  input.disabled = isReady;
  input.addEventListener('change', () => {
    const next = new Set(handlers.selectedCards);
    if (input.checked) {
      next.add(card.id);
    } else {
      next.delete(card.id);
    }
    audioDirector.play('sfx_paper_flip_card');
    handlers.onSelectionChange(next);
    refreshAp();
  });

  const art = el('div', 'action-art');
  const image = artImage(actionCardPath(card.id), card.name, 'action-art-img', { fit: 'cover' });
  if (image !== null) {
    art.append(image);
  } else {
    art.append(el('div', 'art-fallback', card.id));
  }

  const body = el('div', 'action-body');
  body.append(el('span', 'action-name', card.name));
  const placementText = card.placement === CardPlacement.Hidden ? '暗置' : '明置';
  const meta = el('span', 'action-meta', `${options.apCostOf(card)} AP · ${placementText}`);
  body.append(meta);
  if (card.id === 'ACT-P03' && !isReady) {
    const tierRow = el('label', 'tutor-tier');
    tierRow.append(el('span', 'tutor-tier-label', '补习档位'));
    const select = document.createElement('select');
    select.className = 'select-input';
    for (const tier of [3, 6, 10]) {
      const option = document.createElement('option');
      option.value = String(tier);
      option.textContent = `${tier}K`;
      select.append(option);
    }
    select.value = '3';
    select.addEventListener('change', () => {
      options.onTutorTierChange?.(Number.parseInt(select.value, 10));
      meta.textContent = `${options.apCostOf(card)} AP · ${placementText}`;
      refreshAp();
    });
    tierRow.append(select);
    body.append(tierRow);
  }
  wrapper.append(input, art, body);
  return wrapper;
}

interface ActionCardCostOptions {
  apCostOf(card: ActionCardDefinition): number;
  onTutorTierChange: ((tier: number) => void) | null;
}

function buildAftermathStage(snapshot: MatchSnapshot, handlers: StageHandlers): HTMLElement {
  const view = snapshot.view;
  const stage = el('div', 'phase-stage');
  stage.append(el('h3', 'stage-title', '阶段 6 · 余韵与认知滤镜更新'));
  stage.append(
    el(
      'p',
      'stage-text',
      '本回合结束。房间里的空气、没说完的话和成绩单一起留在了原地。你可以在这里留下一段只属于自己的记录，然后继续走向下一个节点。',
    ),
  );

  const actions = el('div', 'stage-actions');
  if (view.role === 'Child') {
    actions.append(
      button(handlers.diaryWritten ? '本回合日记已写' : '写一条加密日记', 'btn btn-secondary', () => {
        const accepted = handlers.submitIntent({ intent: 'writeDiary', entryId: `D-${NodeId[view.round]}` });
        if (accepted) {
          audioDirector.play('sfx_page_tear_notebook');
          handlers.onDiaryWritten();
          handlers.onRefresh();
        }
      }),
    );
  }
  actions.append(
    button(view.isReady ? '已就绪，等待其他玩家' : '进入下一节点', 'btn btn-primary', () => {
      handlers.submitIntent({ intent: 'proceedToNextNode' });
    }),
  );
  if (view.isReady) {
    actions.querySelectorAll('button').forEach((item) => {
      item.disabled = true;
    });
  }
  stage.append(actions);
  return stage;
}

function buildNoticeStage(title: string, text: string, actionLabel: string, onAction: () => void, isReady: boolean): HTMLElement {
  const stage = el('div', 'phase-stage notice-stage');
  stage.append(el('h3', 'stage-title', title));
  stage.append(el('p', 'stage-text', text));
  const action = button(actionLabel, 'btn btn-primary', onAction);
  action.disabled = isReady;
  stage.append(action);
  return stage;
}

function allowedChannels(role: Role): Channel[] {
  return role === Role.Child ? [Channel.TrackA, Channel.TrackC] : [Channel.TrackA, Channel.TrackB];
}

function sumCost(
  cards: readonly ActionCardDefinition[],
  selected: ReadonlySet<string>,
  apCostOf: (card: ActionCardDefinition) => number,
): number {
  let total = 0;
  for (const card of cards) {
    if (selected.has(card.id)) {
      total += apCostOf(card);
    }
  }
  return total;
}
