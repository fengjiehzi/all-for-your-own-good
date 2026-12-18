import { roleName } from '../drama/dramaModels';
import { decisionDetail } from '../drama/decisions';
import { incidentLines } from '../drama/chapters';
import { NodeId, Role, RULES, StatCode, TIMELINE, kpiRedline } from '../core/contracts';
import type { ProjectedView } from '../core/projection/projectedViews';
import type { ChallengeRecord } from '../app/localMatchController';
import { applyArt, artUrl, iconPath, propIdFor, propPath, statIconName } from '../art/artCatalog';
import { button, el } from '../screens/dom';
import { CHALLENGE_META } from './challengeCatalog';

export type PhoneTab = 'chat' | 'grades' | 'schedule';

export interface PhoneOpenOptions {
  view: ProjectedView;
  viewRole: Role;
  challengeRecords: readonly ChallengeRecord[];
  roundChallengeCount: number;
  initialTab?: PhoneTab;
  time: string;
  decisions: { label: string; choose: () => void }[];
  onPlan?: () => void;
  sceneProp?: { title: string; body: string; propArtId: string | null } | null;
}

const STAT_LABEL_MAP: Record<number, string> = {
  [StatCode.ACA]: '学业实力',
  [StatCode.RANK]: '班级排名',
  [StatCode.MOD]: '考试发挥',
  [StatCode.SAN]: '心理防线',
  [StatCode.SELF]: '自我认同',
  [StatCode.STA]: '精力值',
  [StatCode.TRUST_P]: '亲子信任',
  [StatCode.TRUST_T]: '师生信任',
  [StatCode.TRAUMA]: '创伤烙印',
  [StatCode.FUND]: '家庭资金',
  [StatCode.ANX_P]: '攀比焦虑',
  [StatCode.EMP_P]: '愧疚共情',
  [StatCode.EXT_P]: '外部压力',
  [StatCode.KPI_T]: '教学绩效',
  [StatCode.BURNOUT_T]: '职业倦怠',
  [StatCode.IDEAL_T]: '教育初心',
  [StatCode.ATTN_T]: '关注配额',
};

export function formatChallengeDeltas(deltas: ReadonlyArray<{ code: StatCode; delta: number }>): string {
  return deltas
    .map((item) => {
      const name = STAT_LABEL_MAP[item.code] ?? '状态';
      const sign = item.delta > 0 ? '+' : '';
      return `${name} ${sign}${item.delta}`;
    })
    .join(' · ');
}

/**
 * 弹出左下角随身载体面板：
 * - 孩子视角（高中生没有手机）：拟物手写带锁笔记本（传闻与纸条 / 成绩条与红榜 / 倒计时与打卡）
 * - 家长 / 班主任视角（成年人）：拟物智能手机（微信家长群 / 校内通成绩 / 日程与挑战）
 */
export function openPhoneOverlay(options: PhoneOpenOptions): { close: () => void } {
  let activeTab: PhoneTab = options.initialTab ?? 'chat';
  const isStudentNotebook = options.viewRole === Role.Child;

  const overlay = el('div', 'explore-modal-overlay phone-overlay');
  const device = el('section', isStudentNotebook ? 'notebook-device' : 'phone-device');
  device.setAttribute('role', 'dialog');
  device.setAttribute('aria-modal', 'true');
  device.setAttribute('aria-label', isStudentNotebook ? '随身加密笔记本' : '随身手机');

  if (isStudentNotebook) {
    const spine = el('div', 'notebook-top-band');
    spine.append(
      el('span', '', '高中文理通用 · 随身手账'),
      el('span', '', `${NodeId[options.view.round]} · ${TIMELINE.standardName(options.view.round)}`),
    );
    device.append(spine);
  } else {
    const statusBar = el('div', 'phone-statusbar');
    statusBar.append(
      el('span', 'phone-carrier', '中国移动 4G'),
      el('span', 'phone-time', NodeId[options.view.round] + ' · ' + options.time),
      el('span', 'phone-battery', '62%'),
    );
    device.append(statusBar);
  }

  const head = el('header', isStudentNotebook ? 'notebook-head' : 'phone-head');
  const title = el('h3', 'phone-title', isStudentNotebook ? '随身笔记本' : '随身手机');
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'phone-close';
  closeBtn.textContent = isStudentNotebook ? '合上本子' : '收起';
  head.append(title, closeBtn);

  const body = el('div', isStudentNotebook ? 'phone-body is-notebook-paper' : 'phone-body');
  const tabbar = el('nav', isStudentNotebook ? 'phone-tabbar is-notebook-tabs' : 'phone-tabbar');

  const tabs: Array<{ id: PhoneTab; label: string }> = isStudentNotebook
    ? [
        { id: 'chat', label: '耳闻与纸条' },
        { id: 'grades', label: '夹页成绩条' },
        { id: 'schedule', label: '倒计时与打卡' },
      ]
    : [
        { id: 'chat', label: '微信 / 家长群' },
        { id: 'grades', label: '成绩红榜' },
        { id: 'schedule', label: options.viewRole === Role.Parent ? '家庭日程' : '教学日程' },
      ];

  const tabButtons = new Map<PhoneTab, HTMLButtonElement>();

  const renderTab = (): void => {
    body.replaceChildren();
    for (const [id, btn] of tabButtons) {
      btn.classList.toggle('is-active', id === activeTab);
    }

    if (activeTab === 'chat') {
      title.textContent = isStudentNotebook ? '随身笔记 · 耳闻与纸条' : '微信 · 家校消息';
      renderChatTab(body, options, isStudentNotebook);
      for (const decision of options.decisions) {
        body.append(button(decision.label, 'btn btn-ghost', () => { close(); decision.choose(); }));
      }
      return;
    }
    if (activeTab === 'grades') {
      title.textContent = isStudentNotebook ? '随身笔记 · 成绩条与红榜' : '校内通 · 成绩与红榜';
      renderGradesTab(body, options);
      return;
    }
    title.textContent = isStudentNotebook ? '随身笔记 · 高考倒计时' : '备忘录 · 三年日程';
    if (options.onPlan) body.append(button('自由安排今晚的事', 'btn btn-primary', () => { close(); options.onPlan?.(); }));
    renderScheduleTab(body, options);
  };

  for (const tab of tabs) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'phone-tab';
    btn.textContent = tab.label;
    btn.addEventListener('click', () => {
      activeTab = tab.id;
      renderTab();
    });
    tabButtons.set(tab.id, btn);
    tabbar.append(btn);
  }

  device.append(head, body, tabbar);
  overlay.append(device);

  const close = (): void => {
    document.removeEventListener('keydown', onKeyDown);
    overlay.remove();
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  };

  closeBtn.addEventListener('click', close);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) {
      close();
    }
  });
  document.addEventListener('keydown', onKeyDown);
  renderTab();
  document.body.append(overlay);
  return { close };
}

function renderChatTab(container: HTMLElement, options: PhoneOpenOptions, isStudentNotebook: boolean): void {
  const { view } = options;

  const groupNotice = el('div', isStudentNotebook ? 'notebook-memo-card' : 'phone-notice-card');
  groupNotice.append(
    el('div', 'phone-notice-tag', isStudentNotebook ? '夹在扉页的黑板抄录' : '家校联系记录'),
    el(
      'p',
      'phone-notice-text',
      isStudentNotebook
        ? TIMELINE.standardName(view.round) + ' · 成绩条夹在下一页。我听到的话，记在这里。'
        : TIMELINE.standardName(view.round) + ' · 家校私聊只有收发双方可见。',
    ),
  );
  container.append(groupNotice);

  const feed = el('div', 'phone-chat-list');

  if (view.role === 'Child') {
    const parentTone = view.parentObserved?.perceivedTone;
    if (parentTone !== null && parentTone !== undefined && parentTone.length > 0) {
      feed.append(chatBubble('记 · 家里气氛', `最近饭桌上能感觉到家长语气偏「${parentTone}」。`, false));
    }
    if (view.parentObserved?.doorKnockWarning === true) {
      feed.append(chatBubble('记 · 门外动静', '客厅里刚刚传来脚步声，今晚可能会顺路敲门看看你在干嘛。', false));
    }
    const teacherTag = view.teacherObserved?.attentionFeelTag;
    if (teacherTag !== null && teacherTag !== undefined && teacherTag.length > 0) {
      feed.append(chatBubble('记 · 班主任动向', `最近在班里感受到的关注度：${teacherTag}`, false));
    }
  } else if (view.role === 'Parent') {
    if (view.round === NodeId.R1) {
      const photo = el('div', 'phone-report-photo');
      applyArt(photo, propPath('report_card'), { fit: 'contain', alt: '林思远妈妈发来的成绩条' });
      const message = chatBubble('家长群 · 林思远妈妈', '最后那道函数题，孩子回家又做了一遍。这次总算做对了。', false);
      message.append(photo);
      feed.append(message);
      if (view.memories?.at(-1)?.option === 'A') feed.append(chatBubble('我 → 孩子', '已转发成绩条', true));
    }
    if (view.teacherObserved?.publicNotice) {
      feed.append(chatBubble('班主任 · 群公告', view.teacherObserved.publicNotice, false));
    }
    if (view.childObserved?.behaviorTag) {
      feed.append(chatBubble('客厅观察记录', `孩子近期表现标签：${view.childObserved.behaviorTag}`, true));
    }
  } else if (view.role === 'Teacher') {
    feed.append(
      chatBubble(
        '年级组教务通知',
        `重点班考核指标持续追踪中。今天还可以安排 ${view.selfState.ATTN_T} 份工作。`,
        false,
      ),
    );
  }

  for (const memory of [...(view.memories ?? [])].reverse()) {
    const date = TIMELINE.standardName(memory.round);
    for (const message of view.messages ?? []) {
      if (message.round !== memory.round) continue;
      const self = message.sender === Role[view.role];
      const from = self ? '我' : roleName(message.sender);
      const context = message.private ? '私信' : isStudentNotebook && !self ? '听见' : '';
      const text = message.distortion === 2 ? '「' + message.text + '」' : message.text;
      const effect = message.changes?.length ? '　' + message.changes.join(' · ') : '';
      feed.append(chatBubble([date, context, from].filter(Boolean).join(' · '), text + effect, self));
    }
    if (memory.changes.length) feed.append(chatBubble(date + ' · 今晚合计', memory.changes.join(' · '), true));
    for (const outcome of memory.incidents) feed.append(chatBubble(date, incidentLines[outcome] ?? outcome, true));
  }
  if (!feed.childElementCount) {
    feed.append(chatBubble(isStudentNotebook ? '空白页' : '消息', '这页还空着。', false));
  }
  container.append(feed);
}

function chatBubble(sender: string, text: string, self: boolean): HTMLElement {
  const row = el('div', `phone-chat-item${self ? ' is-self' : ''}`);
  row.append(el('span', 'phone-chat-sender', sender), el('div', 'phone-chat-bubble', text));
  return row;
}

function renderGradesTab(container: HTMLElement, options: PhoneOpenOptions): void {
  const reports = options.view.reports ?? [];
  if (!reports.length) container.append(el('p', 'phone-muted', '第一张成绩条还没发下来。'));
  for (const r of [...reports].reverse()) {
    const card = el('div', 'phone-card');
    card.append(el('h4','phone-card-title',TIMELINE.standardName(r.round)), kvRow('成绩', r.score),
      kvRow('班级排名', '第 ' + r.rank + ' 名 / 50 人'), kvRow('林思远', '第 ' + r.peerRank + ' 名'),
      el('p','phone-muted',r.comment));
    for (const record of options.challengeRecords) {
      if (record.round !== r.round) continue;
      const academic = record.deltas.filter(d => d.code === StatCode.ACA || d.code === StatCode.MOD);
      if (academic.length) card.append(kvRow(CHALLENGE_META[record.challengeId]?.title ?? record.summary, formatChallengeDeltas(academic)));
    }
    container.append(card);
  }
}

function renderScheduleTab(container: HTMLElement, options: PhoneOpenOptions): void {
  const { view, challengeRecords, roundChallengeCount } = options;
  const progress = el('div', 'phone-card');
  const currentNum = Math.min(13, Math.max(0, view.round));
  progress.append(
    el('h4', 'phone-card-title', `高中三年进度：${NodeId[view.round]} / R13`),
    kvRow('当前节点', TIMELINE.standardName(view.round)),
    view.role === 'Child' ? kvRow('本回合挑战检定额度', `已结算 ${roundChallengeCount} / 2 次`)
      : view.role === 'Parent' ? kvRow('家庭余额', view.selfState.FUND_K * 1000 + ' 元')
        : kvRow('关注配额', view.selfState.ATTN_T + ' 格'),
  );
  const barWrap = el('div', 'phone-progress-track');
  const barFill = el('div', 'phone-progress-fill');
  barFill.style.width = `${Math.round((currentNum / 13) * 100)}%`;
  barWrap.append(barFill);
  progress.append(barWrap);
  container.append(progress);
  if (view.role !== 'Child') return;

  const listCard = el('div', 'phone-card');
  listCard.append(el('h4', 'phone-card-title', '场景挑战检定战绩'));
  if (challengeRecords.length === 0) {
    listCard.append(
      el(
        'p',
        'phone-muted',
        '试试卧室书桌、教室课桌或考场答题卡，每回合最多结算 2 次。躲查房在今晚偷画遇到查房时单独判定。',
      ),
    );
  } else {
    for (const record of [...challengeRecords].reverse()) {
      const meta = CHALLENGE_META[record.challengeId];
      const row = el('div', 'phone-challenge-row');
      const gradeLabel = record.grade === 'great' ? '优秀' : record.grade === 'ok' ? '合格' : '失误';
      row.append(
        el('div', 'phone-challenge-head', `${NodeId[record.round]} · ${meta?.title ?? record.challengeId} [${gradeLabel}]`),
        el('div', 'phone-challenge-delta', formatChallengeDeltas(record.deltas)),
      );
      listCard.append(row);
    }
  }
  container.append(listCard);
}

function kvRow(label: string, value: string): HTMLElement {
  const row = el('div', 'phone-kv');
  row.append(el('span', 'phone-kv-label', label), el('span', 'phone-kv-value', value));
  return row;
}

/** 左下角「状态（个人档案）」弹窗。 */
export function openStatusModal(
  view: ProjectedView,
  challengeRecords: readonly ChallengeRecord[],
  roundChallengeCount: number,
): { close: () => void } {
  const overlay = el('div', 'explore-modal-overlay');
  const panel = el('section', 'drawer-paper-modal');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');

  const head = el('header', 'drawer-modal-head');
  head.append(
    el('h2', 'drawer-modal-title', `个人档案 · ${view.role === 'Child' ? '孩子端' : view.role === 'Parent' ? '家长端' : '班主任端'}`),
  );
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'drawer-modal-close';
  closeBtn.textContent = '×';
  head.append(closeBtn);

  const body = el('div', 'drawer-modal-body');

  const grid = el('div', 'status-meter-grid');
  for (const item of detailedStats(view)) {
    const card = el('div', `status-meter-card${item.warn ? ' is-warn' : ''}`);
    const top = el('div', 'status-meter-top');
    const icon = el('div', 'status-meter-icon');
    applyArt(icon, iconPath(statIconName(item.code)), { fit: 'contain' });
    top.append(icon, el('span', 'status-meter-name', item.label), el('strong', 'status-meter-val', item.value));
    card.append(top);
    if (item.pct !== null) {
      const track = el('div', 'status-meter-track');
      const fill = el('div', 'status-meter-fill');
      fill.style.width = `${Math.max(0, Math.min(100, item.pct))}%`;
      track.append(fill);
      card.append(track);
    }
    if (item.note.length > 0) {
      card.append(el('span', 'status-meter-note', item.note));
    }
    grid.append(card);
  }
  body.append(grid);

  const biasName = view.biasLevel === 2 ? '中度认知失真' : view.biasLevel === 3 ? '重度认知失真' : '轻度视角滤镜';
  const metaBox = el('div', 'status-meta-box');
  metaBox.append(
    el('p', '', `当前滤镜：${biasName} · 视觉异化 Lv.${view.selfState.visualStage}`),
  );
  if (view.role === 'Child') metaBox.append(el('p', '', `本回合场景挑战检定：已完成 ${roundChallengeCount} / 2 次（本局累计 ${challengeRecords.length} 次）`));
  body.append(metaBox);

  panel.append(head, body);
  overlay.append(panel);

  const close = (): void => {
    document.removeEventListener('keydown', onKeyDown);
    overlay.remove();
  };
  const onKeyDown = (event: KeyboardEvent): void => {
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
  document.addEventListener('keydown', onKeyDown);
  document.body.append(overlay);
  return { close };
}

/** 左下角「物品（书包 / 抽屉）」弹窗。 */
export function openInventoryModal(
  view: ProjectedView,
  currentProp: { title: string; body: string; propArtId: string | null } | null,
): { close: () => void } {
  const overlay = el('div', 'explore-modal-overlay');
  const panel = el('section', 'drawer-paper-modal');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');

  const head = el('header', 'drawer-modal-head');
  head.append(el('h2', 'drawer-modal-title', view.role === 'Child' ? '书包与抽屉物品' : '随身物件与单据'));
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'drawer-modal-close';
  closeBtn.textContent = '×';
  head.append(closeBtn);

  const body = el('div', 'drawer-modal-body');
  const list = el('div', 'inventory-grid');

  const entries: Array<{ title: string; desc: string; artId: string | null }> = [];
  if (currentProp !== null) {
    entries.push({
      title: `${currentProp.title}（本幕道具）`,
      desc: currentProp.body,
      artId: currentProp.propArtId ?? propIdFor(currentProp.title, currentProp.body),
    });
  }
  if (view.role === 'Child') {
    const drawerItems = view.secretDrawer?.items ?? [];
    for (const raw of drawerItems) {
      entries.push({
        title: raw,
        desc: '收在书包夹层或抽屉深处的私人物件，只有你自己知道它有多重要。',
        artId: propIdFor(raw, raw),
      });
    }
    if (entries.length === 0) {
      entries.push(
        {
          title: '红蓝笔错题本',
          desc: '高中三年最厚的一本笔记，夹着几页折叠起来的月考卷。',
          artId: 'mistake_notebook',
        },
        {
          title: '没上锁的速写本',
          desc: '压在教辅最底下的旧本子，偶尔深夜会翻开画两笔。',
          artId: 'sketchbook',
        },
      );
    }
  } else if (view.role === 'Parent') {
    entries.push(
      { title: '家用收支账本', desc: '记着房贷、生活开销和每一笔补习班收据。', artId: 'family_ledger' },
      { title: '补习班缴费单', desc: '折得整整齐齐放在包内侧。', artId: 'tutoring_receipt' },
    );
  } else {
    entries.push(
      { title: '红笔花名册', desc: '写满重点班名次起伏与约谈记号。', artId: 'redpen_roster' },
      { title: '教研组教案本', desc: '夹着一叠刚印好的模考分析表。', artId: 'lesson_plan' },
    );
  }

  const papers: Record<number, string> = {
    [NodeId.R1]: '第一次考试的卷子', [NodeId.R2]: '寒假日历',
    [NodeId.R3]: '签过字的选科确认表', [NodeId.R10]: '百日誓师的家书',
  };
  for (const memory of view.memories ?? []) {
    const title = papers[memory.round];
    if (!title || !memory.option) continue;
    const desc = decisionDetail(memory.round, Role[view.role], memory.option);
    entries.push({ title, desc, artId: memory.round === NodeId.R3 ? 'application_form' : propIdFor(title, desc) });
  }

  for (const item of entries) {
    const card = el('div', 'inventory-card');
    const thumb = el('div', 'inventory-thumb');
    const path = item.artId !== null ? propPath(item.artId) : null;
    if (path !== null && artUrl(path) !== null) {
      applyArt(thumb, path, { fit: 'contain', alt: item.title });
    } else {
      applyArt(thumb, iconPath('status_locked'), { fit: 'contain', alt: item.title });
    }
    const text = el('div', 'inventory-text');
    text.append(el('h4', 'inventory-name', item.title), el('p', 'inventory-desc', item.desc));
    card.append(thumb, text);
    list.append(card);
  }
  body.append(list);

  panel.append(head, body);
  overlay.append(panel);

  const close = (): void => {
    document.removeEventListener('keydown', onKeyDown);
    overlay.remove();
  };
  const onKeyDown = (event: KeyboardEvent): void => {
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
  document.addEventListener('keydown', onKeyDown);
  document.body.append(overlay);
  return { close };
}

interface DetailedStat {
  code: string;
  label: string;
  value: string;
  pct: number | null;
  warn: boolean;
  note: string;
}

function detailedStats(view: ProjectedView): DetailedStat[] {
  if (view.role === 'Child') {
    const s = view.selfState;
    return [
      { code: 'SAN', label: '心理防线', value: `${s.SAN}/100`, pct: s.SAN, warn: s.SAN < RULES.child.sanNumbBelow, note: s.SAN < RULES.child.sanAphasiaBelow ? '过载失语预警' : s.SAN < RULES.child.sanNumbBelow ? '偏低，需要喘息' : s.SAN < RULES.child.sanTenseBelow ? '有些紧绷' : '情绪尚稳' },
      { code: 'STA', label: '精力值', value: `${s.STA}/100`, pct: s.STA, warn: s.STA < RULES.actionPoints.childExhaustedBelow, note: '今晚可安排 ' + s.MAX_AP + ' 格时间' },
      { code: 'SELF', label: '自我认同', value: `${s.SELF}/100`, pct: s.SELF, warn: s.SELF < 35, note: s.SELF < 35 ? '容易沦为空心刷题' : '仍保留自己的想法' },
      { code: 'TRUST_P', label: '亲子信任', value: `${s.TRUST_P}/100`, pct: s.TRUST_P, warn: s.TRUST_P < 40, note: '影响沟通损耗与和解可能' },
      { code: 'TRUST_T', label: '师生信任', value: `${s.TRUST_T}/100`, pct: s.TRUST_T, warn: s.TRUST_T < 35, note: '影响老师指导与托底' },
      { code: 'TRAUMA', label: '创伤烙印', value: `${s.TRAUMA} 层`, pct: s.TRAUMA * 10, warn: s.TRAUMA >= 3, note: s.TRAUMA >= 5 ? '终局将锁死学生胜出' : '深层心理印记' },
    ];
  }
  if (view.role === 'Parent') {
    const s = view.selfState;
    return [
      { code: 'FUND', label: '家庭资金', value: `${s.FUND_K}K`, pct: null, warn: s.FUND_K < 0, note: s.FUND_K < 0 ? '债务危机' : '家庭可支配结余' },
      { code: 'ANX_P', label: '攀比焦虑', value: `${s.ANX_P}/100`, pct: s.ANX_P, warn: s.ANX_P >= 70, note: '越高越容易失控施压' },
      { code: 'EMP_P', label: '愧疚共情', value: `${s.EMP_P}/100`, pct: s.EMP_P, warn: false, note: '影响觉醒与让步可能' },
      { code: 'EXT_P', label: '外部压力', value: `${s.EXT_P}/100`, pct: s.EXT_P, warn: s.EXT_P >= 70, note: '职场、房贷与家族压力' },
    ];
  }
  const s = view.selfState;
  return [
    { code: 'KPI_T', label: '教学绩效', value: `${s.KPI_T}/100`, pct: s.KPI_T, warn: s.KPI_T < kpiRedline(view.round), note: '学年考核线 ' + kpiRedline(view.round) + ' · 毕业目标 ' + RULES.teacher.kpiWinAt },
    { code: 'BURNOUT_T', label: '职业倦怠', value: `${s.BURNOUT_T}/100`, pct: s.BURNOUT_T, warn: s.BURNOUT_T >= 70, note: '行政与家长群消耗' },
    { code: 'IDEAL_T', label: '教育初心', value: `${s.IDEAL_T}/100`, pct: s.IDEAL_T, warn: s.IDEAL_T <= 25, note: '低至 25 将触发初心枯竭' },
    { code: 'ATTN_T', label: '关注配额', value: `${s.ATTN_T} AP`, pct: (s.ATTN_T / 3) * 100, warn: false, note: '每回合可分配的关注精力' },
  ];
}
