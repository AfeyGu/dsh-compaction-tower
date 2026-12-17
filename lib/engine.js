/**
 * 引擎补丁。
 *
 * DSH 的压缩后端 `dsh-compaction-basic` 挂在每个 preset 的隔离组里，
 * profile 的 patch 层按 id 打不到那些嵌套行（buildMap 只递归 group + 数组 config）。
 * 但它把扩展点挂在 `this` 上动态派发：
 *
 *   - `compactIfNeeded(agent, trigger, signal)` —— 什么时候压、压哪一段；
 *   - `summarize(input, agent, signal)`         —— 摘要从哪来。
 *   - `compactNow(agent, signal, commandId)`    —— `/compact` 命令，绕过前者。
 *   - `compactPressure(agent, header, signal, requireBelowThreshold)` —— 模型切换强压。
 *
 * 都在调用点重新读 `this.xxx`（见 regionDependencies 的
 * `summarize: (input, owner, abort) => this.summarize(...)`），
 * 所以换原型方法等于换掉全部隔离实例的行为，且不需要动 preset。
 *
 * 补丁装在**共享原型**上，所以必须随 Tower 插件的生命周期卸载：
 * 安装时逐项保存自有属性描述符与原始函数；卸载时只恢复仍是本次包装的属性，
 * 第三方后来替换掉的属性原样保留。旧包装失活后若被第三方闭包捕获，继续调用
 * 必须原样转发给当初被替换的宿主方法，不能偷偷留在 Tower 分支。
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import BasicCompactionEngine from '@deepseek-ai/dsh-compaction-basic';

/** 补丁标记：兼容旧诊断；0.1.59 也会留下它，但不会留下新版安装状态。 */
const PATCHED = Symbol.for('dsh-compaction-tower.patched');

/** 当前补丁指向的 Tower 实例（诊断与兼容旧绑定观察）。 */
const TOWER = Symbol.for('dsh-compaction-tower.tower');

/**
 * 新版自己的安装状态（保存在共享原型上，模块重载后仍可识别/复用）。
 * 旧版只有 PATCHED/TOWER，没有这份状态，且没有保存 compactIfNeeded/compactNow
 * 的原方法 —— 无法安全恢复，只能明确拒绝并在宿主完整重启后再启用。
 */
const PATCH_STATE = Symbol.for('dsh-compaction-tower.patch-state');
const STATE_VERSION = 1;

/** 在途 Tower 调用的异步上下文：停用只影响新调用，不打断已开始的提交。 */
const IN_FLIGHT_STORE = Symbol.for('dsh-compaction-tower.in-flight-store');
const als = (globalThis[IN_FLIGHT_STORE] ??= new AsyncLocalStorage());

const REQUIRED = ['compactIfNeeded', 'summarize'];
const OPTIONAL = ['compactNow', 'compactPressure'];
const ALL_METHODS = [...REQUIRED, ...OPTIONAL];
const WRAPPER_NAMES = {
  compactIfNeeded: 'patchedCompactIfNeeded',
  summarize: 'patchedSummarize',
  compactNow: 'patchedCompactNow',
  compactPressure: 'patchedCompactPressure',
};

function unavailable() {
  return { status: 'unavailable', dispose: () => false };
}

/** 原样转发给宿主方法：保留 this、全部实参、返回值与异常。 */
function callOriginal(original, self, args) {
  return Reflect.apply(original, self, args);
}

/** Tower 活跃但当前绑定为空时的既有语义（见旧版 apply 注释）。 */
function missingBound(method, original, self, args) {
  if (method === 'compactIfNeeded') return null;
  if (method === 'compactNow') return Promise.resolve(null);
  return callOriginal(original, self, args);
}

/** 把一次方法调用交给指定 Tower；保留各方法既有的参数与 original 约定。 */
function invokeTower(method, tower, original, self, args) {
  switch (method) {
    case 'compactIfNeeded': {
      const [agent, trigger, signal] = args;
      tower.rememberEngine?.(agent, self);
      return tower.compactIfNeeded(self, agent, trigger, signal);
    }
    case 'summarize': {
      const [input, agent, signal] = args;
      tower.rememberEngine?.(agent, self);
      return tower.serveSummary(self, original, input, agent, signal);
    }
    case 'compactNow': {
      const [agent, signal, commandId] = args;
      tower.rememberEngine?.(agent, self);
      return tower.manualCompact(self, agent, signal, commandId);
    }
    case 'compactPressure': {
      const [agent, header, signal, requireBelowThreshold] = args;
      tower.rememberEngine?.(agent, self);
      return tower.compactPressure(self, agent, header, signal, requireBelowThreshold);
    }
    default:
      return callOriginal(original, self, args);
  }
}

function finalizeRestore(state) {
  const { proto } = state;
  for (const entry of Object.values(state.entries)) {
    const current = Object.getOwnPropertyDescriptor(proto, entry.name);
    // 只有属性仍是本次包装才动它；第三方后来替换的保留。
    if (current === undefined || !('value' in current) || current.value !== entry.wrapper) continue;
    if (entry.hadOwn) Object.defineProperty(proto, entry.name, entry.descriptor);
    else Reflect.deleteProperty(proto, entry.name);
  }
  if (proto[PATCH_STATE] === state) delete proto[PATCH_STATE];
  if (proto[PATCHED] === true) delete proto[PATCHED];
  if (proto[TOWER] === state.tower) delete proto[TOWER];
  state.active = false;
  state.draining = false;
  state.finished = true;
  state.owner = null;
  state.tower = null;
  const resolve = state.drainResolve;
  state.drainResolve = undefined;
  resolve?.(true);
}

function settleOperation(state) {
  state.inflight -= 1;
  if (state.inflight === 0 && state.draining) finalizeRestore(state);
}

function startOperation(method, state, tower, original, self, args) {
  const record = { state, tower };
  state.inflight += 1;
  let result;
  try {
    result = als.run(record, () => invokeTower(method, tower, original, self, args));
  } catch (error) {
    settleOperation(state);
    throw error;
  }
  const thenable = result !== null
    && (typeof result === 'object' || typeof result === 'function')
    && typeof result.then === 'function';
  if (thenable) {
    // 跟踪异步完成但不改变返回值；停用期间老提交里的嵌套调用靠 ALS 继续走同一 Tower。
    Promise.resolve(result).then(() => settleOperation(state), () => settleOperation(state));
  } else {
    settleOperation(state);
  }
  return result;
}

function makeWrapper(method, state, entry) {
  const wrapper = function (...args) {
    const inFlight = als.getStore();
    if (inFlight !== undefined) {
      // 已开始的 Tower 提交：其后续动态派发仍归当时那次提交，避免停用后混用两边摘要。
      const recordEntry = inFlight.state?.entries?.[method] ?? entry;
      return invokeTower(method, inFlight.tower, recordEntry.original, this, args);
    }
    if (state.active !== true) return callOriginal(entry.original, this, args);
    const tower = state.tower;
    if (tower === undefined || tower === null) return missingBound(method, entry.original, this, args);
    return startOperation(method, state, tower, entry.original, this, args);
  };
  Object.defineProperty(wrapper, 'name', { value: WRAPPER_NAMES[method], configurable: true });
  return wrapper;
}

function createDisposer(proto, state, owner) {
  let draining;
  let finished = false;
  return function dispose() {
    if (finished) return false;
    if (draining !== undefined) return draining;
    if (state.owner !== owner || state.active !== true || proto[PATCH_STATE] !== state) return false;
    state.active = false;
    state.draining = true;
    if (state.inflight === 0) {
      finalizeRestore(state);
      finished = true;
      return true;
    }
    // 有已进入 Tower 分支的异步调用：禁用立即生效（新调用走原方法），
    // 但把包装留到该调用按同一 Tower 完成后再按身份还原，避免同一提交混用摘要。
    draining = new Promise((resolve) => {
      state.drainResolve = (value) => {
        finished = true;
        resolve(value);
      };
    });
    return draining;
  };
}

/**
 * 安装补丁。
 * @param {object|null|undefined} tower Tower 实例（提供 compactIfNeeded / serveSummary / manualCompact / compactPressure）
 * @returns {{status: 'patched'|'already'|'unavailable'|'legacy'|'draining', dispose: () => boolean|Promise<boolean>}}
 */
export function installEnginePatches(tower) {
  const proto = BasicCompactionEngine?.prototype;
  if (proto === undefined) return unavailable();

  const existing = proto[PATCH_STATE];
  const marked = proto[PATCHED] === true;
  if (existing !== undefined || marked) {
    if (existing !== undefined && existing !== null && typeof existing === 'object' && existing.draining === true) {
      return { status: 'draining', dispose: () => false };
    }
    const reusable = marked
      && existing !== null && typeof existing === 'object'
      && existing.version === STATE_VERSION
      && existing.proto === proto
      && existing.active === true
      && existing.draining === false
      && existing.entries !== null && typeof existing.entries === 'object';
    if (!reusable) {
      // 0.1.59 只留下 PATCHED/TOWER，旧包装的闭包拿不到 compactIfNeeded/compactNow 的原方法。
      // 这里不覆盖、不叠加包装、不修改任何符号；调用方必须提示完整退出宿主重启。
      return { status: 'legacy', dispose: () => false };
    }
    const owner = Object.freeze({});
    existing.owner = owner;
    existing.tower = tower;
    proto[TOWER] = tower;
    return { status: 'already', dispose: createDisposer(proto, existing, owner) };
  }

  const entries = {};
  for (const method of ALL_METHODS) {
    const original = proto[method];
    if (typeof original !== 'function') {
      if (REQUIRED.includes(method)) return unavailable();
      continue;
    }
    const descriptor = Object.getOwnPropertyDescriptor(proto, method);
    entries[method] = { name: method, original, descriptor, hadOwn: descriptor !== undefined };
  }

  const state = {
    version: STATE_VERSION,
    proto,
    active: true,
    draining: false,
    owner: null,
    tower: null,
    inflight: 0,
    drainResolve: undefined,
    entries,
  };
  for (const entry of Object.values(entries)) entry.wrapper = makeWrapper(entry.name, state, entry);

  const installed = [];
  try {
    for (const entry of Object.values(entries)) {
      let descriptor;
      if (entry.hadOwn && 'value' in entry.descriptor) {
        descriptor = { ...entry.descriptor, value: entry.wrapper };
      } else {
        descriptor = {
          value: entry.wrapper,
          writable: true,
          enumerable: entry.hadOwn ? entry.descriptor.enumerable : true,
          configurable: true,
        };
      }
      Object.defineProperty(proto, entry.name, descriptor);
      installed.push(entry);
    }
    Object.defineProperty(proto, PATCHED, { value: true, configurable: true });
    proto[PATCH_STATE] = state;
    const owner = Object.freeze({});
    state.owner = owner;
    state.tower = tower;
    proto[TOWER] = tower;
    return { status: 'patched', dispose: createDisposer(proto, state, owner) };
  } catch {
    for (const entry of installed.reverse()) {
      const current = Object.getOwnPropertyDescriptor(proto, entry.name);
      if (current === undefined || !('value' in current) || current.value !== entry.wrapper) continue;
      if (entry.hadOwn) Object.defineProperty(proto, entry.name, entry.descriptor);
      else Reflect.deleteProperty(proto, entry.name);
    }
    if (proto[PATCH_STATE] === state) delete proto[PATCH_STATE];
    if (proto[PATCHED] === true) delete proto[PATCHED];
    if (proto[TOWER] === tower) delete proto[TOWER];
    return unavailable();
  }
}

/** 补丁是否已经装上（供诊断）。 */
export function enginePatched() {
  return BasicCompactionEngine?.prototype?.[PATCHED] === true;
}
