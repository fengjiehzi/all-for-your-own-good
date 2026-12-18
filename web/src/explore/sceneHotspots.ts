import { NodeId, Role } from '../core/contracts';
import { applyArt, artUrl, propPath } from '../art/artCatalog';
import { el } from '../screens/dom';

/** 场景内真实物件的交互类型。 */
export type HotspotKind = 'challenge' | 'inspect' | 'map' | 'bag';

/** 孩子视角 4 个核心场景挑战 ID。 */
export type SceneChallengeId =
  | 'bedroom_study_focus'
  | 'bedroom_hide_check'
  | 'classroom_catch_drift'
  | 'exam_answer_sheet';

/**
 * 场景内可交互物体定义：
 * - 若配置了 objectArtId：直接在画面对应桌面/墙面摆放仓库现成的透明底手绘道具实体，
 *   鼠标悬停时直接让「物体本身」沿真实边缘轮廓发光并微微抬起（无任何方框）。
 * - 若无 objectArtId（例如画在背景原画里的门、窗、老电视）：鼠标悬停时只出现无边框的柔和径向微光与极简物体名。
 */
export interface SceneHotspot {
  id: string;
  label: string;
  actionHint: string;
  kind: HotspotKind;
  /** 实体物体使用中心点 + 像素/百分比尺寸；背景大结构使用矩形范围百分比 */
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
  /** 摆放在场景上的透明底手绘物体素材 ID（props/prop_*.png）；有此字段时交互直接作用在物体本身 */
  objectArtId?: string;
  /** 物体自然摆放旋转角度（度），让物品像真实放在桌面上一样自然 */
  rotateDeg?: number;
  challengeId?: SceneChallengeId;
  inspectTitle?: string;
  inspectBody?: string;
  thoughtBubble?: string;
  propArtId?: string;
  roles?: readonly Role[];
}

export interface SceneMeta {
  sceneKey: string;
  placeName: string;
  timeSubtitle: string;
  ambientTip: string;
  hotspots: readonly SceneHotspot[];
}

/**
 * 25 个现成手绘场景的物体交互清单：
 * 所有核心可交互物品均直接使用透明底手绘道具摆在桌面/槽位上，悬停时物体自身泛轮廓光，绝无硬方框。
 */
export const SCENE_META: Record<string, SceneMeta> = {
  child_bedroom_desk_night: {
    sceneKey: 'child_bedroom_desk_night',
    placeName: '孩子卧室 · 书桌',
    timeSubtitle: '深夜台灯 · 22:40',
    ambientTip: '点击书桌上的错题本、桌角速写本、台灯或墙上书包即可直接互动。',
    hotspots: [
      {
        id: 'desk_study',
        label: '红蓝笔错题本',
        actionHint: '熬夜刷题 · 稳住神',
        kind: 'challenge',
        challengeId: 'bedroom_study_focus',
        objectArtId: 'mistake_notebook',
        leftPct: 35,
        topPct: 76,
        widthPct: 12,
        heightPct: 18,
        rotateDeg: -4,
        roles: [Role.Child],
      },
      {
        id: 'desk_drawer_hide',
        label: '半藏在桌角的速写本',
        actionHint: '门外脚步 · 躲查房',
        kind: 'challenge',
        challengeId: 'bedroom_hide_check',
        objectArtId: 'sketchbook',
        leftPct: 58,
        topPct: 75,
        widthPct: 10.5,
        heightPct: 16,
        rotateDeg: 6,
        roles: [Role.Child],
      },
      {
        id: 'bedroom_lamp',
        label: '旧台灯',
        actionHint: '查看台灯底座便签',
        kind: 'inspect',
        leftPct: 11,
        topPct: 26,
        widthPct: 12,
        heightPct: 42,
        inspectTitle: '台灯底座压着的倒计时便签',
        inspectBody: '便利贴边缘已经卷起来了，背面用极小的字写着一串大学专业名，又被蓝笔划掉了一半。',
        thoughtBubble: '再撑一会吧，把这页压轴题对完答案就睡……',
        propArtId: 'desk_lamp',
      },
      {
        id: 'bedroom_wall_bag',
        label: '墙上的书包',
        actionHint: '翻看书包物品',
        kind: 'bag',
        leftPct: 87,
        topPct: 11,
        widthPct: 8,
        heightPct: 26,
      },
    ],
  },
  child_bedroom_desk_day: {
    sceneKey: 'child_bedroom_desk_day',
    placeName: '孩子卧室 · 书桌',
    timeSubtitle: '周末白天 · 14:20',
    ambientTip: '点击书桌上的错题本、速写本或墙上书包可以直接互动。',
    hotspots: [
      {
        id: 'desk_study_day',
        label: '摊开的错题本',
        actionHint: '熬夜刷题 · 稳住神',
        kind: 'challenge',
        challengeId: 'bedroom_study_focus',
        objectArtId: 'mistake_notebook',
        leftPct: 35,
        topPct: 76,
        widthPct: 12,
        heightPct: 18,
        rotateDeg: -3,
        roles: [Role.Child],
      },
      {
        id: 'desk_drawer_day',
        label: '画了一半的速写本',
        actionHint: '翻看抽屉私物',
        kind: 'inspect',
        objectArtId: 'sketchbook',
        leftPct: 58,
        topPct: 75,
        widthPct: 10.5,
        heightPct: 16,
        rotateDeg: 5,
        inspectTitle: '压在教辅底下的速写本',
        inspectBody: '里面夹着几张旧漫画页，最上面盖着一张空白志愿草表。',
        thoughtBubble: '等考完那天，一定要把这本画完。',
        propArtId: 'sketchbook',
      },
      {
        id: 'bedroom_wall_bag_day',
        label: '墙上的书包',
        actionHint: '翻看书包物品',
        kind: 'bag',
        leftPct: 87,
        topPct: 11,
        widthPct: 8,
        heightPct: 26,
      },
    ],
  },
  child_bedroom_door_night: {
    sceneKey: 'child_bedroom_door_night',
    placeName: '孩子卧室 · 门边',
    timeSubtitle: '熄灯前后 · 23:20',
    ambientTip: '点击门锁、窗边书桌上的错题本或挂着的书包可直接交互。',
    hotspots: [
      {
        id: 'door_hide_check',
        label: '门闩与门缝光',
        actionHint: '门外脚步 · 躲查房',
        kind: 'challenge',
        challengeId: 'bedroom_hide_check',
        objectArtId: 'door_lock',
        leftPct: 67,
        topPct: 34,
        widthPct: 8.5,
        heightPct: 14,
        roles: [Role.Child],
      },
      {
        id: 'door_desk_study',
        label: '窗边错题本',
        actionHint: '熬夜刷题 · 稳住神',
        kind: 'challenge',
        challengeId: 'bedroom_study_focus',
        objectArtId: 'mistake_notebook',
        leftPct: 14,
        topPct: 48,
        widthPct: 9.5,
        heightPct: 15,
        rotateDeg: -6,
        roles: [Role.Child],
      },
      {
        id: 'door_wall_bag',
        label: '挂着的书包',
        actionHint: '翻看书包物品',
        kind: 'bag',
        leftPct: 39,
        topPct: 17,
        widthPct: 11,
        heightPct: 22,
      },
    ],
  },
  classroom_day: {
    sceneKey: 'classroom_day',
    placeName: '重点高中 · 高中教室',
    timeSubtitle: '白天课间 · 09:40',
    ambientTip: '点击课桌上的套卷、讲台红笔花名册、成绩栏或教室门即可直接互动。',
    hotspots: [
      {
        id: 'classroom_focus_day',
        label: '课桌上的早自习套卷',
        actionHint: '自习走神 · 抓回神',
        kind: 'challenge',
        challengeId: 'classroom_catch_drift',
        objectArtId: 'exam_revision_packet',
        leftPct: 84,
        topPct: 60,
        widthPct: 10,
        heightPct: 15,
        rotateDeg: -5,
        roles: [Role.Child],
      },
      {
        id: 'classroom_board_day',
        label: '墙上成绩栏',
        actionHint: '查看班级排名红线',
        kind: 'inspect',
        leftPct: 77,
        topPct: 21,
        widthPct: 11.5,
        heightPct: 23,
        inspectTitle: '教室右侧的成绩栏',
        inspectBody: '重点班分数线被红笔画了双横线。新榜单贴在旧的一张上面，边角叠得很厚。',
        thoughtBubble: '每次抬头看见成绩栏里的红线，胃里就有点发紧。',
        propArtId: 'redpen_roster',
      },
      {
        id: 'classroom_podium_day',
        label: '讲台红笔花名册',
        actionHint: '查看讲台点名册',
        kind: 'inspect',
        objectArtId: 'redpen_roster',
        leftPct: 48,
        topPct: 44,
        widthPct: 8.5,
        heightPct: 13,
        rotateDeg: 3,
        inspectTitle: '讲台一角的红笔花名册',
        inspectBody: '花名册页角卷起，最新一次周测退步名单上划着几道细红线。',
        thoughtBubble: '只要不掉出重点班线，今晚回家就能少挨一顿盘问。',
        propArtId: 'redpen_roster',
      },
      {
        id: 'classroom_door_day',
        label: '教室门',
        actionHint: '走出教室 · 小城地图',
        kind: 'map',
        leftPct: 93,
        topPct: 12,
        widthPct: 7,
        heightPct: 40,
      },
    ],
  },
  classroom_dusk: {
    sceneKey: 'classroom_dusk',
    placeName: '重点高中 · 高中教室',
    timeSubtitle: '黄昏放学 · 17:50',
    ambientTip: '点击课桌上的套卷、讲台成绩单或教室门可直接互动。',
    hotspots: [
      {
        id: 'classroom_focus_dusk',
        label: '黄昏课桌套卷',
        actionHint: '自习走神 · 抓回神',
        kind: 'challenge',
        challengeId: 'classroom_catch_drift',
        objectArtId: 'exam_revision_packet',
        leftPct: 84,
        topPct: 60,
        widthPct: 10,
        heightPct: 15,
        rotateDeg: -5,
        roles: [Role.Child],
      },
      {
        id: 'classroom_podium_dusk',
        label: '讲台上的成绩条',
        actionHint: '查看刚裁好的成绩条',
        kind: 'inspect',
        objectArtId: 'exam_score_slip',
        leftPct: 48,
        topPct: 44,
        widthPct: 8.5,
        heightPct: 13,
        inspectTitle: '刚裁好的阶段成绩条',
        inspectBody: '每张纸条折得方方正正，折痕里还能闻到速印机的油墨味。',
        thoughtBubble: '考得不好时，连把纸条塞进校服兜里的动作都怕被看见。',
        propArtId: 'report_card',
      },
      {
        id: 'classroom_door_dusk',
        label: '教室门',
        actionHint: '走出教室 · 小城地图',
        kind: 'map',
        leftPct: 93,
        topPct: 12,
        widthPct: 7,
        heightPct: 40,
      },
    ],
  },
  classroom_night: {
    sceneKey: 'classroom_night',
    placeName: '重点高中 · 晚自习教室',
    timeSubtitle: '晚自习 · 21:15',
    ambientTip: '点击课桌套卷、成绩栏或教室后门可触发互动。',
    hotspots: [
      {
        id: 'classroom_focus_night',
        label: '晚自习练习卷',
        actionHint: '自习走神 · 抓回神',
        kind: 'challenge',
        challengeId: 'classroom_catch_drift',
        objectArtId: 'exam_revision_packet',
        leftPct: 84,
        topPct: 60,
        widthPct: 10,
        heightPct: 15,
        rotateDeg: -4,
        roles: [Role.Child],
      },
      {
        id: 'classroom_board_night',
        label: '晚灯下的成绩栏',
        actionHint: '留神上次排名变化',
        kind: 'inspect',
        leftPct: 77,
        topPct: 21,
        widthPct: 11.5,
        heightPct: 23,
        inspectTitle: '冷白灯下的排名表',
        inspectBody: '日光灯把纸面照得泛青，距离十点下晚自习还有四十五分钟。',
        thoughtBubble: '只要熬到十点下自习的铃响，今天就算扛过去了。',
        propArtId: 'countdown_board',
      },
      {
        id: 'classroom_door_night',
        label: '教室后门',
        actionHint: '离开教室 · 小城地图',
        kind: 'map',
        leftPct: 93,
        topPct: 12,
        widthPct: 7,
        heightPct: 40,
      },
    ],
  },
  exam_classroom_day: {
    sceneKey: 'exam_classroom_day',
    placeName: '重点高中 · 标准化考场',
    timeSubtitle: '大考交卷前 · 11:25',
    ambientTip: '点击桌面上的答题卡或准考证可直接交互，点考场门可离开。',
    hotspots: [
      {
        id: 'exam_sheet_check',
        label: '机读答题卡',
        actionHint: '考场限时 · 填答题卡',
        kind: 'challenge',
        challengeId: 'exam_answer_sheet',
        objectArtId: 'barcode_answer_sheet',
        leftPct: 50,
        topPct: 82,
        widthPct: 13,
        heightPct: 17,
        roles: [Role.Child],
      },
      {
        id: 'exam_ticket',
        label: '桌角准考证',
        actionHint: '核对考号深呼吸',
        kind: 'inspect',
        objectArtId: 'admission_ticket',
        leftPct: 29,
        topPct: 82,
        widthPct: 8.5,
        heightPct: 13,
        rotateDeg: -8,
        inspectTitle: '贴着一寸蓝底照的准考证',
        inspectBody: '考号和座位号反复核对了三遍，边角已经被出汗的拇指捻得微微发软。',
        thoughtBubble: '别慌，先检查选择题有没有涂串行。',
        propArtId: 'admission_ticket',
      },
      {
        id: 'exam_door',
        label: '考场门',
        actionHint: '离开考场 · 小城地图',
        kind: 'map',
        leftPct: 85,
        topPct: 9,
        widthPct: 7,
        heightPct: 39,
      },
    ],
  },
  school_corridor_day: {
    sceneKey: 'school_corridor_day',
    placeName: '教学楼走廊',
    timeSubtitle: '大课间 · 10:15',
    ambientTip: '点击墙面光荣榜、长凳上的答题卡或楼梯口可直接互动。',
    hotspots: [
      {
        id: 'corridor_board_day',
        label: '年级光荣榜',
        actionHint: '查看红榜与前五名次',
        kind: 'inspect',
        objectArtId: 'honor_roll',
        leftPct: 76,
        topPct: 34,
        widthPct: 7.5,
        heightPct: 15,
        inspectTitle: '木框玻璃里的年级光荣榜',
        inspectBody: '林思远的照片贴在第一排正中，下面一排写着“距离下次联考还剩三周”。',
        thoughtBubble: '每次路过红榜，我都假装系鞋带或者低头走过去。',
        propArtId: 'honor_roll',
      },
      {
        id: 'corridor_sheet_review',
        label: '长凳上的答题卡练习',
        actionHint: '考场限时 · 填答题卡热身',
        kind: 'challenge',
        challengeId: 'exam_answer_sheet',
        objectArtId: 'barcode_answer_sheet',
        leftPct: 79,
        topPct: 65,
        widthPct: 9.5,
        heightPct: 14,
        rotateDeg: 7,
        roles: [Role.Child],
      },
      {
        id: 'corridor_stairs_day',
        label: '教学楼楼梯',
        actionHint: '去别处看看 · 小城地图',
        kind: 'map',
        leftPct: 24,
        topPct: 29,
        widthPct: 14,
        heightPct: 34,
      },
    ],
  },
  school_corridor_dusk: {
    sceneKey: 'school_corridor_dusk',
    placeName: '教学楼走廊 · 家长会散场',
    timeSubtitle: '傍晚 · 17:45',
    ambientTip: '点击公告栏红榜或楼梯口可查看细节与切换地点。',
    hotspots: [
      {
        id: 'corridor_board_dusk',
        label: '走廊公告红榜',
        actionHint: '查看家长会分班参考线',
        kind: 'inspect',
        objectArtId: 'honor_roll',
        leftPct: 76,
        topPct: 34,
        widthPct: 7.5,
        heightPct: 15,
        inspectTitle: '重点班分班参考线',
        inspectBody: '公告栏最底下压着一张暑期衔接班安排表，边角被图钉按出了四道白印。',
        thoughtBubble: '家长会刚散，等下回家路上怕是免不了一场盘问。',
        propArtId: 'honor_roll',
      },
      {
        id: 'corridor_stairs_dusk',
        label: '走廊楼梯口',
        actionHint: '离开走廊 · 小城地图',
        kind: 'map',
        leftPct: 24,
        topPct: 29,
        widthPct: 14,
        heightPct: 34,
      },
    ],
  },
  school_corridor_night: {
    sceneKey: 'school_corridor_night',
    placeName: '教学楼走廊 · 晚自习后',
    timeSubtitle: '夜间 · 22:05',
    ambientTip: '声控灯忽明忽暗，点击公告红榜或楼梯口可交互。',
    hotspots: [
      {
        id: 'corridor_board_night',
        label: '夜色下的公告红榜',
        actionHint: '查看暗灯下的红榜',
        kind: 'inspect',
        objectArtId: 'honor_roll',
        leftPct: 76,
        topPct: 34,
        widthPct: 7.5,
        heightPct: 15,
        inspectTitle: '只剩应急灯照着的宣传栏',
        inspectBody: '玻璃上倒映出自己有点发青的眼圈，和身后空荡荡的楼梯口。',
        thoughtBubble: '书包好像比高一开学那会儿沉了一倍。',
        propArtId: 'honor_roll',
      },
      {
        id: 'corridor_stairs_night',
        label: '下楼回家',
        actionHint: '打开小城地图',
        kind: 'map',
        leftPct: 24,
        topPct: 29,
        widthPct: 14,
        heightPct: 34,
      },
    ],
  },
  livingroom_table_night: {
    sceneKey: 'livingroom_table_night',
    placeName: '家 · 客厅餐桌',
    timeSubtitle: '夜宵与谈话 · 22:30',
    ambientTip: '点击餐桌上的家庭手账、温牛奶杯、老电视或全家福相框即可互动。',
    hotspots: [
      {
        id: 'living_table_bill',
        label: '摊开的家庭手账本',
        actionHint: '查看家里这个月的开销',
        kind: 'inspect',
        objectArtId: 'family_ledger',
        leftPct: 35,
        topPct: 78,
        widthPct: 11.5,
        heightPct: 16,
        rotateDeg: -6,
        inspectTitle: '餐桌一角翻开的家庭手账',
        inspectBody: '爸爸工资、妈妈工资、房贷水电和补习费一笔笔记得工工整整，本月结余旁画了个圈。',
        thoughtBubble: '他们从来不说累，可那本账本就摊在桌角。',
        propArtId: 'family_ledger',
      },
      {
        id: 'living_hot_milk',
        label: '温热的牛奶杯',
        actionHint: '端起来暖暖手',
        kind: 'inspect',
        objectArtId: 'hot_milk',
        leftPct: 65,
        topPct: 76,
        widthPct: 7.5,
        heightPct: 13,
        inspectTitle: '刚热好的一杯牛奶',
        inspectBody: '牛奶表面结了一层薄皮，杯底压着一张折起来的补习班回执单。',
        thoughtBubble: '有时候觉得这杯牛奶特别暖，有时候又怕喝完就得接着谈成绩。',
        propArtId: 'hot_milk',
      },
      {
        id: 'living_tv_night',
        label: '关着的客厅老电视',
        actionHint: '看一眼黑屏电视',
        kind: 'inspect',
        leftPct: 1,
        topPct: 28,
        widthPct: 12,
        heightPct: 22,
        inspectTitle: '许久没开过的大头电视',
        inspectBody: '屏幕黑着，倒映着暖黄台灯。自从上了高中，家里晚上再也没响起过电视剧的声音。',
        thoughtBubble: '以前吃完晚饭还能一起看半小时电视的……',
        propArtId: 'radio',
      },
      {
        id: 'living_photo_night',
        label: '台灯旁的全家福',
        actionHint: '端详柜头相框',
        kind: 'inspect',
        leftPct: 21,
        topPct: 22,
        widthPct: 12,
        heightPct: 21,
        inspectTitle: '泛黄的三口人合影',
        inspectBody: '照片里还是小学那年去公园拍的，三个人都笑得没心没肺。',
        thoughtBubble: '明明都还是那三个人，怎么现在坐在一张桌上却没话说了。',
        propArtId: 'echo_keepsake',
      },
    ],
  },
  livingroom_table_day: {
    sceneKey: 'livingroom_table_day',
    placeName: '家 · 客厅餐桌',
    timeSubtitle: '周末午饭后 · 13:10',
    ambientTip: '点击餐桌上的家庭手账或资料可查看家里细节。',
    hotspots: [
      {
        id: 'living_day_table',
        label: '摊开的家庭手账',
        actionHint: '查看家里收存的资料',
        kind: 'inspect',
        objectArtId: 'family_ledger',
        leftPct: 38,
        topPct: 78,
        widthPct: 11.5,
        heightPct: 16,
        rotateDeg: -4,
        inspectTitle: '画满红圈的志愿与补习资料',
        inspectBody: '每一页都被仔细折了角，空白处写着亲戚推荐的辅导老师电话。',
        thoughtBubble: '大家好像都替我想好了路，唯独没人问我想去哪儿。',
        propArtId: 'family_ledger',
      },
    ],
  },
  livingroom_sofa_night: {
    sceneKey: 'livingroom_sofa_night',
    placeName: '家 · 客厅沙发',
    timeSubtitle: '深夜 · 23:10',
    ambientTip: '茶几上放着家庭手账与房贷单。',
    hotspots: [
      {
        id: 'sofa_coffee_table',
        label: '茶几上的房贷单',
        actionHint: '查看茶几单据',
        kind: 'inspect',
        objectArtId: 'mortgage_notice',
        leftPct: 60,
        topPct: 76,
        widthPct: 10,
        heightPct: 15,
        rotateDeg: 4,
        inspectTitle: '茶几上的房贷与账单',
        inspectBody: '房贷、水电、补习费一行行对齐记着，最底下写着一行“再咬咬牙撑过这学年”。',
        thoughtBubble: '原来这间屋子里，睡不着的不止我一个人。',
        propArtId: 'mortgage_notice',
      },
    ],
  },
  tutoring_corridor_night: {
    sceneKey: 'tutoring_corridor_night',
    placeName: '校外 · 补习机构走廊',
    timeSubtitle: '周末晚班 · 20:40',
    ambientTip: '点击宣传架上的课程回执单，或点右侧半开的教室门进去加练。',
    hotspots: [
      {
        id: 'tutoring_stand',
        label: '补习班缴费单与价目表',
        actionHint: '翻看冲刺班课程单',
        kind: 'inspect',
        objectArtId: 'tutoring_receipt',
        leftPct: 13,
        topPct: 54,
        widthPct: 9.5,
        heightPct: 15,
        rotateDeg: -5,
        inspectTitle: '密密麻麻的保分协议与价目表',
        inspectBody: '“最后冲刺押题班：6,000 元 / 期”。每张彩页最醒目的位置都印着去年的高分喜报。',
        thoughtBubble: '花这么多钱报的班，如果下次还是没提分，真不知道怎么回家交代。',
        propArtId: 'tutoring_receipt',
      },
      {
        id: 'tutoring_drill',
        label: '半开的补习教室门',
        actionHint: '进去加练 · 熬夜刷题稳住神',
        kind: 'challenge',
        challengeId: 'bedroom_study_focus',
        leftPct: 79,
        topPct: 8,
        widthPct: 20,
        heightPct: 84,
        roles: [Role.Child],
      },
    ],
  },
  school_gate_day_clear: {
    sceneKey: 'school_gate_day_clear',
    placeName: '重点高中 · 校门口',
    timeSubtitle: '晴日清晨 · 07:10',
    ambientTip: '点击传达室旁的倒计时牌或学校铁门可直接互动。',
    hotspots: [
      {
        id: 'gate_notice_clear',
        label: '校门口倒计时牌',
        actionHint: '查看本学期校历与大考节点',
        kind: 'inspect',
        objectArtId: 'countdown_board',
        leftPct: 27,
        topPct: 48,
        widthPct: 8.5,
        heightPct: 13,
        inspectTitle: '传达室窗边的考期公示牌',
        inspectBody: '从高一期中到高考放榜，一张张校历排得密不透风，一眼能望见三年尽头。',
        thoughtBubble: '跨进这道铁门，高中三年的倒计时就算正式开始了。',
        propArtId: 'countdown_board',
      },
      {
        id: 'gate_iron_clear',
        label: '学校伸缩铁门',
        actionHint: '进校 / 去别处 · 小城地图',
        kind: 'map',
        leftPct: 38,
        topPct: 36,
        widthPct: 15,
        heightPct: 19,
      },
    ],
  },
  school_gate_day_rain: {
    sceneKey: 'school_gate_day_rain',
    placeName: '重点高中 · 校门口（雨）',
    timeSubtitle: '阴雨放学 · 17:30',
    ambientTip: '点击门边的雨伞或学校铁门可交互。',
    hotspots: [
      {
        id: 'gate_notice_rain',
        label: '靠在门边的雨伞',
        actionHint: '查看雨天动员通知',
        kind: 'inspect',
        objectArtId: 'umbrella',
        leftPct: 27,
        topPct: 50,
        widthPct: 8.5,
        heightPct: 15,
        rotateDeg: 10,
        inspectTitle: '被雨水打湿边角的动员通知',
        inspectBody: '通知上写着下周起晚自习延后半小时，雨滴顺着伞骨往下滑。',
        thoughtBubble: '伞骨有点歪了，裤脚全湿透了。',
        propArtId: 'umbrella',
      },
      {
        id: 'gate_iron_rain',
        label: '学校铁门',
        actionHint: '打开小城地图',
        kind: 'map',
        leftPct: 38,
        topPct: 36,
        widthPct: 15,
        heightPct: 19,
      },
    ],
  },
  school_gate_day_snow: {
    sceneKey: 'school_gate_day_snow',
    placeName: '重点高中 · 校门口（雪）',
    timeSubtitle: '冬日寒假前 · 07:20',
    ambientTip: '点击传达室复习包或校门可交互。',
    hotspots: [
      {
        id: 'gate_notice_snow',
        label: '寒假复习资料包',
        actionHint: '查看寒假安排与考场分布',
        kind: 'inspect',
        objectArtId: 'exam_revision_packet',
        leftPct: 27,
        topPct: 50,
        widthPct: 9,
        heightPct: 14,
        inspectTitle: '寒假自主学习与返校日程',
        inspectBody: '虽然写着“寒假”，真正完整的休息天数掰着指头数不过一周。',
        thoughtBubble: '手冻得发僵，进教室先捂捂暖气片吧。',
        propArtId: 'exam_revision_packet',
      },
      {
        id: 'gate_iron_snow',
        label: '学校铁门',
        actionHint: '打开小城地图',
        kind: 'map',
        leftPct: 38,
        topPct: 36,
        widthPct: 15,
        heightPct: 19,
      },
    ],
  },
  teachers_office_day: {
    sceneKey: 'teachers_office_day',
    placeName: '年级组办公室',
    timeSubtitle: '白天 · 14:40',
    ambientTip: '点击办公桌上的教案与花名册可查看细节。',
    hotspots: [
      {
        id: 'office_desk_day',
        label: '办公桌教案本',
        actionHint: '查看教学进度与约谈名单',
        kind: 'inspect',
        objectArtId: 'lesson_plan',
        leftPct: 48,
        topPct: 76,
        widthPct: 11,
        heightPct: 16,
        inspectTitle: '班主任桌头的教案与名册',
        inspectBody: '每个起伏超过十名的名字旁边，都画着一个极小的红三角。',
        thoughtBubble: '来办公室一趟，手心总是先出汗。',
        propArtId: 'lesson_plan',
      },
    ],
  },
  teachers_office_night: {
    sceneKey: 'teachers_office_night',
    placeName: '年级组办公室 · 深夜',
    timeSubtitle: '加班夜 · 23:05',
    ambientTip: '点击深夜办公桌上的红笔花名册可查看批注。',
    hotspots: [
      {
        id: 'office_desk_night',
        label: '红笔花名册',
        actionHint: '查看深夜教研桌',
        kind: 'inspect',
        objectArtId: 'redpen_roster',
        leftPct: 48,
        topPct: 76,
        widthPct: 11,
        heightPct: 16,
        inspectTitle: '未批完的周测卷与升学红线',
        inspectBody: '桌面角落放着润喉糖和教导处的升学率红线表。',
        thoughtBubble: '其实老师也挺累的吧，只是说出口的总是催促。',
        propArtId: 'redpen_roster',
      },
    ],
  },
  hospital_corridor_night: {
    sceneKey: 'hospital_corridor_night',
    placeName: '医院急诊走廊',
    timeSubtitle: '凌晨 · 01:15',
    ambientTip: '点击墙上的体检单与就诊须知可查看医嘱。',
    hotspots: [
      {
        id: 'hospital_notice',
        label: '体检单与医嘱',
        actionHint: '查看心率与睡眠提醒',
        kind: 'inspect',
        objectArtId: 'health_form',
        leftPct: 65,
        topPct: 42,
        widthPct: 9.5,
        heightPct: 15,
        inspectTitle: '心率偏快与睡眠不足提醒',
        inspectBody: '医生反复交代不能再熬通宵、要注意情绪减压，可出院后的倒计时不会停。',
        thoughtBubble: '身体真撑不住的时候，分数突然显得好远。',
        propArtId: 'health_form',
      },
    ],
  },
  family_banquet_night: {
    sceneKey: 'family_banquet_night',
    placeName: '亲戚聚餐包间',
    timeSubtitle: '节日晚宴 · 19:20',
    ambientTip: '点击圆桌上的茶叶礼盒可查看席间氛围。',
    hotspots: [
      {
        id: 'banquet_table',
        label: '酒席茶叶礼盒',
        actionHint: '听一听席间的攀比对话',
        kind: 'inspect',
        objectArtId: 'tea_gift_box',
        leftPct: 48,
        topPct: 78,
        widthPct: 11,
        heightPct: 15,
        inspectTitle: '包间里不停转动的大圆桌',
        inspectBody: '每转过一轮菜，问题就会从“期中排第几”自然过渡到“打算报哪所 985”。',
        thoughtBubble: '低头夹青菜吧，最好别和任何人对上眼神。',
        propArtId: 'tea_gift_box',
      },
    ],
  },
  neighborhood_carlane_night_clear: {
    sceneKey: 'neighborhood_carlane_night_clear',
    placeName: '小区夜路 · 放学接送',
    timeSubtitle: '夜归 · 22:25',
    ambientTip: '点击车里的小收音机可回想归途。',
    hotspots: [
      {
        id: 'carlane_door_clear',
        label: '车载收音机',
        actionHint: '回想一路上的沉默',
        kind: 'inspect',
        objectArtId: 'radio',
        leftPct: 75,
        topPct: 76,
        widthPct: 10,
        heightPct: 14,
        inspectTitle: '塞在脚边的书包与老歌电台',
        inspectBody: '副驾上放着刚热好的汤，电台里放着老歌，车里一路没人提成绩。',
        thoughtBubble: '其实有时候不说话，反倒比一路追问轻松多了。',
        propArtId: 'radio',
      },
    ],
  },
  neighborhood_carlane_night_rain: {
    sceneKey: 'neighborhood_carlane_night_rain',
    placeName: '小区夜路（雨）',
    timeSubtitle: '雨夜接送 · 22:30',
    ambientTip: '点击滴水的雨伞可查看雨夜归途。',
    hotspots: [
      {
        id: 'carlane_door_rain',
        label: '滴水的折叠伞',
        actionHint: '查看雨夜归途细节',
        kind: 'inspect',
        objectArtId: 'umbrella',
        leftPct: 75,
        topPct: 76,
        widthPct: 10,
        heightPct: 15,
        inspectTitle: '挡风玻璃上的雨痕',
        inspectBody: '红绿灯停住的那三十秒，车厢里安静得只能听见雨点砸在车顶的声音。',
        thoughtBubble: '到了楼下，不知道今晚还会不会再查房。',
        propArtId: 'umbrella',
      },
    ],
  },
  rally_auditorium_day: {
    sceneKey: 'rally_auditorium_day',
    placeName: '学校大礼堂 · 百日誓师',
    timeSubtitle: '誓师大会 · 15:00',
    ambientTip: '点击主席台倒计时牌可望向百日誓师标语。',
    hotspots: [
      {
        id: 'rally_podium',
        label: '百日倒计时牌',
        actionHint: '望向主席台标语',
        kind: 'inspect',
        objectArtId: 'countdown_board',
        leftPct: 35,
        topPct: 48,
        widthPct: 9.5,
        heightPct: 14,
        inspectTitle: '百日誓师巨幅标语',
        inspectBody: '台下所有人都在举拳呐喊，你举起右手，却突然听不清自己喊的什么。',
        thoughtBubble: '只剩最后一百天了……真的能挺过去吗？',
        propArtId: 'countdown_board',
      },
    ],
  },
  admissions_desk_day: {
    sceneKey: 'admissions_desk_day',
    placeName: '高考志愿填报桌',
    timeSubtitle: '放榜后 · 15:30',
    ambientTip: '点击桌面上的志愿填报表可核对草稿。',
    hotspots: [
      {
        id: 'admissions_form',
        label: '志愿填报表',
        actionHint: '核对志愿草稿',
        kind: 'inspect',
        objectArtId: 'application_form',
        leftPct: 42,
        topPct: 76,
        widthPct: 11.5,
        heightPct: 16,
        inspectTitle: '最终志愿确认单',
        inspectBody: '三年的分数、争执、妥协和期待，最终全折成了这一张纸上的六个代码。',
        thoughtBubble: '这一次，我能不能为自己点一次确定？',
        propArtId: 'application_form',
      },
    ],
  },
};

export function getSceneMeta(sceneKey: string): SceneMeta {
  return (
    SCENE_META[sceneKey] ?? {
      sceneKey,
      placeName: '校园现场',
      timeSubtitle: '高中日常',
      ambientTip: '鼠标移到场景里的物件本身即可直接交互。',
      hotspots: [],
    }
  );
}

export interface HotspotsLayerHandle {
  readonly element: HTMLElement;
  render(params: {
    sceneKey: string;
    viewRole: Role;
    humanRole: Role;
    round: NodeId;
    completedChallenges: ReadonlySet<string>;
    roundChallengeCount: number;
    lowStimulation: boolean;
  }): void;
  setRevealAll(reveal: boolean): void;
  destroy(): void;
}

export interface HotspotHandlers {
  onInspect: (hotspot: SceneHotspot) => void;
  onOpenMap: () => void;
  onOpenBag: () => void;
}

/**
 * 物体本身交互层：
 * - 桌面/墙面道具：直接渲染透明底手绘物体本体，悬停时物体自身轮廓泛光微抬，绝不画矩形方框；
 * - 背景大结构（门/电视/墙面公告栏）：无边框径向微光 + 手型光标 + 悬停极简名签。
 */
export function createHotspotsLayer(handlers: HotspotHandlers): HotspotsLayerHandle {
  const root = el('div', 'scene-hotspots-layer');

  const render: HotspotsLayerHandle['render'] = ({
    sceneKey,
    viewRole,
    humanRole,
    completedChallenges,
    roundChallengeCount,
    lowStimulation,
  }) => {
    root.replaceChildren();
    root.classList.toggle('is-low-stim', lowStimulation);

    const meta = getSceneMeta(sceneKey);
    const canOperate = viewRole === humanRole;

    for (const spot of meta.hotspots) {
      if (spot.roles !== undefined && !spot.roles.includes(viewRole)) {
        continue;
      }

      const area = document.createElement('button');
      area.type = 'button';
      const isDone = spot.challengeId !== undefined && completedChallenges.has(spot.challengeId);
      const capped = spot.kind === 'challenge' && !isDone && (roundChallengeCount >= 2 || spot.challengeId === 'bedroom_hide_check');

      const artPath = spot.objectArtId !== undefined ? propPath(spot.objectArtId) : null;
      const hasObjectSprite = artPath !== null && artUrl(artPath) !== null;

      area.className = [
        hasObjectSprite ? 'scene-object-prop' : 'scene-ambient-zone',
        `kind-${spot.kind}`,
        isDone ? 'is-done' : '',
        capped ? 'is-practice' : '',
      ]
        .filter((part) => part.length > 0)
        .join(' ');

      area.style.left = `${spot.leftPct}%`;
      area.style.top = `${spot.topPct}%`;
      area.style.width = `${spot.widthPct}%`;
      area.style.height = `${spot.heightPct}%`;
      if (spot.rotateDeg !== undefined) {
        area.style.setProperty('--prop-rot', `${spot.rotateDeg}deg`);
      }
      area.dataset.hotspotId = spot.id;
      area.setAttribute('aria-label', `${spot.label}：${spot.actionHint}`);

      if (hasObjectSprite) {
        const spriteHost = el('div', 'scene-object-art');
        applyArt(spriteHost, artPath, { fit: 'contain', alt: spot.label });
        area.append(spriteHost);
      }

      const tip = el('span', 'hotspot-hover-tip');
      tip.textContent =
        spot.kind === 'challenge'
          ? isDone
            ? `${spot.label}（本回合已检定 · 可重练）`
            : capped
              ? `${spot.label} · ${spot.actionHint}（自由练习）`
              : `${spot.label} · ${spot.actionHint}`
          : `${spot.label} · ${spot.actionHint}`;
      area.append(tip);

      area.addEventListener('click', (event) => {
        event.stopPropagation();
        if (spot.kind === 'map') {
          handlers.onOpenMap();
          return;
        }
        if (spot.kind === 'bag') {
          handlers.onOpenBag();
          return;
        }
        handlers.onInspect(spot);
      });

      if (spot.kind === 'challenge' && !canOperate) {
        area.disabled = true;
      }

      root.append(area);
    }
  };

  return {
    element: root,
    render,
    setRevealAll: (reveal: boolean) => {
      root.classList.toggle('is-reveal-all', reveal);
    },
    destroy: () => {
      root.replaceChildren();
    },
  };
}
