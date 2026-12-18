import { applyArt, artUrl, propPath, scenePathForKey } from '../art/artCatalog';
import { audioDirector } from '../audio/audioDirector';
import { button, el } from '../screens/dom';
import type { CityMapOptions } from './cityMap';
import { interiors, type Gesture, type Interior } from './mapRooms';
import { openRoomNote, type InspectObject } from './roomNote';
import { getSceneMeta, type SceneHotspot } from './sceneHotspots';
import { CITY_BUILDINGS, evaluateAllBuildings, findBuildingForScene } from './unlockRules';
import { point, type Position, type Room } from './walk';
import { gates, picture, streetTargets, walkStage, type Gate, type Target } from './walkStage';
import '../styles/streetMap.css';

function gateOf(scene: string): Gate {
  const id = findBuildingForScene(scene).id;
  return id === 'bedroom' || id === 'livingroom' ? 'home' : id === 'corridor' ? 'classroom' : id as Gate;
}

// 查看物件时保留脚点，只有直达和明确离开房间的操作才切换舞台。
export function openStreetMap(options: CityMapOptions, inspect: InspectObject, drawing = false) {
  const { view, viewRole, storySceneKey, currentSceneKey, previouslyUnlocked, lowStimulation } = options;
  const states = evaluateAllBuildings(view, storySceneKey, previouslyUnlocked);
  const buildings = CITY_BUILDINGS.filter(b => states.get(b.id)?.unlocked);
  const keys = new Map<Interior, string>();
  for (const b of buildings) keys.set(b.id === 'livingroom' ? 'home' : b.id as Interior, b.sceneKey);
  const light = storySceneKey.includes('night') ? 'night' : storySceneKey.includes('dusk') ? 'dusk' : 'day';
  if (keys.has('corridor') && (view.role === 'Teacher' || storySceneKey.startsWith('teachers_office_'))) {
    keys.set('office', light === 'night' ? 'teachers_office_night' : 'teachers_office_day');
  }
  const sceneArt = (key: string) => artUrl(scenePathForKey(key))!;
  function backdrop(room: Room) {
    if (room === 'street') return picture(light === 'night' ? 'street_night' : 'street');
    if (room === 'home' || room === 'exam') return picture(room);
    if (room === 'classroom') return sceneArt('classroom_' + light);
    if (room === 'corridor') return sceneArt('school_corridor_' + light);
    if (room === 'bedroom') return light === 'night' ? sceneArt('child_bedroom_door_night') : picture('bedroom_day');
    return sceneArt(keys.get(room)!);
  }

  const root = el('dialog', 'explore-modal-overlay fd-root fd-street-map fd-preparing');
  root.setAttribute('aria-label', '小城地图');
  root.dataset.light = light;
  const reduced = lowStimulation || matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.classList.toggle('fd-reduced', reduced);
  root.classList.toggle('fd-drawing', drawing);
  root.style.setProperty('--fd-items', 'url("' + picture('items') + '")');
  const stage = el('div', 'fd-stage');
  stage.tabIndex = -1;
  const hud = el('header', 'fd-hud');
  const place = el('span', 'fd-location');
  const info = el('p', 'fd-notice');
  info.setAttribute('role', 'status');
  const panel = el('section', 'fd-sheet');
  panel.hidden = true;
  root.append(stage, hud, info, panel);

  let pos = options.initialPos ?? gates[gateOf(currentSceneKey)];
  let room: Room = 'street';
  let walker: ReturnType<typeof walkStage>;
  let request = 0;
  let noticeTimer = 0;
  let loading = false;
  let note: ReturnType<typeof openRoomNote> | undefined;

  function notify(message: string) {
    clearTimeout(noticeTimer);
    info.hidden = false;
    info.textContent = message;
    noticeTimer = window.setTimeout(() => { info.hidden = true; }, 2600);
  }

  function reset() {
    request++;
    loading = false;
    panel.hidden = true;
    stage.inert = false;
    walker.pause(false);
    stage.focus();
  }

  async function enter(url: string, show: () => void, gesture?: Gesture, left = false) {
    if (loading) return;
    const token = ++request;
    loading = true;
    walker.pause(true);
    const img = new Image();
    img.src = url;
    try {
      await Promise.all([img.decode(), gesture && walker.interact(gesture, left)]);
    } catch {
      if (token === request) {
        reset();
        notify('画面未加载，请稍后再试。');
      }
      return;
    }
    if (token !== request) return;
    loading = false;
    show();
  }

  function selectScene(key: string) {
    close(false);
    options.onSelectScene(key, key === storySceneKey, gates[gateOf(key)]);
  }

  function visit(key: string) {
    void enter(sceneArt(key), () => {
      audioDirector.play('key_turn');
      selectScene(key);
    });
  }

  function go(to: Room) {
    void enter(backdrop(to), () => {
      reset();
      audioDirector.play('key_turn');
      draw(to);
    });
  }

  function list() {
    if (loading) return;
    walker.pause(true);
    stage.inert = true;
    panel.hidden = false;
    const body = el('div', 'fd-scroll');
    for (const [id, key] of keys) {
      const row = el('div', 'fd-destination');
      const name = interiors[id].name;
      const walk = button('走走', 'fd-walk-in', () => go(id));
      walk.setAttribute('aria-label', '步行探索' + name);
      const shortcut = buildings.find(b => b.sceneKey === key)?.shortName ?? name;
      row.append(button(shortcut, 'fd-row', () => visit(key)), walk);
      body.append(row);
    }
    panel.replaceChildren(el('h2', '', '地点直达'), body, button('留在原地', '', reset));
    body.querySelector('button')?.focus();
  }

  function doors() {
    return streetTargets(stage, gate => {
      const state = states.get(gate === 'home' ? 'livingroom' : gate)!;
      if (!state.unlocked) return { reason: state.reason, enter: () => notify(state.reason) };
      return { reason: '', image: backdrop(gate), enter: () => go(gate) };
    });
  }

  function indoors(id: Interior) {
    const targets: Target[] = [];
    const key = keys.get(id)!;
    const spots = getSceneMeta(key).hotspots.filter(s => !s.roles || s.roles.includes(viewRole));
    const layout = interiors[id];
    const desk = id === 'bedroom' ? sceneArt('child_bedroom_desk_' + (light === 'night' ? 'night' : 'day')) : '';
    const objects = new Map<SceneHotspot, HTMLButtonElement>();

    function look(spot: SceneHotspot, gesture: Gesture | undefined, left: boolean) {
      void enter(desk || backdrop(id), () => {
        stage.inert = true;
        hud.hidden = info.hidden = true;
        note = openRoomNote(root, spot, objects, desk, inspect, () => selectScene(key), () => {
          note = undefined;
          hud.hidden = false;
          reset();
          objects.get(spot)!.focus();
        });
      }, gesture, left);
    }
    function add(label: string, x: number, y: number, at: Position, use: () => void, preload: string) {
      const node = el('button', 'fd-spot');
      node.type = 'button';
      node.setAttribute('aria-label', label);
      Object.assign(node.style, { left: x + '%', top: y + '%' });
      node.append(el('span', 'fd-pip'), el('span', 'fd-tag', label));
      stage.append(node);
      targets.push({ element: node, at, label, use, preload });
      return node;
    }

    for (const [to, label, x, y, sx, sy] of layout.doors) {
      if (to !== 'street' && !keys.has(to)) continue;
      const node = add(label, x, y, point(sx, sy), () => go(to), backdrop(to));
      node.classList.add('fd-door');
    }
    for (const [spotId, x, y, sx, sy, gesture] of layout.objects) {
      const spot = spots.find(s => s.id === (key === 'teachers_office_night' ? 'office_desk_night' : spotId));
      if (!spot) continue;
      const node = add(spot.label, x, y, point(sx, sy), () => look(spot, gesture, sx > x*10), desk || backdrop(id));
      objects.set(spot, node);
      node.dataset.object = spot.id;
      if (spot.objectArtId && id !== 'office') {
        const prop = el('span', 'fd-prop');
        if (spotId === 'classroom_focus_day') {
          prop.classList.add('fd-paper');
          prop.style.backgroundImage = 'var(--fd-items)';
        } else applyArt(prop, propPath(spot.objectArtId), { fit: 'contain' });
        node.prepend(prop);
      }
    }
    return targets;
  }

  function draw(next: Room) {
    const previous = room;
    const previousArt = stage.style.backgroundImage;
    walker?.destroy();
    info.hidden = true;
    stage.replaceChildren();
    room = next;
    root.dataset.room = room;
    place.textContent = room === 'street' ? '小城街区' : interiors[room].name;
    stage.style.backgroundImage = 'url("' + backdrop(room) + '")';
    let start: Position;
    if (room === 'street') {
      if (previous !== 'street') pos = gates[gateOf(keys.get(previous)!)];
      start = pos;
    } else {
      const { doors, back } = interiors[room];
      const entry = doors.find(d => d[0] === previous) ?? doors.find(d => d[0] === back)!;
      start = point(entry[4], entry[5]);
    }
    const targets = room === 'street' ? doors() : indoors(room);
    walker = walkStage(stage, room, viewRole, targets, start, reduced, p => { if (room === 'street') pos = p; }, notify);
    if (room === 'classroom' || room === 'office') stage.append(el('div', 'fd-foreground'));
    if (previousArt && !reduced) {
      const veil = el('div', 'fd-previous');
      veil.style.backgroundImage = previousArt;
      stage.append(veil);
      veil.addEventListener('animationend', () => veil.remove(), { once: true });
    }
    stage.focus();
  }

  function close(notifyClose = true) {
    if (!root.isConnected) return;
    request++;
    clearTimeout(noticeTimer);
    walker.destroy();
    window.removeEventListener('blur', halt);
    root.close();
    root.remove();
    if (notifyClose) options.onClose?.(pos);
  }

  function halt() {
    walker.halt();
    root.classList.remove('fd-reveal');
  }
  root.addEventListener('keydown', e => {
    e.stopPropagation();
    const k = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey || k === 'tab') return;
    if (k === 'alt') {
      e.preventDefault();
      root.classList.add('fd-reveal');
      return;
    }
    if (note) {
      if (k === 'escape' || k === 'm') {
        e.preventDefault();
        if (!e.repeat) note.back();
      } else if (e.repeat && (k === 'enter' || k === ' ')) e.preventDefault();
      return;
    }
    if (root.classList.contains('fd-preparing') && k !== 'escape' && k !== 'm') {
      e.preventDefault();
      return;
    }
    if (e.repeat) { e.preventDefault(); return; }
    if (k === 'escape' || k === 'm') {
      e.preventDefault();
      if (loading || !panel.hidden) reset();
      else if (k === 'm') close();
      else if (!walker.halt()) {
        if (room === 'street') close();
        else go(interiors[room].back);
      }
    } else if (loading && (k === 'enter' || k === ' ')) {
      e.preventDefault();
      walker.skip();
    } else if (panel.hidden && !(k === 'enter' && e.target instanceof HTMLButtonElement) && walker.key(k, true)) {
      e.preventDefault();
      stage.focus();
    }
  });
  root.addEventListener('keyup', e => {
    if (e.key === 'Alt') {
      e.stopPropagation();
      root.classList.remove('fd-reveal');
    }
    walker.key(e.key.toLowerCase(), false);
  });
  root.addEventListener('cancel', e => { e.preventDefault(); if (note) note.back(); else close(); });
  window.addEventListener('blur', halt);
  hud.append(button('回到现场', 'fd-place', () => visit(storySceneKey)), place,
    button('地点直达', 'fd-book', list), button('关闭', 'fd-hints', () => close()));
  document.body.append(root);
  root.showModal();
  draw('street');
  const street = new Image();
  street.src = backdrop('street');
  street.decode().catch(() => {
    if (root.isConnected) notify('街景未加载，可以使用「地点直达」。');
  }).finally(() => root.classList.remove('fd-preparing'));
  return { close };
}
