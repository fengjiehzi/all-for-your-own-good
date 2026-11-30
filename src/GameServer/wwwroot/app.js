'use strict';

const $ = (selector) => document.querySelector(selector);

const TURN_PHASES = [
  ['System', '1 通报'],
  ['Communication', '2 沟通'],
  ['SecretAction', '3 暗置'],
  ['RevealAndResolution', '4 翻牌'],
  ['ExamAndRanking', '5 大考'],
  ['Aftermath', '6 余韵'],
];

const EPILOGUE_PHASES = [
  ['ScoreReveal', '1 放榜'],
  ['VolunteerLockIn', '2 志愿'],
  ['Settlement', '3 结算'],
  ['TruthReview', '4 复盘'],
  ['Echo', '5 回响'],
];

const STAT_LABELS = {
  ACA: '学业', RANK: '排名', MOD: '发挥', SAN: '心理', SELF: '自我', STA: '精力',
  TRUST_P: '亲子', TRUST_T: '师生', TRAUMA: '创伤', FUND: '资金', ANX_P: '焦虑',
  EMP_P: '共情', EXT_P: '外压', KPI_T: '绩效', BURNOUT_T: '倦怠', IDEAL_T: '初心', ATTN_T: '关注',
};

const CHANNEL_NAMES = {
  TrackA: '客厅餐桌 / 家长会公屏',
  TrackB: '家校微信私聊',
  TrackC: '孩子暗箱层',
  TrackAHome: '独立家庭客厅公屏',
  TrackAExt: '五人班级微信家长群',
  TrackBDual: '家校双线私聊',
  TrackCPeer: '同桌传纸条 / 课间私聊',
};

const COMBINATION_LABELS = {
  Comb1_AllWin: '三方全赢',
  Comb2_AllLose: '三方全输',
  Comb3_ChildOnly: '仅孩子赢',
  Comb4_ParentOnly: '仅家长赢',
  Comb5_TeacherOnly: '仅老师赢',
  Comb6_ParentTeacher: '家长与老师赢',
  Comb7_ChildParent: '孩子与家长赢',
  Comb8_ChildTeacher: '孩子与老师赢',
};

const PARENT_TRACK_LABELS = {
  None: '未走上家长胜利轨道',
  P1_PrestigeScore: 'P1 · 世俗名校达标',
  P2_FamilyAwakening: 'P2 · 家庭觉醒与亲情达标',
};

let roomId = null;
let state = null;
let auto = false;
let busy = false;
let renderedSig = '';
let lastPhaseKey = '';
let lastRound = '';

const ui = {
  plans: {},
  chosen: {},
  tutorTier: {},
  diary: {},
};

// ---------- 基础工具 ----------

function esc(value) {
  return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

function signed(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  const text = Number.isInteger(n) ? String(n) : n.toFixed(1);
  return n >= 0 ? `+${text}` : text;
}

function num(value) {
  if (value === null || value === undefined || value === '') return '—';
  const n = Number(value);
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function clampPct(value) {
  const n = Number(value);
  return Math.max(0, Math.min(100, Number.isFinite(n) ? n : 0));
}

function roleClass(role) {
  return role === 'Parent' ? 'parent' : role === 'Child' ? 'child' : 'teacher';
}

function biasNumber(level) {
  return level === 'Severe' ? 3 : level === 'Moderate' ? 2 : 1;
}

function playerOf(id) {
  return state.players.find((player) => player.playerId === id);
}

function playerLabel(id) {
  const player = playerOf(id);
  if (!player) return `席位 ${id}`;
  return player.family && player.family !== '-' ? `${player.roleName}·家庭${player.family}` : player.roleName;
}

function viewOf(playerId) {
  return state.views.find((view) => view.playerId === playerId);
}

function apOf(playerId) {
  const entry = state.ap.find((item) => item.playerId === playerId);
  return entry ? entry.budget : 3;
}

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.remove('hidden');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.add('hidden'), 3200);
}

// ---------- 服务端调用 ----------

async function startGame() {
  const seed = Number($('#seed').value) || 2026;
  const button = $('#startBtn');
  button.disabled = true;
  try {
    const response = await fetch('/api/solo/new', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 3, seed }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const info = await response.json();
    roomId = info.roomId;
    state = null;
    renderedSig = '';
    lastPhaseKey = '';
    lastRound = '';
    ui.plans = {};
    ui.chosen = {};
    ui.tutorTier = {};
    ui.diary = {};
    auto = false;
    $('#boot').classList.add('hidden');
    $('#game').classList.remove('hidden');
    await refresh();
  } catch (error) {
    toast(`创建对局失败：${error.message}`);
  } finally {
    button.disabled = false;
  }
}

async function refresh() {
  if (!roomId) return;
  const response = await fetch(`/api/solo/${roomId}/state`);
  if (!response.ok) {
    toast(`读取状态失败：HTTP ${response.status}`);
    return;
  }
  state = await response.json();
  render();
}

async function sendIntent(playerId, intent) {
  if (busy || !roomId) return;
  busy = true;
  try {
    const response = await fetch(`/api/solo/${roomId}/intent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId, intent }),
    });
    if (!response.ok) {
      toast(`提交失败：HTTP ${response.status}`);
      return;
    }
    const result = await response.json();
    if (!result.accepted) {
      toast(result.reason || '操作被拒绝。');
    } else if (intent.intent === 'writeDiary') {
      ui.diary[playerId] = '';
    }
    await refresh();
  } catch (error) {
    toast(`连接失败：${error.message}`);
  } finally {
    busy = false;
  }
}

async function advance(seconds) {
  if (busy || !roomId) return;
  busy = true;
  try {
    const response = await fetch(`/api/solo/${roomId}/advance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seconds }),
    });
    if (!response.ok) {
      toast(`推进失败：HTTP ${response.status}`);
      return;
    }
    state = await response.json();
    render();
  } catch (error) {
    toast(`连接失败：${error.message}`);
  } finally {
    busy = false;
  }
}

// ---------- 渲染 ----------

function render() {
  if (!state) return;
  updateClock();
  const signature = [
    state.revision,
    state.round,
    state.phaseKey,
    state.players.map((player) => `${player.isReady ? 1 : 0}${player.isFrozen ? 1 : 0}`).join(''),
    state.epilogue ? state.epilogue.stage : '',
    state.epilogue ? state.epilogue.scoreGaokao : '',
    state.epilogue && state.epilogue.verdict ? state.epilogue.verdict.endingId : '',
    state.epilogue && state.epilogue.truth ? state.epilogue.truth.length : 0,
    state.epilogue && state.epilogue.echoCards ? state.epilogue.echoCards.length : 0,
  ].join('|');

  if (signature === renderedSig) return;
  renderedSig = signature;

  if (lastRound !== state.round) {
    ui.chosen = {};
    ui.diary = {};
  }
  if (state.phaseKey !== 'SecretAction') {
    ui.plans = {};
  }
  lastRound = state.round;
  lastPhaseKey = state.phaseKey;

  const activeId = document.activeElement && document.activeElement.id;
  const scrolls = {};
  document.querySelectorAll('[data-scroll]').forEach((el) => {
    scrolls[el.dataset.scroll] = el.scrollTop;
  });

  renderHeader();
  renderHint();
  $('#main').innerHTML = renderEpilogue() + renderDesks();
  $('#records').innerHTML = renderRecords();
  $('#revision').textContent = `revision ${state.revision}`;

  document.querySelectorAll('[data-scroll]').forEach((el) => {
    if (scrolls[el.dataset.scroll]) el.scrollTop = scrolls[el.dataset.scroll];
  });
  if (activeId) {
    const active = document.getElementById(activeId);
    if (active) active.focus();
  }
}

function updateClock() {
  if (!state) return;
  const seconds = state.secondsLeft;
  $('#clock').textContent = seconds === null || seconds === undefined ? '∞' : `${Math.ceil(seconds)}s`;
  const autoButton = $('#autoBtn');
  if (autoButton) autoButton.textContent = auto ? '自动推进：开' : '自动推进：关';
  const skipButton = $('#skipBtn');
  if (skipButton) skipButton.disabled = seconds === null || seconds === undefined;
}

function renderHeader() {
  $('#roundBadge').textContent = state.round;
  $('#roundName').textContent = state.roundName;
  $('#actName').textContent = state.actName;
  $('#phaseLabel').textContent = state.phaseLabel;

  const phases = state.isEpilogue ? EPILOGUE_PHASES : TURN_PHASES;
  const active = activeIndex();
  $('#phaseTrack').innerHTML = phases.map(([key, label], index) => {
    const step = index + 1;
    const cls = step === active ? 'active' : step < active ? 'done' : '';
    return `<span class="phase-chip ${cls}" title="${esc(key)}">${esc(label)}</span>`;
  }).join('');
}

function activeIndex() {
  if (state.isEpilogue) {
    const index = EPILOGUE_PHASES.findIndex(([key]) => key === state.phaseKey);
    return index < 0 ? 0 : index + 1;
  }
  const index = TURN_PHASES.findIndex(([key]) => key === state.phaseKey);
  return index < 0 ? 0 : index + 1;
}

function renderHint() {
  const hint = $('#hint');
  if (state.isEpilogue) {
    hint.textContent = auto
      ? '终章开始后不再需要三方操作时，仍可点「跳过本阶段」直接收束演出。'
      : '终章时间已暂停；点「自动推进」或「跳过本阶段」推进放榜、志愿与复盘。';
    return;
  }
  if (!auto) {
    hint.textContent = '时间已暂停：点「自动推进」让阶段倒计时走动，或「跳过本阶段」直接触发超时兜底。';
  } else {
    hint.textContent = '时间自动推进中；三方都点「就绪」会立即结束当前阶段。';
  }
}

function renderDesks() {
  const panels = state.players.map((player) => renderDesk(player)).join('');
  return `<div class="desks">${panels}</div>`;
}

function renderDesk(player) {
  const view = viewOf(player.playerId);
  if (!view) return '';
  const self = view.selfState || {};
  const badges = [];
  if (player.isReady) badges.push('<span class="badge ready">已就绪</span>');
  if (player.isFrozen) badges.push('<span class="badge frozen">停摆冻结</span>');
  badges.push(`<span class="badge bias">滤镜 Lv.${biasNumber(view.biasLevel)} · 异化 ${num(self.visualStage)}</span>`);
  badges.push(`<span class="badge">压力 ${Math.round((Number(self.distortionWeight) || 0) * 100)}%</span>`);

  return `
    <section class="desk ${roleClass(player.role)}" data-scroll="desk-${player.playerId}">
      <header class="desk-head">
        <div class="desk-title">
          <strong>${esc(player.roleName)}</strong>
          <span class="arch">${esc(player.archetypeName)}${player.family && player.family !== '-' ? ` · 家庭 ${esc(player.family)}` : ''}</span>
        </div>
        <div class="badges">${badges.join('')}</div>
      </header>
      <div class="stats">${renderStats(player, self)}</div>
      <div class="desk-body">${renderDeskBody(player, view)}</div>
    </section>`;
}

function stat(label, value, pct, wide) {
  const bar = pct === null || pct === undefined ? '' : `<i style="width:${clampPct(pct)}%"></i>`;
  return `<div class="stat${wide ? ' wide' : ''}"><span>${esc(label)}</span><b>${esc(value)}</b>${bar}</div>`;
}

function renderStats(player, self) {
  if (player.role === 'Parent') {
    return [
      stat('家庭资金 FUND', `${num(self.FUND_K)}K`, null),
      stat('攀比焦虑 ANX_P', num(self.ANX_P), self.ANX_P),
      stat('愧疚共情 EMP_P', num(self.EMP_P), self.EMP_P),
      stat('外部压力 EXT_P', num(self.EXT_P), self.EXT_P),
    ].join('');
  }

  if (player.role === 'Child') {
    const aca = self.ACA_Range ?? (self.RANK === null || self.RANK === undefined ? null : `第 ${self.RANK} 名`);
    return [
      stat('心理防线 SAN', num(self.SAN), self.SAN),
      stat('自我认同 SELF', num(self.SELF), self.SELF),
      stat('精力 STA', num(self.STA), self.STA),
      stat('可用行动力 AP', num(self.MAX_AP), null),
      stat('亲子信任 TRUST_P', num(self.TRUST_P), self.TRUST_P),
      stat('师生信任 TRUST_T', num(self.TRUST_T), self.TRUST_T),
      stat('创伤烙印 TRAUMA', num(self.TRAUMA), (Number(self.TRAUMA) || 0) * 10),
      aca === null
        ? stat('成绩 ACA / RANK', '阶段 5 结算后公布', null, true)
        : stat('成绩 ACA / RANK', aca, null, true),
    ].join('');
  }

  return [
    stat('教学绩效 KPI_T', num(self.KPI_T), self.KPI_T),
    stat('职业倦怠 BURNOUT_T', num(self.BURNOUT_T), self.BURNOUT_T),
    stat('教育初心 IDEAL_T', num(self.IDEAL_T), self.IDEAL_T),
    stat('关注配额 ATTN_T', num(self.ATTN_T), (Number(self.ATTN_T) || 0) / 3 * 100),
  ].join('');
}

function renderDeskBody(player, view) {
  if (player.isFrozen) {
    return '<p class="muted">该家庭已因孩子 SAN = 0 停摆冻结，退出后续学业回合。仍可旁观其他席位操作。</p>';
  }

  if (state.isEpilogue) {
    return renderEpilogueDeskBody(player);
  }

  switch (state.phaseKey) {
    case 'System':
      return renderSystem(player);
    case 'Communication':
      return renderCommunication(player);
    case 'SecretAction':
      return renderSecretAction(player);
    case 'RevealAndResolution':
      return renderReveal(player);
    case 'ExamAndRanking':
      return renderExam(player);
    case 'Aftermath':
      return renderAftermath(player);
    default:
      return '<p class="muted">等待阶段开始。</p>';
  }
}

function renderSystem(player) {
  if (state.events.length === 0) {
    return '<p class="muted">本回合没有需要盲选的事件。</p>';
  }

  const events = state.events.map((event) => {
    const options = event.options.filter((option) => option.role === player.role);
    const chosen = ui.chosen[`${player.playerId}:${event.id}`];
    return `
      <div class="event">
        <div class="event-head">
          <b>${esc(event.title)}</b>
          <span class="pill">${event.isRandom ? '随机事件' : '固定事件'} · ${esc(event.id)}</span>
        </div>
        <div class="options">
          ${options.map((option) => `
            <button class="option${chosen === option.id ? ' chosen' : ''}"
              data-act="chooseEvent" data-pid="${player.playerId}"
              data-eid="${esc(event.id)}" data-oid="${esc(option.id)}"
              ${player.isReady ? 'disabled' : ''}>
              <span class="opt-id">${esc(option.id)}</span>
              <span>${esc(option.label)}</span>
              <span class="deltas">${renderDeltas(option.deltas)}</span>
            </button>`).join('')}
        </div>
        <div class="muted small">超时默认：${esc(event.defaultOptionId)} 分支</div>
      </div>`;
  }).join('');

  return `
    ${events}
    <button class="primary" data-act="ack" data-pid="${player.playerId}" ${player.isReady ? 'disabled' : ''}>
      ${player.isReady ? '已阅，等待其他席位' : '已阅（未选分支按默认）'}
    </button>`;
}

function renderCommunication(player) {
  const cards = state.catalog.scriptCards.filter((card) => card.applicableRoles.includes(player.role));
  const allowed = player.role === 'Child' ? ['TrackA', 'TrackC'] : ['TrackA', 'TrackB'];
  const list = cards.map((card) => {
    const channels = card.channels.filter((channel) => allowed.includes(channel));
    return `
      <div class="script">
        <div class="script-line">“${esc(card.line)}”</div>
        <div class="script-meta">
          <span class="pill">${card.isValued ? '带数值' : '无数值'}</span>
          <span>${esc(card.overtIntent)}</span>
        </div>
        <div class="channels">
          ${channels.map((channel) => `
            <button data-act="script" data-pid="${player.playerId}"
              data-cid="${esc(card.id)}" data-ch="${esc(channel)}"
              ${player.isReady ? 'disabled' : ''}>${esc(channelName(channel))}</button>`).join('')}
        </div>
      </div>`;
  }).join('');

  return `
    <p class="muted small">带数值话术卡 2 张 + 无数值 2 次，总 4 条，单次冷却 3 秒；超出会被服务端拒绝。</p>
    <div class="scroll tall" data-scroll="scripts-${player.playerId}">
      ${list || '<p class="muted">没有可用话术卡。</p>'}
    </div>
    <button class="primary" data-act="endComm" data-pid="${player.playerId}" ${player.isReady ? 'disabled' : ''}>
      ${player.isReady ? '已结束沟通' : '结束沟通，进入行动规划'}
    </button>`;
}

function channelName(channel) {
  return CHANNEL_NAMES[channel] || channel;
}

function renderSecretAction(player) {
  const budget = apOf(player.playerId);
  const plans = ui.plans[player.playerId] || [];
  const spent = plans.reduce((sum, slot) => sum + slot.apCost, 0);
  const cards = state.catalog.actionCards.filter((card) => card.role === player.role);

  const list = cards.map((card) => {
    const isTutor = card.id === 'ACT-P03';
    const tierKey = `${player.playerId}:${card.id}`;
    const tier = ui.tutorTier[tierKey] || card.tutorTierK || 3;
    const cost = isTutor ? (tier === 3 ? 1 : 2) : card.apCost;
    const tierSelect = isTutor
      ? `<select class="tutor-select" data-role="tutor" data-pid="${player.playerId}" data-cid="${esc(card.id)}" ${player.isReady ? 'disabled' : ''}>
           ${[3, 6, 10].map((value) => {
             const disabled = value === 10 && phaseNumber(state.round) < 5;
             return `<option value="${value}" ${value === tier ? 'selected' : ''} ${disabled ? 'disabled' : ''}>${value}K 档</option>`;
           }).join('')}
         </select>`
      : '';
    return `
      <div class="card-row">
        <div>
          <div class="name">${esc(card.name)}</div>
          <div class="meta">
            <span class="pill">${esc(card.id)}</span>
            <span>${card.placement === 'Hidden' ? '暗置' : '明置'}</span>
            <span>${esc(card.priority)}</span>
            <span>${cost} AP</span>
          </div>
          <div class="deltas">${renderDeltas(card.deltas)}</div>
        </div>
        <div class="actions">
          ${tierSelect}
          <button data-act="addCard" data-pid="${player.playerId}" data-cid="${esc(card.id)}"
            ${player.isReady || spent + cost > budget ? 'disabled' : ''}>置入</button>
        </div>
      </div>`;
  }).join('');

  const slots = plans.length === 0
    ? '<p class="muted small">还没有置入任何行动牌。空方案也可以锁定。</p>'
    : plans.map((slot, index) => `
        <div class="slot-line">
          <span>${esc(slot.name)} · ${slot.placement === 'Hidden' ? '暗置' : '明置'} · ${slot.apCost} AP${slot.tutorTierK ? ` · ${slot.tutorTierK}K 档` : ''}</span>
          <button class="ghost danger" data-act="removeSlot" data-pid="${player.playerId}" data-idx="${index}" ${player.isReady ? 'disabled' : ''}>移除</button>
        </div>`).join('');

  return `
    <h4>暗置方案 · 可用 ${budget} AP · 已用 ${spent} AP</h4>
    <div class="scroll tall" data-scroll="actions-${player.playerId}">${list}</div>
    <div class="slots">${slots}</div>
    <button class="primary" data-act="lock" data-pid="${player.playerId}" ${player.isReady ? 'disabled' : ''}>
      ${player.isReady ? '方案已锁定' : '锁定方案（暗置）'}
    </button>`;
}

function renderReveal(player) {
  return `
    <p class="muted">翻牌按 P1 → P4 顺位结算，冲突与方案已写入下方「公共记录」。</p>
    <button data-act="skipPlayback" data-pid="${player.playerId}" ${player.isReady ? 'disabled' : ''}>
      ${player.isReady ? '已跳过演示' : '跳过演示'}
    </button>`;
}

function renderExam(player) {
  const family = player.family && player.family !== '-' ? player.family : null;
  const reports = family
    ? state.examReports.filter((report) => report.family === family)
    : state.examReports;
  const blocks = reports.map((report) => `
    <div class="exam">
      <div>学业实力 ACA<br><b>${report.aca}</b> <span class="${report.acaDelta >= 0 ? 'trend-up' : 'trend-down'}">${report.acaDelta >= 0 ? '▲' : '▼'} ${signed(report.acaDelta)}</span></div>
      <div>发挥修正 MOD<br><b>${signed(report.mod)}</b></div>
      <div>班级排名 RANK<br><b>第 ${report.rank} 名</b></div>
      <div>同桌林思远<br><b>${report.linSiyuanAca}</b> 分 · 第 ${report.linSiyuanRank} 名</div>
      <div class="muted wide small">成绩单在阶段 5 结算后公布；阶段 6 结束后收起。</div>
    </div>`).join('');

  return `
    ${blocks || '<p class="muted">成绩单尚未打印。</p>'}
    <button data-act="dismiss" data-pid="${player.playerId}" ${player.isReady ? 'disabled' : ''}>
      ${player.isReady ? '已收起成绩单' : '收起成绩单'}
    </button>`;
}

function renderAftermath(player) {
  const family = player.family && player.family !== '-' ? player.family : null;
  const report = family ? state.examReports.find((item) => item.family === family) : null;
  const summary = report
    ? `<p class="muted small">本回合成绩：ACA ${report.aca}（${signed(report.acaDelta)}）· 排名 ${report.rank} · 同桌 ${report.linSiyuanAca} 分</p>`
    : '';

  const diary = player.role === 'Child'
    ? `<h4>加密日记（0 AP，每回合 1 条）</h4>
       <div class="diary-row">
         <input id="diary-${player.playerId}" data-role="diary" data-pid="${player.playerId}"
           value="${esc(ui.diary[player.playerId] || '')}" maxlength="120"
           placeholder="写一句只有你自己知道的话，R13 会随真相时间轴揭晓">
         <button data-act="diary" data-pid="${player.playerId}">写下</button>
       </div>`
    : '';

  return `
    ${summary}
    ${diary}
    <button class="primary" data-act="proceed" data-pid="${player.playerId}" ${player.isReady ? 'disabled' : ''}>
      ${player.isReady ? '已确认，等待其他席位' : '进入下一节点'}
    </button>`;
}

function renderEpilogueDeskBody(player) {
  const e = state.epilogue;
  return `
    <p class="muted">终章进行中：${esc(e.stageName)}。志愿与背书操作在上方终章面板。</p>
    <p class="muted small">${state.secondsLeft === null ? '演出已结束' : `本子阶段剩余 ${Math.ceil(state.secondsLeft)} 秒`}</p>`;
}

function renderDeltas(deltas) {
  if (!deltas || deltas.length === 0) return '<span class="muted small">无数值增减</span>';
  return deltas.map((delta) => `
    <span class="delta ${delta.delta >= 0 ? 'up' : 'down'}">${esc(STAT_LABELS[delta.code] || delta.code)} ${signed(delta.delta)}</span>`).join('');
}

// ---------- 终章 ----------

function renderEpilogue() {
  const e = state.epilogue;
  if (!e) return '';

  const stage = e.stage;
  const scoreCard = `
    <div class="score-card">
      <div class="label">SCORE_GAOKAO</div>
      <div class="num">${e.scoreGaokao === null || e.scoreGaokao === undefined ? '—' : e.scoreGaokao}</div>
      <div class="muted small">${e.earlyCollapse ? '提前熔断（SAN = 0），按缺考处理。' : '高考总分 = ACA_12 + MOD_13，钳位 0–750。'}</div>
    </div>`;

  let right = `<div class="score-card"><div class="label">CURRENT STAGE</div><div class="num" style="font-size:26px">${esc(e.stageName)}</div><div class="muted small">${epilogueStageHint(stage)}</div></div>`;
  if (e.verdict) {
    right = renderVerdict(e);
  }

  const volunteer = stage === 'VolunteerLockIn' ? renderVolunteer(e) : '';
  const truth = e.truth ? renderTruth(e) : '';
  const diary = e.truth ? renderDiary(e) : '';
  const echo = stage === 'Echo' ? renderEcho(e) : '';
  const care = stage === 'Echo' && (e.spectrum === 'C' || e.endingId === 'END_6A') ? renderCare() : '';
  const actions = stage === 'Echo'
    ? '<div class="epilogue-actions"><button class="primary" data-act="restart">重开一局</button></div>'
    : '';

  return `
    <section class="epilogue">
      <header class="epilogue-head">
        <h2>R13 · 终章</h2>
        <span class="pill">${esc(e.stageName)}</span>
        ${e.endingId ? `<span class="pill">${esc(e.endingId)} · ${esc(e.spectrum || '')} 级</span>` : ''}
      </header>
      <div class="epilogue-grid">
        ${scoreCard}
        ${right}
      </div>
      ${volunteer}
      ${truth}
      ${diary}
      ${echo}
      ${care}
      ${actions}
    </section>`;
}

function epilogueStageHint(stage) {
  switch (stage) {
    case 'ScoreReveal':
      return '放榜演出中。点「跳过本阶段」或等待倒计时结束，进入 60 秒志愿填报锁死博弈。';
    case 'VolunteerLockIn':
      return '孩子提交方向、家长可强改锁死、老师可背书；60 秒后按放手门槛结算。';
    case 'Settlement':
      return '志愿已锁定，正在判定外层八组合与内层 S/A/B/C 光谱。';
    case 'TruthReview':
      return '结局已定型，真相时间轴与加密日记此刻解锁。';
    default:
      return '十年后，三个人各自的生活切片。';
  }
}

function renderVerdict(e) {
  const verdict = e.verdict;
  const wins = verdict.verdicts || {};
  const spectrum = e.spectrum || verdict.endingSpectrum || '';
  const mark = (value) => value ? '<span class="mark ok">✓</span>' : '<span class="mark no">✗</span>';

  return `
    <div class="verdict">
      <div class="stamp ${esc(spectrum)}">${esc(spectrum)}</div>
      <div class="ending">
        <div class="muted small">${esc(e.endingId || verdict.endingId)}</div>
        <h3>《${esc(e.endingTitle || '未知结局')}》</h3>
        <div class="winrow">
          <span>孩子 ${mark(wins.WIN_C)}</span>
          <span>家长 ${mark(wins.WIN_P)}</span>
          <span>老师 ${mark(wins.WIN_T)}</span>
        </div>
        <div class="muted small" style="margin-top:6px">
          ${esc(COMBINATION_LABELS[verdict.winCombination] || verdict.winCombination)} · ${esc(PARENT_TRACK_LABELS[wins.parentWinTrack] || wins.parentWinTrack || '')}
        </div>
      </div>
    </div>`;
}

function renderVolunteer(e) {
  const child = state.players.find((player) => player.role === 'Child');
  const parent = state.players.find((player) => player.role === 'Parent');
  const teacher = state.players.find((player) => player.role === 'Teacher');
  const v = e.volunteer || {};
  const submitted = v.draftSelf === true || v.draftSelf === false;
  const endorsed = v.endorsedRespect === true || v.endorsedRespect === false;

  if (e.earlyCollapse) {
    return `<div class="volunteer"><div class="vol-card"><h4>志愿博弈已跳过</h4><p>孩子提前熔断（SAN = 0），本局按缺考与全输方向收束。</p></div></div>`;
  }

  return `
    <div class="volunteer">
      <div class="vol-card">
        <h4>孩子 · 志愿倾向</h4>
        <p>Option_Self 自主方向；Option_Obey 顺从名校。SELF = 0 时会自动锁死为顺从。</p>
        <div class="vol-actions">
          <button data-act="volunteerSelf" data-pid="${child.playerId}" data-self="true" ${submitted ? 'disabled' : ''}>提交自主志愿</button>
          <button data-act="volunteerSelf" data-pid="${child.playerId}" data-self="false" ${submitted ? 'disabled' : ''}>提交顺从名校</button>
        </div>
        <div class="status-line">${submitted ? (v.draftSelf ? '已提交：自主方向' : '已提交：顺从方向') : '尚未提交'}</div>
      </div>
      <div class="vol-card">
        <h4>家长 · 强改锁死</h4>
        <p>动用验证码强改密码，把孩子的自主志愿锁死。代价：TRAUMA +2、TRUST_P −30、SELF −20、SAN −15。</p>
        <div class="vol-actions">
          <button class="danger" data-act="forceLock" data-pid="${parent.playerId}" ${v.forceLocked || v.draftSelf !== true ? 'disabled' : ''}>强制改密锁死志愿</button>
        </div>
        <div class="status-line">${v.forceLocked ? '已发动：强改锁死' : v.draftSelf === true ? '孩子已提交自主志愿，可以发动' : '等待孩子提交自主志愿'}</div>
      </div>
      <div class="vol-card">
        <h4>老师 · 志愿背书</h4>
        <p>《尊重学生志向背书》需要 IDEAL_T ≥ 50；《保学校升学率建议》会为 KPI_T +4。</p>
        <div class="vol-actions">
          <button data-act="endorse" data-pid="${teacher.playerId}" data-respect="true" ${endorsed ? 'disabled' : ''}>尊重学生志向背书</button>
          <button data-act="endorse" data-pid="${teacher.playerId}" data-respect="false" ${endorsed ? 'disabled' : ''}>保学校升学率建议</button>
        </div>
        <div class="status-line">${endorsed ? (v.endorsedRespect ? '已背书：尊重学生志向' : '已背书：保升学率') : '尚未背书'}</div>
      </div>
    </div>`;
}

function renderTruth(e) {
  const rows = e.truth.map((entry) => {
    const child = entry.players.find((player) => player.role === 'Child') || {};
    const parent = entry.players.find((player) => player.role === 'Parent') || {};
    const teacher = entry.players.find((player) => player.role === 'Teacher') || {};
    return `<tr>
      <td>${esc(entry.round)}</td>
      <td>${num(child.san)}</td><td>${num(child.self)}</td><td>${num(child.sta)}</td>
      <td>${num(child.trustP)}</td><td>${num(child.trauma)}</td><td>${num(child.aca)}</td><td>${num(child.rank)}</td>
      <td>${num(parent.fundK)}</td><td>${num(parent.anxP)}</td><td>${num(parent.empP)}</td><td>${num(parent.extP)}</td>
      <td>${num(teacher.kpiT)}</td><td>${num(teacher.burnoutT)}</td><td>${num(teacher.idealT)}</td><td>${num(teacher.attnT)}</td>
    </tr>`;
  }).join('');

  return `
    <div class="truth-block">
      <h3>真相时间轴</h3>
      <div class="table-wrap">
        <table class="truth">
          <thead>
            <tr class="group">
              <th rowspan="2">回合</th>
              <th colspan="7">孩子</th>
              <th colspan="4">家长</th>
              <th colspan="4">班主任</th>
            </tr>
            <tr>
              <th>SAN</th><th>SELF</th><th>STA</th><th>亲子</th><th>创伤</th><th>ACA</th><th>RANK</th>
              <th>资金</th><th>焦虑</th><th>共情</th><th>外压</th>
              <th>绩效</th><th>倦怠</th><th>初心</th><th>关注</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>`;
}

function renderDiary(e) {
  const list = e.diary && e.diary.length > 0
    ? `<div class="diary-list">${e.diary.map((entry) => `
        <div><b>${esc(entry.round)}</b> · ${esc(playerLabel(entry.playerId))}：${esc(entry.entryId)}</div>`).join('')}</div>`
    : '<p class="empty-note">本局没有写下加密日记。</p>';

  return `
    <div class="diary-block">
      <h3>加密日记</h3>
      ${list}
    </div>`;
}

function renderEcho(e) {
  if (!e.echoCards || e.echoCards.length === 0) return '';
  const cards = e.echoCards.map((card) => `
    <article class="echo-card">
      <div class="echo-subject">${esc(card.subject)} · ${esc(card.id)}</div>
      <div class="echo-title">《${esc(card.title)}》</div>
      <div class="echo-text">${esc(card.text)}</div>
    </article>`).join('');

  return `
    <div class="echo-block">
      <h3>十年后代际回响</h3>
      <div class="echo-grid">${cards}</div>
    </div>`;
}

function renderCare() {
  return `
    <div class="care">
      如果屏幕前的你，刚刚在某个回合里看见了自己或家人的影子——高分与头衔从来不是衡量一个人是否值得被爱的唯一标尺。
      那些没能说出口的疲惫、愧疚与委屈，都值得被真实地看见与倾听。
      <br><span class="muted small">如需要，可联系当地青少年服务台或心理援助热线。</span>
    </div>`;
}

// ---------- 公共记录 ----------

function renderRecords() {
  const messages = state.messages.map((message) => `
    <div class="record-line msg">
      <div class="who">${esc(message.channelName)} · ${esc(message.senderRole)} → ${esc(message.recipients.map(playerLabel).join('、'))}</div>
      <div>${esc(message.cardLine || (message.phraseParts || []).join(' / ') || message.scriptCardId || '')}</div>
    </div>`).join('');

  const plans = (state.plans || []).map((plan) => `
    <div class="record-line plan">
      <div class="who">${esc(playerLabel(plan.playerId))} 暗置方案</div>
      <div>${plan.entries.length === 0 ? '空方案' : plan.entries.map((entry) => `${esc(entry.cardName)}（${entry.placement === 'Hidden' ? '暗置' : '明置'}，${entry.apCost} AP${entry.tutorTierK ? `，${entry.tutorTierK}K` : ''}）`).join(' · ')}</div>
    </div>`).join('');

  const conflicts = state.conflicts.map((conflict) => `
    <div class="record-line conflict">
      <div class="who">${esc(conflict.conflict)} · ${esc(playerLabel(conflict.actor))} 打出 ${esc(conflict.cardName)}</div>
      <div>${esc(conflict.outcome)}</div>
    </div>`).join('');

  const exams = state.examReports.map((report) => `
    <div class="record-line exam">
      <div class="who">家庭 ${esc(report.family)} 成绩单</div>
      <div>ACA ${report.aca}（${signed(report.acaDelta)}）· MOD ${signed(report.mod)} · 排名 ${report.rank} · 林思远 ${report.linSiyuanAca} / 第 ${report.linSiyuanRank} 名</div>
    </div>`).join('');

  const column = (title, content) => `
    <div class="record-col">
      <h4>${esc(title)}</h4>
      <div class="record-list">${content || '<p class="empty-note">暂无记录</p>'}</div>
    </div>`;

  return `
    <h3>公共记录</h3>
    <div class="record-grid">
      ${column('沟通', messages)}
      ${column('暗置与冲突', plans + conflicts)}
      ${column('成绩单', exams)}
    </div>`;
}

// ---------- 交互 ----------

function phaseNumber(round) {
  const match = /^R(\d+)$/.exec(round || '');
  return match ? Number(match[1]) : 0;
}

function addPlan(playerId, cardId) {
  const player = playerOf(playerId);
  const card = state.catalog.actionCards.find((item) => item.id === cardId);
  if (!player || !card) return;
  const isTutor = card.id === 'ACT-P03';
  const tierKey = `${playerId}:${cardId}`;
  const tier = ui.tutorTier[tierKey] || card.tutorTierK || 3;
  const cost = isTutor ? (tier === 3 ? 1 : 2) : card.apCost;
  const budget = apOf(playerId);
  const plans = ui.plans[playerId] || [];
  const spent = plans.reduce((sum, slot) => sum + slot.apCost, 0);
  if (spent + cost > budget) {
    toast(`本回合只有 ${budget} AP，装不下了。`);
    return;
  }
  ui.plans[playerId] = [...plans, {
    cardId: card.id,
    name: card.name,
    placement: card.placement,
    apCost: cost,
    tutorTierK: isTutor ? tier : null,
  }];
  rerenderLocal();
}

function rerenderLocal() {
  renderedSig = '';
  render();
}

async function handleAction(action, element) {
  const playerId = Number(element.dataset.pid);
  switch (action) {
    case 'toggleAuto':
      auto = !auto;
      rerenderLocal();
      return;
    case 'advance':
      await advance(Number(element.dataset.seconds));
      return;
    case 'skipPhase':
      if (state && state.secondsLeft !== null && state.secondsLeft !== undefined) {
        await advance(state.secondsLeft + 0.2);
      }
      return;
    case 'restart':
      roomId = null;
      state = null;
      renderedSig = '';
      $('#game').classList.add('hidden');
      $('#boot').classList.remove('hidden');
      return;
    case 'ack':
      await sendIntent(playerId, { intent: 'acknowledge' });
      return;
    case 'chooseEvent': {
      const eventId = element.dataset.eid;
      const optionId = element.dataset.oid;
      ui.chosen[`${playerId}:${eventId}`] = optionId;
      await sendIntent(playerId, { intent: 'chooseEventOption', eventId, optionId });
      return;
    }
    case 'script':
      await sendIntent(playerId, {
        intent: 'playScriptCard',
        cardId: element.dataset.cid,
        channel: element.dataset.ch,
        phraseParts: [],
      });
      return;
    case 'endComm':
      await sendIntent(playerId, { intent: 'endCommunication' });
      return;
    case 'addCard':
      addPlan(playerId, element.dataset.cid);
      return;
    case 'removeSlot': {
      const index = Number(element.dataset.idx);
      const plans = ui.plans[playerId] || [];
      ui.plans[playerId] = plans.filter((_, i) => i !== index);
      rerenderLocal();
      return;
    }
    case 'lock': {
      const plans = ui.plans[playerId] || [];
      await sendIntent(playerId, {
        intent: 'lockActions',
        slots: plans.map((slot) => ({
          cardId: slot.cardId,
          placement: slot.placement,
          apCost: slot.apCost,
          tutorTierK: slot.tutorTierK,
        })),
      });
      return;
    }
    case 'skipPlayback':
      await sendIntent(playerId, { intent: 'skipPlayback' });
      return;
    case 'dismiss':
      await sendIntent(playerId, { intent: 'dismissReport' });
      return;
    case 'proceed':
      await sendIntent(playerId, { intent: 'proceedToNextNode' });
      return;
    case 'diary': {
      const text = (ui.diary[playerId] || '').trim() || `${state.round} 的日记`;
      await sendIntent(playerId, { intent: 'writeDiary', entryId: text });
      return;
    }
    case 'volunteerSelf':
      await sendIntent(playerId, { intent: 'submitVolunteerOption', optionSelf: element.dataset.self === 'true' });
      return;
    case 'forceLock':
      await sendIntent(playerId, { intent: 'forceLockVolunteer' });
      return;
    case 'endorse':
      await sendIntent(playerId, { intent: 'endorseVolunteer', respectStudent: element.dataset.respect === 'true' });
      return;
    default:
      return;
  }
}

document.addEventListener('click', (event) => {
  const element = event.target.closest('[data-act]');
  if (!element || element.disabled) return;
  handleAction(element.dataset.act, element);
});

document.addEventListener('change', (event) => {
  const element = event.target;
  if (element.dataset && element.dataset.role === 'tutor') {
    const key = `${element.dataset.pid}:${element.dataset.cid}`;
    ui.tutorTier[key] = Number(element.value);
    rerenderLocal();
  }
});

document.addEventListener('input', (event) => {
  const element = event.target;
  if (element.dataset && element.dataset.role === 'diary') {
    ui.diary[element.dataset.pid] = element.value;
  }
});

$('#startBtn').addEventListener('click', startGame);

setInterval(() => {
  if (!auto || busy || !state || !roomId) return;
  if (state.isEpilogue && state.phaseKey === 'Echo') return;
  if (state.secondsLeft === null || state.secondsLeft === undefined) return;
  advance(1);
}, 1000);
