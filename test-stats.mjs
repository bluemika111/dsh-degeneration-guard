/**
 * stats.js 的离线自测：node test-stats.mjs
 * 不依赖 dsh 运行时，覆盖安全解析、聚合累计、截断、淘汰、误判标记与排行。
 */

import {
  MAX_LINE_LENGTH,
  MAX_STAT_ITEMS,
  averageStep,
  markFalsePositive,
  parseStats,
  recordHitStat,
  stringifyStats,
  topHitItems,
} from './stats.js';

let failures = 0;

function check(name, condition, detail = '') {
  if (condition) {
    console.log(`ok    ${name}`);
  } else {
    failures += 1;
    console.log(`FAIL  ${name} ${detail}`);
  }
}

// 1. parseStats 安全兜底
{
  const empty1 = parseStats(null);
  const empty2 = parseStats('');
  const empty3 = parseStats('not-json');
  const empty4 = parseStats('[]');
  const empty5 = parseStats('123');
  const partial = parseStats('{"version":1,"items":null,"byModel":[],"byPreset":"bad"}');
  check('parseStats(null) 返回空结构', empty1.version === 1 && Object.keys(empty1.items).length === 0);
  check('parseStats("") 返回空结构', empty2.version === 1 && Object.keys(empty2.byModel).length === 0);
  check('parseStats(非法 JSON) 不抛错', empty3.version === 1 && Object.keys(empty3.byPreset).length === 0);
  check('parseStats(数组/数字) 兜底为空结构', Object.keys(empty4.items).length === 0 && Object.keys(empty5.items).length === 0);
  check(
    'parseStats 归一化非对象字段',
    partial.items && !Array.isArray(partial.items) && !Array.isArray(partial.byModel) && typeof partial.byPreset === 'object',
  );
}

// 2. recordHitStat 累计 blocked / cooled / fragmented / byModel / byPreset
{
  let stats = parseStats('{}');
  stats = recordHitStat(stats, {
    line: '  我需要先检查状态。  ',
    blocked: true,
    fragmented: false,
    model: 'deepseek-reasoner',
    preset: 'ptc',
    at: 1000,
  });
  stats = recordHitStat(stats, {
    line: '我需要先检查状态。',
    blocked: false,
    fragmented: true,
    model: 'deepseek-reasoner',
    preset: 'ptc',
    at: 2000,
  });
  stats = recordHitStat(stats, {
    line: '执行。',
    blocked: true,
    fragmented: true,
    model: 'claude-3-7',
    preset: 'default',
    at: 3000,
  });
  const item = stats.items['我需要先检查状态。'];
  check('items 正确累计 total/blocked/cooled/fragmented', item?.total === 2 && item?.blocked === 1 && item?.cooled === 1 && item?.fragmented === 1, JSON.stringify(item));
  check('items 记录 lastAt', item?.lastAt === 2000, JSON.stringify(item));
  check(
    'byModel 正确聚合',
    stats.byModel['deepseek-reasoner']?.total === 2 &&
      stats.byModel['deepseek-reasoner']?.blocked === 1 &&
      stats.byModel['deepseek-reasoner']?.cooled === 1,
    JSON.stringify(stats.byModel),
  );
  check(
    'byPreset 正确聚合',
    stats.byPreset.ptc?.total === 2 && stats.byPreset.default?.total === 1,
    JSON.stringify(stats.byPreset),
  );
  const roundtrip = parseStats(stringifyStats(stats));
  check('stringifyStats/parseStats 往返一致', roundtrip.items['我需要先检查状态。']?.total === 2);
}

// 3. 空行忽略
{
  const stats = recordHitStat(parseStats('{}'), { line: '   \t  ', blocked: true });
  check('空行不写入统计', Object.keys(stats.items).length === 0);
}

// 4. 超长行截断至 MAX_LINE_LENGTH (160)
{
  const longLine = '长'.repeat(240);
  const stats = recordHitStat(parseStats('{}'), { line: longLine, blocked: true, at: 10 });
  const keys = Object.keys(stats.items);
  check('超长行截断至 160 字符', keys.length === 1 && keys[0].length === MAX_LINE_LENGTH, `len=${keys[0]?.length}`);
}

// 5. 超过 MAX_STAT_ITEMS (100) 自动淘汰低频/旧条目
{
  let stats = parseStats('{}');
  // 先插入一条高频但时间戳较早的条目，验证按 total 优先保留
  stats = recordHitStat(stats, { line: 'hot-line', blocked: true, at: 1 });
  stats = recordHitStat(stats, { line: 'hot-line', blocked: true, at: 2 });
  stats = recordHitStat(stats, { line: 'hot-line', blocked: true, at: 3 });
  for (let i = 0; i < MAX_STAT_ITEMS + 20; i += 1) {
    stats = recordHitStat(stats, { line: `line-${i}`, blocked: true, at: i + 10 });
  }
  const keys = Object.keys(stats.items);
  check(`条目数不超过 ${MAX_STAT_ITEMS}`, keys.length === MAX_STAT_ITEMS, `len=${keys.length}`);
  check('高频条目被优先保留', stats.items['hot-line']?.total === 3);
  check('低频最旧条目被淘汰', stats.items['line-0'] === undefined);
}

// 6. markFalsePositive 对存在项和不存在项的处理
{
  let stats = parseStats('{}');
  stats = recordHitStat(stats, { line: '误判行', blocked: true, model: 'm1', preset: 'p1', at: 100 });
  stats = markFalsePositive(stats, '误判行');
  stats = markFalsePositive(stats, '不存在的行');
  check('markFalsePositive 递增 item.falsePositive', stats.items['误判行']?.falsePositive === 1, JSON.stringify(stats.items['误判行']));
  check('markFalsePositive 同步更新 byModel/byPreset', stats.byModel.m1?.falsePositive === 1 && stats.byPreset.p1?.falsePositive === 1);
  check('markFalsePositive 不存在项不抛错也不新增条目', stats.items['不存在的行'] === undefined);
}

// 7. topHitItems 按 total 降序、lastAt 降序并截取 limit
{
  let stats = parseStats('{}');
  for (let i = 0; i < 20; i += 1) {
    const repeats = i === 5 ? 4 : i === 12 ? 4 : 1;
    for (let r = 0; r < repeats; r += 1) {
      stats = recordHitStat(stats, { line: `item-${i}`, blocked: true, at: i * 10 + r });
    }
  }
  const top5 = topHitItems(stats, 5);
  const topDefault = topHitItems(stats);
  check('topHitItems 默认返回 15 条', topDefault.length === 15, `len=${topDefault.length}`);
  check('topHitItems 限制返回 5 条', top5.length === 5, `len=${top5.length}`);
  check('topHitItems 按频次与最近时间降序', top5[0]?.line === 'item-12' && top5[1]?.line === 'item-5', JSON.stringify(top5.slice(0, 2)));
}

// 8. 步数聚合与 averageStep 计算
{
  let stats = parseStats('{}');
  stats = recordHitStat(stats, { line: '步数行', blocked: true, model: 'm1', preset: 'p1', step: 2, at: 100 });
  stats = recordHitStat(stats, { line: '步数行', blocked: false, model: 'm1', preset: 'p1', step: 5, at: 200 });
  stats = recordHitStat(stats, { line: '无步数行', blocked: true, model: 'm2', preset: 'p2', at: 300 });
  const item = stats.items['步数行'];
  check('item 正确记录 stepSum/stepCount/lastStep', item?.stepSum === 7 && item?.stepCount === 2 && item?.lastStep === 5, JSON.stringify(item));
  check('averageStep(item) 返回 3.5', averageStep(item) === 3.5, String(averageStep(item)));
  check('averageStep(byModel.m1) 返回 3.5', averageStep(stats.byModel.m1) === 3.5);
  check('averageStep(byPreset.p1) 返回 3.5', averageStep(stats.byPreset.p1) === 3.5);
  check('averageStep(无步数桶) 返回 null', averageStep(stats.items['无步数行']) === null);
}

console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
