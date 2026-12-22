window.__ModuleLoader__.load({
  id: 'dsh-degeneration-guard',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    /** profile 条目 id，必须与宿主侧 config.js 的 ENTRY_ID 逐字一致。 */
    const ENTRY_ID = 'dsh-degeneration-guard';
    const THRESHOLD_MIN = 2;
    const THRESHOLD_MAX = 9;

    /** 输入框与文本域的公共外观。 */
    const FIELD =
      'height:36px;box-sizing:border-box;padding:0 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:transparent;color:var(--dsw-alias-label-primary);font-family:inherit;font-size:14px;line-height:22px';

    /** 样式。令牌名取自 dsh 前端的设计令牌表。 */
    const CSS = `
.dg-root{display:flex;flex-direction:column;width:100%}
.dg-head{display:flex;align-items:center;gap:12px;padding:2px 0 14px}
.dg-headTitle{flex:1;min-width:0;color:var(--dsw-alias-label-primary);font-size:16px;font-weight:500;line-height:24px}
.dg-headNote{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px;white-space:nowrap}
.dg-save{cursor:pointer;flex:none;height:32px;padding:0 16px;border:none;border-radius:16px;background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground);font-family:inherit;font-size:14px;line-height:22px}
.dg-save:hover{background:var(--dsw-alias-button-primary-hover)}
.dg-row{display:flex;align-items:center;gap:8px;padding:16px 0;border-bottom:.5px solid var(--dsw-alias-border-l2)}
.dg-row--stack{flex-direction:column;align-items:stretch;gap:10px}
.dg-rowText{display:flex;flex-direction:column;flex:1;gap:4px;min-width:0;padding-right:48px}
.dg-rowTitle{color:var(--dsw-alias-label-primary);font-size:14px;font-weight:400;line-height:22px}
.dg-rowDesc{color:var(--dsw-alias-label-tertiary);font-size:12px;font-weight:400;line-height:18px}
.dg-control{display:inline-flex;align-items:center;gap:8px}
.dg-step{cursor:pointer;display:inline-flex;justify-content:center;align-items:center;width:28px;height:28px;padding:0;border:none;border-radius:14px;background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-primary);font-family:inherit;font-size:16px;line-height:16px}
.dg-step:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.dg-step:disabled{color:var(--dsw-alias-label-caption);cursor:default}
.dg-stepValue{display:inline-flex;justify-content:center;align-items:center;min-width:44px;height:28px;padding:0 4px;box-sizing:border-box;border-radius:14px;background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-primary);font-size:14px;line-height:22px;font-variant-numeric:tabular-nums}
.dg-unit{color:var(--dsw-alias-label-secondary);font-size:14px;line-height:22px}
.dg-switch{position:relative;flex:none;width:40px;height:24px;padding:0;border:none;border-radius:12px;cursor:pointer;background:var(--dsw-alias-bg-module-platform);transition:background .15s ease}
.dg-switch::after{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:var(--dsw-alias-label-primary-foreground);transition:transform .15s ease}
.dg-switch[aria-checked="true"]{background:var(--dsw-alias-brand-primary)}
.dg-switch[aria-checked="true"]::after{transform:translateX(16px)}
.dg-count{display:inline-flex;align-items:center;justify-content:center;min-width:72px;height:36px;padding:0 14px;box-sizing:border-box;border-radius:18px;background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-primary);font-size:14px;line-height:22px;font-variant-numeric:tabular-nums}
.dg-textarea{width:100%;min-height:96px;box-sizing:border-box;padding:10px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:transparent;color:var(--dsw-alias-label-primary);font-family:inherit;font-size:14px;line-height:22px;resize:vertical}
.dg-input{width:100%;box-sizing:border-box;${FIELD}}
.dg-textarea:focus,.dg-input:focus{outline:none;border-color:var(--dsw-alias-border-l4)}
.dg-button{cursor:pointer;flex:none;height:32px;padding:0 14px;border:none;border-radius:16px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);font-family:inherit;font-size:14px;line-height:22px}
.dg-button:hover{background:var(--dsw-alias-interactive-bg-active)}
.dg-button--sm{height:24px;padding:0 10px;border-radius:12px;font-size:12px;line-height:18px}
.dg-warn{color:var(--dsw-alias-state-warning-primary);font-size:12px;line-height:18px}
.dg-statSummary{display:flex;flex-wrap:wrap;gap:6px}
.dg-chip{display:inline-flex;align-items:center;gap:4px;height:24px;padding:0 10px;border-radius:12px;background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;font-variant-numeric:tabular-nums}
.dg-statList{display:flex;flex-direction:column;gap:8px}
.dg-statItem{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:transparent}
.dg-statLine{color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;word-break:break-all}
.dg-statMeta{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px;font-variant-numeric:tabular-nums}
.dg-statActions{display:inline-flex;align-items:center;gap:8px;flex:none}
.dg-badge{display:inline-flex;align-items:center;height:24px;padding:0 10px;border-radius:12px;background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}
.dg-empty{padding:10px 12px;color:var(--dsw-alias-label-caption);font-size:13px;line-height:20px}
.dg-toast{position:fixed;right:24px;bottom:96px;z-index:9999;display:flex;align-items:center;gap:10px;max-width:360px;padding:12px 16px;border-radius:16px;background:var(--dsw-alias-bg-layer-1);border:.5px solid var(--dsw-alias-border-l2);box-shadow:0 8px 24px color-mix(in srgb, var(--dsw-alias-label-primary) 12%, transparent);color:var(--dsw-alias-label-primary);font-family:inherit;font-size:14px;line-height:22px;animation:dg-toast-in .18s ease-out}
.dg-toastMark{flex:none;display:inline-flex;justify-content:center;align-items:center;width:24px;height:24px;border-radius:12px;background:color-mix(in srgb, var(--dsw-alias-state-warning-primary) 18%, transparent);color:var(--dsw-alias-state-warning-primary)}
.dg-toastText{flex:1;min-width:0}
.dg-toastSub{display:block;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}
@keyframes dg-toast-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
`;

    const STYLE_TAG = 'dsh-degeneration-guard/panel.css';

    /** 注入一次本插件的样式；重复挂载不重复插。 */
    function injectStyle() {
      if (typeof document === 'undefined') {
        return;
      }
      if (document.querySelector('style[data-plugin-css="' + STYLE_TAG + '"]') !== null) {
        return;
      }
      const tag = document.createElement('style');
      tag.dataset.plugin = 'dsh-degeneration-guard';
      tag.dataset.pluginCss = STYLE_TAG;
      tag.textContent = CSS;
      document.head.appendChild(tag);
    }

    /** 数字步进器。 */
    function Stepper(props) {
      const { value, min, max, label, unit = '次', onChange } = props;
      return h(
        'span',
        { className: 'dg-control' },
        h(
          'button',
          {
            type: 'button',
            className: 'dg-step',
            'aria-label': '减小' + label,
            disabled: value <= min,
            onClick: () => {
              onChange(value - 1);
            },
          },
          '−',
        ),
        h('span', { className: 'dg-stepValue' }, String(value)),
        h(
          'button',
          {
            type: 'button',
            className: 'dg-step',
            'aria-label': '增大' + label,
            disabled: value >= max,
            onClick: () => {
              onChange(value + 1);
            },
          },
          '+',
        ),
        h('span', { className: 'dg-unit' }, unit),
      );
    }

    /** 开关。 */
    function Switch(props) {
      const { checked, label, onChange } = props;
      return h('button', {
        type: 'button',
        role: 'switch',
        'aria-checked': checked,
        'aria-label': label,
        className: 'dg-switch',
        onClick: () => {
          onChange(!checked);
        },
      });
    }

    /** 一行设置。 */
    function Row(props) {
      const { title, desc, control, stack, children } = props;
      return h(
        'div',
        { className: stack ? 'dg-row dg-row--stack' : 'dg-row' },
        h(
          'div',
          { className: 'dg-rowText' },
          h('div', { className: 'dg-rowTitle' }, title),
          desc ? h('div', { className: 'dg-rowDesc' }, desc) : null,
        ),
        control || null,
        children || null,
      );
    }

    /** 匹配 `/pattern/flags` 格式的自定义忽略正则。 */
    const REGEX_RULE = /^\/(.+)\/([dgimsuvy]*)$/;

    /** 校验忽略规则中的正则语法，返回非法行列表。 */
    function validateIgnoreRules(raw) {
      const invalid = [];
      if (typeof raw !== 'string' || raw === '') {
        return invalid;
      }
      const rows = raw.split(/\r?\n/);
      for (let i = 0; i < rows.length; i += 1) {
        const trimmed = rows[i].trim();
        if (trimmed === '' || trimmed.startsWith('#')) {
          continue;
        }
        const match = REGEX_RULE.exec(trimmed);
        if (match !== null) {
          const safeFlags = match[2].replace(/[gy]/g, '');
          try {
            new RegExp(match[1], safeFlags);
          } catch (err) {
            invalid.push({
              line: i + 1,
              raw: trimmed,
              error: String((err && err.message) || err),
            });
          }
        }
      }
      return invalid;
    }

    /** 取出忽略规则中的精确行集合。 */
    function exactIgnoreSet(raw) {
      const set = new Set();
      if (typeof raw !== 'string' || raw === '') {
        return set;
      }
      const rows = raw.split(/\r?\n/);
      for (let i = 0; i < rows.length; i += 1) {
        const trimmed = rows[i].trim();
        if (trimmed === '' || trimmed.startsWith('#') || REGEX_RULE.test(trimmed)) {
          continue;
        }
        set.add(trimmed);
      }
      return set;
    }

    /** 安全判断非数组普通对象。 */
    function isPlainObject(value) {
      return value !== null && typeof value === 'object' && !Array.isArray(value);
    }

    /** 解析本地统计 JSON 字符串（与 stats.js 结构一致）。 */
    function parseStats(raw) {
      const empty = { version: 1, items: {}, byModel: {}, byPreset: {} };
      if (typeof raw !== 'string' || raw.trim() === '') {
        return empty;
      }
      try {
        const parsed = JSON.parse(raw);
        if (!isPlainObject(parsed)) {
          return empty;
        }
        return {
          version: Number(parsed.version) || 1,
          items: isPlainObject(parsed.items) ? parsed.items : {},
          byModel: isPlainObject(parsed.byModel) ? parsed.byModel : {},
          byPreset: isPlainObject(parsed.byPreset) ? parsed.byPreset : {},
        };
      } catch {
        return empty;
      }
    }

    /** 计算桶的平均命中步数（保留 1 位小数）。 */
    function averageStep(bucket) {
      if (!isPlainObject(bucket)) {
        return null;
      }
      const count = Number(bucket.stepCount) || 0;
      if (count <= 0) {
        return null;
      }
      return Math.round(((Number(bucket.stepSum) || 0) / count) * 10) / 10;
    }

    /** 取出按 total 降序、lastAt 降序排列的 Top N 命中项。 */
    function topHitItems(stats, limit) {
      const max = typeof limit === 'number' ? limit : 15;
      if (!isPlainObject(stats) || !isPlainObject(stats.items)) {
        return [];
      }
      return Object.values(stats.items)
        .filter((item) => isPlainObject(item))
        .sort((a, b) => (Number(b.total) || 0) - (Number(a.total) || 0) || (Number(b.lastAt) || 0) - (Number(a.lastAt) || 0))
        .slice(0, max);
    }

    /** 取计数映射中最大值对应的键。 */
    function primaryKey(counts) {
      if (!isPlainObject(counts)) {
        return null;
      }
      let bestKey = null;
      let bestValue = -1;
      const entries = Object.entries(counts);
      for (let i = 0; i < entries.length; i += 1) {
        const key = entries[i][0];
        const value = Number(entries[i][1]) || 0;
        if (value > bestValue) {
          bestValue = value;
          bestKey = key;
        }
      }
      return bestKey;
    }

    /** 在统计对象副本上递增某行的误判计数。 */
    function markFalsePositive(stats, line) {
      const next = parseStats(JSON.stringify(stats));
      const key = String(line || '').trim().slice(0, 160);
      const item = next.items[key];
      if (!isPlainObject(item)) {
        return next;
      }
      item.falsePositive = (Number(item.falsePositive) || 0) + 1;
      const modelKey = primaryKey(item.models);
      if (modelKey !== null && isPlainObject(next.byModel[modelKey])) {
        next.byModel[modelKey].falsePositive = (Number(next.byModel[modelKey].falsePositive) || 0) + 1;
      }
      const presetKey = primaryKey(item.presets);
      if (presetKey !== null && isPlainObject(next.byPreset[presetKey])) {
        next.byPreset[presetKey].falsePositive = (Number(next.byPreset[presetKey].falsePositive) || 0) + 1;
      }
      return next;
    }

    /** 设置表单：改动先留在本地，点保存才写。 */
    function Form(props) {
      const { initial, count, hitStats, onReset, onSave, onMarkFalsePositive, onClearStats } = props;
      const [threshold, setThreshold] = React.useState(initial.threshold);
      const [shortBonus, setShortBonus] = React.useState(initial.shortBonus ?? 1);
      const [inlineRepeat, setInlineRepeat] = React.useState(initial.inlineRepeat);
      const [autoResume, setAutoResume] = React.useState(initial.autoResume);
      const [cooldownEnabled, setCooldownEnabled] = React.useState(initial.cooldownEnabled !== false);
      const [cooldownMinutes, setCooldownMinutes] = React.useState(initial.cooldownMinutes ?? 10);
      const [cooldownMax, setCooldownMax] = React.useState(initial.cooldownMax ?? 2);
      const [resumeText, setResumeText] = React.useState(initial.resumeText);
      const [resumeSummary, setResumeSummary] = React.useState(initial.resumeSummary);
      const [ignoreRules, setIgnoreRules] = React.useState(initial.ignoreRules ?? '');
      const [note, setNote] = React.useState('');

      const invalidRules = React.useMemo(() => validateIgnoreRules(ignoreRules), [ignoreRules]);
      const ignoredExact = React.useMemo(() => exactIgnoreSet(ignoreRules), [ignoreRules]);
      const parsedStats = React.useMemo(() => parseStats(hitStats), [hitStats]);
      const topItems = React.useMemo(() => topHitItems(parsedStats, 15), [parsedStats]);
      const modelEntries = Object.entries(parsedStats.byModel || {});
      const presetEntries = Object.entries(parsedStats.byPreset || {});

      function save() {
        setNote('保存中…');
        onSave({
          threshold,
          shortBonus,
          inlineRepeat,
          autoResume,
          cooldownEnabled,
          cooldownMinutes,
          cooldownMax,
          resumeText,
          resumeSummary,
          ignoreRules,
        })
          .then(() => {
            setNote('已保存');
          })
          .catch((error) => {
            setNote('保存失败：' + String(error));
          });
      }

      function reset() {
        onReset()
          .then(() => {
            setNote('计数已清零');
          })
          .catch((error) => {
            setNote('清零失败：' + String(error));
          });
      }

      function ignoreItem(line) {
        const trimmed = String(line || '').trim();
        if (trimmed === '') {
          return;
        }
        const currentSet = exactIgnoreSet(ignoreRules);
        let nextIgnore = ignoreRules;
        if (!currentSet.has(trimmed)) {
          nextIgnore = nextIgnore.trim() === '' ? trimmed : nextIgnore.replace(/\s*$/, '') + '\n' + trimmed;
        }
        const nextStats = JSON.stringify(markFalsePositive(parsedStats, trimmed));
        setIgnoreRules(nextIgnore);
        onMarkFalsePositive(nextIgnore, nextStats)
          .then(() => {
            setNote('已标为误判并加入忽略');
          })
          .catch((error) => {
            setNote('标记失败：' + String(error));
          });
      }

      function copyStats() {
        const text = JSON.stringify(parsedStats, null, 2);
        const clip = typeof navigator !== 'undefined' ? navigator.clipboard : null;
        if (!clip || typeof clip.writeText !== 'function') {
          setNote('当前环境不支持剪贴板复制');
          return;
        }
        clip
          .writeText(text)
          .then(() => {
            setNote('已复制统计 JSON');
          })
          .catch((error) => {
            setNote('复制失败：' + String(error));
          });
      }

      function clearStats() {
        onClearStats()
          .then(() => {
            setNote('统计已清空');
          })
          .catch((error) => {
            setNote('清空失败：' + String(error));
          });
      }

      return h(
        'div',
        { className: 'dg-root' },
        h(
          'div',
          { className: 'dg-head' },
          h('span', { className: 'dg-headTitle' }, '复读打断'),
          h('span', { className: 'dg-headNote' }, note),
          h(
            'button',
            { type: 'button', className: 'dg-save', onClick: save },
            '保存',
          ),
        ),

        h(Row, {
          title: '累计拦截',
          desc: '自上次清零以来的拦截次数',
          control: h(
            'span',
            { className: 'dg-control' },
            h('span', { className: 'dg-count' }, String(count) + ' 次'),
            h(
              'button',
              { type: 'button', className: 'dg-button', onClick: reset },
              '清零',
            ),
          ),
        }),

        h(Row, {
          title: '重复次数阈值',
          desc: '同一句在最近几行里出现几次才判定复读；2 最敏感，3 最稳',
          control: h(Stepper, {
            value: threshold,
            min: THRESHOLD_MIN,
            max: THRESHOLD_MAX,
            label: '重复次数阈值',
            onChange: (next) => {
              setThreshold(next);
              setNote('');
            },
          }),
        }),

        h(Row, {
          title: '短句额外次数',
          desc: '「执行。」「好。」这类 4 字以内的短句要比阈值再多出现几次；设 0 则与长句同门槛',
          control: h(Stepper, {
            value: shortBonus,
            min: 0,
            max: 4,
            label: '短句额外次数',
            onChange: (next) => {
              setShortBonus(next);
              setNote('');
            },
          }),
        }),

        h(Row, {
          title: '行内重复检测',
          desc: '拦截“好。好。好。”这种挤在一行里的重复；关闭时只检测独立段落（跨换行）',
          control: h(Switch, {
            checked: inlineRepeat,
            label: '行内重复检测',
            onChange: (next) => {
              setInlineRepeat(next);
              setNote('');
            },
          }),
        }),

        h(Row, {
          title: '自动继续',
          desc: '打断后自动把下一步推给模型，不需要你手动继续',
          control: h(Switch, {
            checked: autoResume,
            label: '自动继续',
            onChange: (next) => {
              setAutoResume(next);
              setNote('');
            },
          }),
        }),

        h(Row, {
          title: '冷却',
          desc: '同一会话在一段时间内最多拦几次，超出就放行；关闭后每次命中都拦',
          control: h(Switch, {
            checked: cooldownEnabled,
            label: '冷却',
            onChange: (next) => {
              setCooldownEnabled(next);
              setNote('');
            },
          }),
        }),

        h(Row, {
          title: '冷却窗口',
          desc: '多长时间内算同一轮冷却；窗口越长越不容易连环打断',
          control: h(Stepper, {
            value: cooldownMinutes,
            min: 1,
            max: 60,
            unit: '分钟',
            label: '冷却窗口',
            onChange: (next) => {
              setCooldownMinutes(next);
              setNote('');
            },
          }),
        }),

        h(Row, {
          title: '窗口内最多拦截',
          desc: '冷却窗口内允许的拦截次数，超出后放行',
          control: h(Stepper, {
            value: cooldownMax,
            min: 1,
            max: 10,
            label: '窗口内最多拦截',
            onChange: (next) => {
              setCooldownMax(next);
              setNote('');
            },
          }),
        }),

        h(Row, {
          title: '拦截提示词',
          desc: '打断后推给模型的那一段。支持占位符 {count}（第几次）与 {line}（触发的那一行）',
          stack: true,
          children: h('textarea', {
            className: 'dg-textarea',
            value: resumeText,
            onChange: (event) => {
              setResumeText(event.target.value);
              setNote('');
            },
          }),
        }),

        h(Row, {
          title: '提示摘要',
          desc: '聊天里那条折叠提示的文字，仅你可见；同样支持 {count} 与 {line}',
          stack: true,
          children: h('input', {
            className: 'dg-input',
            value: resumeSummary,
            onChange: (event) => {
              setResumeSummary(event.target.value);
              setNote('');
            },
          }),
        }),

        h(Row, {
          title: '自定义忽略规则',
          desc: '每行一条：精确整行、# 注释行、或 /pattern/flags 正则（自动剥离 g/y 标志）。命中规则的行不参与复读判定',
          stack: true,
          children: h(
            React.Fragment,
            null,
            h('textarea', {
              className: 'dg-textarea',
              value: ignoreRules,
              placeholder: '# 示例注释\n需要忽略的精确行\n/^status:\\s*ok$/i',
              onChange: (event) => {
                setIgnoreRules(event.target.value);
                setNote('');
              },
            }),
            invalidRules.length > 0
              ? h(
                  'div',
                  { className: 'dg-warn' },
                  '非法正则已安全降级：' +
                    invalidRules
                      .map((item) => '第 ' + String(item.line) + ' 行 ' + item.raw + '（' + item.error + '）')
                      .join('；'),
                )
              : null,
          ),
        }),

        h(Row, {
          title: '复读命中统计（本地，不上传）',
          desc: '记录最近高频命中的行、模型与 Preset 分布；所有数据仅保存在本地配置',
          stack: true,
          control: h(
            'span',
            { className: 'dg-statActions' },
            h(
              'button',
              { type: 'button', className: 'dg-button dg-button--sm', onClick: copyStats },
              '复制 JSON',
            ),
            h(
              'button',
              { type: 'button', className: 'dg-button dg-button--sm', onClick: clearStats },
              '清空统计',
            ),
          ),
          children:
            topItems.length === 0
              ? h('div', { className: 'dg-empty' }, '暂无命中记录')
              : h(
                  React.Fragment,
                  null,
                  modelEntries.length > 0 || presetEntries.length > 0
                    ? h(
                        'div',
                        { className: 'dg-statSummary' },
                        modelEntries.map((entry) => {
                          const key = entry[0];
                          const bucket = entry[1] || {};
                          const avg = averageStep(bucket);
                          return h(
                            'span',
                            { key: 'm:' + key, className: 'dg-chip' },
                            '模型 ' + key + ' · ' + String(bucket.total || 0) + (avg !== null ? ' · 平均第 ' + String(avg) + ' 步' : ''),
                          );
                        }),
                        presetEntries.map((entry) => {
                          const key = entry[0];
                          const bucket = entry[1] || {};
                          const avg = averageStep(bucket);
                          return h(
                            'span',
                            { key: 'p:' + key, className: 'dg-chip' },
                            'Preset ' + key + ' · ' + String(bucket.total || 0) + (avg !== null ? ' · 平均第 ' + String(avg) + ' 步' : ''),
                          );
                        }),
                      )
                    : null,
                  h(
                    'div',
                    { className: 'dg-statList' },
                    topItems.map((item) => {
                      const line = String(item.line || '');
                      const alreadyIgnored = ignoredExact.has(line);
                      const modelKeys = isPlainObject(item.models) ? Object.keys(item.models) : [];
                      const avg = averageStep(item);
                      return h(
                        'div',
                        { key: line, className: 'dg-statItem' },
                        h(
                          'div',
                          { className: 'dg-rowText' },
                          h('div', { className: 'dg-statLine' }, line),
                          h(
                            'div',
                            { className: 'dg-statMeta' },
                            '总计 ' +
                              String(item.total || 0) +
                              ' · 已拦 ' +
                              String(item.blocked || 0) +
                              ' · 冷却 ' +
                              String(item.cooled || 0) +
                              ' · 误判 ' +
                              String(item.falsePositive || 0) +
                              (avg !== null ? ' · 平均第 ' + String(avg) + ' 步' : '') +
                              (modelKeys.length > 0 ? ' · ' + modelKeys.join(', ') : ''),
                          ),
                        ),
                        h(
                          'span',
                          { className: 'dg-statActions' },
                          alreadyIgnored
                            ? h('span', { className: 'dg-badge' }, '已忽略')
                            : h(
                                'button',
                                {
                                  type: 'button',
                                  className: 'dg-button dg-button--sm',
                                  onClick: () => {
                                    ignoreItem(line);
                                  },
                                },
                                '标为误判并忽略',
                              ),
                        ),
                      );
                    }),
                  ),
                ),
        }),
      );
    }

    /** 右下角浮窗：拦截发生时弹一次，几秒后自动消失。 */
    function ToastView(props) {
      const { form } = props;
      const [notice, setNotice] = React.useState(null);
      const timer = React.useRef(0);

      React.useEffect(() => {
        // 只有配置镜像真正就绪（status = 'ready'）的值才算数。启动瞬间拿到的是
        // 草稿/默认值，拿它当基线的话，历史累计值一到就会被误判成"刚拦截了一次"，
        // 表现就是每次重开 DSH 右下角都弹一次。
        const readValue = () => {
          try {
            const snapshot = form.getSnapshot();
            if (snapshot !== null && snapshot !== undefined && snapshot.status === 'ready' && snapshot.value) {
              return snapshot.value;
            }
          } catch {
            /* 镜像尚未建立 */
          }
          return undefined;
        };

        /** 是否已经用真实值建立过基线。 */
        let ready = false;
        let last = 0;

        const consume = () => {
          const value = readValue();
          if (value === undefined) {
            return;
          }
          const next = value.count;
          if (typeof next !== 'number') {
            return;
          }
          if (!ready) {
            // 第一次见到真实值：它包含历史上所有拦截，只作基线，不提示。
            ready = true;
            last = next;
            return;
          }
          if (next > last) {
            setNotice({
              count: next,
              autoResume: value.autoResume !== false,
            });
            clearTimeout(timer.current);
            timer.current = setTimeout(() => {
              setNotice(null);
            }, 5200);
          }
          last = next;
        };

        consume();
        const off = form.subscribe(consume);
        return () => {
          off();
          clearTimeout(timer.current);
        };
      }, []);

      if (notice === null) {
        return null;
      }
      return h(
        'div',
        { className: 'dg-toast', role: 'status', 'aria-live': 'polite' },
        h(
          'span',
          { className: 'dg-toastMark', 'aria-hidden': 'true' },
          h(
            'svg',
            {
              width: 14,
              height: 14,
              viewBox: '0 0 14 14',
              fill: 'none',
            },
            h('path', {
              d: 'M7 1.6 13 12H1L7 1.6Z',
              stroke: 'currentColor',
              strokeWidth: 1.4,
              strokeLinejoin: 'round',
            }),
            h('path', {
              d: 'M7 5.4v3.1',
              stroke: 'currentColor',
              strokeWidth: 1.4,
              strokeLinecap: 'round',
            }),
            h('circle', { cx: 7, cy: 10.2, r: 0.8, fill: 'currentColor' }),
          ),
        ),
        h(
          'span',
          { className: 'dg-toastText' },
          '检测到复读，已打断',
          h(
            'span',
            { className: 'dg-toastSub' },
            '第 ' +
              String(notice.count) +
              ' 次 · ' +
              (notice.autoResume ? '已自动继续' : '请手动继续'),
          ),
        ),
      );
    }

    return {
      inject: ['slots', 'configForms'],
      apply(ctx) {
        injectStyle();
        const form = ctx.configForms.get(ENTRY_ID);

        function Panel() {
          const [snapshot, setSnapshot] = React.useState(() => form.getSnapshot());
          React.useEffect(() => form.subscribe(() => {
            setSnapshot(form.getSnapshot());
          }), []);
          const value = snapshot.value;
          if (snapshot.status !== 'ready' || value === undefined) {
            return h('div', { className: 'dg-empty' }, '配置尚未就绪（' + snapshot.status + '）');
          }
          return h(Form, {
            initial: value,
            count: value.count,
            hitStats: value.hitStats ?? '{}',
            onReset: async () => {
              await form.set('count', 0);
            },
            onSave: async (next) => {
              await form.set('threshold', next.threshold);
              await form.set('shortBonus', next.shortBonus);
              await form.set('inlineRepeat', next.inlineRepeat);
              await form.set('autoResume', next.autoResume);
              await form.set('cooldownEnabled', next.cooldownEnabled);
              await form.set('cooldownMinutes', next.cooldownMinutes);
              await form.set('cooldownMax', next.cooldownMax);
              await form.set('resumeText', next.resumeText);
              await form.set('resumeSummary', next.resumeSummary);
              await form.set('ignoreRules', next.ignoreRules);
            },
            onMarkFalsePositive: async (nextIgnoreRules, nextHitStats) => {
              await form.set('ignoreRules', nextIgnoreRules);
              await form.set('hitStats', nextHitStats);
            },
            onClearStats: async () => {
              await form.set('hitStats', '{}');
            },
          });
        }

        function ToastHost() {
          return h(ToastView, { form });
        }

        ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            { name: 'settings.section', id: 'degeneration-guard', order: 100, label: '复读打断' },
            Panel,
          ),
        );
        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register(
            { name: 'shell.overlay', id: 'degeneration-guard-toast', order: 60 },
            ToastHost,
          ),
        );
      },
    };
  },
});
