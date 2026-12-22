/**
 * `llm/stream` 监听器：包一层上游流，思考段一出现复读就补完流并提前结束。
 *
 * 只检测 `reasoning-delta`（思考段）；正文 `text-delta` 与工具调用原样透传。
 * 复读退化先出现在思考段，那时正文往往还没开始产出，等正文也碎掉再掐就白烧了一半。
 *
 * 命中之后还要过一道冷却闸：同一会话在一段时间内最多拦几次，超了就放行。理由是
 * 真实日志里出现过一段任务被连续打断十几次的情况——每次截断都会让模型重新组织
 * 同类步骤，于是同一形态稳定复现，一次误判被自动续跑放大成十次。
 */

import { createAnalyzer } from './detect.js';

/** `llm/stream` 的监听器签名。 */
/**
 * @typedef {(
 *   options: import('@deepseek-ai/dsh-llm').GenerateOptions,
 *   next: () => AsyncIterable<import('@deepseek-ai/dsh-llm').StreamChunk>,
 * ) => AsyncIterable<import('@deepseek-ai/dsh-llm').StreamChunk>} StreamListener
 */

/**
 * 取一次拦截配额。
 *
 * 冷却窗口内配额用完时返回 `allowed: false`：这一次命中不截断、不计数，只记日志。
 * 宁可放过一次退化，也不要在一段正常任务里连续打断十几次。窗口长度与上限都由配置
 * 决定，关掉冷却则永远放行（每条命中都拦）。
 *
 * @param {{ pending: Map<string, { count: number, line: string }>, recent: Map<string, number[]> }} state - 拦截状态。
 * @param {string | undefined} sessionId - 会话 id。
 * @param {number} now - 当前时间戳。
 * @param {{ cooldownEnabled: boolean, cooldownMinutes: number, cooldownMax: number }} config - 当前配置。
 * @returns {{ allowed: boolean, used: number }} 是否允许，以及窗口内已用次数。
 */
function takeSlot(state, sessionId, now, config) {
  if (sessionId === undefined || config.cooldownEnabled === false) {
    return { allowed: true, used: 0 };
  }
  if (!(state.recent instanceof Map)) {
    state.recent = new Map();
  }
  // 配置缺字段时退回默认值：10 分钟、2 次。测试与旧配置都可能没带这两项。
  const minutes = Number(config.cooldownMinutes);
  const windowMs = (Number.isFinite(minutes) && minutes > 0 ? minutes : 10) * 60 * 1000;
  const limitRaw = Number(config.cooldownMax);
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : 2;
  const list = (state.recent.get(sessionId) ?? []).filter((at) => now - at < windowMs);
  if (list.length >= limit) {
    state.recent.set(sessionId, list);
    return { allowed: false, used: list.length };
  }
  list.push(now);
  state.recent.set(sessionId, list);
  return { allowed: true, used: list.length };
}

/**
 * 从 `llm/stream` options 安全提取模型、Preset 与轮次维度。
 * @param {any} options - 生成选项。
 * @returns {{ model: string, preset: string, turn?: number }} 统计维度标签。
 */
function extractMeta(options) {
  // GenerateOptions 上有 provider 与 model（dsh-llm 的接口声明），拼成
  // "provider/model" 便于在统计里横向对比不同渠道的同一个模型。
  const modelRaw = options?.model || options?.modelId || options?.providerModel || '';
  const providerRaw = options?.provider || '';
  const model = [providerRaw, modelRaw].filter(Boolean).join('/') || 'unknown';
  const preset = options?.preset || options?.agentPreset || options?.metadata?.preset || 'default';
  const rawTurn = options?.turn ?? options?.turnIndex;
  const turnNum = rawTurn !== undefined && rawTurn !== null ? Number(rawTurn) : NaN;
  const meta = { model: String(model), preset: String(preset) };
  if (Number.isFinite(turnNum)) {
    meta.turn = turnNum;
  }
  return meta;
}

/**
 * 递增并返回当前会话的 LLM 调用步数。
 * @param {{ steps?: Map<string, number> }} state - 拦截状态。
 * @param {string | undefined} sessionId - 会话 id。
 * @returns {number | undefined} 当前步数（从 1 开始）；无会话 id 时 undefined。
 */
function nextStep(state, sessionId) {
  if (sessionId === undefined) {
    return undefined;
  }
  if (!(state.steps instanceof Map)) {
    state.steps = new Map();
  }
  const step = (state.steps.get(sessionId) ?? 0) + 1;
  state.steps.set(sessionId, step);
  return step;
}

/**
 * 逐 chunk 检查思考段，命中复读时补完这段流。
 * @param {AsyncIterable<any>} downstream - 上游模型的流。
 * @param {string | undefined} sessionId - 当前会话 id；有值才登记待续跑标记。
 * @param {{ pending: Map<string, { count: number, line: string }>, recent: Map<string, number[]> }} state - 跨监听保留的拦截状态。
 * @param {{ read: () => object, countHit: () => number, recordHit?: (event: object) => void }} runtime - 配置、计数与统计。
 * @param {{ model: string, preset: string }} meta - 当前请求的模型与 Preset 维度。
 * @returns {AsyncGenerator<any>} 包装后的流。
 */
async function* guardStream(downstream, sessionId, state, runtime, meta = { model: 'unknown', preset: 'default' }) {
  const analyzer = createAnalyzer();
  const iterator = downstream[Symbol.asyncIterator]();
  let accumulated = '';
  /** 本段流是否已因冷却放弃拦截；放弃后不再检测，避免每个 chunk 都打日志。 */
  let suppressed = false;
  try {
    for (;;) {
      const step = await iterator.next();
      if (step.done) {
        return;
      }
      const chunk = step.value;
      if (chunk.type === 'reasoning-delta') {
        accumulated += chunk.text;
        // 同一段流命中后立刻 return，天然只会拦一次；这里不按"该会话已有欠账"来
        // 跳过检测，否则上一次拦截若因故没走到 turn-stopping，欠账会一直挂着，
        // 让这个会话之后再也拦不住。
        if (!suppressed) {
          const config = runtime.read();
          const hit = analyzer.push(chunk.text, config);
          if (hit !== null) {
            // 碎片化窗口（整段都在「执行。写。好。」之间打转）是真退化的强信号：
            // 它不受冷却限制，否则一段几百行的雷霆复读会被冷却一路放行。
            const slot =
              hit.fragmented === true
                ? { allowed: true, used: 0, bypassed: true }
                : takeSlot(state, sessionId, Date.now(), config);
            if (!slot.allowed) {
              suppressed = true;
              const event = {
                line: hit.line,
                kind: hit.kind,
                count: hit.count,
                fragmented: hit.fragmented === true,
                blocked: false,
                model: meta.model,
                preset: meta.preset,
                at: Date.now(),
              };
              if (meta.step !== undefined) event.step = meta.step;
              if (meta.turn !== undefined) event.turn = meta.turn;
              runtime.recordHit?.(event);
              console.log(
                `[degeneration-guard] 冷却中，放行本次命中 | 会话=${sessionId ?? '无'} | 行=${JSON.stringify(hit.line)} | 次数=${hit.count} | 窗口内已拦=${slot.used}`,
              );
            } else {
              const count = runtime.countHit();
              const event = {
                line: hit.line,
                kind: hit.kind,
                count: hit.count,
                fragmented: hit.fragmented === true,
                blocked: true,
                model: meta.model,
                preset: meta.preset,
                at: Date.now(),
              };
              if (meta.step !== undefined) event.step = meta.step;
              if (meta.turn !== undefined) event.turn = meta.turn;
              runtime.recordHit?.(event);
              if (config.autoResume && sessionId !== undefined) {
                state.pending.set(sessionId, { count, line: hit.line });
              }
              console.log(
                `[degeneration-guard] 检出复读，已截断本次生成 | 会话=${sessionId ?? '无'} | 方式=${hit.kind} | 行=${JSON.stringify(hit.line)} | 次数=${hit.count} | 碎片化=${hit.fragmented === true ? '是' : '否'} | 累计=${count} | 自动续跑=${config.autoResume ? '是' : '否'}`,
              );
              // 触发点本身已经产生了，照常放行；要掐掉的是它之后的思考。
              yield chunk;
              yield { type: 'block-end', index: chunk.index, block: { type: 'reasoning', text: accumulated } };
              yield { type: 'finish', reason: { kind: 'stop' } };
              return;
            }
          }
        }
      }
      yield chunk;
    }
  } finally {
    // 提前 return 时必须显式向下游传播：不补这一步上游 HTTP 流会继续跑到结束，
    // 供应商照常计满 token，且连接悬挂。上游可能已经结束/关闭，其异常忽略。
    try {
      await iterator.return?.();
    } catch {
      /* 上游已经结束或关闭，无需处理 */
    }
  }
}

/**
 * 造一个 `llm/stream` 监听器。
 * @param {{ pending: Map<string, { count: number, line: string }>, recent: Map<string, number[]> }} state - 跨监听保留的拦截状态。
 * @param {{ read: () => object, countHit: () => number, recordHit?: (event: object) => void }} runtime - 配置、计数与统计。
 * @returns {StreamListener} 监听器；辅助调用直接透传，其余包一层复读检测。
 */
export function createStreamGuard(state, runtime) {
  return (options, next) => {
    // 辅助调用（上下文压缩、会话标题）不参与检测。
    if (options.purpose !== undefined) {
      return next();
    }
    const meta = extractMeta(options);
    const step = nextStep(state, options.sessionId);
    if (step !== undefined) {
      meta.step = step;
    }
    return guardStream(next(), options.sessionId, state, runtime, meta);
  };
}
