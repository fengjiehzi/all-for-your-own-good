/*
 * 《都是为你好 · 三幕家庭情景剧》剧情与纯逻辑引擎。
 * 浏览器中挂到 window.DramaStory；Node 中通过 require 导入，便于做全分支验证。
 */
(function (root, factory) {
  const story = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = story;
  }
  if (root) {
    root.DramaStory = story;
  }
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  const INITIAL_STATS = Object.freeze({
    trust: 55,
    pressure: 50,
    understanding: 40,
  });

  const STAT_META = Object.freeze([
    { key: 'trust', label: '亲子信任', short: '信任' },
    { key: 'pressure', label: '孩子压力', short: '压力' },
    { key: 'understanding', label: '相互理解', short: '理解' },
  ]);

  const ENDINGS = {
    A: {
      id: 'A',
      grade: 'A',
      title: '留一盏灯',
      subtitle: '理解结局',
      text:
        '九月，小宇拖着行李箱去报到。站台上，你说“钱不够就说”，他说“知道了”。'
        + '火车开走以后，你才想起没问他宿舍在几楼。你没有追。'
        + '你只是把手机里那张他画的梧桐设成了屏保——画上有一行小字：今天也没听懂函数。'
        + '有些路只能他自己走。你能做的，是把家里的灯留着。',
      note: '你们没有变成完美的母子，但那一晚，你听见了他。',
    },
    B: {
      id: 'B',
      grade: 'B',
      title: '明天的早饭',
      subtitle: '日常结局',
      text:
        '志愿表交上去了，日子照常过。第二天早上，你还是煮了粥，他还是把碗洗了。'
        + '你们谁都没提昨晚。他去学校那天，你往他包里塞了两百块钱，他愣了一下，说了声“谢谢”。'
        + '门没有关死，但也没有完全打开。你们都还在等对方先开口。',
      note: '“为你好”说出口以后，还需要有人把它翻译成“我听见你了”。',
    },
    C: {
      id: 'C',
      grade: 'C',
      title: '关上的门',
      subtitle: '疏离结局',
      text:
        '他去了你替他选的城市和专业。大一寒假回来，他客客气气，像走亲戚。'
        + '你发现他手机里有个画画的软件，但你没有问。他也再没提过动画。'
        + '有些门不是摔上的。它只是在你每一次说“我是为你好”的时候，轻轻合拢了一点。',
      note: '如果“为你好”没有被听见，它就会变成一扇关上的门。',
    },
  };

  const acts = [
    {
      id: 'act1',
      number: 1,
      title: '第一幕 · 饭桌上的六十二分',
      shortTitle: '第一幕',
      time: '2016 年 11 月 · 高一上期中后的周五 · 19:40',
      location: '老小区两室一厅 · 客厅餐桌',
      scene: 'dining',
      perspective: '妈妈',
      premise: '一张被压在电饭煲底下的数学卷子，让一顿晚饭变得很长。',
      start: 'a1_01',
      nodes: {
        a1_01: {
          id: 'a1_01',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '周五晚上七点四十。你把最后一盘青菜端上桌，围裙上还沾着超市冷柜的水汽。小宇的房门关着，门缝里漏出一线台灯的白光。',
          next: 'a1_02',
        },
        a1_02: {
          id: 'a1_02',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'tired',
          text: '小宇，吃饭了。菜要凉了。',
          next: 'a1_03',
        },
        a1_03: {
          id: 'a1_03',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'calm',
          text: '来了。',
          next: 'a1_04',
        },
        a1_04: {
          id: 'a1_04',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '他出来的时候，手机反扣在裤兜里。你看见了，没说话。你盛饭时，压在电饭煲底下的数学卷子露出一个角——62。',
          next: 'a1_05',
        },
        a1_05: {
          id: 'a1_05',
          type: 'line',
          kind: 'inner',
          speaker: '妈妈',
          mood: 'tense',
          text: '六十二。你看了三遍，确认不是八十二。',
          next: 'a1_choice1',
        },
        a1_choice1: {
          id: 'a1_choice1',
          type: 'choice',
          prompt: '你把卷子抽出来，放在他碗边。第一句话，你说：',
          options: [
            {
              id: 'a1_choice1_a',
              label: '先吃饭。吃完，我们聊聊这张卷子。',
              hint: '把火压下去，先留住这张饭桌',
              effects: { trust: 3, pressure: -2, understanding: 2 },
              flag: 'calm',
              next: 'a1a_01',
            },
            {
              id: 'a1_choice1_b',
              label: '六十二分？你上课到底在听什么？',
              hint: '让分数先把话说完',
              effects: { trust: -5, pressure: 8, understanding: -2 },
              flag: 'confront',
              next: 'a1b_01',
            },
            {
              id: 'a1_choice1_c',
              label: '把卷子重新压回电饭煲底下，装作没看见。',
              hint: '今晚先不拆这颗雷',
              effects: { trust: 1, pressure: 3, understanding: -4 },
              flag: 'avoid',
              next: 'a1c_01',
            },
          ],
        },
        a1a_01: {
          id: 'a1a_01',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'calm',
          text: '先吃饭。吃完，我们聊聊这张卷子。',
          next: 'a1a_02',
        },
        a1a_02: {
          id: 'a1a_02',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '小宇夹菜的手停了一下，低头扒饭，没接话。',
          next: 'a1a_03',
        },
        a1a_03: {
          id: 'a1a_03',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'calm',
          text: '……嗯。',
          next: 'a1a_04',
        },
        a1a_04: {
          id: 'a1a_04',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'calm',
          text: '我不是要骂你。我想知道，你卡在哪儿了。',
          next: 'a1a_05',
        },
        a1a_05: {
          id: 'a1a_05',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'hurt',
          text: '函数那块。老师讲的时候，我听不懂，也不敢问。',
          next: 'a1a_06',
        },
        a1a_06: {
          id: 'a1a_06',
          type: 'line',
          kind: 'inner',
          speaker: '妈妈',
          mood: 'hurt',
          text: '你突然想起自己十六岁，在纺织厂夜校里，也是这么把问题咽回去的。',
          next: 'a1a_07',
        },
        a1a_07: {
          id: 'a1a_07',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '他把卷子翻过来，背面空白处画着一只很小的鸟。你看见了，没问。',
          next: 'a1_choice2',
        },
        a1b_01: {
          id: 'a1b_01',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'tense',
          text: '六十二分？你上课到底在听什么？',
          next: 'a1b_02',
        },
        a1b_02: {
          id: 'a1b_02',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '他的筷子停在半空。电视里在播天气预报，声音忽然显得很大。',
          next: 'a1b_03',
        },
        a1b_03: {
          id: 'a1b_03',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'tense',
          text: '听了。',
          next: 'a1b_04',
        },
        a1b_04: {
          id: 'a1b_04',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'tense',
          text: '听了考六十二？',
          next: 'a1b_05',
        },
        a1b_05: {
          id: 'a1b_05',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'hurt',
          text: '那你说是就是吧。',
          next: 'a1b_06',
        },
        a1b_06: {
          id: 'a1b_06',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '他站起来，椅子腿在地砖上刮出一声。你伸手按住他的碗。',
          next: 'a1b_07',
        },
        a1b_07: {
          id: 'a1b_07',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'tense',
          text: '坐下。饭吃完。',
          next: 'a1b_08',
        },
        a1b_08: {
          id: 'a1b_08',
          type: 'line',
          kind: 'inner',
          speaker: '妈妈',
          mood: 'hurt',
          text: '你本来想说“我天天站十个小时是为了谁”，话到嘴边，又咽了回去。',
          next: 'a1_choice2',
        },
        a1c_01: {
          id: 'a1c_01',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'calm',
          text: '（把卷子重新压回电饭煲底下）今天先吃饭。',
          next: 'a1c_02',
        },
        a1c_02: {
          id: 'a1c_02',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '小宇看了一眼电饭煲，又看了你一眼。他没问。',
          next: 'a1c_03',
        },
        a1c_03: {
          id: 'a1c_03',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'calm',
          text: '妈，你看见我数学卷子了吗？',
          next: 'a1c_04',
        },
        a1c_04: {
          id: 'a1c_04',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'tense',
          text: '什么卷子？',
          next: 'a1c_05',
        },
        a1c_05: {
          id: 'a1c_05',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '他低头把饭吃完，碗底刮得很干净。你说不清自己为什么要躲。',
          next: 'a1c_06',
        },
        a1c_06: {
          id: 'a1c_06',
          type: 'line',
          kind: 'inner',
          speaker: '妈妈',
          mood: 'hurt',
          text: '你怕一开口，这个家就只剩下分数。',
          next: 'a1_choice2',
        },
        a1_choice2: {
          id: 'a1_choice2',
          type: 'choice',
          prompt: '饭吃到一半，小宇说周六下午想去同学家画画。你想起家长群里，王老师刚发的“周末数学补习报名今晚截止”。',
          options: [
            {
              id: 'a1_choice2_a',
              label: '画画可以。周六上午先把错题理一遍，下午再去。',
              hint: '给兴趣留一个位置，也给学习划一条线',
              effects: { trust: 5, pressure: -3, understanding: 4 },
              flag: 'balance',
              next: 'a1a2_01',
            },
            {
              id: 'a1_choice2_b',
              label: '都什么时候了还画画？补习班我给你报了。',
              hint: '先把时间买下来，别的事以后再说',
              effects: { trust: -6, pressure: 8, understanding: -4 },
              flag: 'forcedStudy',
              next: 'a1b2_01',
            },
            {
              id: 'a1_choice2_c',
              label: '你自己安排。别又考六十二就行。',
              hint: '把选择丢回去，也把责任丢回去',
              effects: { trust: 1, pressure: 2, understanding: -2 },
              flag: 'handsOff',
              next: 'a1c2_01',
            },
          ],
        },
        a1a2_01: {
          id: 'a1a2_01',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'warm',
          text: '真的？',
          next: 'a1a2_02',
        },
        a1a2_02: {
          id: 'a1a2_02',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'calm',
          text: '真的。但错题得先过一遍。我不懂函数，可我能看着你把答案遮住，再做一遍。',
          next: 'a1a2_03',
        },
        a1a2_03: {
          id: 'a1a2_03',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '他笑了一下，很轻，像怕被你看见。',
          next: 'a1a2_04',
        },
        a1a2_04: {
          id: 'a1a2_04',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'warm',
          text: '那……我周六上午做完，下午去。',
          next: 'a1a2_05',
        },
        a1a2_05: {
          id: 'a1a2_05',
          type: 'line',
          kind: 'inner',
          speaker: '妈妈',
          mood: 'warm',
          text: '你不知道这样有没有用。你只知道，他刚才那声“真的”，比六十二分响。',
          next: 'a1_end',
        },
        a1b2_01: {
          id: 'a1b2_01',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '小宇把筷子放下。',
          next: 'a1b2_02',
        },
        a1b2_02: {
          id: 'a1b2_02',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'hurt',
          text: '你报之前，问过我吗？',
          next: 'a1b2_03',
        },
        a1b2_03: {
          id: 'a1b2_03',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'tense',
          text: '问你有用吗？你只会说不去。',
          next: 'a1b2_04',
        },
        a1b2_04: {
          id: 'a1b2_04',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'hurt',
          text: '那你以后别问我了。',
          next: 'a1b2_05',
        },
        a1b2_05: {
          id: 'a1b2_05',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '他回了房间，门没摔，只是关得很轻。轻得让你更难受。',
          next: 'a1b2_06',
        },
        a1b2_06: {
          id: 'a1b2_06',
          type: 'line',
          kind: 'inner',
          speaker: '妈妈',
          mood: 'hurt',
          text: '你打开家长群，把“报名”两个字看了很久，最后还是点了转账。',
          next: 'a1_end',
        },
        a1c2_01: {
          id: 'a1c2_01',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'calm',
          text: '哦。',
          next: 'a1c2_02',
        },
        a1c2_02: {
          id: 'a1c2_02',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '他低头继续吃饭。你想再说点什么，最后只给他夹了一筷子菜。',
          next: 'a1c2_03',
        },
        a1c2_03: {
          id: 'a1c2_03',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'calm',
          text: '妈，我自己有数。',
          next: 'a1c2_04',
        },
        a1c2_04: {
          id: 'a1c2_04',
          type: 'line',
          kind: 'inner',
          speaker: '妈妈',
          mood: 'hurt',
          text: '他有数。你也有数。可你们谁都没把数摊在桌上。',
          next: 'a1_end',
        },
        a1_end: {
          id: 'a1_end',
          type: 'actEnd',
          title: '第一幕 · 幕落',
          summary: '一张六十二分的卷子，被收进了书包，还是被收进了沉默里。',
          parentInner: '我不是舍不得那点补课费。我是怕他以后怪我，当年没人逼我一把。',
          childInner: '我不是不想学。我只是想有一件事，是我自己画出来的。',
          nextAct: 'act2',
          nextLabel: '进入第二幕',
        },
      },
    },
    {
      id: 'act2',
      number: 2,
      title: '第二幕 · 门缝里的灯',
      shortTitle: '第二幕',
      time: '2017 年 12 月 · 高二上期末前的周三 · 23:10',
      location: '家里 · 小宇的房间',
      scene: 'bedroom',
      perspective: '小宇',
      premise: '台灯下压着一本素描本。门把手动了一下，又停住。',
      start: 'a2_01',
      nodes: {
        a2_01: {
          id: 'a2_01',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '一年后。高二上期末前的周三，夜里十一点十分。客厅的电视已经关了，你听见妈妈在阳台上收衣服，衣架碰在一起，叮叮当当。',
          next: 'a2_02',
        },
        a2_02: {
          id: 'a2_02',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '你把数学卷子摊在桌上，素描本压在下面。台灯的光只够照亮半张纸。',
          next: 'a2_03',
        },
        a2_03: {
          id: 'a2_03',
          type: 'line',
          kind: 'inner',
          speaker: '小宇',
          mood: 'calm',
          text: '再画十分钟。就十分钟。',
          next: 'a2_04',
        },
        a2_04: {
          id: 'a2_04',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '门外脚步声停了。门把手轻轻动了一下，又停住。',
          next: 'a2_05',
        },
        a2_05: {
          id: 'a2_05',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈（门外）',
          mood: 'calm',
          text: '小宇，还没睡？',
          next: 'a2_choice1',
        },
        a2_choice1: {
          id: 'a2_choice1',
          type: 'choice',
          prompt: '你把素描本往卷子底下一塞。门开了一条缝。你说：',
          options: [
            {
              id: 'a2_choice1_a',
              label: '马上睡了，还有两道题。',
              hint: '先把门关上，也把自己关上',
              effects: { trust: -3, pressure: 5, understanding: -4 },
              flag: 'lied',
              next: 'a2a_01',
            },
            {
              id: 'a2_choice1_b',
              label: '妈，你进来吧。我在画画。',
              hint: '把藏起来的那部分交出去',
              effects: { trust: 4, pressure: -2, understanding: 4 },
              flag: 'honest',
              next: 'a2b_01',
            },
            {
              id: 'a2_choice1_c',
              label: '关掉台灯，装睡。',
              hint: '黑暗是最省力的墙',
              effects: { trust: -5, pressure: 6, understanding: -5 },
              flag: 'dark',
              next: 'a2c_01',
            },
          ],
        },
        a2a_01: {
          id: 'a2a_01',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '妈妈推门进来，目光落在你慌忙合上的本子上。卷子边角还露着一截铅笔画过的线。',
          next: 'a2a_02',
        },
        a2a_02: {
          id: 'a2a_02',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'tense',
          text: '两道题？这都几点了。',
          next: 'a2a_03',
        },
        a2a_03: {
          id: 'a2a_03',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'tense',
          text: '马上。',
          next: 'a2a_04',
        },
        a2a_04: {
          id: 'a2a_04',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '她没走。她站在书桌边，伸手把素描本从卷子底下抽了出来。',
          next: 'a2a_05',
        },
        a2a_05: {
          id: 'a2a_05',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'tense',
          text: '这是什么？',
          next: 'a2a_06',
        },
        a2a_06: {
          id: 'a2a_06',
          type: 'line',
          kind: 'inner',
          speaker: '小宇',
          mood: 'hurt',
          text: '你听见自己心跳得很响。你想说“还给我”，可你只说了——',
          next: 'a2a_07',
        },
        a2a_07: {
          id: 'a2a_07',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'hurt',
          text: '……随便画的。',
          next: 'a2_choice2',
        },
        a2b_01: {
          id: 'a2b_01',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '门被推开。妈妈站在门口，手里还捏着一只没叠完的袜子。她看见桌上的素描本，愣了一下。',
          next: 'a2b_02',
        },
        a2b_02: {
          id: 'a2b_02',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'calm',
          text: '画的什么？',
          next: 'a2b_03',
        },
        a2b_03: {
          id: 'a2b_03',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'calm',
          text: '我们班后面那棵梧桐。冬天不是掉光了吗，我画它掉光的样子。',
          next: 'a2b_04',
        },
        a2b_04: {
          id: 'a2b_04',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '她把素描本接过去，翻了两页。她看不懂透视，但看懂了你在每一页右下角写的小字：日期，天气，还有“今天也没听懂函数”。',
          next: 'a2b_05',
        },
        a2b_05: {
          id: 'a2b_05',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'calm',
          text: '你每天都画？',
          next: 'a2b_06',
        },
        a2b_06: {
          id: 'a2b_06',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'calm',
          text: '就……十分钟。',
          next: 'a2b_07',
        },
        a2b_07: {
          id: 'a2b_07',
          type: 'line',
          kind: 'inner',
          speaker: '小宇',
          mood: 'hurt',
          text: '你没说的是，这十分钟是你一天里唯一不觉得自己是个失败者的十分钟。',
          next: 'a2_choice2',
        },
        a2c_01: {
          id: 'a2c_01',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '你伸手按灭台灯。房间一下黑了。门缝里的光像一把薄刀。',
          next: 'a2c_02',
        },
        a2c_02: {
          id: 'a2c_02',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈（门外）',
          mood: 'calm',
          text: '灯关了？',
          next: 'a2c_03',
        },
        a2c_03: {
          id: 'a2c_03',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '你没出声。她在门外站了一会儿，拖鞋在地板上蹭了两下，走了。',
          next: 'a2c_04',
        },
        a2c_04: {
          id: 'a2c_04',
          type: 'line',
          kind: 'inner',
          speaker: '小宇',
          mood: 'hurt',
          text: '你在黑暗里睁着眼。素描本硌着你的胳膊，像一块不敢拿出来的证据。',
          next: 'a2c_05',
        },
        a2c_05: {
          id: 'a2c_05',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '第二天早上，你发现素描本被放在了书桌正中间。她没有翻开，也没有收走。',
          next: 'a2_choice2',
        },
        a2_choice2: {
          id: 'a2_choice2',
          type: 'choice',
          prompt: '妈妈坐在床沿，手里还拿着那只袜子。她说：',
          options: [
            {
              id: 'a2_choice2_a',
              label: '画得挺好。但期末考完再画，行吗？',
              hint: '不否定你喜欢的东西，只谈先后',
              effects: { trust: 3, pressure: 1, understanding: 2 },
              flag: 'compromise',
              next: 'a2a2_01',
            },
            {
              id: 'a2_choice2_b',
              label: '这本我先收着。等你考进前一百再还你。',
              hint: '把喜欢的东西变成奖品',
              effects: { trust: -7, pressure: 9, understanding: -5 },
              flag: 'confiscate',
              next: 'a2b2_01',
            },
            {
              id: 'a2_choice2_c',
              label: '你画你的。我不管了。',
              hint: '退一步，也退出他的房间',
              effects: { trust: -2, pressure: 3, understanding: -3 },
              flag: 'withdraw',
              next: 'a2c2_01',
            },
          ],
        },
        a2a2_01: {
          id: 'a2a2_01',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'warm',
          text: '考完就能画？',
          next: 'a2a2_02',
        },
        a2a2_02: {
          id: 'a2a2_02',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'calm',
          text: '考完就能画。但这两周，十一点前必须睡。',
          next: 'a2a2_03',
        },
        a2a2_03: {
          id: 'a2a2_03',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '她把素描本放回桌上，压在你的数学卷子旁边，没有压在上面。',
          next: 'a2a2_04',
        },
        a2a2_04: {
          id: 'a2a2_04',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'warm',
          text: '妈。',
          next: 'a2a2_05',
        },
        a2a2_05: {
          id: 'a2a2_05',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'calm',
          text: '嗯？',
          next: 'a2a2_06',
        },
        a2a2_06: {
          id: 'a2a2_06',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'hurt',
          text: '函数那一章，你能帮我找个老师吗？便宜点的。',
          next: 'a2a2_07',
        },
        a2a2_07: {
          id: 'a2a2_07',
          type: 'line',
          kind: 'inner',
          speaker: '小宇',
          mood: 'warm',
          text: '你说出口才发现，原来求助没有想象中那么难。',
          next: 'a2_end',
        },
        a2b2_01: {
          id: 'a2b2_01',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '妈妈把素描本合上，夹在腋下。',
          next: 'a2b2_02',
        },
        a2b2_02: {
          id: 'a2b2_02',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'hurt',
          text: '那是我画了半年的。',
          next: 'a2b2_03',
        },
        a2b2_03: {
          id: 'a2b2_03',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'tense',
          text: '我知道。等你考进前一百，我原样还你。',
          next: 'a2b2_04',
        },
        a2b2_04: {
          id: 'a2b2_04',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'hurt',
          text: '要是考不进呢？',
          next: 'a2b2_05',
        },
        a2b2_05: {
          id: 'a2b2_05',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'tense',
          text: '那就先别画。',
          next: 'a2b2_06',
        },
        a2b2_06: {
          id: 'a2b2_06',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '她带上门。你听见抽屉被拉开，又合上。你没有追出去。',
          next: 'a2b2_07',
        },
        a2b2_07: {
          id: 'a2b2_07',
          type: 'line',
          kind: 'inner',
          speaker: '小宇',
          mood: 'hurt',
          text: '你在数学卷子上写下一个“解”，写到一半，笔尖断了。',
          next: 'a2_end',
        },
        a2c2_01: {
          id: 'a2c2_01',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'tired',
          text: '你画你的。我不管了。',
          next: 'a2c2_02',
        },
        a2c2_02: {
          id: 'a2c2_02',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '她转身出去，把门带上。没有重，也没有轻，就是很平常的一声。',
          next: 'a2c2_03',
        },
        a2c2_03: {
          id: 'a2c2_03',
          type: 'line',
          kind: 'inner',
          speaker: '小宇',
          mood: 'hurt',
          text: '你本来应该松一口气。可你坐在那儿，突然不知道这十分钟该画给谁看。',
          next: 'a2c2_04',
        },
        a2c2_04: {
          id: 'a2c2_04',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '客厅里，妈妈把电视打开，又关掉。你们隔着一堵墙，各自醒着。',
          next: 'a2_end',
        },
        a2_end: {
          id: 'a2_end',
          type: 'actEnd',
          title: '第二幕 · 幕落',
          summary: '一扇门，一盏灯，一个没被收走也没被翻开的素描本。',
          parentInner: '我站在门外那几分钟，突然不知道该怎么当一个不讨人厌的妈妈。',
          childInner: '我藏的不是画。我只是不想每次喜欢什么，都要先证明我配。',
          nextAct: 'act3',
          nextLabel: '进入第三幕',
        },
      },
    },
    {
      id: 'act3',
      number: 3,
      title: '第三幕 · 志愿表上的两行字',
      shortTitle: '第三幕',
      time: '2019 年 6 月 24 日 · 出分第二天 · 21:20',
      location: '家里 · 客厅茶几',
      scene: 'living',
      perspective: '妈妈',
      premise: '分数够用了。志愿表还空着。截止时间在明天下午五点。',
      start: 'a3_01',
      nodes: {
        a3_01: {
          id: 'a3_01',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '两年半后。2019 年 6 月 24 日，出分第二天，晚上九点二十。客厅的吊扇慢慢转着，茶几上摊着一本翻得起了毛边的《志愿填报指南》。',
          next: 'a3_02',
        },
        a3_02: {
          id: 'a3_02',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '分数比一本线高三十七分。不算高，但够用了。你把这个数字在计算器上按了三遍。',
          next: 'a3_03',
        },
        a3_03: {
          id: 'a3_03',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '小宇坐在沙发另一头，手机屏幕上是某个美术学院的招生简章。他没抬头。',
          next: 'a3_04',
        },
        a3_04: {
          id: 'a3_04',
          type: 'line',
          kind: 'inner',
          speaker: '妈妈',
          mood: 'tired',
          text: '三十七分。你只想让他选一条稳当的路。你吃过的亏，不想让他再吃一遍。',
          next: 'a3_05',
        },
        a3_05: {
          id: 'a3_05',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'calm',
          text: '妈，我想报动画。',
          next: 'a3_06',
        },
        a3_06: {
          id: 'a3_06',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'tense',
          text: '动画？那以后干什么？',
          next: 'a3_choice1',
        },
        a3_choice1: {
          id: 'a3_choice1',
          type: 'choice',
          prompt: '他把手机递过来，屏幕上是动画专业的课程表。你第一反应是：',
          options: [
            {
              id: 'a3_choice1_a',
              label: '接过来，认真看完，再问：“你了解过这个专业以后做什么吗？”',
              hint: '先听懂，再判断',
              effects: { trust: 5, pressure: -2, understanding: 5 },
              flag: 'listened',
              next: 'a3a_01',
            },
            {
              id: 'a3_choice1_b',
              label: '动画能当饭吃吗？听妈的，报金融。',
              hint: '用自己的经验替他做决定',
              effects: { trust: -6, pressure: 7, understanding: -4 },
              flag: 'dismiss',
              next: 'a3b_01',
            },
            {
              id: 'a3_choice1_c',
              label: '你自己想清楚。以后别怪我就行。',
              hint: '把选择权和后果一起推给他',
              effects: { trust: -1, pressure: 3, understanding: -2 },
              flag: 'abdicate',
              next: 'a3c_01',
            },
          ],
        },
        a3a_01: {
          id: 'a3a_01',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '你把手机接过来，屏幕有点烫。课程表上写着原画、分镜、三维、动画史，你一个词也不熟。',
          next: 'a3a_02',
        },
        a3a_02: {
          id: 'a3a_02',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'calm',
          text: '这些，你了解过以后做什么吗？',
          next: 'a3a_03',
        },
        a3a_03: {
          id: 'a3a_03',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'calm',
          text: '可以做动画电影，也可以做游戏。刚开始工资不高，要熬。',
          next: 'a3a_04',
        },
        a3a_04: {
          id: 'a3a_04',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'tense',
          text: '熬几年？',
          next: 'a3a_05',
        },
        a3a_05: {
          id: 'a3a_05',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'calm',
          text: '我不知道。但我想试试。',
          next: 'a3a_06',
        },
        a3a_06: {
          id: 'a3a_06',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '他说“想试试”的时候，眼睛没有躲。你想起他小时候蹲在楼下看蚂蚁，也是这个眼神。',
          next: 'a3a_07',
        },
        a3a_07: {
          id: 'a3a_07',
          type: 'line',
          kind: 'inner',
          speaker: '妈妈',
          mood: 'warm',
          text: '你突然发现，他不是在跟你赌气。他是在跟你商量他的人生。',
          next: 'a3_choice2',
        },
        a3b_01: {
          id: 'a3b_01',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '小宇把手机收回去，屏幕暗了。',
          next: 'a3b_02',
        },
        a3b_02: {
          id: 'a3b_02',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'hurt',
          text: '你根本不懂。',
          next: 'a3b_03',
        },
        a3b_03: {
          id: 'a3b_03',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'tense',
          text: '我是不懂。我只懂你以后要吃饭。',
          next: 'a3b_04',
        },
        a3b_04: {
          id: 'a3b_04',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'hurt',
          text: '那你让我吃你选的饭，还是我自己选的饭？',
          next: 'a3b_05',
        },
        a3b_05: {
          id: 'a3b_05',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '你被这句话噎住。茶几上的茶已经凉了，杯壁上凝着一圈水。',
          next: 'a3b_06',
        },
        a3b_06: {
          id: 'a3b_06',
          type: 'line',
          kind: 'inner',
          speaker: '妈妈',
          mood: 'hurt',
          text: '你想说“我吃的盐比你吃的饭多”，可你突然不确定，这句话到底帮过你什么。',
          next: 'a3_choice2',
        },
        a3c_01: {
          id: 'a3c_01',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '小宇看了你一会儿，像在确认你是不是认真的。',
          next: 'a3c_02',
        },
        a3c_02: {
          id: 'a3c_02',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'hurt',
          text: '你以前不是这样的。',
          next: 'a3c_03',
        },
        a3c_03: {
          id: 'a3c_03',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'tired',
          text: '人会累。',
          next: 'a3c_04',
        },
        a3c_04: {
          id: 'a3c_04',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '他没再问。他把手机放回茶几上，屏幕朝下。你看见他手指在膝盖上敲了两下。',
          next: 'a3c_05',
        },
        a3c_05: {
          id: 'a3c_05',
          type: 'line',
          kind: 'inner',
          speaker: '妈妈',
          mood: 'hurt',
          text: '你不是不想管。你是怕管错了，连最后一点情分也管没了。',
          next: 'a3_choice2',
        },
        a3_choice2: {
          id: 'a3_choice2',
          type: 'choice',
          prompt: '志愿表还空着。截止时间是明天下午五点。你拿起笔：',
          options: [
            {
              id: 'a3_choice2_a',
              label: '第一志愿写你想报的。第二志愿，我们一起挑个稳妥的。',
              hint: '把决定权还给他，把风险一起接住',
              effects: { trust: 7, pressure: -4, understanding: 6 },
              flag: 'respectChoice',
              next: 'a3a2_01',
            },
            {
              id: 'a3_choice2_b',
              label: '趁他去洗澡，把第一志愿改成金融。',
              hint: '用“为你好”替他签字',
              effects: { trust: -10, pressure: 10, understanding: -6 },
              flag: 'forceChange',
              next: 'a3b2_01',
            },
            {
              id: 'a3_choice2_c',
              label: '把笔放下：“我不管了。你自己填。”',
              hint: '不签字，也不在场',
              effects: { trust: -3, pressure: 4, understanding: -4 },
              flag: 'washHands',
              next: 'a3c2_01',
            },
          ],
        },
        a3a2_01: {
          id: 'a3a2_01',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '小宇抬起头，像没听清。',
          next: 'a3a2_02',
        },
        a3a2_02: {
          id: 'a3a2_02',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'warm',
          text: '真的？',
          next: 'a3a2_03',
        },
        a3a2_03: {
          id: 'a3a2_03',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'calm',
          text: '真的。但学费、生活费、以后找不到工作怎么办，我们得一起算。',
          next: 'a3a2_04',
        },
        a3a2_04: {
          id: 'a3a2_04',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'warm',
          text: '好。',
          next: 'a3a2_05',
        },
        a3a2_05: {
          id: 'a3a2_05',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '他应得很快。你看见他低下头，用手背蹭了一下眼睛，又装作是在揉。',
          next: 'a3a2_06',
        },
        a3a2_06: {
          id: 'a3a2_06',
          type: 'line',
          kind: 'inner',
          speaker: '妈妈',
          mood: 'warm',
          text: '你不知道这个决定对不对。你只知道，今晚你没有把他推到对面去。',
          next: 'a3_end',
        },
        a3b2_01: {
          id: 'a3b2_01',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '水声从卫生间传出来。你盯着屏幕上的“第一志愿”四个字，手指在鼠标上停了很久。',
          next: 'a3b2_02',
        },
        a3b2_02: {
          id: 'a3b2_02',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '你点了修改，把动画改成了金融。确认。页面弹出一行小字：提交后不可更改。',
          next: 'a3b2_03',
        },
        a3b2_03: {
          id: 'a3b2_03',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '小宇出来时，头发还滴着水。他看了一眼屏幕，又看了你一眼。',
          next: 'a3b2_04',
        },
        a3b2_04: {
          id: 'a3b2_04',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'hurt',
          text: '妈，你改了？',
          next: 'a3b2_05',
        },
        a3b2_05: {
          id: 'a3b2_05',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'tense',
          text: '我是为你好。',
          next: 'a3b2_06',
        },
        a3b2_06: {
          id: 'a3b2_06',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '他没吵。他站了几秒，转身回房间，把门关上。那一声不重，但你听见了。',
          next: 'a3b2_07',
        },
        a3b2_07: {
          id: 'a3b2_07',
          type: 'line',
          kind: 'inner',
          speaker: '妈妈',
          mood: 'hurt',
          text: '你坐在沙发上，突然想起他六岁那年，也是这么关上门，因为你不让他养那只捡来的猫。',
          next: 'a3_end',
        },
        a3c2_01: {
          id: 'a3c2_01',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '你把笔放在志愿表上，起身去厨房倒水。',
          next: 'a3c2_02',
        },
        a3c2_02: {
          id: 'a3c2_02',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '等你回来，小宇已经坐到了电脑前。他填得很慢，一个字一个字地核对。',
          next: 'a3c2_03',
        },
        a3c2_03: {
          id: 'a3c2_03',
          type: 'line',
          kind: 'dialogue',
          speaker: '小宇',
          mood: 'calm',
          text: '妈，我填好了。',
          next: 'a3c2_04',
        },
        a3c2_04: {
          id: 'a3c2_04',
          type: 'line',
          kind: 'dialogue',
          speaker: '妈妈',
          mood: 'tired',
          text: '嗯。',
          next: 'a3c2_05',
        },
        a3c2_05: {
          id: 'a3c2_05',
          type: 'line',
          kind: 'narration',
          speaker: '旁白',
          text: '你没问第一志愿是什么。他也没说。电视开着，谁都没看。',
          next: 'a3_end',
        },
        a3_end: {
          id: 'a3_end',
          type: 'actEnd',
          title: '第三幕 · 幕落',
          summary: '志愿表上的两行字，明天下午五点截止。有些门，是这时候关上的。',
          parentInner: '我怕他选错，更怕他以后觉得，这个家从来没站在他那边。',
          childInner: '我不是非要赢。我只是想有一次，我的人生是我自己签的字。',
          nextAct: null,
          nextLabel: '查看结局',
        },
      },
    },
  ];

  function createState() {
    return {
      actIndex: 0,
      nodeId: acts[0].start,
      stats: { ...INITIAL_STATS },
      flags: {},
      history: [],
      ended: false,
      ending: null,
    };
  }

  function getAct(state) {
    return acts[state.actIndex];
  }

  function getNode(state) {
    const act = getAct(state);
    const node = act.nodes[state.nodeId];
    if (!node) {
      throw new Error('未知节点：' + act.id + '/' + state.nodeId);
    }
    return node;
  }

  function clampStat(value) {
    return Math.max(0, Math.min(100, value));
  }

  function applyEffects(state, effects) {
    const applied = {};
    if (!effects) {
      return applied;
    }
    Object.keys(effects).forEach(function (key) {
      if (!(key in state.stats)) {
        throw new Error('未知指标：' + key);
      }
      const before = state.stats[key];
      const after = clampStat(before + effects[key]);
      state.stats[key] = after;
      applied[key] = after - before;
    });
    return applied;
  }

  function advance(state) {
    const node = getNode(state);
    if (node.type !== 'line') {
      return { ok: false, reason: '当前节点不是对话行。' };
    }
    state.nodeId = node.next;
    return { ok: true, node: getNode(state) };
  }

  function choose(state, optionIndex) {
    const node = getNode(state);
    if (node.type !== 'choice') {
      return { ok: false, reason: '当前节点不是选择节点。' };
    }
    const option = node.options[optionIndex];
    if (!option) {
      return { ok: false, reason: '选择项不存在。' };
    }

    const applied = applyEffects(state, option.effects);
    if (option.flag) {
      state.flags[option.flag] = true;
    }
    state.history.push({
      actId: getAct(state).id,
      actTitle: getAct(state).title,
      nodeId: node.id,
      label: option.label,
      hint: option.hint,
      effects: { ...option.effects },
      applied: applied,
      flag: option.flag || null,
    });
    state.nodeId = option.next;
    return { ok: true, option: option, applied: applied, node: getNode(state) };
  }

  function continueAct(state) {
    const node = getNode(state);
    if (node.type !== 'actEnd') {
      return { ok: false, reason: '当前节点不是幕末节点。' };
    }
    if (!node.nextAct) {
      state.ended = true;
      state.ending = resolveEnding(state);
      return { ok: true, ending: state.ending };
    }
    const nextIndex = acts.findIndex(function (act) {
      return act.id === node.nextAct;
    });
    if (nextIndex < 0) {
      throw new Error('未知的下一幕：' + node.nextAct);
    }
    state.actIndex = nextIndex;
    state.nodeId = acts[nextIndex].start;
    return { ok: true, act: acts[nextIndex] };
  }

  function resolveEnding(state) {
    const stats = state.stats;
    const flags = state.flags;
    if (flags.forceChange || stats.pressure >= 76 || stats.trust <= 30 || stats.understanding <= 30) {
      return ENDINGS.C;
    }
    if (flags.respectChoice && stats.understanding >= 52 && stats.trust >= 55 && stats.pressure <= 62) {
      return ENDINGS.A;
    }
    return ENDINGS.B;
  }

  function getChoiceHistory(state) {
    return state.history.filter(function (entry) {
      return entry.label;
    });
  }

  return {
    meta: {
      title: '都是为你好',
      subtitle: '三幕家庭情景剧',
      tagline: '一张卷子，一扇门，一张志愿表。',
      contentNote: '本作包含家庭冲突、学业压力与代际沟通情节，不含血腥、猎奇或极端描写。',
    },
    initialStats: INITIAL_STATS,
    statMeta: STAT_META,
    acts: acts,
    endings: ENDINGS,
    createState: createState,
    getAct: getAct,
    getNode: getNode,
    advance: advance,
    choose: choose,
    continueAct: continueAct,
    resolveEnding: resolveEnding,
    getChoiceHistory: getChoiceHistory,
  };
});
