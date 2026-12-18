import { StatCode } from '../core/contracts';
import type { ChallengeGrade } from '../app/saveStorage';
import type { SceneChallengeId } from './sceneHotspots';

export interface ChallengeOutcomeSpec {
  grade: ChallengeGrade;
  stampText: string;
  headline: string;
  thought: string;
  deltas: Array<{ code: StatCode; delta: number }>;
}

export interface ChallengeDefinition {
  id: SceneChallengeId;
  title: string;
  subtitle: string;
  locationLabel: string;
  ruleTip: string;
  outcomes: Record<ChallengeGrade, ChallengeOutcomeSpec>;
}

/** 孩子视角 4 个核心场景挑战目录与检定加成/惩罚契约。 */
export const CHALLENGE_META: Record<string, ChallengeDefinition> = {
  bedroom_study_focus: {
    id: 'bedroom_study_focus',
    title: '熬夜刷题 · 稳住神',
    subtitle: '台灯下 5 道压轴错题，抓准专注区间落笔',
    locationLabel: '孩子卧室 · 书桌',
    ruleTip: '游标滑入蓝色专注区或深红题眼时，点击「落笔解题」或按空格键（共 5 题）。',
    outcomes: {
      great: {
        grade: 'great',
        stampText: '优',
        headline: '思路清亮，早半小时合上了错题本',
        thought: '今晚这几道大题居然一遍算通了，难得能早点躺下。',
        deltas: [
          { code: StatCode.ACA, delta: 6 },
          { code: StatCode.STA, delta: -2 },
        ],
      },
      ok: {
        grade: 'ok',
        stampText: '良',
        headline: '磕磕绊绊啃完了今晚的错题',
        thought: '眼皮直打架，好歹把红笔标出来的题全补完了。',
        deltas: [
          { code: StatCode.ACA, delta: 3 },
          { code: StatCode.STA, delta: -4 },
        ],
      },
      miss: {
        grade: 'miss',
        stampText: '疲',
        headline: '反复算错行，越写越焦躁',
        thought: '草稿纸划得全是黑团，越熬越清醒却什么也记不住。',
        deltas: [
          { code: StatCode.STA, delta: -6 },
          { code: StatCode.SAN, delta: -3 },
        ],
      },
    },
  },
  bedroom_hide_check: {
    id: 'bedroom_hide_check',
    title: '门外脚步 · 躲查房',
    subtitle: '偷画几笔速写回一口气，听见门外动静立刻切回习题册',
    locationLabel: '孩子卧室 · 门边与抽屉',
    ruleTip: '按住按钮或空格画到 55%，门缝亮灯时立刻松手。这里可以练习，今晚偷画遇到查房时才算数。',
    outcomes: {
      great: {
        grade: 'great',
        stampText: '稳',
        headline: '悄悄画完一整页，门外毫无察觉',
        thought: '关掉台灯那一秒，觉得房间里终于有了一小块属于自己的夜。',
        deltas: [
          { code: StatCode.SELF, delta: 5 },
          { code: StatCode.SAN, delta: 5 },
        ],
      },
      ok: {
        grade: 'ok',
        stampText: '险',
        headline: '草草合上抽屉，心跳半天没平复',
        thought: '差一点就被推门撞见了，手心全是冷汗，好歹喘了口气。',
        deltas: [
          { code: StatCode.SELF, delta: 3 },
          { code: StatCode.SAN, delta: 2 },
        ],
      },
      miss: {
        grade: 'miss',
        stampText: '撞',
        headline: '房门推开那一刻，桌上的本子没来得及塞回去',
        thought: '门外叹了一口气，什么都没骂，可空气一下子冷到了冰点。',
        deltas: [
          { code: StatCode.TRUST_P, delta: -4 },
          { code: StatCode.SAN, delta: -5 },
        ],
      },
    },
  },
  classroom_catch_drift: {
    id: 'classroom_catch_drift',
    title: '自习走神 · 抓回神',
    subtitle: '14 秒内拍掉走神念头、划出蓝色考点，别在老师巡视时乱动',
    locationLabel: '重点高中 · 教室',
    ruleTip: '点击拍掉灰黄「走神便签」（+2）与蓝色「压轴考点」（+3），避开红色「后门巡视」（-2）。',
    outcomes: {
      great: {
        grade: 'great',
        stampText: '优',
        headline: '整节自习稳如磐石，班主任路过点了个头',
        thought: '居然没看一眼表就把这节晚自习扛下来了，手感不错。',
        deltas: [
          { code: StatCode.ACA, delta: 5 },
          { code: StatCode.TRUST_T, delta: 4 },
        ],
      },
      ok: {
        grade: 'ok',
        stampText: '良',
        headline: '走了两回神，好在及时拉了回来',
        thought: '后半节课听见粉笔响才醒过神，卷子勉强跟上了进度。',
        deltas: [
          { code: StatCode.ACA, delta: 2 },
          { code: StatCode.TRUST_T, delta: 1 },
        ],
      },
      miss: {
        grade: 'miss',
        stampText: '散',
        headline: '盯着黑板发呆，被轻轻敲了两下课桌',
        thought: '全班安静得只剩翻页声，那两下敲桌声响得让人耳朵发烫。',
        deltas: [
          { code: StatCode.SAN, delta: -3 },
          { code: StatCode.TRUST_T, delta: -3 },
        ],
      },
    },
  },
  exam_answer_sheet: {
    id: 'exam_answer_sheet',
    title: '考场限时 · 填答题卡',
    subtitle: '离交卷只剩 20 秒！对照草稿纸，找出并改对 4 处涂错的选项',
    locationLabel: '重点高中 · 标准化考场',
    ruleTip: '对比左侧「草稿答案」与右侧「机读卡已涂项」，点击涂错题行的正确选项字母完成修正。',
    outcomes: {
      great: {
        grade: 'great',
        stampText: '全',
        headline: '交卷铃响前一秒，4 处涂错全部救回',
        thought: '还好又对了一遍。那四个小黑点，总算涂回了该在的地方。',
        deltas: [
          { code: StatCode.MOD, delta: 6 },
          { code: StatCode.SAN, delta: 3 },
        ],
      },
      ok: {
        grade: 'ok',
        stampText: '稳',
        headline: '改回大半错涂，稳住了这次大考发挥',
        thought: '手抖着擦完最后一格，交卷的时候总算没那么虚了。',
        deltas: [{ code: StatCode.MOD, delta: 3 }],
      },
      miss: {
        grade: 'miss',
        stampText: '漏',
        headline: '交卷铃响了，才看见还有几道题涂串了行',
        thought: '卷子抽走的那一刻脑子嗡了一声，明明草稿纸上都算对了。',
        deltas: [
          { code: StatCode.MOD, delta: -4 },
          { code: StatCode.SAN, delta: -3 },
        ],
      },
    },
  },
};
