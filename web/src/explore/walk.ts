export type Position = { x: number; y: number };
export type Room = 'classroom' | 'home' | 'street' | 'corridor' | 'office' | 'bedroom' | 'exam' | 'tutoring' | 'hospital';

export const point = (x: number, y: number): Position => ({ x, y });
export const distance = (a: Position, b: Position) => Math.hypot(b.x - a.x, b.y - a.y);
const crossings = [245, 609];
const trunks = [[41, 85], [425, 458], [528, 573], [917, 964]] as const;

export function onFloor(room: Room, { x, y }: Position): boolean {
  if (room === 'home') return x >= 52 && x <= 936 && y >= 426 && y <= 529;
  if (room === 'classroom') return x >= 255 && x <= 743 && y >= 384 && y <= 517 && !(x > 605 && y > 487);
  if (room === 'bedroom') return x >= 321 && x <= 757 && y >= 405 && y <= 482;
  if (room === 'office') return y >= 262 && y <= 406 && x >= 252 - (y-262)*.46 && x <= 765 + (y-262)*.4;
  if (room === 'corridor') return y >= 301 && y <= 515 && x >= 370 - (y-301)*.96 && x <= 600 + (y-301)*.55;
  if (room === 'tutoring') return y >= 317 && y <= 516 && x >= 450 - (y-317)*.36 && x <= 611 + (y-317)*.7;
  if (room === 'hospital') return y >= 418 && y <= 518 && x >= 416 && x <= 908;
  if (room === 'exam') return y >= 426 && y <= 524 && x >= 83 && x <= 924;
  if (room !== 'street' || x < 22 || x > 978) return false;
  if (y >= 236 && y <= 268) return y >= 258 || !trunks.some(([l,r]) => x >= l && x <= r);
  if (y >= 333 && y <= 361) return !(x > 443 && x < 550 && y > 343);
  return y > 268 && y < 333 && crossings.some(c => Math.abs(x - c) <= 21);
}

// 按脚底在透视地面上的深度缩放，同一处的行人与玩家共用尺度。
export function actorHeight(room: Room, y: number): number {
  if (room === 'street') return 14;
  if (room === 'office') return 26 + (y-262)*.15;
  if (room === 'corridor' || room === 'tutoring') return 21 + (y-300)*.16;
  if (room === 'bedroom') return 54 + (y-405)*.11;
  return 43 + (y-420)/18;
}

const corners = [
  ...crossings.flatMap(x => [point(x,262), point(x,340)]),
  ...trunks.flatMap(([l,r]) => [point(l - 6,263),point(r + 6,263)]),
  point(436,338),point(558,338),
];

function clear(room: Room, a: Position, b: Position): boolean {
  const steps = Math.ceil(distance(a,b));
  for (let i = 1; i <= steps; i++) {
    if (!onFloor(room, point(a.x + (b.x-a.x)*i/steps, a.y + (b.y-a.y)*i/steps))) return false;
  }
  return true;
}

function toward(a: Position, b: Position, amount: number) {
  const t = amount / (distance(a,b) || 1);
  return point(a.x + (b.x-a.x)*t, a.y + (b.y-a.y)*t);
}

// 同侧短距离吸附，远处点墙不隔楼拉人。
export function snap(room: Room, click: Position): Position | undefined {
  if (onFloor(room, click)) return click;
  for (let radius = 2; radius <= 32; radius += 2) {
    for (let i = 0; i < 16; i++) {
      const p = point(click.x + radius*Math.cos(i*Math.PI/8), click.y + radius*Math.sin(i*Math.PI/8));
      if (onFloor(room,p)) return p;
    }
  }
}

export function route(room: Room, start: Position, end: Position): Position[] {
  if (!onFloor(room,start) || !onFloor(room,end)) return [];
  if (clear(room,start,end)) return [end];
  const nodes = [start, end, ...(room === 'street' ? corners : room === 'classroom' ? [point(596,478)] : [])];
  const costs = nodes.map(() => Infinity);
  const previous = new Map<number, number>();
  const todo = new Set(nodes.keys());
  costs[0] = 0;
  while (todo.size) {
    const i = [...todo].reduce((a,b) => costs[a]! <= costs[b]! ? a : b);
    if (!Number.isFinite(costs[i]) || i === 1) break;
    todo.delete(i);
    for (const j of todo) {
      const a = nodes[i]!, b = nodes[j]!;
      const cost = costs[i]! + distance(a,b);
      if (cost < costs[j]! && clear(room,a,b)) {
        costs[j] = cost;
        previous.set(j,i);
      }
    }
  }
  if (!previous.has(1)) return [];
  const path: Position[] = [];
  for (let j = 1; j !== 0; j = previous.get(j)!) path.unshift(nodes[j]!);
  const smooth: Position[] = [];
  for (const [index, turn] of path.entries()) {
    const a = smooth.at(-1) ?? start, b = path[index+1];
    if (!b) { smooth.push(turn); break; }
    const r = Math.min(11,distance(a,turn)/2,distance(turn,b)/2);
    const p = toward(turn,a,r), q = toward(turn,b,r);
    const mid = point((p.x+q.x+2*turn.x)/4,(p.y+q.y+2*turn.y)/4);
    if (clear(room,p,mid) && clear(room,mid,q)) smooth.push(p,mid,q);
    else smooth.push(turn);
  }
  return smooth;
}

export const directionKeys: Record<string, Position> = {
  w:point(0,-1), arrowup:point(0,-1), s:point(0,1), arrowdown:point(0,1),
  a:point(-1,0), arrowleft:point(-1,0), d:point(1,0), arrowright:point(1,0),
};

export class Walker {
  keys = new Set<string>();
  path: Position[] = [];
  speed = 0;
  facing = 0;
  stride = 0;
  private direction = point(0,0);

  constructor(readonly room: Room, public pos: Position) {}

  stop() {
    this.keys.clear();
    this.path = [];
    this.speed = 0;
  }

  step(dt: number): number {
    const start = this.pos;
    const input = [...this.keys].map(k => directionKeys[k]!).reduce((a,b) => point(a.x+b.x,a.y+b.y), point(0,0));
    const magnitude = Math.hypot(input.x,input.y);
    if (magnitude) this.path = [];
    const max = this.room === 'street' ? 110 : 210;
    const length = this.path.reduce((sum,p,i) => sum + distance(this.path[i-1] ?? start,p),0);
    const target = magnitude ? max : Math.min(max,Math.sqrt(2*max*10*length));
    const old = this.speed;
    this.speed = target > old ? Math.min(target,old+dt*max/0.12) : Math.max(target,old-dt*max/0.1);
    let travel = (old+this.speed)*dt/2;
    if (this.path.length) {
      while (this.path.length && travel > 0) {
        const next = this.path[0]!, d = distance(this.pos,next);
        if (d <= travel || (this.path.length === 1 && d < 2)) {
          this.pos = this.path.shift()!;
          travel -= d;
        } else {
          this.pos = toward(this.pos,next,travel);
          travel = 0;
        }
      }
      if (!this.path.length) this.speed = 0;
    } else {
      if (magnitude) this.direction = point(input.x/magnitude,input.y/magnitude);
      const {x,y} = this.direction;
      for (let left = travel; left > 0; left -= 1) {
        const n = Math.min(1,left);
        const h = point(this.pos.x + n*x,this.pos.y);
        if (onFloor(this.room,h)) this.pos = h;
        const v = point(this.pos.x,this.pos.y + n*y);
        if (onFloor(this.room,v)) this.pos = v;
      }
    }
    const dx = this.pos.x-start.x, dy = this.pos.y-start.y;
    const moved = Math.hypot(dx,dy);
    if (moved < 0.001) this.speed = 0;
    else {
      const horizontal = Math.abs(dx) > Math.abs(dy) * (this.facing >= 2 ? 0.85 : 1.05);
      this.facing = horizontal ? (dx < 0 ? 2 : 3) : (dy < 0 ? 1 : 0);
      this.stride += moved / (this.room === 'street' ? 34 : 88);
    }
    return moved;
  }
}
