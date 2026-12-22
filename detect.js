/**
 * 复读检测内核：通用重复检测，不依赖词表。
 *
 * 判据有两条，都只看"思考段"里已经产出的文本：
 *
 * 1. 行重复（始终启用）：最近一个滑动窗口里，同一整行出现了 threshold 次。
 *    窗口大小 = max(9, threshold * 3) 行。看窗口而不是"连续相等"，是因为真实复读
 *    很少严格连续——典型的碎片复读是「好。 / 做。 / 开始。 / 做。 / 嗯。 / 做。」，
 *    同一句被别的短句隔开。旧插件要求"连续命中"，混进一个表外词就清零，所以阈值设
 *    2 以上等于永久失效。
 *
 * 2. 行内重复（inlineRepeat 开启时才看）：单行内部由同一个单元重复而成，如
 *    「好。好。好。」。关闭时只认跨换行的重复，也就是只检测独立段落。
 *
 * 明确不参与判定的行：空行、代码围栏（``` / ~~~）内的行、去掉数字与标点后为空的
 * 装饰行（"1." "---" "===" ），以及仅由 DeepSeek V4.1 的 DSML 工具调用
 * 标记组成的行（例如 `</｜DSML｜ invoke>`）；这些都不是思考内容的复读。
 */

/** 保留的行数上限；窗口最大 9 行，留够余量即可。 */
const MAX_LINES = 64;

/** 未完成行的行内检测上限；一行写到这么长就不可能是靠行内重复退化。 */
const PENDING_CHECK_LIMIT = 512;

/** 行内重复检测的单元长度上限。 */
const INLINE_UNIT_LIMIT = 96;

/** 未完成行做行内检测时允许的更小单元上限。 */
const PENDING_UNIT_LIMIT = 64;

/** 代码围栏起始行。 */
const FENCE = /^(```|~~~)/;

/**
 * DeepSeek V4.1 的 DSML 工具调用协议标记（V4.1 在 calls / invoke / parameter
 * 前有一个空格）。模型偶尔会把工具调用块漏进思考段；整行只有这些标记时，它是
 * 协议外壳而不是思考内容——同一收尾标签出现几次不能作为「原地打转」的证据。
 * 也接受没有结尾 `>` 的残缺标记、相邻的多个标记，以及漏掉 DSML 命名空间的裸标签
 * （如 `</invoke>`）；行内还有其它内容时不排除。
 */
const DSML_TOKEN = /<\/?\s*(?:｜DSML｜\s*)?(?:function_calls|tool_calls|tool_call|parameter|invoke|calls)\b(?:\s[^<>]*)?\/?>?/giu;

/** 这一行是否仅由 DSML 工具调用标记（或其中的残缺标记）组成。 */
function isDSMLOnlyLine(line) {
  return line.includes('<') && line.replace(DSML_TOKEN, '').trim() === '';
}

/**
 * 行内重复的单元至少要含一个"有内容的字符"（字母、数字、汉字）。
 * 纯符号单元（反引号、井号、横线、点）在写代码块和分隔线时天然重复，不算复读。
 */
const MEANINGFUL = /[\p{L}\p{N}]/u;

/**
 * 短行门槛：长度不超过这个值的行（"执行。" "好。" 这类命令动词、口头禅），
 * 需要比阈值多出现几次才算复读。
 *
 * 起因是真实数据：阈值 5 下命中的 20 次全部是「执行。」，而它们所在的消息是
 * 正常的分步调查推理，只是每推进一步就写一行「执行。」收尾。短行在长任务里
 * 天然高频，同一个门槛套在长短行上，误伤几乎必然。
 */
const SHORT_LINE_LIMIT = 4;

/** 短行需要的额外次数（配置缺省时的兜底）。 */
const SHORT_LINE_BONUS = 1;

/**
 * 判断"整段思考已经碎片化"的短行长度上限，比 SHORT_LINE_LIMIT 宽一点。
 */
const FRAGMENTED_LINE_LIMIT = 6;

/**
 * 窗口内短行占比达到这个值就算碎片化。
 *
 * 碎片化是另一种形态：模型不再产出实质内容，只在一堆两三字的短句之间来回跳
 * （「执行。写文件。执行。好。执行。写。……」）。这种上下文里短行重复就是强信号，
 * 不该再套那 +2 的宽松门槛。真实误伤样本的短行占比只有 40%，雷霆大复读是 100%，
 * 用这个比例就能把两者分开。
 */
const FRAGMENTED_RATIO = 0.7;

/**
 * 去掉 markdown 强调标记后的可见长度。
 *
 * 模型复读时经常把短句加粗（`**执行。**`、`**好。**`），按原始长度算会把它当成
 * "长行"：既躲过短行门槛，也把碎片化比例拉低，于是整段雷霆复读被当成正常内容。
 * 判定一律用可见长度。
 * @param {string} line - 已 trim 的行。
 * @returns {number} 去掉 `*` `_` `` ` `` `~` 后的长度。
 */
function plainLength(line) {
  return line.replace(/[*_`~]/g, '').trim().length;
}

/**
 * 窗口内是不是已经碎片化。
 * @param {string[]} lines - 已完成的判定行。
 * @param {number} from - 窗口起点。
 * @returns {boolean} true 表示整段都在打转。
 */
function isFragmented(lines, from) {
  const total = lines.length - from;
  if (total <= 0) {
    return false;
  }
  let short = 0;
  for (let at = from; at < lines.length; at += 1) {
    if (plainLength(lines[at]) <= FRAGMENTED_LINE_LIMIT) {
      short += 1;
    }
  }
  return short / total >= FRAGMENTED_RATIO;
}

/**
 * 这一行需要出现几次才判复读。
 * @param {string} line - 已 trim 的行。
 * @param {number} base - 配置的阈值。
 * @param {boolean} fragmented - 窗口是否已碎片化。
 * @param {number} bonus - 短句额外次数（配置项）。
 * @returns {number} 实际门槛。
 */
function needCount(line, base, fragmented, bonus) {
  if (fragmented) {
    // 整段都在打转时，短行重复本身就是退化信号，不再加宽。
    return base;
  }
  return plainLength(line) <= SHORT_LINE_LIMIT ? base + bonus : base;
}

/**
 * 这一行是不是纯装饰（只有数字、标点、符号、空白）。
 * @param {string} line - 已 trim 的行。
 * @returns {boolean} true 表示不参与判定。
 */
function isDecorative(line) {
  return /^[\s\d\p{P}\p{S}]+$/u.test(line);
}

/**
 * 一行是否由同一个单元重复若干次完整构成。
 * @param {string} line - 已 trim 的行。
 * @param {number} limit - 单元长度上限。
 * @returns {{ unit: string, count: number } | null} 最大重复次数，未重复时 null。
 */
function inlineRun(line, limit) {
  const n = line.length;
  if (n < 2) {
    return null;
  }
  const maxPeriod = Math.min(limit, Math.floor(n / 2));
  for (let period = 1; period <= maxPeriod; period += 1) {
    if (n % period !== 0) {
      continue;
    }
    const count = n / period;
    if (count < 2) {
      continue;
    }
    const unit = line.slice(0, period);
    // 纯符号的重复不算复读：模型写代码块标记、分隔线、列表符号时天然会出现
    // 三个反引号、三个井号、三条横线，它们不是"在原地打转"。单元里至少要有一个
    // 字母、数字或汉字，才算有内容的重复。
    if (!MEANINGFUL.test(unit)) {
      continue;
    }
    if (unit.repeat(count) === line) {
      return { unit, count };
    }
  }
  return null;
}

/** 匹配用户自定义的 `/pattern/flags` 正则规则。 */
const REGEX_RULE = /^\/(.+)\/([dgimsuvy]*)$/;

/**
 * 编译多行自定义忽略规则。
 *
 * 规则格式：
 * - 空行与 `#` 开头的注释行自动跳过。
 * - `/pattern/flags` 按正则编译，自动剥离 `g`/`y` 标志防止 `.test()` 有状态交替误判。
 * - 其余非空行按 trim 后的精确整行匹配。
 *
 * 非法正则不会抛错，而是记录到 `invalid` 数组供 UI 提示。
 *
 * @param {string} raw - 多行原始规则文本。
 * @returns {{ exact: Set<string>, regexes: RegExp[], invalid: Array<{ line: number, raw: string, error: string }> }} 编译结果。
 */
export function compileIgnoreRules(raw) {
  const exact = new Set();
  const regexes = [];
  const invalid = [];
  if (typeof raw !== 'string' || raw === '') {
    return { exact, regexes, invalid };
  }
  const rows = raw.split(/\r?\n/);
  for (let i = 0; i < rows.length; i += 1) {
    const lineNo = i + 1;
    const trimmed = rows[i].trim();
    if (trimmed === '' || trimmed.startsWith('#')) {
      continue;
    }
    const match = REGEX_RULE.exec(trimmed);
    if (match !== null) {
      const pattern = match[1];
      const safeFlags = match[2].replace(/[gy]/g, '');
      try {
        regexes.push(new RegExp(pattern, safeFlags));
      } catch (err) {
        invalid.push({
          line: lineNo,
          raw: trimmed,
          error: String(err?.message ?? err),
        });
      }
    } else {
      exact.add(trimmed);
    }
  }
  return { exact, regexes, invalid };
}

/**
 * 判断一行是否命中用户自定义忽略规则。
 * @param {string} line - 已 trim 的行文本。
 * @param {{ exact: Set<string>, regexes: RegExp[] } | null | undefined} compiled - 编译后的规则集。
 * @returns {boolean} true 表示应忽略该行。
 */
export function isCustomIgnored(line, compiled) {
  if (!compiled) {
    return false;
  }
  if (compiled.exact.has(line)) {
    return true;
  }
  for (const re of compiled.regexes) {
    if (re.test(line)) {
      return true;
    }
  }
  return false;
}

/**
 * 造一个有状态的流式分析器。
 *
 * 只喂新增文本（delta），不重复扫描历史，所以每个 chunk 的开销与 delta 长度相当。
 * 配置每个 chunk 现取，改设置立即生效。
 *
 * @returns {{
 *   push: (delta: string, config: object) => ({ kind: 'line' | 'inline', line: string, count: number } | null),
 *   reset: () => void,
 * }} 分析器。
 */
export function createAnalyzer() {
  /** 当前尚未换行的一行残余。 */
  let pending = '';
  /** 已完成的、参与判定的行。 */
  const lines = [];
  /** 是否位于代码围栏内。 */
  let fence = false;
  /** 按原始规则字符串缓存编译结果，避免在流式热路径重复编译正则。 */
  let cachedIgnoreRaw = '';
  let cachedIgnore = compileIgnoreRules('');

  /**
   * 获取当前配置对应的编译后忽略规则。
   * @param {object} config - 当前配置。
   * @returns {{ exact: Set<string>, regexes: RegExp[], invalid: Array<object> }} 编译结果。
   */
  function getIgnoreRules(config) {
    const raw = typeof config?.ignoreRules === 'string' ? config.ignoreRules : '';
    if (raw !== cachedIgnoreRaw) {
      cachedIgnoreRaw = raw;
      cachedIgnore = compileIgnoreRules(raw);
    }
    return cachedIgnore;
  }

  /**
   * 收下一整行；命中时返回命中信息。
   * @param {string} raw - 未 trim 的整行。
   * @param {object} config - 当前配置。
   * @returns {object | null} 命中信息。
   */
  function acceptLine(raw, config) {
    const line = raw.trim();
    if (line === '') {
      return null;
    }
    if (FENCE.test(line)) {
      fence = !fence;
      return null;
    }
    if (
      fence ||
      isDecorative(line) ||
      isDSMLOnlyLine(line) ||
      isCustomIgnored(line, getIgnoreRules(config))
    ) {
      return null;
    }
    if (config.inlineRepeat) {
      const inline = inlineRun(line, INLINE_UNIT_LIMIT);
      if (inline !== null && inline.count >= config.threshold) {
        return { kind: 'inline', line: inline.unit, count: inline.count };
      }
    }
    lines.push(line);
    if (lines.length > MAX_LINES) {
      lines.shift();
    }
    return null;
  }

  /**
   * 在最近窗口里找出现次数达到阈值的整行。
   * @param {object} config - 当前配置。
   * @returns {object | null} 命中信息。
   */
  function windowHit(config) {
    const size = Math.max(9, config.threshold * 3);
    const from = Math.max(0, lines.length - size);
    const fragmented = isFragmented(lines, from);
    const counts = new Map();
    for (let at = from; at < lines.length; at += 1) {
      const line = lines[at];
      const seen = (counts.get(line) ?? 0) + 1;
      if (seen >= needCount(line, config.threshold, fragmented, config.shortBonus ?? SHORT_LINE_BONUS)) {
        return { kind: 'line', line, count: seen, fragmented };
      }
      counts.set(line, seen);
    }
    return null;
  }

  return {
    /**
     * 喂一段新增的思考文本。
     * @param {string} delta - 新增文本。
     * @param {object} config - 当前配置。
     * @returns {object | null} 命中信息；null 表示还没退化。
     */
    push(delta, config) {
      pending += delta;
      let at = pending.indexOf('\n');
      while (at !== -1) {
        const hit = acceptLine(pending.slice(0, at), config);
        pending = pending.slice(at + 1);
        if (hit !== null) {
          return hit;
        }
        const windowed = windowHit(config);
        if (windowed !== null) {
          return windowed;
        }
        at = pending.indexOf('\n');
      }
      // 还没换行：句子里可能已经在原地打转（"好。好。好。"），边写边判。
      // 但这里必须沿用完成行的那套排除条件：正在输出的代码围栏标记（例如三个
      // 反引号刚写完、还没换行）不是复读，pending 分支以前漏了这一层。
      if (config.inlineRepeat && pending.length > 0 && pending.length <= PENDING_CHECK_LIMIT) {
        const partial = pending.trim();
        if (
          partial !== '' &&
          !FENCE.test(partial) &&
          !isDecorative(partial) &&
          !isDSMLOnlyLine(partial) &&
          !isCustomIgnored(partial, getIgnoreRules(config))
        ) {
          const inline = inlineRun(partial, PENDING_UNIT_LIMIT);
          if (inline !== null && inline.count >= config.threshold) {
            return { kind: 'inline', line: inline.unit, count: inline.count };
          }
        }
      }
      return null;
    },

    /** 清空状态；新的一次生成从零开始。 */
    reset() {
      pending = '';
      lines.length = 0;
      fence = false;
    },
  };
}
