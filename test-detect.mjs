/**
 * detect.js 的离线自测：node test-detect.mjs
 * 不依赖 dsh 运行时，纯字符串输入。
 */

import fs from 'node:fs';
import { compileIgnoreRules, createAnalyzer, isCustomIgnored } from './detect.js';

let failures = 0;

function feed(delta, config, analyzer = createAnalyzer()) {
  return analyzer.push(delta, config);
}

function expectHit(name, text, config, expected = true) {
  const hit = feed(text, config);
  const ok = (hit !== null) === expected;
  if (!ok) {
    failures += 1;
    console.log(`FAIL  ${name}  ->  ${JSON.stringify(hit)}  (expected hit=${expected})`);
  } else {
    console.log(`ok    ${name}  ${hit === null ? '无命中' : `命中 ${JSON.stringify(hit)}`}`);
  }
}

const strict = { threshold: 3, inlineRepeat: false };
const inline = { threshold: 3, inlineRepeat: true };
const loose = { threshold: 5, inlineRepeat: false };

// —— 短行门槛：只有"健康上下文"里才加宽；整段碎片化时恢复基础门槛 ——

/** 把短句和实质内容交替排列，保持非碎片化上下文。 */
function mixed(n) {
  const out = [];
  for (let i = 0; i < n; i += 1) {
    out.push('执行。');
    out.push(`第 ${i} 步：读取配置文件并核对字段 ${i}，确认与文档描述一致。`);
  }
  return out.join('\n') + '\n';
}

// 1. 纯短行上下文 = 碎片化 → 短行恢复基础门槛
expectHit('纯短行 好。 ×3（碎片化，门槛 3）', '好。\n'.repeat(3), strict, true);
expectHit('纯短行 好。 ×5（碎片化，门槛 3）', '好。\n'.repeat(5), strict, true);

// 2. 交替碎片复读 = 碎片化
expectHit('交替 做。 ×3（碎片化，门槛 3）', '好。\n做。\n开始。\n做。\n嗯。\n做。\n', strict, true);

// 3. 长行不受短行门槛影响：出现 3 次就拦
expectHit('长句 ×3（门槛 3）', '我需要先检查服务器状态。\n'.repeat(3), strict, true);
expectHit('长句 ×2（门槛 3，不够）', '我需要先检查服务器状态。\n'.repeat(2), strict, false);

// 4. 非碎片化的健康上下文里，短行要比阈值多 1 次（默认 shortBonus=1）
expectHit('非碎片化 执行。 ×5（门槛 5，短句门槛 6）', mixed(5), loose, false);
expectHit('非碎片化 执行。 ×6（门槛 5，短句门槛 6）', mixed(6), loose, true);
expectHit('长句 ×5（门槛 5）', '我需要先检查服务器状态。\n'.repeat(5), loose, true);

// 5. shortBonus 可配置
{
  const zero = { threshold: 4, shortBonus: 0, inlineRepeat: false };
  const one = { threshold: 4, shortBonus: 1, inlineRepeat: false };
  expectHit('shortBonus=0：短句 4 次即拦', mixed(4), zero, true);
  expectHit('shortBonus=1：短句 4 次不拦', mixed(4), one, false);
}

// 6. 用户报告的「操作日志式」形态：阈值 4，短句密集（碎片化）
{
  const logLines = [
    '3. 修改',
    '先读 portal.go。',
    '执行。',
    '时间 12:05。',
    '同时：看 pages.go 的 CSS。',
    '执行。',
    '时间 12:05。',
    '两个并行。',
    '执行。',
    '写。',
    '执行。',
    '好。',
    '执行。',
    '写命令。',
    '执行。',
    '完成。',
    '写。',
    '执行。',
    '好，直接执行。',
  ];
  expectHit(
    '操作日志式（阈值 4，碎片化）命中',
    logLines.join('\n') + '\n',
    { threshold: 4, shortBonus: 1, inlineRepeat: false },
    true,
  );
}

// —— 行内重复开关 ——

// 5. 行内重复：关闭时不拦，开启时拦（行内判定不套短行门槛）
expectHit('行内重复关闭时不拦', '好。好。好。\n', strict, false);
expectHit('行内重复开启时拦', '好。好。好。\n', inline);
expectHit('长短语行内重复', '让我先看看。让我先看看。让我先看看。\n', inline);
expectHit('带符号的文字重复仍拦', '✓好✓好✓好\n', inline);

// —— 纯符号重复不算复读 ——

expectHit('未换行的三个反引号不拦', '```', inline, false);
expectHit('未换行的三个井号不拦', '###', inline, false);
expectHit('六条横线不拦', '------\n', inline, false);
expectHit('纯点重复不拦', '...\n', inline, false);
expectHit('行内反引号重复不拦', '```\n```\n```\n', inline, false);

// —— markdown 加粗不改变短行判定 ——

{
  const bold = ['**执行。**', '**写。**', '**执行。**', '**好。**', '**执行。**', '**完成。**', '**写。**', '**执行。**', '**好，直接执行。**______'];
  const thunder = [];
  for (let i = 0; i < 4; i += 1) thunder.push(...bold);
  expectHit(
    '加粗短句的雷霆复读（碎片化）命中',
    thunder.join('\n') + '\n',
    { threshold: 3, shortBonus: 2, inlineRepeat: true },
    true,
  );

  const mixedBold = [];
  for (let i = 0; i < 4; i += 1) {
    mixedBold.push('**执行。**');
    mixedBold.push(`第 ${i} 步：读取配置文件并核对字段 ${i}，确认与文档描述一致。`);
  }
  expectHit(
    '加粗短句在健康上下文里 4 次不拦',
    mixedBold.join('\n') + '\n',
    { threshold: 3, shortBonus: 2, inlineRepeat: true },
    false,
  );
}

// —— 排除项 ——

expectHit(
  '正常思考不误伤',
  '我先读一下配置文件，确认入口。\n然后检查构建脚本。\n最后跑一遍测试。\n',
  strict,
  false,
);
expectHit('代码围栏内重复不拦', '```\nfoo\nfoo\nfoo\nfoo\nfoo\n```\n', loose, false);
expectHit('数字列表不拦', '1.\n2.\n3.\n4.\n5.\n', loose, false);
expectHit('分隔线不拦', '---\n---\n---\n---\n---\n', loose, false);
expectHit('纯符号行不拦', '×\n×\n×\n×\n×\n', loose, false);

// —— DeepSeek V4.1 的 DSML 工具调用标记不是思考复读 ——
// 真实样本里，模型把 run_code 的 DSML 语法漏进了 reasoning；触发点是第三次
// 出现的 </｜DSML｜ invoke> 收尾标签。协议外壳不应该进入重复窗口。
{
  const dsmlTail = [
    '<｜DSML｜ parameter name="description" string="true">Check template coupling</｜DSML｜ parameter>',
    '</｜DSML｜ invoke>',
    '</｜DSML｜ calls>\r',
    '</｜DSML｜ parameter>',
    '</｜DSML｜ invoke>',
    '</｜DSML｜ calls>\r',
    '</｜DSML｜ invoke>',
    '</｜DSML｜ calls>\r',
  ].join('\n') + '\n';
  expectHit('漏进思考段的 DSML 标记不误伤', dsmlTail, strict, false);
}

expectHit(
  '相邻/残缺/自闭合/裸 DSML 标记行也不拦',
  [
    '</｜DSML｜ calls></｜DSML｜ invoke>',
    '</｜DSML｜ calls></｜DSML｜ invoke>',
    '</｜DSML｜ calls></｜DSML｜ invoke>',
    '</｜DSML｜ calls',
    '</｜DSML｜ calls',
    '</｜DSML｜ calls',
    '<｜DSML｜ calls/>',
    '<｜DSML｜ calls/>',
    '<｜DSML｜ calls/>',
    '</invoke>',
    '</invoke>',
    '</invoke>',
    '</parameter>',
    '</parameter>',
    '</parameter>',
  ].join('\n') + '\n',
  strict,
  false,
);

expectHit(
  '行内重复开启时连续 DSML 标记行不拦',
  '</｜DSML｜ invoke></｜DSML｜ invoke></｜DSML｜ invoke>\n',
  inline,
  false,
);

expectHit(
  '行内重复开启时未换行 DSML 标记不拦',
  '</｜DSML｜ invoke></｜DSML｜ invoke></｜DSML｜ invoke>',
  inline,
  false,
);

expectHit(
  '带 DSML 标记的真实内容复读仍拦',
  [
    '<｜DSML｜ parameter name="code" string="true">const value = 1;</｜DSML｜ parameter>',
    '<｜DSML｜ parameter name="code" string="true">const value = 1;</｜DSML｜ parameter>',
    '<｜DSML｜ parameter name="code" string="true">const value = 1;</｜DSML｜ parameter>',
  ].join('\n') + '\n',
  strict,
  true,
);

// —— 阈值 2 ——

expectHit(
  '阈值 2 长句 ×2',
  '这是一句足够长的话。\n这是一句足够长的话。\n',
  { threshold: 2, inlineRepeat: false },
  true,
);

// —— 真实样本：0.1.2 的误伤（非碎片化上下文） ——

{
  const fixture = fs.readFileSync(new URL('./test-fixtures/operation-log.txt', import.meta.url), 'utf8');
  const executed = fixture
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l === '执行。').length;
  expectHit(`真实操作日志（${executed} 个「执行。」）不命中`, fixture, loose, false);
}

// —— 碎片化上下文：整段都在短句之间打转 ——

{
  const cycle = ['执行。', '写文件。', '执行。', '好。', '执行。', '写。', '执行。', '完成。', '写。', '执行。', '写文件。', '执行。', '好。', '执行。'];
  const thunder = [];
  for (let i = 0; i < 8; i += 1) thunder.push(...cycle);
  expectHit('碎片化：雷霆复读命中（门槛 5，短行恢复为 5 次）', thunder.join('\n') + '\n', loose, true);

  // 同样的短句，但夹在实质内容里 → 非碎片化 → 仍按宽松门槛，不命中
  const healthy = [];
  for (let i = 0; i < 5; i += 1) {
    healthy.push('执行。');
    healthy.push(`第 ${i} 步：读取配置文件并核对字段 ${i}，确认与文档描述一致。`);
  }
  expectHit('非碎片化：同样的短句不命中', healthy.join('\n') + '\n', loose, false);
}

// —— 流式输入 ——

{
  const text = '我需要先检查服务器状态。\n'.repeat(3);
  const analyzer = createAnalyzer();
  let hit = null;
  for (const ch of text) {
    hit = analyzer.push(ch, strict);
    if (hit !== null) break;
  }
  if (hit === null) {
    failures += 1;
    console.log('FAIL  逐字符流式喂入  -> 无命中');
  } else {
    console.log(`ok    逐字符流式喂入  命中 ${JSON.stringify(hit)}`);
  }
}

// —— 窗口外的旧重复不累计 ——

{
  const filler = (base) =>
    Array.from({ length: 9 }, (_, i) => `${base} 第 ${i} 步：读取文件 ${i} 并检查内容。`).join('\n') + '\n';
  const text = '好的开始。\n' + filler('甲') + '好的开始。\n' + filler('乙') + '好的开始。\n';
  expectHit('窗口外的重复不累计', text, strict, false);
}

// —— 自定义忽略规则 ——

{
  const rules = [
    '# 这是注释行',
    '',
    '这是需要精确忽略的长句。',
  ].join('\n');
  expectHit(
    '自定义忽略：精确行忽略生效',
    '这是需要精确忽略的长句。\n'.repeat(4),
    { threshold: 3, inlineRepeat: false, ignoreRules: rules },
    false,
  );
  expectHit(
    '自定义忽略：# 注释行不生效',
    '# 这是注释行\n'.repeat(3),
    { threshold: 3, inlineRepeat: false, ignoreRules: rules },
    true,
  );
}

{
  const regexRules = [
    '/^status:\\s*ok$/i',
    '/^repeat-g$/g',
    '/^repeat-y$/y',
  ].join('\n');
  const compiled = compileIgnoreRules(regexRules);
  if (
    compiled.invalid.length !== 0 ||
    !isCustomIgnored('repeat-g', compiled) ||
    !isCustomIgnored('repeat-g', compiled) ||
    !isCustomIgnored('repeat-y', compiled) ||
    !isCustomIgnored('repeat-y', compiled)
  ) {
    failures += 1;
    console.log('FAIL  g/y 标志剥离后连续 .test() 应稳定命中');
  } else {
    console.log('ok    g/y 标志剥离后连续 .test() 稳定命中');
  }
  expectHit(
    '自定义忽略：/pattern/i 正则生效',
    'STATUS: OK\n'.repeat(4),
    { threshold: 3, inlineRepeat: false, ignoreRules: regexRules },
    false,
  );
  expectHit(
    '自定义忽略：/pattern/g 不会交替漏判',
    'repeat-g\n'.repeat(6),
    { threshold: 3, inlineRepeat: false, ignoreRules: regexRules },
    false,
  );
}

{
  const badRules = '/[unclosed/\n合法精确忽略行。\n';
  const compiled = compileIgnoreRules(badRules);
  if (compiled.invalid.length !== 1 || compiled.invalid[0].line !== 1) {
    failures += 1;
    console.log(`FAIL  非法正则应记录到 invalid  ->  ${JSON.stringify(compiled.invalid)}`);
  } else {
    console.log('ok    非法正则安全降级并记录行号');
  }
  expectHit(
    '非法正则不影响精确忽略',
    '合法精确忽略行。\n'.repeat(4),
    { threshold: 3, inlineRepeat: false, ignoreRules: badRules },
    false,
  );
  expectHit(
    '非法正则不影响正常检测',
    '未忽略的复读长句。\n'.repeat(3),
    { threshold: 3, inlineRepeat: false, ignoreRules: badRules },
    true,
  );
}

{
  const inlineIgnore = '/^好。/';
  expectHit(
    'inlineRepeat 开启时：忽略规则对完整行生效',
    '好。好。好。\n',
    { threshold: 3, inlineRepeat: true, ignoreRules: inlineIgnore },
    false,
  );
  expectHit(
    'inlineRepeat 开启时：忽略规则对未换行 pending 生效',
    '好。好。好。',
    { threshold: 3, inlineRepeat: true, ignoreRules: inlineIgnore },
    false,
  );
}

console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
