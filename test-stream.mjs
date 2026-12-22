/**
 * stream-guard.js 的集成自测：node test-stream.mjs
 * 用假流模拟上游，验证截断、计数、待续跑标记与冷却。
 */

import { createStreamGuard } from './stream-guard.js';

let failures = 0;

function chunk(text) {
  return { type: 'reasoning-delta', index: 0, text };
}

async function* upstream(parts) {
  yield { type: 'block-start', index: 0, blockType: 'reasoning' };
  for (const part of parts) {
    yield chunk(part);
  }
  yield { type: 'block-end', index: 0, block: { type: 'reasoning', text: '' } };
  yield { type: 'finish', reason: { kind: 'stop' } };
}

async function collect(iterable) {
  const out = [];
  for await (const item of iterable) {
    out.push(item);
  }
  return out;
}

function check(name, condition, detail = '') {
  if (condition) {
    console.log(`ok    ${name}`);
  } else {
    failures += 1;
    console.log(`FAIL  ${name} ${detail}`);
  }
}

/** 长句重复：不受短行门槛影响，门槛 3 时 3 行即可命中。 */
const LONG_REPEAT = ['我需要先检查服务器状态。\n', '我需要先检查服务器状态。\n', '我需要先检查服务器状态。\n'];

// 1. 命中：应补 block-end + finish 并登记续跑
{
  let count = 0;
  const state = { pending: new Map(), recent: new Map() };
  const runtime = {
    read: () => ({
      threshold: 3,
      inlineRepeat: false,
      autoResume: true,
      resumeText: 'STOP {count} {line}',
      resumeSummary: 'S {count}',
    }),
    countHit: () => {
      count += 1;
      return count;
    },
  };
  const guard = createStreamGuard(state, runtime);
  const out = await collect(
    guard({ sessionId: 's1' }, () => upstream([...LONG_REPEAT, '还会继续\n', '还会继续\n'])),
  );
  const end = out.slice(-2);
  check('命中后补 block-end', end[0]?.type === 'block-end' && end[0]?.block?.type === 'reasoning');
  check('命中后补 finish(stop)', end[1]?.type === 'finish' && end[1]?.reason?.kind === 'stop');
  check('命中后不再透传后续 chunk', out.filter((c) => c.type === 'reasoning-delta').length === 3);
  check('计数加一', count === 1);
  check('登记待续跑', state.pending.get('s1')?.count === 1, JSON.stringify(state.pending.get('s1')));
}

// 2. 未命中：原样透传到 finish
{
  let count = 0;
  const state = { pending: new Map(), recent: new Map() };
  const runtime = {
    read: () => ({
      threshold: 3,
      inlineRepeat: false,
      autoResume: true,
      resumeText: '',
      resumeSummary: '',
    }),
    countHit: () => {
      count += 1;
      return count;
    },
  };
  const guard = createStreamGuard(state, runtime);
  const out = await collect(
    guard({ sessionId: 's2' }, () => upstream(['先读配置。\n', '再跑测试。\n', '最后总结。\n'])),
  );
  check('未命中不截断', out.some((c) => c.type === 'finish') && out.length === 6);
  check('未命中不计数', count === 0);
  check('未命中不登记', state.pending.size === 0);
}

// 3. autoResume 关闭：拦截但不出待续跑标记
{
  let count = 0;
  const state = { pending: new Map(), recent: new Map() };
  const runtime = {
    read: () => ({
      threshold: 3,
      inlineRepeat: false,
      autoResume: false,
      resumeText: '',
      resumeSummary: '',
    }),
    countHit: () => {
      count += 1;
      return count;
    },
  };
  const guard = createStreamGuard(state, runtime);
  const out = await collect(guard({ sessionId: 's3' }, () => upstream([...LONG_REPEAT, '继续\n'])));
  check('关闭自动续跑仍截断', out.at(-1)?.type === 'finish');
  check('关闭自动续跑不登记', state.pending.size === 0);
  check('关闭自动续跑仍计数', count === 1);
}

// 4. 辅助调用（purpose 有值）不检测
{
  let count = 0;
  const state = { pending: new Map(), recent: new Map() };
  const runtime = {
    read: () => ({ threshold: 3, inlineRepeat: false, autoResume: true, resumeText: '', resumeSummary: '' }),
    countHit: () => {
      count += 1;
      return count;
    },
  };
  const guard = createStreamGuard(state, runtime);
  const out = await collect(guard({ sessionId: 's4', purpose: 'session-title' }, () => upstream(LONG_REPEAT)));
  check('辅助调用直接透传', out.length === 6 && count === 0, `out=${out.length} count=${count}`);
}

// 5. 上一次拦截的欠账还没结算时，仍然拦截（不能因为欠账而永久漏拦）
{
  let count = 0;
  const state = { pending: new Map([['s5', { count: 1, line: '好。' }]]), recent: new Map() };
  const runtime = {
    read: () => ({ threshold: 3, inlineRepeat: false, autoResume: true, resumeText: '', resumeSummary: '' }),
    countHit: () => {
      count += 1;
      return count;
    },
  };
  const guard = createStreamGuard(state, runtime);
  const out = await collect(guard({ sessionId: 's5' }, () => upstream(LONG_REPEAT)));
  check(
    '欠账未结算时仍拦截',
    count === 1 && out.at(-1)?.type === 'finish' && state.pending.get('s5')?.count === 1,
    `count=${count} pending=${JSON.stringify(state.pending.get('s5'))}`,
  );
}

// 6. 冷却：同一会话 10 分钟内最多拦 2 次，第 3 次放行且不计数
{
  let count = 0;
  const state = { pending: new Map(), recent: new Map() };
  const runtime = {
    read: () => ({ threshold: 5, inlineRepeat: false, autoResume: true, resumeText: '', resumeSummary: '' }),
    countHit: () => {
      count += 1;
      return count;
    },
  };
  const guard = createStreamGuard(state, runtime);
  const parts = ['我需要先检查服务器状态。\n', '我需要先检查服务器状态。\n', '我需要先检查服务器状态。\n', '我需要先检查服务器状态。\n', '我需要先检查服务器状态。\n'];
  const totals = [];
  for (let i = 0; i < 3; i += 1) {
    await collect(guard({ sessionId: 'cool' }, () => upstream(parts)));
    totals.push(count);
  }
  check('冷却：第 1 次拦截', totals[0] === 1, JSON.stringify(totals));
  check('冷却：第 2 次拦截', totals[1] === 2, JSON.stringify(totals));
  check('冷却：第 3 次放行不计数', totals[2] === 2, JSON.stringify(totals));
  check('冷却：窗口内记录了 2 次', state.recent.get('cool')?.length === 2, JSON.stringify(state.recent.get('cool')));
}

// 7. 冷却只影响同一会话
{
  let count = 0;
  const state = { pending: new Map(), recent: new Map() };
  const runtime = {
    read: () => ({ threshold: 5, inlineRepeat: false, autoResume: true, resumeText: '', resumeSummary: '' }),
    countHit: () => {
      count += 1;
      return count;
    },
  };
  const guard = createStreamGuard(state, runtime);
  const parts = ['我需要先检查服务器状态。\n', '我需要先检查服务器状态。\n', '我需要先检查服务器状态。\n', '我需要先检查服务器状态。\n', '我需要先检查服务器状态。\n'];
  await collect(guard({ sessionId: 'cool-a' }, () => upstream(parts)));
  await collect(guard({ sessionId: 'cool-a' }, () => upstream(parts)));
  await collect(guard({ sessionId: 'cool-b' }, () => upstream(parts)));
  check('冷却按会话隔离', count === 3, `count=${count}`);
}

// 8. 碎片化命中不受冷却限制：雷霆大复读必须一直拦
{
  let count = 0;
  const state = { pending: new Map(), recent: new Map() };
  const runtime = {
    read: () => ({ threshold: 5, inlineRepeat: false, autoResume: true, resumeText: '', resumeSummary: '' }),
    countHit: () => {
      count += 1;
      return count;
    },
  };
  const guard = createStreamGuard(state, runtime);
  const cycle = ['执行。\n', '写文件。\n', '执行。\n', '好。\n', '执行。\n', '写。\n', '执行。\n', '完成。\n', '写。\n', '执行。\n', '写文件。\n', '执行。\n', '好。\n', '执行。\n'];
  const parts = [];
  for (let i = 0; i < 8; i += 1) parts.push(...cycle);
  const totals = [];
  for (let i = 0; i < 3; i += 1) {
    await collect(guard({ sessionId: 'thunder' }, () => upstream(parts)));
    totals.push(count);
  }
  check('碎片化：第 1 次拦截', totals[0] === 1, JSON.stringify(totals));
  check('碎片化：第 2 次仍拦（不受冷却）', totals[1] === 2, JSON.stringify(totals));
  check('碎片化：第 3 次仍拦（不受冷却）', totals[2] === 3, JSON.stringify(totals));
}

// 9. 冷却开关：关掉后每次命中都拦
{
  let count = 0;
  const state = { pending: new Map(), recent: new Map() };
  const runtime = {
    read: () => ({
      threshold: 5,
      shortBonus: 1,
      inlineRepeat: false,
      autoResume: true,
      cooldownEnabled: false,
      cooldownMinutes: 10,
      cooldownMax: 2,
      resumeText: '',
      resumeSummary: '',
    }),
    countHit: () => {
      count += 1;
      return count;
    },
  };
  const guard = createStreamGuard(state, runtime);
  const parts = ['我需要先检查服务器状态。\n', '我需要先检查服务器状态。\n', '我需要先检查服务器状态。\n', '我需要先检查服务器状态。\n', '我需要先检查服务器状态。\n'];
  const totals = [];
  for (let i = 0; i < 4; i += 1) {
    await collect(guard({ sessionId: 'nocool' }, () => upstream(parts)));
    totals.push(count);
  }
  check('关闭冷却：4 次全部拦截', totals[3] === 4, JSON.stringify(totals));
}

// 10. 冷却参数可调：上限 5 时允许拦 5 次
{
  let count = 0;
  const state = { pending: new Map(), recent: new Map() };
  const runtime = {
    read: () => ({
      threshold: 5,
      shortBonus: 1,
      inlineRepeat: false,
      autoResume: true,
      cooldownEnabled: true,
      cooldownMinutes: 10,
      cooldownMax: 5,
      resumeText: '',
      resumeSummary: '',
    }),
    countHit: () => {
      count += 1;
      return count;
    },
  };
  const guard = createStreamGuard(state, runtime);
  const parts = ['我需要先检查服务器状态。\n', '我需要先检查服务器状态。\n', '我需要先检查服务器状态。\n', '我需要先检查服务器状态。\n', '我需要先检查服务器状态。\n'];
  const totals = [];
  for (let i = 0; i < 7; i += 1) {
    await collect(guard({ sessionId: 'cool5' }, () => upstream(parts)));
    totals.push(count);
  }
  check('冷却上限 5：前 5 次拦截', totals[4] === 5, JSON.stringify(totals));
  check('冷却上限 5：第 6 次放行', totals[6] === 5, JSON.stringify(totals));
}

// 11a. DSML 协议标记重复不应触发截断
{
  let count = 0;
  const state = { pending: new Map(), recent: new Map() };
  const runtime = {
    read: () => ({ threshold: 3, shortBonus: 1, inlineRepeat: false, autoResume: true, cooldownEnabled: true, cooldownMinutes: 10, cooldownMax: 2, resumeText: '', resumeSummary: '', ignoreRules: '' }),
    countHit: () => {
      count += 1;
      return count;
    },
  };
  const guard = createStreamGuard(state, runtime);
  const parts = [
    '先看模板。\n',
    '</｜DSML｜ parameter>\n',
    '</｜DSML｜ invoke>\n',
    '</｜DSML｜ calls>\n',
    '</｜DSML｜ invoke>\n',
    '</｜DSML｜ calls>\n',
    '</｜DSML｜ invoke>\n',
    '</｜DSML｜ calls>\n',
    '再看站点数据。\n',
  ];
  const out = await collect(guard({ sessionId: 'dsml' }, () => upstream(parts)));
  check(
    'DSML 标记重复不截断、不计数',
    out.filter((c) => c.type === 'reasoning-delta').length === parts.length && count === 0,
    `deltas=${out.filter((c) => c.type === 'reasoning-delta').length} count=${count}`,
  );
  check('DSML 标记重复后正常结束', out.at(-1)?.type === 'finish');
}

// 11b. 自定义忽略规则：匹配行不截断、不计数、不记录统计
{
  let count = 0;
  let recorded = 0;
  const state = { pending: new Map(), recent: new Map() };
  const runtime = {
    read: () => ({
      threshold: 3,
      shortBonus: 1,
      inlineRepeat: false,
      autoResume: true,
      cooldownEnabled: true,
      cooldownMinutes: 10,
      cooldownMax: 2,
      resumeText: '',
      resumeSummary: '',
      ignoreRules: '忽略我这一行。\n',
    }),
    countHit: () => {
      count += 1;
      return count;
    },
    recordHit: () => {
      recorded += 1;
    },
  };
  const guard = createStreamGuard(state, runtime);
  const parts = ['忽略我这一行。\n', '忽略我这一行。\n', '忽略我这一行。\n', '正常结束。\n'];
  const out = await collect(guard({ sessionId: 'ign-1' }, () => upstream(parts)));
  check(
    'ignoreRules 匹配行不截断、不计数、不记录统计',
    out.filter((c) => c.type === 'reasoning-delta').length === parts.length && count === 0 && recorded === 0,
    `deltas=${out.filter((c) => c.type === 'reasoning-delta').length} count=${count} recorded=${recorded}`,
  );
}

// 12. recordHit：实际拦截 (blocked: true) 与冷却放行 (blocked: false) 均上报 model / preset
{
  let count = 0;
  const events = [];
  const state = { pending: new Map(), recent: new Map() };
  const runtime = {
    read: () => ({
      threshold: 3,
      shortBonus: 1,
      inlineRepeat: false,
      autoResume: true,
      cooldownEnabled: true,
      cooldownMinutes: 10,
      cooldownMax: 1,
      resumeText: '',
      resumeSummary: '',
      ignoreRules: '',
    }),
    countHit: () => {
      count += 1;
      return count;
    },
    recordHit: (event) => {
      events.push(event);
    },
  };
  const guard = createStreamGuard(state, runtime);
  const opts = { sessionId: 'stat-1', model: 'deepseek-reasoner', preset: 'ptc', turn: 2 };
  await collect(guard(opts, () => upstream(LONG_REPEAT)));
  await collect(guard({ ...opts, turn: 3 }, () => upstream(LONG_REPEAT)));
  check(
    '实际拦截调用 recordHit(blocked: true)',
    events[0]?.blocked === true &&
      events[0]?.model === 'deepseek-reasoner' &&
      events[0]?.preset === 'ptc' &&
      events[0]?.step === 1 &&
      events[0]?.turn === 2,
    JSON.stringify(events[0]),
  );
  check(
    '冷却放行调用 recordHit(blocked: false)',
    events[1]?.blocked === false &&
      events[1]?.model === 'deepseek-reasoner' &&
      events[1]?.preset === 'ptc' &&
      events[1]?.step === 2 &&
      events[1]?.turn === 3,
    JSON.stringify(events[1]),
  );
  check('冷却放行仍只计数 1 次', count === 1, `count=${count}`);
  check('state.steps 按会话累计调用步数', state.steps?.get('stat-1') === 2, JSON.stringify(state.steps));
}

console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
