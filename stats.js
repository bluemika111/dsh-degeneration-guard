/**
 * 本地复读命中统计：纯数据结构与聚合操作，零外部依赖。
 *
 * 所有数据仅保存在本地配置中，不做任何网络上报。
 * 单行文本截断至 MAX_LINE_LENGTH，条目数上限 MAX_STAT_ITEMS，避免配置膨胀。
 */

/** 保留的命中条目上限。 */
export const MAX_STAT_ITEMS = 100;

/** 单条归一化文本长度上限。 */
export const MAX_LINE_LENGTH = 160;

/**
 * 判断一个值是否为非数组普通对象。
 * @param {unknown} value - 待检查值。
 * @returns {boolean} 是否为普通对象。
 */
function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * 生成空的统计结构。
 * @returns {{ version: 1, items: Record<string, any>, byModel: Record<string, any>, byPreset: Record<string, any> }} 空统计对象。
 */
function emptyStats() {
  return { version: 1, items: {}, byModel: {}, byPreset: {} };
}

/**
 * 安全解析统计 JSON 字符串；空值、非对象或解析失败时返回空结构，绝不抛异常。
 * @param {unknown} raw - 原始 JSON 字符串。
 * @returns {{ version: number, items: Record<string, any>, byModel: Record<string, any>, byPreset: Record<string, any> }} 统计对象。
 */
export function parseStats(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') {
    return emptyStats();
  }
  try {
    const parsed = JSON.parse(raw);
    if (!isPlainObject(parsed)) {
      return emptyStats();
    }
    return {
      version: Number(parsed.version) || 1,
      items: isPlainObject(parsed.items) ? parsed.items : {},
      byModel: isPlainObject(parsed.byModel) ? parsed.byModel : {},
      byPreset: isPlainObject(parsed.byPreset) ? parsed.byPreset : {},
    };
  } catch {
    return emptyStats();
  }
}

/**
 * 序列化统计对象。
 * @param {object} stats - 统计对象。
 * @returns {string} JSON 字符串。
 */
export function stringifyStats(stats) {
  return JSON.stringify(stats);
}

/**
 * 取出对象中计数最大的键。
 * @param {Record<string, number> | undefined} counts - 计数映射。
 * @returns {string | null} 最大键；无键时 null。
 */
function primaryKey(counts) {
  if (!isPlainObject(counts)) {
    return null;
  }
  let bestKey = null;
  let bestValue = -1;
  for (const [key, value] of Object.entries(counts)) {
    const n = Number(value) || 0;
    if (n > bestValue) {
      bestValue = n;
      bestKey = key;
    }
  }
  return bestKey;
}

/**
 * 计算桶（item / model / preset）的平均命中步数。
 * @param {object | null | undefined} bucket - 含 stepSum / stepCount 的统计对象。
 * @returns {number | null} 保留 1 位小数的平均步数；无有效步数时 null。
 */
export function averageStep(bucket) {
  if (!isPlainObject(bucket)) {
    return null;
  }
  const count = Number(bucket.stepCount) || 0;
  if (count <= 0) {
    return null;
  }
  return Math.round(((Number(bucket.stepSum) || 0) / count) * 10) / 10;
}

/**
 * 更新维度桶（model 或 preset）的累计计数与步数聚合。
 * @param {Record<string, any>} buckets - 维度字典。
 * @param {string} key - 维度键。
 * @param {boolean} blocked - 是否实际拦截。
 * @param {number | null} step - 有效步数（正数）；无则 null。
 */
function bumpBucket(buckets, key, blocked, step) {
  const bucket = isPlainObject(buckets[key])
    ? buckets[key]
    : { total: 0, blocked: 0, cooled: 0, falsePositive: 0 };
  bucket.total = (Number(bucket.total) || 0) + 1;
  if (blocked) {
    bucket.blocked = (Number(bucket.blocked) || 0) + 1;
  } else {
    bucket.cooled = (Number(bucket.cooled) || 0) + 1;
  }
  if (step !== null) {
    bucket.stepSum = (Number(bucket.stepSum) || 0) + step;
    bucket.stepCount = (Number(bucket.stepCount) || 0) + 1;
    bucket.lastStep = step;
  }
  buckets[key] = bucket;
}

/**
 * 记录一次复读命中（含实际拦截与冷却放行）。
 * @param {object} stats - 当前统计对象。
 * @param {{
 *   line?: string,
 *   blocked?: boolean,
 *   fragmented?: boolean,
 *   model?: string,
 *   preset?: string,
 *   step?: number,
 *   turn?: number,
 *   at?: number,
 * }} event - 命中事件。
 * @returns {object} 更新后的统计对象。
 */
export function recordHitStat(stats, event = {}) {
  const base = isPlainObject(stats) ? stats : emptyStats();
  if (!isPlainObject(base.items)) base.items = {};
  if (!isPlainObject(base.byModel)) base.byModel = {};
  if (!isPlainObject(base.byPreset)) base.byPreset = {};

  const normalized = String(event.line ?? '').trim().slice(0, MAX_LINE_LENGTH);
  if (normalized === '') {
    return base;
  }

  const m = String(event.model ?? 'unknown').trim() || 'unknown';
  const p = String(event.preset ?? 'default').trim() || 'default';
  const blocked = event.blocked === true;
  const fragmented = event.fragmented === true;
  const at = Number(event.at) || Date.now();
  const step = Number.isFinite(event.step) && event.step > 0 ? Number(event.step) : null;

  const existing = isPlainObject(base.items[normalized])
    ? base.items[normalized]
    : {
        line: normalized,
        total: 0,
        blocked: 0,
        cooled: 0,
        fragmented: 0,
        falsePositive: 0,
        lastAt: at,
        models: {},
        presets: {},
      };

  existing.line = normalized;
  existing.total = (Number(existing.total) || 0) + 1;
  if (blocked) {
    existing.blocked = (Number(existing.blocked) || 0) + 1;
  } else {
    existing.cooled = (Number(existing.cooled) || 0) + 1;
  }
  if (fragmented) {
    existing.fragmented = (Number(existing.fragmented) || 0) + 1;
  }
  if (step !== null) {
    existing.stepSum = (Number(existing.stepSum) || 0) + step;
    existing.stepCount = (Number(existing.stepCount) || 0) + 1;
    existing.lastStep = step;
  }
  existing.lastAt = at;
  if (!isPlainObject(existing.models)) existing.models = {};
  if (!isPlainObject(existing.presets)) existing.presets = {};
  existing.models[m] = (Number(existing.models[m]) || 0) + 1;
  existing.presets[p] = (Number(existing.presets[p]) || 0) + 1;
  base.items[normalized] = existing;

  bumpBucket(base.byModel, m, blocked, step);
  bumpBucket(base.byPreset, p, blocked, step);

  const keys = Object.keys(base.items);
  if (keys.length > MAX_STAT_ITEMS) {
    const keep = keys
      .map((key) => base.items[key])
      .sort((a, b) => (Number(b.total) || 0) - (Number(a.total) || 0) || (Number(b.lastAt) || 0) - (Number(a.lastAt) || 0))
      .slice(0, MAX_STAT_ITEMS);
    const trimmed = {};
    for (const item of keep) {
      trimmed[item.line] = item;
    }
    base.items = trimmed;
  }

  return base;
}

/**
 * 将某条命中标记为误判，并同步递增对应模型/Preset 的误判计数。
 * @param {object} stats - 当前统计对象。
 * @param {string} line - 命中行文本。
 * @returns {object} 更新后的统计对象。
 */
export function markFalsePositive(stats, line) {
  const base = isPlainObject(stats) ? stats : emptyStats();
  if (!isPlainObject(base.items)) base.items = {};
  if (!isPlainObject(base.byModel)) base.byModel = {};
  if (!isPlainObject(base.byPreset)) base.byPreset = {};

  const normalized = String(line ?? '').trim().slice(0, MAX_LINE_LENGTH);
  const item = base.items[normalized];
  if (!isPlainObject(item)) {
    return base;
  }

  item.falsePositive = (Number(item.falsePositive) || 0) + 1;

  const modelKey = primaryKey(item.models);
  if (modelKey !== null && isPlainObject(base.byModel[modelKey])) {
    base.byModel[modelKey].falsePositive = (Number(base.byModel[modelKey].falsePositive) || 0) + 1;
  }
  const presetKey = primaryKey(item.presets);
  if (presetKey !== null && isPlainObject(base.byPreset[presetKey])) {
    base.byPreset[presetKey].falsePositive = (Number(base.byPreset[presetKey].falsePositive) || 0) + 1;
  }

  return base;
}

/**
 * 返回按 total 降序、lastAt 降序排列的高频命中列表。
 * @param {object} stats - 当前统计对象。
 * @param {number} [limit=15] - 最多返回条数。
 * @returns {Array<object>} 命中项数组。
 */
export function topHitItems(stats, limit = 15) {
  if (!isPlainObject(stats) || !isPlainObject(stats.items)) {
    return [];
  }
  return Object.values(stats.items)
    .filter((item) => isPlainObject(item))
    .sort((a, b) => (Number(b.total) || 0) - (Number(a.total) || 0) || (Number(b.lastAt) || 0) - (Number(a.lastAt) || 0))
    .slice(0, limit);
}
