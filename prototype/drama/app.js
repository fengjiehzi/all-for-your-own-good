(function () {
  'use strict';

  const Story = window.DramaStory;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const els = {
    cover: document.getElementById('cover'),
    startBtn: document.getElementById('startBtn'),
    restartBtn: document.getElementById('restartBtn'),
    stage: document.getElementById('stage'),
    actTrack: document.getElementById('actTrack'),
    sceneTime: document.getElementById('sceneTime'),
    sceneLocation: document.getElementById('sceneLocation'),
    scenePerspective: document.getElementById('scenePerspective'),
    statPanel: document.getElementById('statPanel'),
    dialogueWrap: document.getElementById('dialogueWrap'),
    dialoguePanel: document.getElementById('dialoguePanel'),
    speaker: document.getElementById('speaker'),
    speakerTag: document.getElementById('speakerTag'),
    lineCount: document.getElementById('lineCount'),
    dialogueText: document.getElementById('dialogueText'),
    choices: document.getElementById('choices'),
    advanceHint: document.getElementById('advanceHint'),
    progressLabel: document.getElementById('progressLabel'),
    modalLayer: document.getElementById('modalLayer'),
    modalContent: document.getElementById('modalContent'),
    actFlash: document.getElementById('actFlash'),
    cast: document.getElementById('cast'),
    castHint: document.getElementById('castHint'),
    characters: {
      mom: document.querySelector('.character-mom'),
      xiaoyu: document.querySelector('.character-child'),
    },
  };

  const DEFAULT_POSITIONS = {
    dining: { mom: 20, xiaoyu: 72 },
    bedroom: { mom: 78, xiaoyu: 31 },
    living: { mom: 22, xiaoyu: 76 },
  };

  const STATE_LABELS = {
    calm: '平静',
    tense: '紧张',
    warm: '温和',
    hurt: '受伤',
    tired: '疲惫',
  };

  const STATE_CYCLE = ['calm', 'tense', 'warm'];
  const manualStates = { mom: null, xiaoyu: null };
  let lastActId = null;
  let hintTimer = null;

  let state = null;
  let typeTimer = null;
  let isTyping = false;
  let modalOpen = false;
  let lineNo = 0;
  let lastScene = 'dining';

  function escapeHtml(value) {
    return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, function (ch) {
      return {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      }[ch];
    });
  }

  function displaySpeaker(node) {
    if (node.type === 'choice') {
      return '选择';
    }
    return String(node.speaker || '旁白').replace(/（[^）]*）/g, '').trim();
  }

  function speakerTag(node) {
    if (node.type === 'choice') {
      return '你的决定';
    }
    if (node.kind === 'narration') {
      return '舞台提示';
    }
    if (node.kind === 'inner') {
      return '内心';
    }
    const match = String(node.speaker || '').match(/（([^）]*)）/);
    return match ? match[1] : '对白';
  }

  function textClass(node) {
    if (node.type === 'choice') {
      return 'dialogue-text is-choice-prompt';
    }
    if (node.kind === 'narration') {
      return 'dialogue-text is-narration';
    }
    if (node.kind === 'inner') {
      return 'dialogue-text is-inner';
    }
    return 'dialogue-text';
  }

  function updateActTrack() {
    const pills = els.actTrack.querySelectorAll('.act-pill');
    pills.forEach(function (pill, index) {
      pill.classList.toggle('is-active', !!state && index === state.actIndex);
      pill.classList.toggle('is-done', !!state && index < state.actIndex);
    });
  }

  function updateCaption(act) {
    els.sceneTime.textContent = act.time;
    els.sceneLocation.textContent = act.location;
    els.scenePerspective.textContent = '本幕视角 · ' + act.perspective;
    els.progressLabel.textContent = '第' + ['一', '二', '三'][act.number - 1] + '幕 / 共三幕';
  }

  function setScene(act, force) {
    if (!force && lastScene === act.scene) {
      return;
    }
    lastScene = act.scene;
    document.body.dataset.scene = act.scene;
    els.stage.classList.add('is-scene-changing');
    window.setTimeout(function () {
      els.stage.classList.remove('is-scene-changing');
    }, 760);
  }

  function stopTyping() {
    if (typeTimer !== null) {
      window.clearTimeout(typeTimer);
      typeTimer = null;
    }
    isTyping = false;
    els.dialoguePanel.classList.remove('is-typing');
  }

  function finishTyping(text) {
    stopTyping();
    els.dialogueText.textContent = text;
  }

  function delayFor(char) {
    if ('。！？…'.indexOf(char) >= 0) {
      return 130;
    }
    if ('，、；：'.indexOf(char) >= 0) {
      return 62;
    }
    if (char === '—') {
      return 80;
    }
    return 23;
  }

  function typeText(text) {
    stopTyping();
    els.dialogueText.textContent = '';

    if (reduceMotion) {
      finishTyping(text);
      return;
    }

    isTyping = true;
    els.dialoguePanel.classList.add('is-typing');
    let index = 0;

    function tick() {
      if (index >= text.length) {
        finishTyping(text);
        return;
      }
      const char = text[index];
      index += 1;
      els.dialogueText.textContent += char;
      typeTimer = window.setTimeout(tick, delayFor(char));
    }

    tick();
  }

  function renderStats(applied) {
    const stats = state ? state.stats : Story.initialStats;
    els.statPanel.innerHTML = Story.statMeta.map(function (meta) {
      const value = stats[meta.key];
      const tone = meta.key === 'pressure' ? (value >= 70 ? ' is-high' : '') : '';
      return ''
        + '<div class="stat stat--' + meta.key + tone + '" data-stat="' + meta.key + '">'
        + '  <div class="stat-top">'
        + '    <span class="stat-label">' + escapeHtml(meta.label) + '</span>'
        + '    <span class="stat-value">' + value + '</span>'
        + '  </div>'
        + '  <div class="stat-bar"><div class="stat-fill" style="width:' + value + '%"></div></div>'
        + '</div>';
    }).join('');

    if (!applied) {
      return;
    }

    Object.keys(applied).forEach(function (key) {
      const delta = applied[key];
      if (!delta) {
        return;
      }
      const statEl = els.statPanel.querySelector('[data-stat="' + key + '"]');
      if (!statEl) {
        return;
      }
      const badge = document.createElement('span');
      const good = key === 'pressure' ? delta < 0 : delta > 0;
      badge.className = 'stat-delta ' + (good ? 'is-up' : 'is-down');
      badge.textContent = (delta > 0 ? '+' : '') + delta;
      statEl.appendChild(badge);
      window.setTimeout(function () {
        if (badge.parentNode) {
          badge.parentNode.removeChild(badge);
        }
      }, 1500);
    });
  }

  function characterKeyForSpeaker(speaker) {
    if (speaker.indexOf('妈妈') >= 0) {
      return 'mom';
    }
    if (speaker.indexOf('小宇') >= 0) {
      return 'xiaoyu';
    }
    return null;
  }

  function setCharacterState(key, state, flash) {
    const el = els.characters[key];
    if (!el) {
      return;
    }
    el.dataset.state = state;
    el.dataset.stateLabel = STATE_LABELS[state] || '';
    if (flash) {
      el.classList.add('is-state-flash');
      window.setTimeout(function () {
        el.classList.remove('is-state-flash');
      }, 900);
    }
  }

  function applyCharacterPositions(act) {
    const positions = DEFAULT_POSITIONS[act.scene] || DEFAULT_POSITIONS.dining;
    Object.keys(els.characters).forEach(function (key) {
      const el = els.characters[key];
      if (!el) {
        return;
      }
      el.style.left = (positions[key] || 50) + '%';
      manualStates[key] = null;
      setCharacterState(key, 'calm', false);
    });
  }

  function updateCharacterStates(node) {
    Object.keys(els.characters).forEach(function (key) {
      const el = els.characters[key];
      if (el) {
        el.classList.remove('is-speaking');
      }
    });

    const speaker = node.type === 'choice' || node.kind === 'narration' ? null : displaySpeaker(node);
    const speakerKey = speaker ? characterKeyForSpeaker(speaker) : null;
    if (speakerKey && els.characters[speakerKey]) {
      els.characters[speakerKey].classList.add('is-speaking');
    }

    Object.keys(els.characters).forEach(function (key) {
      const isSpeaker = key === speakerKey;
      const manual = manualStates[key];
      const mood = isSpeaker && STATE_LABELS[node.mood] ? node.mood : 'calm';
      setCharacterState(key, manual || mood, false);
    });
  }

  function hideCastHint() {
    if (els.castHint) {
      els.castHint.classList.add('is-hidden');
    }
    if (hintTimer !== null) {
      window.clearTimeout(hintTimer);
      hintTimer = null;
    }
  }

  function showCastHint() {
    if (!els.castHint) {
      return;
    }
    els.castHint.classList.remove('is-hidden');
    if (hintTimer !== null) {
      window.clearTimeout(hintTimer);
    }
    hintTimer = window.setTimeout(hideCastHint, 7000);
  }

  function cycleCharacterState(key) {
    const el = els.characters[key];
    if (!el) {
      return;
    }
    const current = manualStates[key] || el.dataset.state || 'calm';
    const index = STATE_CYCLE.indexOf(current);
    const next = STATE_CYCLE[(index + 1) % STATE_CYCLE.length];
    manualStates[key] = next;
    setCharacterState(key, next, true);
    hideCastHint();
  }

  function bindCharacterInteraction() {
    Object.keys(els.characters).forEach(function (key) {
      const el = els.characters[key];
      if (!el) {
        return;
      }

      let drag = null;

      el.addEventListener('pointerdown', function (event) {
        if (event.button !== undefined && event.button !== 0) {
          return;
        }
        const stageRect = els.stage.getBoundingClientRect();
        drag = {
          id: event.pointerId,
          startX: event.clientX,
          startLeft: parseFloat(el.style.left) || 50,
          moved: false,
          stageWidth: stageRect.width,
        };
        el.setPointerCapture(event.pointerId);
        el.classList.add('is-dragging');
        hideCastHint();
        event.preventDefault();
      });

      el.addEventListener('pointermove', function (event) {
        if (!drag || drag.id !== event.pointerId) {
          return;
        }
        const dx = event.clientX - drag.startX;
        if (Math.abs(dx) > 4) {
          drag.moved = true;
        }
        if (!drag.moved) {
          return;
        }
        const left = Math.max(6, Math.min(94, drag.startLeft + (dx / drag.stageWidth) * 100));
        el.style.left = left + '%';
      });

      const finish = function (event) {
        if (!drag || drag.id !== event.pointerId) {
          return;
        }
        const moved = drag.moved;
        drag = null;
        el.classList.remove('is-dragging');
        if (el.hasPointerCapture(event.pointerId)) {
          el.releasePointerCapture(event.pointerId);
        }
        if (!moved) {
          cycleCharacterState(key);
        }
      };

      el.addEventListener('pointerup', finish);
      el.addEventListener('pointercancel', finish);

      el.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          cycleCharacterState(key);
          return;
        }
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          const current = parseFloat(el.style.left) || 50;
          const delta = event.key === 'ArrowLeft' ? -3 : 3;
          el.style.left = Math.max(6, Math.min(94, current + delta)) + '%';
          hideCastHint();
        }
      });
    });
  }

  function clearChoices() {
    els.choices.innerHTML = '';
    els.choices.hidden = true;
  }

  function showLine(node) {
    clearChoices();
    els.dialoguePanel.classList.remove('is-choice');
    const speaker = displaySpeaker(node);
    els.speaker.textContent = speaker;
    els.speakerTag.textContent = speakerTag(node);
    lineNo += 1;
    els.lineCount.textContent = '第 ' + lineNo + ' 句';
    els.dialogueText.className = textClass(node);
    els.advanceHint.hidden = false;
    els.advanceHint.querySelector('.hint-label').textContent = '点击继续';
    typeText(node.text);
  }

  function showChoice(node) {
    stopTyping();
    els.dialoguePanel.classList.add('is-choice');
    els.speaker.textContent = '选择';
    els.speakerTag.textContent = '你的决定';
    els.lineCount.textContent = '';
    els.dialogueText.className = textClass(node);
    els.dialogueText.textContent = node.prompt;
    els.advanceHint.hidden = true;
    els.choices.innerHTML = '';

    node.options.forEach(function (option, index) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'choice';
      button.innerHTML = ''
        + '<span class="choice-num">' + (index + 1) + '</span>'
        + '<span class="choice-body">'
        + '  <strong>' + escapeHtml(option.label) + '</strong>'
        + '  <small>' + escapeHtml(option.hint) + '</small>'
        + '</span>'
        + '<span class="choice-key">' + (index + 1) + '</span>';
      button.addEventListener('click', function (event) {
        event.stopPropagation();
        choose(index);
      });
      els.choices.appendChild(button);
    });

    els.choices.hidden = false;
  }

  function renderNode() {
    if (!state || state.ended) {
      return;
    }

    const act = Story.getAct(state);
    const node = Story.getNode(state);

    document.body.dataset.act = act.id;
    document.body.dataset.node = node.id;
    document.body.dataset.ended = 'false';

    setScene(act);
    updateActTrack();
    updateCaption(act);

    if (act.id !== lastActId) {
      lastActId = act.id;
      applyCharacterPositions(act);
    }
    updateCharacterStates(node);

    if (node.type === 'line') {
      renderStats();
      showLine(node);
    } else if (node.type === 'choice') {
      renderStats();
      showChoice(node);
    } else if (node.type === 'actEnd') {
      renderStats();
      showActEnd(node);
    }
  }

  function advanceLine() {
    if (!state || modalOpen) {
      return;
    }

    const node = Story.getNode(state);
    if (node.type !== 'line') {
      return;
    }

    if (isTyping) {
      finishTyping(node.text);
      return;
    }

    const result = Story.advance(state);
    if (result.ok) {
      renderNode();
    }
  }

  function choose(index) {
    if (!state || modalOpen) {
      return;
    }

    const node = Story.getNode(state);
    if (node.type !== 'choice') {
      return;
    }

    const result = Story.choose(state, index);
    if (!result.ok) {
      return;
    }

    clearChoices();
    renderNode();
    renderStats(result.applied);
  }

  function showModal(html) {
    modalOpen = true;
    els.modalContent.innerHTML = html;
    els.modalLayer.hidden = false;
  }

  function hideModal() {
    modalOpen = false;
    els.modalLayer.hidden = true;
    els.modalContent.innerHTML = '';
  }

  function showActEnd(node) {
    const act = Story.getAct(state);
    showModal(''
      + '<div class="act-end-kicker">' + escapeHtml(act.shortTitle) + ' · 幕落</div>'
      + '<h2 class="act-end-title" id="modalTitle">' + escapeHtml(node.title) + '</h2>'
      + '<p class="act-end-summary">' + escapeHtml(node.summary) + '</p>'
      + '<div class="inner-grid">'
      + '  <div class="inner-card">'
      + '    <h4>妈妈没有说出口</h4>'
      + '    <p>' + escapeHtml(node.parentInner) + '</p>'
      + '  </div>'
      + '  <div class="inner-card is-child">'
      + '    <h4>小宇没有说出口</h4>'
      + '    <p>' + escapeHtml(node.childInner) + '</p>'
      + '  </div>'
      + '</div>'
      + '<div class="modal-actions">'
      + '  <button class="primary" id="nextActBtn" type="button">' + escapeHtml(node.nextLabel) + '</button>'
      + '</div>');

    document.getElementById('nextActBtn').addEventListener('click', nextAct);
  }

  function nextAct() {
    if (!state) {
      return;
    }
    const result = Story.continueAct(state);
    hideModal();

    if (result.ending) {
      showEnding(result.ending);
      return;
    }

    lineNo = 0;
    const act = Story.getAct(state);
    setScene(act, true);
    els.actFlash.classList.add('is-on');
    window.setTimeout(function () {
      renderNode();
      els.actFlash.classList.remove('is-on');
    }, 220);
  }

  function showEnding(ending) {
    document.body.dataset.ended = 'true';
    const stats = state.stats;
    const history = Story.getChoiceHistory(state);
    const recap = history.map(function (entry) {
      return ''
        + '<li class="recap-item">'
        + '  <span class="recap-act">' + escapeHtml(entry.actTitle.split(' · ')[0]) + '</span>'
        + '  <span class="recap-label">' + escapeHtml(entry.label) + '</span>'
        + '</li>';
    }).join('');

    showModal(''
      + '<div class="ending-head">'
      + '  <div class="ending-grade">' + escapeHtml(ending.grade) + '</div>'
      + '  <div>'
      + '    <div class="ending-kicker">结局 ' + escapeHtml(ending.id) + ' · ' + escapeHtml(ending.subtitle) + '</div>'
      + '    <h2 class="ending-title" id="modalTitle">' + escapeHtml(ending.title) + '</h2>'
      + '  </div>'
      + '</div>'
      + '<p class="ending-text">' + escapeHtml(ending.text) + '</p>'
      + '<p class="ending-note">' + escapeHtml(ending.note) + '</p>'
      + '<div class="ending-stats">'
      + '  <div class="ending-stat"><span>亲子信任</span><strong>' + stats.trust + '</strong></div>'
      + '  <div class="ending-stat"><span>孩子压力</span><strong>' + stats.pressure + '</strong></div>'
      + '  <div class="ending-stat"><span>相互理解</span><strong>' + stats.understanding + '</strong></div>'
      + '</div>'
      + '<p class="recap-title">你走过的六个选择</p>'
      + '<ul class="recap-list">' + recap + '</ul>'
      + '<div class="modal-actions">'
      + '  <button class="ghost" id="toCoverBtn" type="button" style="border-color:rgba(44,42,41,.25);color:#5c4b3b">回到封面</button>'
      + '  <button class="primary" id="replayBtn" type="button">重新走一遍</button>'
      + '</div>');

    document.getElementById('replayBtn').addEventListener('click', startStory);
    document.getElementById('toCoverBtn').addEventListener('click', showCover);
  }

  function startStory() {
    if (!Story) {
      return;
    }
    stopTyping();
    hideModal();
    state = Story.createState();
    lineNo = 0;

    els.cover.classList.add('is-hidden');
    els.choices.innerHTML = '';
    els.choices.hidden = true;
    els.dialogueText.textContent = '';
    els.speaker.textContent = '旁白';
    els.speakerTag.textContent = '';
    els.lineCount.textContent = '';
    els.advanceHint.hidden = false;
    lastActId = null;
    manualStates.mom = null;
    manualStates.xiaoyu = null;
    showCastHint();
    document.body.dataset.ended = 'false';

    renderStats();
    renderNode();
  }

  function showCover() {
    stopTyping();
    hideModal();
    state = null;
    lineNo = 0;
    els.cover.classList.remove('is-hidden');
    els.dialogueText.textContent = '';
    els.speaker.textContent = '旁白';
    els.speakerTag.textContent = '';
    els.lineCount.textContent = '';
    els.choices.innerHTML = '';
    els.choices.hidden = true;
    els.advanceHint.hidden = false;
    lastActId = null;
    manualStates.mom = null;
    manualStates.xiaoyu = null;
    hideCastHint();
    els.statPanel.innerHTML = '';
    els.progressLabel.textContent = '第一幕 / 共三幕';
    document.body.dataset.scene = 'dining';
    document.body.dataset.ended = 'false';
    document.body.removeAttribute('data-act');
    document.body.removeAttribute('data-node');
    lastScene = 'dining';
    updateActTrack();
  }

  function restart() {
    if (!state || state.ended) {
      startStory();
      return;
    }
    if (window.confirm('重新开始会清空当前进度，确定吗？')) {
      startStory();
    }
  }

  function init() {
    if (!Story) {
      els.startBtn.disabled = true;
      els.startBtn.textContent = '剧情数据加载失败';
      return;
    }

    renderStats();
    updateActTrack();

    els.startBtn.addEventListener('click', startStory);
    els.restartBtn.addEventListener('click', restart);
    bindCharacterInteraction();

    els.dialogueWrap.addEventListener('click', function (event) {
      if (event.target.closest('button')) {
        return;
      }
      advanceLine();
    });

    window.addEventListener('keydown', function (event) {
      if (!state || event.target.closest('.character')) {
        return;
      }

      if (event.key === ' ' || event.key === 'Enter') {
        if (event.target.closest('button')) {
          return;
        }
        event.preventDefault();
        if (!modalOpen) {
          advanceLine();
        }
        return;
      }

      if (/^[1-3]$/.test(event.key) && !modalOpen) {
        const node = Story.getNode(state);
        if (node.type === 'choice') {
          event.preventDefault();
          choose(Number(event.key) - 1);
        }
      }
    });

    window.__drama = {
      start: startStory,
      choose: choose,
      advance: advanceLine,
      getState: function () {
        return state ? JSON.parse(JSON.stringify(state)) : null;
      },
      getNode: function () {
        return state ? Story.getNode(state) : null;
      },
      story: Story,
    };
  }

  init();
})();
