import { artUrl } from '../art/artCatalog';
import { audioDirector } from '../audio/audioDirector';
import { Role } from '../core/contracts';
import { button, el } from '../screens/dom';
import type { Gesture } from './mapRooms';
import { passersby } from './passersby';
import { actorHeight, directionKeys, distance, onFloor, point, route, snap, Walker, type Position, type Room } from './walk';

export const picture = (key: string) => artUrl('exploration/' + key + '.png')!;
export const gates = {
  classroom: point(225,238), home: point(239,355), exam: point(774,242),
  tutoring: point(685,357), hospital: point(902,350),
};
export type Gate = keyof typeof gates;
export interface Target {
  element: HTMLButtonElement;
  at: Position;
  label: string;
  use: () => void;
  preload?: string;
}

export function streetTargets(host: HTMLElement, destination: (gate: Gate) => { enter: () => void; reason: string; image?: string }) {
  const labels = { classroom:'进学校', home:'进家门', exam:'考场楼', tutoring:'补习机构', hospital:'市医院' };
  return (Object.keys(gates) as Gate[]).map(id => {
    const at = gates[id];
    const label = labels[id];
    const {enter,reason,image} = destination(id);
    const node = el('button','fd-spot fd-gate' + (reason ? ' fd-closed' : ''));
    node.type = 'button';
    node.setAttribute('aria-label',label);
    Object.assign(node.style,{left:at.x/10+'%',top:at.y<300 ? '31%' : '76%',width:id === 'classroom' ? '22%' : '15%',height:'26%'});
    node.append(el('span','fd-pip'),el('span','fd-tag',label));
    host.append(node);
    return { element:node, at, label:reason || label, use:enter, preload:reason ? undefined : image };
  });
}

export function walkStage(host: HTMLElement, room: Room, role: Role, targets: Target[], start: Position,
  reduced: boolean, save: (p: Position) => void, notify: (text: string) => void) {
  const outside = room === 'street';
  audioDirector.setOutdoors(outside);
  const walker = new Walker(room, outside && !onFloor(room, start) ? gates.classroom : start);
  const animatePassersby = passersby(host, room, picture('neighbors'), reduced);
  const actions = new Image();
  if (!outside && !reduced) actions.src = picture('interact');
  const actor = el('div','fd-actor');
  const sprite = el('div','fd-sprite');
  const sheet = new Image();
  sheet.onload = () => { sprite.style.backgroundImage = 'url("' + sheet.src + '")'; };
  sheet.onerror = () => notify('行走图未加载，可以使用「地点直达」。');
  sheet.src = picture(Role[role].toLowerCase());
  actor.append(sprite);
  let gesture: Animation | undefined;
  const prompt = button('', 'fd-approach', () => {
    if (gesture) return gesture.finish();
    if (paused) return;
    if (moving && selected && !outside) {
      walker.pos = selected.at;
      walker.stop();
      settle();
    } else if (!moving) near?.use();
  });
  const preview = document.createElementNS('http://www.w3.org/2000/svg','svg');
  preview.setAttribute('viewBox','0 0 1000 560');
  preview.classList.add('fd-path');
  const path = document.createElementNS(preview.namespaceURI,'polyline');
  preview.append(path);
  const footprint = el('span','fd-footprint');
  host.append(preview,footprint,actor,prompt);
  let moving = false;
  let selected: Target | undefined;
  let near: Target | undefined;
  let frame = 0, last = performance.now(), idleSince = last;
  let paused = false;
  const warmed = new Set<string>();

  function checkDoor() {
    const nearby = targets.filter(t => distance(t.at, walker.pos) <= (near === t ? 46 : 32));
    const next = selected && nearby.includes(selected) ? selected :
      nearby.sort((a,b) => distance(a.at,walker.pos)-distance(b.at,walker.pos))[0];
    if (next !== near) {
      near?.element.classList.remove('is-near');
      near = next;
      near?.element.classList.add('is-near');
      if (near?.preload && !warmed.has(near.preload)) {
        warmed.add(near.preload);
        const image = new Image();
        image.src = near.preload;
      }
    }
    const label = moving ? (!outside && selected ? '跳过走近' : '') : near?.label ?? '';
    if (prompt.textContent !== label) prompt.textContent = label;
    prompt.hidden = !label;
  }

  function paint(now: number) {
    const {x,y} = walker.pos;
    actor.style.left = x/10 + '%';
    actor.style.top = y/5.6 + '%';
    actor.style.height = actorHeight(room,y) + '%';
    const cell = moving ? Math.floor(walker.stride*4)%8 : 8 + (reduced ? 0 : Math.floor((now-idleSince)/1750)%2);
    sprite.style.backgroundPosition = (cell*100/9) + '% ' + (walker.facing*100/3) + '%';
  }
  function settle() {
    moving = false;
    idleSince = performance.now();
    preview.replaceChildren(path);
    path.removeAttribute('points');
    footprint.hidden = true;
    checkDoor();
    if (near) {
      const dx = near.element.offsetLeft / host.clientWidth - walker.pos.x / 1000;
      const inFront = near.element.offsetTop / host.clientHeight > walker.pos.y / 560;
      walker.facing = Math.abs(dx) < .07 ? (inFront ? 0 : 1) : dx < 0 ? 2 : 3;
    }
    save({ ...walker.pos });
    paint(idleSince);
  }
  function halt() {
    const wasMoving = moving || walker.keys.size > 0;
    walker.stop();
    selected?.element.classList.remove('is-chosen');
    selected = undefined;
    if (wasMoving) settle();
    return wasMoving;
  }
  function go(to: Position, target?: Target) {
    if (paused) return;
    const line = route(room, walker.pos, to);
    if (!line.length) return notify('从门口那一侧过去。');
    selected?.element.classList.remove('is-chosen');
    selected = target;
    selected?.element.classList.add('is-chosen');
    walker.keys.clear();
    walker.path = line;
    moving = true;
    if (outside && line.length > 1) path.setAttribute('points',[walker.pos,...line].map(p => p.x+','+p.y).join(' '));
    else path.removeAttribute('points');
    footprint.hidden = false;
    footprint.style.left = to.x/10 + '%';
    footprint.style.top = to.y/5.6 + '%';
    checkDoor();
  }
  function ground(e: MouseEvent) {
    if (e.target !== host) return;
    const rect = host.getBoundingClientRect();
    const to = snap(room,point((e.clientX-rect.left)*1000/rect.width,(e.clientY-rect.top)*560/rect.height));
    if (to) go(to);
    else notify('这里走不过去，试试旁边的门口。');
  }
  host.addEventListener('click',ground);
  for (const t of targets) {
    t.element.onclick = (e) => {
      if (paused || e.detail > 1) return;
      if (!moving && near === t) t.use();
      else go(t.at,t);
    };
  }
  function interact(kind: Gesture, left: boolean) {
    if (reduced || !actions.naturalWidth) return;
    const row = kind === 'sit' ? 3 : role === Role.Child ? 0 : role === Role.Parent ? 1 : 2;
    const sequence = kind === 'read' ? [3, 4, 5, 4, 5, 5] : [0, 1, 2, 3, 4, 5, 5];
    const pose = el('div', 'fd-cels fd-gesture');
    pose.style.backgroundImage = 'url("' + actions.src + '")';
    pose.style.transform = left ? 'scaleX(-1)' : '';
    actor.append(pose);
    sprite.hidden = true;
    prompt.textContent = '跳过动作';
    prompt.hidden = false;
    gesture = pose.animate(sequence.map(cell => ({
      backgroundPosition: cell * 20 + '% ' + row * 100 / 3 + '%', easing: 'steps(1, end)',
    })), { duration: kind === 'sit' ? 1120 : 820, fill: 'both' });
    return gesture.finished.catch(() => undefined);
  }
  function cancelGesture() {
    if (!gesture) return;
    gesture.cancel();
    gesture = undefined;
    actor.querySelector('.fd-gesture')?.remove();
    sprite.hidden = false;
    checkDoor();
  }

  function tick(now: number) {
    const dt = Math.min(0.05,(now-last)/1000);
    last = now;
    if (!paused) animatePassersby(dt);
    if (!paused && (moving || walker.keys.size)) {
      const step = Math.floor(walker.stride);
      const moved = walker.step(dt);
      if (Math.floor(walker.stride) > step) audioDirector.play(outside ? 'step_street' : room === 'home' || room === 'bedroom' ? 'step_wood' : 'step_tile');
      if (moved) moving = true;
      if (!walker.speed && !walker.path.length && moving) settle();
      else { checkDoor(); paint(now); }
    } else if (!reduced && Math.floor((now-idleSince)/1750) !== Math.floor((now-idleSince-dt*1000)/1750)) paint(now);
    frame = requestAnimationFrame(tick);
  }
  footprint.hidden = true;
  checkDoor();
  paint(last);
  frame = requestAnimationFrame(tick);
  return {
    halt,
    interact,
    skip() { gesture?.finish(); },
    pause(value: boolean) { paused = value; if (value) halt(); else cancelGesture(); },
    key(key: string, down: boolean) {
      if (Object.hasOwn(directionKeys,key)) {
        if (down && !paused) {
          walker.path = [];
          path.removeAttribute('points');
          footprint.hidden = true;
          selected?.element.classList.remove('is-chosen');
          selected = undefined;
          walker.keys.add(key);
        } else walker.keys.delete(key);
        return true;
      }
      if (down && key === 'enter' && near && !moving && !paused) { near.use(); return true; }
      return false;
    },
    destroy() { cancelGesture(); audioDirector.setOutdoors(false); cancelAnimationFrame(frame); host.removeEventListener('click',ground); }
  };
}
