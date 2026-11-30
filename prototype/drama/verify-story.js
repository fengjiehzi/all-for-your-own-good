/*
 * 全分支验证：遍历三幕情景剧的所有选择路径，确认没有断链、死路、越界数值或不可达节点。
 * 运行：node prototype/drama/verify-story.js
 */
'use strict';

const Story = require('./story.js');

const failures = [];
const passes = [];

function pass(message) {
  passes.push(message);
}

function fail(message) {
  failures.push(message);
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function assert(condition, message) {
  if (condition) {
    pass(message);
  } else {
    fail(message);
  }
}

function validateStructure() {
  assert(Story.acts.length === 3, '幕数为 3（实际 ' + Story.acts.length + '）');

  const actIds = new Set();
  let nodeCount = 0;
  let choiceCount = 0;

  Story.acts.forEach(function (act, actIndex) {
    assert(act.number === actIndex + 1, act.id + ' 幕序连续');
    assert(!actIds.has(act.id), act.id + ' 幕 ID 唯一');
    actIds.add(act.id);

    assert(typeof act.title === 'string' && act.title.length > 0, act.id + ' 有幕标题');
    assert(typeof act.location === 'string' && act.location.length > 0, act.id + ' 有场景地点');
    assert(['dining', 'bedroom', 'living'].includes(act.scene), act.id + ' 场景类型合法');
    assert(['妈妈', '小宇'].includes(act.perspective), act.id + ' 视角合法');

    const nodeIds = Object.keys(act.nodes);
    assert(nodeIds.length >= 10, act.id + ' 节点数量充足（' + nodeIds.length + '）');
    assert(!!act.nodes[act.start], act.id + ' 起始节点存在');

    let localChoices = 0;
    nodeIds.forEach(function (nodeId) {
      const node = act.nodes[nodeId];
      nodeCount += 1;

      assert(node.id === nodeId, act.id + '/' + nodeId + ' 节点 ID 与键一致');

      if (node.type === 'line') {
        assert(typeof node.text === 'string' && node.text.length > 0, act.id + '/' + nodeId + ' 有台词');
        assert(!!act.nodes[node.next], act.id + '/' + nodeId + ' next 指向同幕存在节点');
      } else if (node.type === 'choice') {
        localChoices += 1;
        choiceCount += 1;
        assert(typeof node.prompt === 'string' && node.prompt.length > 0, act.id + '/' + nodeId + ' 有选择提示');
        assert(Array.isArray(node.options) && node.options.length >= 2 && node.options.length <= 3,
          act.id + '/' + nodeId + ' 选项数为 2–3（实际 ' + (node.options ? node.options.length : 0) + '）');

        (node.options || []).forEach(function (option, optionIndex) {
          const label = act.id + '/' + nodeId + ' 选项 ' + (optionIndex + 1);
          assert(typeof option.label === 'string' && option.label.length > 0, label + ' 有文案');
          assert(!!act.nodes[option.next], label + ' next 指向同幕存在节点');
          Object.keys(option.effects || {}).forEach(function (key) {
            assert(key in Story.initialStats, label + ' 效果字段合法：' + key);
            assert(Number.isInteger(option.effects[key]), label + ' 效果值为整数：' + key);
          });
        });
      } else if (node.type === 'actEnd') {
        assert(typeof node.parentInner === 'string' && node.parentInner.length > 0, act.id + '/' + nodeId + ' 有家长心声');
        assert(typeof node.childInner === 'string' && node.childInner.length > 0, act.id + '/' + nodeId + ' 有孩子心声');
        if (node.nextAct) {
          assert(Story.acts.some(function (candidate) {
            return candidate.id === node.nextAct;
          }), act.id + '/' + nodeId + ' nextAct 存在');
        }
      } else {
        fail(act.id + '/' + nodeId + ' 未知节点类型：' + node.type);
      }
    });

    assert(localChoices >= 2, act.id + ' 至少 2 个选择点（实际 ' + localChoices + '）');
  });

  assert(choiceCount === 6, '选择点总数为 6（实际 ' + choiceCount + '）');

  Story.acts.forEach(function (act) {
    const reachable = new Set();
    const queue = [act.start];
    while (queue.length > 0) {
      const nodeId = queue.shift();
      if (!nodeId || reachable.has(nodeId)) {
        continue;
      }
      reachable.add(nodeId);
      const node = act.nodes[nodeId];
      if (!node) {
        continue;
      }
      if (node.type === 'line') {
        queue.push(node.next);
      } else if (node.type === 'choice') {
        node.options.forEach(function (option) {
          queue.push(option.next);
        });
      }
    }

    const unreachable = Object.keys(act.nodes).filter(function (nodeId) {
      return !reachable.has(nodeId);
    });
    assert(unreachable.length === 0,
      act.id + ' 全部节点可达' + (unreachable.length ? '，不可达：' + unreachable.join('、') : ''));
  });

  pass('结构检查完成：' + nodeCount + ' 个节点，' + choiceCount + ' 个选择点');
}

function walkAllPaths() {
  const endings = { A: 0, B: 0, C: 0 };
  const endingStats = { A: [], B: [], C: [] };
  let pathCount = 0;
  let maxDepth = 0;

  const stack = [{ state: Story.createState(), depth: 0 }];

  while (stack.length > 0) {
    const current = stack.pop();
    if (current.depth > 300) {
      fail('存在可能的循环路径，深度超过 300');
      return;
    }
    maxDepth = Math.max(maxDepth, current.depth);

    const node = Story.getNode(current.state);

    if (node.type === 'line') {
      const next = clone(current.state);
      const result = Story.advance(next);
      if (!result.ok) {
        fail('对话推进失败：' + node.id + ' / ' + result.reason);
        return;
      }
      stack.push({ state: next, depth: current.depth + 1 });
      continue;
    }

    if (node.type === 'choice') {
      node.options.forEach(function (option, optionIndex) {
        const next = clone(current.state);
        const result = Story.choose(next, optionIndex);
        if (!result.ok) {
          fail('选择失败：' + node.id + ' / ' + result.reason);
          return;
        }
        stack.push({ state: next, depth: current.depth + 1 });
      });
      continue;
    }

    if (node.type === 'actEnd') {
      const next = clone(current.state);
      const result = Story.continueAct(next);
      if (!result.ok) {
        fail('幕末推进失败：' + node.id + ' / ' + result.reason);
        return;
      }

      if (result.ending) {
        pathCount += 1;
        endings[result.ending.id] += 1;
        endingStats[result.ending.id].push({ ...next.stats });
        continue;
      }

      stack.push({ state: next, depth: current.depth + 1 });
      continue;
    }

    fail('未知节点类型：' + node.type);
    return;
  }

  assert(pathCount === 729, '完整路径总数为 729（实际 ' + pathCount + '）');
  assert(Object.values(endings).every(function (count) { return count > 0; }),
    '三个结局均可达（A ' + endings.A + ' / B ' + endings.B + ' / C ' + endings.C + '）');
  pass('最大演出深度：' + maxDepth + ' 个节点');

  ['A', 'B', 'C'].forEach(function (id) {
    const stats = endingStats[id];
    if (stats.length === 0) {
      return;
    }
    ['trust', 'pressure', 'understanding'].forEach(function (key) {
      const values = stats.map(function (item) { return item[key]; });
      const min = Math.min.apply(null, values);
      const max = Math.max.apply(null, values);
      assert(min >= 0 && max <= 100, '结局 ' + id + ' 的 ' + key + ' 始终在 0–100（' + min + '–' + max + '）');
    });
  });

  const sample = endingStats.A;
  if (sample.length > 0) {
    pass('结局 A 样本数值：信任 ' + sample[0].trust + ' / 压力 ' + sample[0].pressure + ' / 理解 ' + sample[0].understanding);
  }
}

function validateEndingCoverage() {
  const flagsInChoices = new Set();
  Story.acts.forEach(function (act) {
    Object.values(act.nodes).forEach(function (node) {
      if (node.type === 'choice') {
        node.options.forEach(function (option) {
          if (option.flag) {
            flagsInChoices.add(option.flag);
          }
        });
      }
    });
  });

  ['forceChange'].forEach(function (flag) {
    assert(flagsInChoices.has(flag), '结局判定引用的标记可由选择产生：' + flag);
  });

  const endingIds = Object.keys(Story.endings);
  assert(endingIds.length === 3, '结局数量为 3');
  endingIds.forEach(function (id) {
    const ending = Story.endings[id];
    assert(!!ending.title && !!ending.text, '结局 ' + id + ' 有标题与正文');
  });
}

function validateEngineContract() {
  const state = Story.createState();
  assert(state.actIndex === 0 && state.nodeId === Story.acts[0].start, '初始状态从第一幕起始节点开始');
  assert(state.stats.trust === 55 && state.stats.pressure === 50 && state.stats.understanding === 40,
    '初始指标正确');

  const firstNode = Story.getNode(state);
  assert(firstNode.type === 'line', '首个节点是对话行');

  const advanceResult = Story.advance(state);
  assert(advanceResult.ok && Story.getNode(state).id !== firstNode.id, '推进对话后节点变化');

  const badChoice = Story.choose(state, 99);
  assert(badChoice.ok === false, '非法选项被拒绝');

  const restart = Story.createState();
  assert(JSON.stringify(restart.stats) === JSON.stringify(Story.initialStats), '重新开始会重置指标');
}

validateStructure();
validateEndingCoverage();
validateEngineContract();
walkAllPaths();

passes.forEach(function (message) {
  console.log('[PASS] ' + message);
});

if (failures.length > 0) {
  failures.forEach(function (message) {
    console.error('[FAIL] ' + message);
  });
  console.error('\n验证失败：' + failures.length + ' 项');
  process.exit(1);
}

console.log('\n验证通过：' + passes.length + ' 项检查，0 项失败。');
