import { el } from '../screens/dom';
import { actorHeight, type Room } from './walk';

// 路人只沿背景中空出的通道活动，复用地图帧循环。停步后转身、看书或看表。
export function passersby(host: HTMLElement, room: Room, sheet: string, reduced: boolean) {
  const updates: Array<(dt: number) => void> = [];
  function add(row: 0 | 2, y: number, from: number, to: number, delay: number) {
    const person = el('div', 'fd-actor fd-passer');
    person.setAttribute('aria-hidden', 'true');
    const sprite = el('div', 'fd-cels');
    sprite.style.backgroundImage = 'url("' + sheet + '")';
    person.append(sprite);
    host.append(person);
    const height = actorHeight(room, y);
    person.style.height = height + '%';
    person.style.top = y / 5.6 + '%';
    const speed = height * (row ? 4.1 : 5.2);
    const duration = Math.abs(to - from) / speed;
    const rest = row ? 3.8 : 5.5;
    let time = -delay;
    let direction = Math.sign(to - from);
    function paint(x: number, r: number, cell: number, facing = direction) {
      person.style.left = x / 10 + '%';
      sprite.style.transform = 'scaleX(' + facing + ')';
      sprite.style.backgroundPosition = cell * 20 + '% ' + r * 100 / 3 + '%';
    }
    paint(from, row + 1, reduced ? 5 : 0);
    if (reduced) return;
    updates.push(dt => {
      time += dt;
      if (time < 0) return;
      if (time < duration) {
        const step = time * speed;
        const cell = [1, 2, 3, 4, 5, 0][Math.floor(step / (height * 0.72)) % 6]!;
        paint(from + direction * step, row, cell);
      } else if (time < duration + rest) {
        const elapsed = time - duration;
        const frame = Math.min(5, Math.floor(Math.min(elapsed, rest - elapsed) * 6));
        paint(to, row + 1, frame, rest - elapsed < .5 ? -direction : direction);
      } else {
        [from, to] = [to, from];
        direction *= -1;
        time = 0;
      }
    });
  }
  if (room === 'street') {
    add(0, 261, 325, 840, 0);
    add(2, 337, 745, 353, 1.4);
  } else if (room === 'corridor') add(0, 314, 421, 569, 0.6);
  else if (room === 'hospital') add(2, 424, 886, 466, 1.1);
  else if (room === 'tutoring') add(0, 361, 463, 586, 0.8);
  return (dt: number) => { for (const update of updates) update(dt); };
}
