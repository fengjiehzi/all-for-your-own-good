import type { Room } from './walk';

export type Interior = Exclude<Room, 'street'>;
type Door = [to: Room, label: string, x: number, y: number, stopX: number, stopY: number];
export type Gesture = 'read' | 'sit' | 'take';
type ObjectPoint = [id: string, x: number, y: number, stopX: number, stopY: number, gesture?: Gesture];

// 热区使用原画百分比，落脚点使用 1000 × 560 的地面坐标。物件 id 来自原场景。
export const interiors: Record<Interior, {
  name: string;
  back: Room;
  doors: Door[];
  objects: ObjectPoint[];
}> = {
  classroom: {
    name: '教室', back: 'street',
    doors: [['street', '走出教室', 95, 35, 730, 408], ['corridor', '红榜连廊', 9, 38, 264, 426]],
    objects: [
      ['classroom_focus_day', 84, 58, 698, 461, 'read'],
      ['classroom_podium_day', 49, 44, 392, 399, 'read'],
      ['classroom_board_day', 83, 30, 640, 395],
    ],
  },
  corridor: {
    name: '红榜连廊', back: 'classroom',
    doors: [
      ['classroom', '回教室', 94, 42, 704, 510],
      ['street', '下楼出校', 31, 43, 314, 380],
      ['office', '年级组办公室', 61, 38, 562, 325],
    ],
    objects: [['corridor_board_day', 76, 34, 605, 369], ['corridor_sheet_review', 79, 65, 659, 437, 'take']],
  },
  office: {
    name: '年级组办公室', back: 'corridor',
    doors: [['corridor', '回走廊', 14, 27, 258, 298]],
    objects: [['office_desk_day', 48, 85, 421, 394, 'read']],
  },
  home: {
    name: '家里', back: 'street',
    doors: [['street', '出门', 7, 43, 80, 449], ['bedroom', '进卧室', 84, 44, 838, 451]],
    objects: [
      ['living_photo_night', 30, 18, 255, 437], ['living_tv_night', 30, 39, 198, 476],
      ['living_table_bill', 53, 48, 423, 467, 'read'], ['living_hot_milk', 64, 46, 732, 450],
    ],
  },
  bedroom: {
    name: '卧室', back: 'home',
    doors: [['home', '回客厅', 65, 42, 654, 415]],
    objects: [
      ['desk_study', 11, 53, 333, 462, 'sit'],
      ['desk_drawer_hide', 26, 28, 402, 419, 'read'],
      ['bedroom_lamp', 19, 37, 484, 412],
    ],
  },
  exam: {
    name: '考场楼', back: 'street',
    doors: [['street', '离开考场', 92, 31, 904, 438]],
    objects: [['exam_ticket', 27, 52, 362, 437, 'take'], ['exam_sheet_check', 79, 52, 677, 446, 'read']],
  },
  tutoring: {
    name: '补习机构', back: 'street',
    doors: [['street', '走出补习楼', 55, 38, 546, 329]],
    objects: [['tutoring_stand', 13, 54, 409, 473, 'read'], ['tutoring_drill', 88, 43, 689, 463]],
  },
  hospital: {
    name: '医院急诊', back: 'street',
    doors: [['street', '走出急诊楼', 86, 47, 834, 424]],
    objects: [['hospital_notice', 63, 44, 571, 441, 'read']],
  },
};
