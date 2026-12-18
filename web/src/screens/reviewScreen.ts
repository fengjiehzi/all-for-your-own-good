import { decisionDetail } from '../drama/decisions';
import { echoes } from '../drama/echoes';
import { incidentLines } from '../drama/chapters';
import { EndingId, ENDING_CATALOG, EndingSpectrum, NodeId, Role, TIMELINE, TurnPhase } from '../core/contracts';
import type { EndingVerdict } from '../core/endings/endings';
import type { PlayerIntent } from '../core/authority/types';
import type { LocalMatchController, MatchSnapshot, TruthRevealPayloadView } from '../app/localMatchController';
import { artImage, echoIndexFor, echoPath, endingPath, renderArt, scenePathFor } from '../art/artCatalog';
import { audioDirector } from '../audio/audioDirector';
import { mountDistortionOverlay, type DistortionOverlayHandle } from '../visual/distortionOverlay';
import { createCountdown } from '../ui/countdown';
import { showPassCurtain } from '../ui/passCurtain';
import { el, button } from './dom';
import { formatNumber, roleLabel } from '../ui/labels';
import type { ScreenDeps, ScreenRender } from './types';

/** 5. 终章与真相复盘（R13）。 */
export const renderReviewScreen: ScreenRender = (deps: ScreenDeps) => {
  const controller = deps.getController();
  if (controller === null) {
    deps.router.navigate('menu', true);
    return;
  }

  let disposed = false;
  let clockPaused = false;
  let updateCountdown: ((seconds: number | null) => void) | null = null;
  let distortion: DistortionOverlayHandle | null = null;

  /** 终章各席位的本地操作痕迹；热座换人时按席位各自保留，不串台。 */
  interface SeatUiState {
    draftSubmitted: boolean;
    forceTried: boolean;
    endorseTried: boolean;
  }
  const seatUi = new Map<number, SeatUiState>();
  const seatState = (playerId: number): SeatUiState => {
    let state = seatUi.get(playerId);
    if (state === undefined) {
      state = { draftSubmitted: false, forceTried: false, endorseTried: false };
      seatUi.set(playerId, state);
    }
    return state;
  };

  const render = (snapshot: MatchSnapshot): void => {
    if (disposed) {
      return;
    }
    if (snapshot.view.round !== NodeId.R13) {
      deps.router.navigate('game');
      return;
    }

    clockPaused = snapshot.clockPaused;
    const view = snapshot.view;
    const role = view.role === 'Parent' ? Role.Parent : view.role === 'Child' ? Role.Child : Role.Teacher;
    const screen = el('div', 'screen review-screen');

    distortion?.destroy();
    distortion = mountDistortionOverlay(screen, {
      stage: view.selfState.visualStage,
      weight: view.selfState.distortionWeight,
      lowStimulation: deps.getSettings().lowStimulation,
    });

    const background = el('div', 'scene-background');
    renderArt(background, scenePathFor(NodeId.R13, view.phase, role), '', '', { fit: 'cover' });
    screen.append(background);

    const header = el('header', 'review-header paper');
    header.append(el('h1', 'screen-title', snapshot.truthReveal ? '三年以后 · 同一件事' : '终章 · 填报志愿'));
    header.append(el('p', 'screen-subtitle', phaseText(view.phase)));
    const clock = el('span', 'countdown-slot');
    updateCountdown = createCountdown(clock);
    if (!snapshot.clockPaused) header.append(clock);
    if (snapshot.truthReveal && snapshot.playMode === 'solo_ai') {
      header.append(button('主菜单', 'btn btn-ghost', () => deps.router.navigate('menu')));
    }
    // 热座三人局在志愿博弈阶段沿用席位交接入口，否则只有进入终章的那一席能操作。
    if (snapshot.playMode === 'hotseat' && view.phase === 'VolunteerLockIn') {
      header.append(buildSeatTabs(snapshot, deps, controller));
    }
    screen.append(header);

    const ui = seatState(snapshot.activePlayerId);
    const body = el('main', 'review-main');
    body.append(buildRolePanel(snapshot, { draftSubmitted: ui.draftSubmitted }));
    body.append(buildStagePanel(snapshot, deps, {
      draftSubmitted: ui.draftSubmitted,
      forceTried: ui.forceTried,
      endorseTried: ui.endorseTried,
      submit: (intent) => {
        const result = controller.submit(intent);
        if (!result.isAccepted) {
          deps.toast(result.reason ?? '操作未通过校验。');
          return false;
        }
        return true;
      },
      onDraftSubmitted: () => {
        ui.draftSubmitted = true;
      },
      onForceTried: () => {
        ui.forceTried = true;
      },
      onEndorseTried: () => {
        ui.endorseTried = true;
      },
      onAdvance: () => controller.forceAdvance(),
      refresh: () => render(controller.getSnapshot()),
    }));
    screen.append(body);

    deps.root.replaceChildren(screen);
    updateCountdown(view.phaseEndsInSeconds);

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

  const unsubscribe = controller.subscribe(render);
  document.addEventListener('pointerdown', activateAudio);
  document.addEventListener('keydown', activateAudio);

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
  if (!clockPaused) frame = requestAnimationFrame(loop);

  return () => {
    disposed = true;
    unsubscribe();
    cancelAnimationFrame(frame);
    document.removeEventListener('pointerdown', activateAudio);
    document.removeEventListener('keydown', activateAudio);
    distortion?.destroy();
    distortion = null;
    audioDirector.stopScene();
  };
};

interface StageDeps {
  draftSubmitted: boolean;
  forceTried: boolean;
  endorseTried: boolean;
  submit(intent: PlayerIntent): boolean;
  onDraftSubmitted(): void;
  onForceTried(): void;
  onEndorseTried(): void;
  onAdvance(): void;
  refresh(): void;
}

/** 热座终章的席位交接标签（与对局主界面一致）。 */
function buildSeatTabs(
  snapshot: MatchSnapshot,
  deps: ScreenDeps,
  controller: LocalMatchController,
): HTMLElement {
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
    } else {
      tab.disabled = true;
    }
    seats.append(tab);
  }
  return seats;
}

function buildRolePanel(snapshot: MatchSnapshot, extra: { draftSubmitted: boolean }): HTMLElement {
  const panel = el('aside', 'review-side paper');
  const view = snapshot.view;
  const role = view.role === 'Parent' ? Role.Parent : view.role === 'Child' ? Role.Child : Role.Teacher;
  panel.append(el('h2', 'review-side-title', `${roleLabel(role)}的终章`));

  const rows = view.role === 'Parent'
    ? [
        ['家庭资金（K）', String(view.selfState.FUND_K)],
        ['社会体面 / 攀比焦虑', String(view.selfState.ANX_P)],
        ['愧疚与共情', String(view.selfState.EMP_P)],
      ]
    : view.role === 'Child'
      ? [
          ['自我认同', String(view.selfState.SELF)],
          ['心理防线', String(view.selfState.SAN)],
          ['亲子信任', String(view.selfState.TRUST_P)],
          ['师生信任', String(view.selfState.TRUST_T)],
        ]
      : [
          ['教学绩效', String(view.selfState.KPI_T)],
          ['教育初心', String(view.selfState.IDEAL_T)],
          ['职业倦怠', String(view.selfState.BURNOUT_T)],
        ];
  const grid = el('div', 'stat-grid');
  for (const [label, value] of rows) {
    const chip = el('div', 'stat-chip');
    chip.append(el('span', 'stat-label', label), el('span', 'stat-value', value));
    grid.append(chip);
  }
  panel.append(grid);
  if (snapshot.truthReveal) {
    panel.append(el('p', 'review-hint', snapshot.truthReveal.absent ? '这一年先停在这里。' :
      snapshot.truthReveal.admission.find(item => item.role === role)!.text));
    return panel;
  }

  if (view.role === 'Child') {
    panel.append(
      el('p', 'review-hint', extra.draftSubmitted ? '你已提交志愿草稿。' : '当你已经习惯了说“都行”，想坚持自己的选择就很难了。'),
    );
  } else if (view.role === 'Parent') {
    panel.append(el('p', 'review-hint', '强改锁死只能针对孩子已提交的自主志愿，并且会留下无法撤回的创伤。'));
  } else {
    panel.append(el('p', 'review-hint', '教育初心 ≥ 50 时，才能打出《尊重学生志向背书》。'));
  }
  return panel;
}

function buildStagePanel(
  snapshot: MatchSnapshot,
  deps: ScreenDeps,
  stage: StageDeps,
): HTMLElement {
  const view = snapshot.view;
  const panel = el('section', 'review-stage paper');
  switch (view.phase) {
    case 'ScoreReveal':
      panel.append(el('h2', 'stage-title', '放榜'));
      panel.append(el('p', 'stage-text', '高考成绩正在放榜。接下来是 60 秒的志愿锁死博弈——每一方都只能看到自己的桌面。'));
      break;
    case 'VolunteerLockIn':
      panel.append(el('h2', 'stage-title', '志愿锁死博弈'));
      panel.append(el('p', 'stage-text', '孩子提交草稿，家长可以强改，老师可以选择为升学率或为学生的志向背书。'));
      const actions = el('div', 'stage-actions vertical');
      if (view.role === 'Child') {
        actions.append(
          button('提交「坚持自我」志愿', 'btn btn-primary', () => {
            if (stage.submit({ intent: 'submitVolunteerOption', optionSelf: true })) {
              stage.onDraftSubmitted();
              stage.refresh();
            }
          }),
        );
        actions.append(
          button('提交「顺从安排」志愿', 'btn btn-secondary', () => {
            if (stage.submit({ intent: 'submitVolunteerOption', optionSelf: false })) {
              stage.onDraftSubmitted();
              stage.refresh();
            }
          }),
        );
      } else if (view.role === 'Parent') {
        actions.append(
          button(stage.forceTried ? '强改锁死已发动' : '强改锁死志愿', 'btn btn-danger', () => {
            if (stage.submit({ intent: 'forceLockVolunteer' })) {
              stage.onForceTried();
              stage.refresh();
            }
          }),
        );
        actions.append(el('p', 'field-hint', '此操作不可撤回，会同时扣除孩子的信任、自我认同与心理防线。'));
      } else {
        actions.append(
          button('《尊重学生志向》背书', 'btn btn-secondary', () => {
            if (stage.submit({ intent: 'endorseVolunteer', respectStudent: true })) {
              stage.onEndorseTried();
              stage.refresh();
            }
          }),
        );
        actions.append(
          button('为升学率背书', 'btn btn-danger', () => {
            if (stage.submit({ intent: 'endorseVolunteer', respectStudent: false })) {
              stage.onEndorseTried();
              stage.refresh();
            }
          }),
        );
      }
      panel.append(actions);
      break;
    case 'Epilogue_Settlement':
      panel.append(buildVerdictBlock(view.epilogueSettlement, view.admission?.absent));
      break;
    case 'R13_Epilogue_Review':
      panel.append(buildVerdictBlock(view.epilogueSettlement, view.admission?.absent));
      panel.append(buildTruthTimeline(snapshot.truthReveal));
      if (view.epilogueSettlement !== null) {
        panel.append(buildEchoCards(view.epilogueSettlement, snapshot.truthReveal));
      }
      break;
    default:
      panel.append(buildEndingBlock(snapshot, deps));
      break;
  }

  if (snapshot.lastRejectedReason !== null) {
    panel.append(el('p', 'rejection-note', `未通过：${snapshot.lastRejectedReason}`));
  }
  if (snapshot.canAdvance && view.phase !== 'Echo') {
    panel.append(
      button(view.phase === 'VolunteerLockIn' ? '确认志愿' : snapshot.truthReveal ? '收起回忆' : '继续', 'btn btn-primary btn-large', () => {
        stage.onAdvance();
      }),
    );
  }
  if (!snapshot.canAdvance && view.phase === 'VolunteerLockIn' && snapshot.clockPaused) {
    panel.append(el('p', 'field-hint', '倒计时归零后将自动进入结算。'));
  }
  return panel;
}

function buildVerdictBlock(verdict: EndingVerdict | null, absent = false): HTMLElement {
  const wrap = el('div', 'verdict-block');
  if (verdict === null) {
    wrap.append(el('p', 'stage-text', '等待结算…'));
    return wrap;
  }
  const definition = ENDING_CATALOG.get(verdict.endingId);
  const art = el('div', 'ending-art');
  renderArt(art, endingPath(verdict.endingId), definition.title, '', { fit: 'cover' });
  wrap.append(art);
  wrap.append(el('h2', 'ending-title', definition.title));
  wrap.append(el('p', 'ending-score', absent ? '这一年没有参加高考' : `高考成绩：${verdict.scoreGaokao} 分`));
  const chips = el('div', 'win-chips');
  chips.append(winChip('孩子', verdict.verdicts.winChild));
  chips.append(winChip('家长', verdict.verdicts.winParent));
  chips.append(winChip('班主任', verdict.verdicts.winTeacher));
  wrap.append(chips);
  wrap.append(el('p', 'ending-spectrum', `结局光谱：${spectrumName(definition.spectrum)}`));
  return wrap;
}

function buildEndingBlock(snapshot: MatchSnapshot, deps: ScreenDeps): HTMLElement {
  const wrap = el('div', 'ending-block');
  const verdict = snapshot.view.epilogueSettlement;
  if (verdict === null) {
    wrap.append(el('p', 'stage-text', '本局已经结束。'));
  } else {
    wrap.append(buildVerdictBlock(verdict, snapshot.truthReveal?.absent));
    if (snapshot.truthReveal) wrap.append(buildTruthTimeline(snapshot.truthReveal));
    wrap.append(buildEchoCards(verdict, snapshot.truthReveal));
    if (needsSupportBanner(verdict.endingId)) {
      wrap.append(
        el(
          'p',
          'support-banner',
          '如果你或身边的人正在经历类似的压力与痛苦，请优先寻求专业心理支持：可联系学校心理老师、当地心理援助热线或可信赖的成年人。你不需要独自扛下这一切。',
        ),
      );
    }
  }
  const actions = el('div', 'stage-actions');
  actions.append(button('返回主菜单', 'btn btn-primary', () => deps.router.navigate('menu')));
  actions.append(button('结局图鉴', 'btn btn-secondary', () => deps.router.navigate('endings')));
  wrap.append(actions);
  return wrap;
}

function buildTruthTimeline(reveal: TruthRevealPayloadView | null): HTMLElement {
  const wrap = el('section', 'truth-timeline');
  wrap.append(el('h3', 'truth-title', '真相时间轴'));
  if (reveal === null || reveal.rows.length === 0) {
    wrap.append(el('p', 'stage-text', '真相时间轴尚未解锁。'));
    return wrap;
  }
  if (reveal.admission.length) {
    const form = el('div', 'truth-cells memory-voices');
    for (const item of reveal.admission) {
      const cell = el('section', 'truth-cell');
      cell.append(el('strong', 'truth-cell-title', roleLabel(item.role)), el('p', '', item.text));
      form.append(cell);
    }
    wrap.append(el('h4', '', '志愿提交前'), form);
  }
  wrap.append(el('p', 'truth-outcome', reveal.outcome));
  const rows = reveal.rows;
  const swing = (i: number) => {
    const before = rows[i - 1]?.child;
    const after = rows[i]?.child;
    if (!before || !after) return 0;
    return Math.abs(after.trustP - before.trustP) + Math.abs(after.trustT - before.trustT);
  };
  const first = rows.find((_, i) => swing(i) >= 5) ?? rows[0]!;
  const turningPoint = rows.filter(r => r !== first).sort((a,b) =>
    (b.conflicts.length - a.conflicts.length) * 500 + swing(rows.indexOf(b)) - swing(rows.indexOf(a)))[0];
  const decision = rows.find(r => r.node === NodeId.R3) ?? rows.at(-1)!;
  const memories = [...new Set([first, turningPoint, decision, rows.at(-1), ...rows])].filter(r => !!r).slice(0,3);
  const archive = el('details', 'record-book');
  archive.append(el('summary', '', '翻看每个学期的经历和数字'));
  const scroller = el('div', 'truth-scroll');
  for (const row of reveal.rows) {
    const item = el('article', 'truth-row');
    const head = el('header', 'truth-row-head');
    head.append(el('span', 'truth-node', TIMELINE.standardName(row.node)));
    if (row.score) head.append(el('span','truth-phase',row.score));
    const voices = el('div', 'truth-cells memory-voices');
    for (const experience of row.experiences) {
      const note = el('section', 'truth-cell');
      note.append(el('strong','truth-cell-title',roleLabel(experience.role)));
      const detail = decisionDetail(row.node, experience.role, experience.option);
      for (const line of [experience.event, detail, experience.speech, experience.action]) {
        if (line) note.append(el('p','',line));
      }
      voices.append(note);
    }
    item.append(head, voices);
    for (const conflict of row.conflicts) item.append(el('p','incident-line',incidentLines[conflict] ?? conflict));
    if (memories.includes(row)) wrap.append(item.cloneNode(true));

    const cells = el('div', 'truth-cells');
    cells.append(
      truthCell('家长', row.parent === null ? null : [
        ['资金', `${formatNumber(row.parent.fundK)}K`],
        ['攀比焦虑', formatNumber(row.parent.anxP)],
        ['愧疚共情', formatNumber(row.parent.empP)],
        ['外部压力', formatNumber(row.parent.extP)],
      ]),
      truthCell('孩子', row.child === null ? null : [
        ['学业', formatNumber(row.child.aca)],
        ['排名', row.child.rank === null ? '—' : String(row.child.rank)],
        ['心理防线', formatNumber(row.child.san)],
        ['自我认同', formatNumber(row.child.self)],
        ['亲子信任', formatNumber(row.child.trustP)],
        ['师生信任', formatNumber(row.child.trustT)],
        ['创伤', formatNumber(row.child.trauma)],
      ]),
      truthCell('班主任', row.teacher === null ? null : [
        ['教学绩效', formatNumber(row.teacher.kpiT)],
        ['职业倦怠', formatNumber(row.teacher.burnoutT)],
        ['教育初心', formatNumber(row.teacher.idealT)],
        ['关注度', formatNumber(row.teacher.attnT)],
      ]),
    );
    item.append(cells);
    scroller.append(item);
  }
  archive.append(scroller);
  wrap.append(archive);
  return wrap;
}

function truthCell(title: string, metrics: readonly (readonly [string, string])[] | null): HTMLElement {
  const cell = el('div', 'truth-cell');
  cell.append(el('span', 'truth-cell-title', title));
  if (metrics === null) {
    cell.append(el('span', 'truth-metric muted', '本回合无数据'));
    return cell;
  }
  for (const [label, value] of metrics) {
    const metric = el('span', 'truth-metric');
    metric.append(el('em', '', label), el('b', '', value));
    cell.append(metric);
  }
  return cell;
}

function buildEchoCards(verdict: EndingVerdict, reveal: TruthRevealPayloadView | null): HTMLElement {
  const wrap = el('div', 'echo-section');
  const [object, ...stories] = echoes[verdict.endingId];
  wrap.append(el('h3', 'echo-title', '十年后 · ' + object));
  const grid = el('div', 'echo-grid');
  for (const role of [Role.Child, Role.Parent, Role.Teacher]) {
    const position = [Role.Child, Role.Parent, Role.Teacher].indexOf(role);
    const id = reveal?.echoIds[position];
    const index = id ? Number(id.slice(-1)) : echoIndexFor(role, verdict.endingId, verdict.verdicts.winChild, verdict.verdicts.winTeacher);
    const card = el('figure', 'echo-card');
    const art = el('div', 'echo-art');
    const image = artImage(echoPath(role, index), `${roleLabel(role)}的十年后回响`, 'echo-img', { fit: 'cover' });
    if (image !== null) {
      art.append(image);
    } else {
      art.append(el('div', 'art-fallback', roleLabel(role)));
    }
    card.append(art);
    card.append(el('figcaption', 'echo-caption', roleLabel(role) + ' · ' + stories[position]));
    grid.append(card);
  }
  wrap.append(grid);
  return wrap;
}

function winChip(label: string, win: boolean): HTMLElement {
  return el('span', `win-chip${win ? ' win' : ''}`, `${label}：${win ? '达成' : '未达成'}`);
}

function spectrumName(spectrum: EndingSpectrum): string {
  switch (spectrum) {
    case EndingSpectrum.S:
      return 'S · 破窗和解';
    case EndingSpectrum.A:
      return 'A · 体面成功';
    case EndingSpectrum.B:
      return 'B · 迟来清醒';
    default:
      return 'C · 失语代价';
  }
}

function needsSupportBanner(endingId: EndingId): boolean {
  return endingId === EndingId.END_2A || endingId === EndingId.END_2B || endingId === EndingId.END_2C || endingId === EndingId.END_6A;
}

function phaseText(phase: string): string {
  switch (phase) {
    case 'ScoreReveal':
      return '成绩放榜';
    case 'VolunteerLockIn':
      return '志愿锁死博弈 · 60 秒';
    case 'Epilogue_Settlement':
      return '双层终局结算';
    case 'R13_Epilogue_Review':
      return '真相复盘';
    default:
      return '十年后回响';
  }
}
