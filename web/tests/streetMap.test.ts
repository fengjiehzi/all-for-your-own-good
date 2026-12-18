import { expect, it, vi } from 'vitest';
import { LocalMatchController } from '../src/app/localMatchController';
import { Role } from '../src/core/contracts';
import { GameConfig } from '../src/core/config/gameConfig';
import { storyActions } from '../src/drama/choices';
import { loadAutosave } from '../src/app/saveStorage';
import { interiors, type Interior } from '../src/explore/mapRooms';
import { getSceneMeta } from '../src/explore/sceneHotspots';
import { CITY_BUILDINGS } from '../src/explore/unlockRules';
import { gates } from '../src/explore/walkStage';
import { distance, onFloor, point, route, snap, Walker } from '../src/explore/walk';

it('放学路只经斑马线，30/60 帧耗时一致，松键后六像素内停稳', () => {
  function run(fps: number) {
    const w = new Walker('street', gates.classroom);
    w.path = route(w.room,w.pos,gates.home);
    let frames = 0;
    let crossed = false;
    while (w.path.length && frames++ < fps*4) {
      w.step(1/fps);
      expect(onFloor(w.room,w.pos)).toBe(true);
      if (w.pos.y > 268 && w.pos.y < 333) {
        crossed = true;
        expect(Math.abs(w.pos.x-245)).toBeLessThanOrEqual(21);
      }
    }
    expect(crossed).toBe(true);
    expect(w.pos).toEqual(gates.home);
    w.keys.add('d');
    for (let i=0;i<fps/2;i++) w.step(1/fps);
    const p = w.pos;
    w.keys.clear();
    for (let i=0;i<fps/4;i++) w.step(1/fps);
    expect(distance(p,w.pos)).toBeLessThanOrEqual(6);
    return frames/fps;
  }
  expect(Math.abs(run(30)/run(60)-1)).toBeLessThan(0.05);
  expect(snap('street',point(520,35))).toBeUndefined();
  expect(onFloor('street',point(444,245))).toBe(false);
});

it('点击改道与方向键抢回控制使用同一可走区域', () => {
  const w = new Walker('street',gates.classroom);
  w.path = route(w.room,w.pos,gates.exam);
  w.step(0.04);
  w.path = route(w.room,w.pos,gates.home);
  expect(w.path.at(-1)).toEqual(gates.home);
  w.keys.add('w');
  for (let i=0;i<10;i++) w.step(1/30);
  expect(w.path).toEqual([]);
  expect(w.speed).toBe(0);
  expect(onFloor(w.room,w.pos)).toBe(true);
});

it('室内每个门口和物件均可从入口走到，物件指向原场景交互', () => {
  for (const room of Object.keys(interiors) as Interior[]) {
    const { back, doors, objects } = interiors[room];
    const entry = doors.find(d => d[0] === back)!;
    const start = point(entry[4], entry[5]);
    const key = room === 'office' ? 'teachers_office_day' :
      CITY_BUILDINGS.find(b => b.id === (room === 'home' ? 'livingroom' : room))!.sceneKey;
    const ids = getSceneMeta(key).hotspots.map(s => s.id);
    const stops = doors.map(d => point(d[4], d[5]));
    for (const [id, , , x, y] of objects) {
      expect(ids).toContain(id);
      stops.push(point(x, y));
    }
    for (const end of stops) {
      expect(onFloor(room, end), room).toBe(true);
      expect(route(room, start, end).at(-1), room).toEqual(end);
    }
  }
  expect(onFloor('bedroom', point(120, 422))).toBe(false);
  expect(onFloor('office', point(510, 460))).toBe(false);
  expect(onFloor('corridor', point(795, 362))).toBe(false);
});

it('新开剧情按原规则推进，家长无需先在地图接班就能出加班卡', () => {
  const game = LocalMatchController.createStory(Role.Parent, 38);
  game.syncStoryCompanions();
  expect(game.submit({ intent: 'acknowledge' }).isAccepted).toBe(true);
  game.syncStoryCompanions();
  game.submit({ intent: 'endCommunication' });
  game.syncStoryCompanions();
  const cards = storyActions(GameConfig.loadDefault(), Role.Parent, game.projectForRole(Role.Parent));
  const overtime = cards.find(c => c.artId === 'ACT-P11')!;
  expect(game.submit(overtime.intent).isAccepted).toBe(true);
  expect(game.projectForRole(Role.Parent).memories?.at(-1)?.actions).toEqual(['ACT-P11']);
  game.dispose();
});

it('试验版存档保留剧情选择和草稿，探索见闻不锁定晚间安排', () => {
  const game = LocalMatchController.createStory(Role.Parent, 38);
  game.syncStoryCompanions();
  game.submit({ intent: 'chooseEventOption', eventId: 'R1', optionId: 'B' });
  const save = {
    schemaVersion: 1, storyVersion: 3, savedAt: '', playMode: 'solo_ai', experienceMode: 'story',
    setup: game['setup'], humanRoles: [Role.Parent], storyDraft: { round: 1, actions: ['ACT-P11'] },
    intentLog: [...game['intentLog'], { playerId: game['activePlayerId'], intent: null, storyFact: 'overtime' }],
  };
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(save) });
  const parsed = loadAutosave();
  vi.unstubAllGlobals();
  expect(parsed?.intentLog).toEqual(game['intentLog']);
  game.dispose();

  const resumed = LocalMatchController.resume(parsed!, 'relaxed');
  expect(resumed.projectForRole(Role.Parent).memories?.at(-1)?.option).toBe('B');
  expect(resumed.getStoryDraft()).toEqual(['ACT-P11']);
  resumed.saveStoryDraft([]);
  resumed.submit({ intent: 'acknowledge' });
  resumed.syncStoryCompanions();
  resumed.submit({ intent: 'endCommunication' });
  resumed.syncStoryCompanions();
  expect(resumed.submit({ intent: 'lockActions', slots: [] }).isAccepted).toBe(true);
  resumed.dispose();
});
