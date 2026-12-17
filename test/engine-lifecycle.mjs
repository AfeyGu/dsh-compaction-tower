/**
 * 引擎补丁生命周期回归：四方法安装/还原、非自身覆盖保留与旧包装失活转发、
 * 幂等/再启用/旧 disposer、可选方法、模块重载、旧 0.1.59 标记 fail-safe、
 * 以及异步停用时的在途排空。
 *
 * 跑法：node test/engine-lifecycle.mjs
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { apply } from '../lib/index.js';
import { enginePatched, installEnginePatches } from '../lib/engine.js';
import BasicCompactionEngine from '@deepseek-ai/dsh-compaction-basic';

const home = mkdtempSync(join(tmpdir(), 'tower-engine-lifecycle-'));
process.env.DSH_HOME = home;

const proto = BasicCompactionEngine.prototype;
const PATCHED = Symbol.for('dsh-compaction-tower.patched');
const TOWER = Symbol.for('dsh-compaction-tower.tower');
const PATCH_STATE = Symbol.for('dsh-compaction-tower.patch-state');
const METHODS = ['compactIfNeeded', 'summarize', 'compactNow', 'compactPressure'];
const pristine = Object.fromEntries(METHODS.map((name) => [name, Object.getOwnPropertyDescriptor(proto, name)]));

const failures = [];
let passed = 0;
function check(label, condition, detail) {
  if (condition) { passed += 1; return; }
  failures.push(detail === undefined ? label : `${label} (${detail})`);
}
function restorePristine() {
  for (const name of METHODS) {
    const descriptor = pristine[name];
    if (descriptor === undefined) delete proto[name];
    else Object.defineProperty(proto, name, descriptor);
  }
  for (const symbol of [PATCHED, TOWER, PATCH_STATE]) Reflect.deleteProperty(proto, symbol);
}
function setFixture(methods) {
  restorePristine();
  for (const name of METHODS) delete proto[name];
  for (const [name, value] of Object.entries(methods)) {
    Object.defineProperty(proto, name, { value, writable: true, configurable: true, enumerable: false });
  }
}
function descriptors() {
  return Object.fromEntries(METHODS.map((name) => [name, Object.getOwnPropertyDescriptor(proto, name)]));
}
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
const sameDescriptor = (actual, expected) => isDeepStrictEqual(actual, expected);
const noPatchSymbols = () => proto[PATCHED] === undefined && proto[TOWER] === undefined && proto[PATCH_STATE] === undefined;

try {
  // ── 1. 四个方法都接管，活跃时保持既有参数/返回值/rememberEngine 语义 ─────
  {
    setFixture({
      compactIfNeeded() { return 'fixture-if'; },
      summarize() { return { summary: [{ type: 'text', text: 'fixture-summary' }] }; },
      compactNow() { return 'fixture-now'; },
      compactPressure() { return 'fixture-press'; },
    });
    const fixture = Object.fromEntries(METHODS.map((name) => [name, proto[name]]));
    const fixtureDescriptors = descriptors();
    const seen = [];
    const remembers = [];
    const tower = {
      rememberEngine(agent, engine) { remembers.push([agent, engine]); },
      compactIfNeeded(...args) { seen.push(['if', ...args]); return 'tower-if'; },
      serveSummary(...args) { seen.push(['sum', ...args]); return 'tower-sum'; },
      manualCompact(...args) { seen.push(['now', ...args]); return 'tower-now'; },
      compactPressure(...args) { seen.push(['press', ...args]); return 'tower-press'; },
    };
    const patch = installEnginePatches(tower);
    check('四方法安装返回 patched', patch.status === 'patched', patch.status);
    check('四方法都装为自有包装且名字正确',
      METHODS.every((name) => proto[name]?.name === {
        compactIfNeeded: 'patchedCompactIfNeeded', summarize: 'patchedSummarize',
        compactNow: 'patchedCompactNow', compactPressure: 'patchedCompactPressure',
      }[name]) && METHODS.every((name) => Object.hasOwn(proto, name) && proto[name] !== fixture[name]));
    const engine = Object.create(proto);
    const agent = { id: 'agent' };
    const signal = { signal: 1 };
    const input = { messages: [] };
    const header = { config: {} };
    check('compactIfNeeded 交给 Tower', proto.compactIfNeeded.call(engine, agent, 'pressure', signal) === 'tower-if');
    check('compactIfNeeded 参数与引擎实例正确',
      seen.at(-1)?.length === 5 && seen.at(-1)[1] === engine && seen.at(-1)[2] === agent && seen.at(-1)[3] === 'pressure' && seen.at(-1)[4] === signal);
    check('summarize 交给 Tower 并传原始方法',
      proto.summarize.call(engine, input, agent, signal) === 'tower-sum'
      && seen.at(-1)[0] === 'sum' && seen.at(-1)[1] === engine && seen.at(-1)[2] === fixture.summarize
      && seen.at(-1)[3] === input && seen.at(-1)[4] === agent && seen.at(-1)[5] === signal);
    check('compactNow 交给 Tower 且保留 commandId',
      proto.compactNow.call(engine, agent, signal, 'cmd-7') === 'tower-now'
      && seen.at(-1)[0] === 'now' && seen.at(-1)[1] === engine && seen.at(-1)[2] === agent && seen.at(-1)[3] === signal && seen.at(-1)[4] === 'cmd-7');
    check('compactPressure 交给 Tower',
      proto.compactPressure.call(engine, agent, header, signal, true) === 'tower-press'
      && seen.at(-1)[0] === 'press' && seen.at(-1)[1] === engine && seen.at(-1)[2] === agent && seen.at(-1)[3] === header && seen.at(-1)[4] === signal && seen.at(-1)[5] === true);
    check('四方法都调用 rememberEngine', remembers.length === 4 && remembers.every(([a, e]) => a === agent && e === engine));
    check('卸载返回成功且恢复原描述符', patch.dispose() === true
      && METHODS.every((name) => sameDescriptor(Object.getOwnPropertyDescriptor(proto, name), fixtureDescriptors[name]))
      && METHODS.every((name) => proto[name] === fixture[name]));
    check('卸载后标记清除', enginePatched() === false && noPatchSymbols());

    // 活跃但绑定为空时保留旧语义：自动与 /compact 返回空，摘要/切换强压回落原方法。
    const seenNull = [];
    const nullTowerFixture = {
      compactIfNeeded() { seenNull.push('orig-if'); return 'orig-if'; },
      summarize() { seenNull.push('orig-sum'); return 'orig-sum'; },
      compactNow() { seenNull.push('orig-now'); return 'orig-now'; },
      compactPressure() { seenNull.push('orig-press'); return 'orig-press'; },
    };
    setFixture(nullTowerFixture);
    const nullFixture = descriptors();
    const nullPatch = installEnginePatches(null);
    check('空绑定也能安装为 patched', nullPatch.status === 'patched');
    check('空绑定 compactIfNeeded 返回 null', proto.compactIfNeeded.call(engine, agent, 'pressure', signal) === null && seenNull.length === 0);
    check('空绑定 compactNow 返回 resolved null', (await proto.compactNow.call(engine, agent, signal, 'cmd')) === null && seenNull.length === 0);
    check('空绑定 summarize 回落原方法', proto.summarize.call(engine, input, agent, signal) === 'orig-sum' && seenNull.join(',') === 'orig-sum');
    check('空绑定 compactPressure 回落原方法', proto.compactPressure.call(engine, agent, header, signal, true) === 'orig-press' && seenNull.join(',') === 'orig-sum,orig-press');
    check('空绑定卸载恢复', nullPatch.dispose() === true && METHODS.every((name) => sameDescriptor(Object.getOwnPropertyDescriptor(proto, name), nullFixture[name])));
  }

  // ── 2. 幂等、再启用、旧 disposer（不同实例/同一实例）、模块重载 ─────────
  {
    const calls = [];
    const baseFixture = {
      compactIfNeeded() { calls.push('orig-if'); return 'orig-if'; },
      summarize() { calls.push('orig-sum'); return 'orig-sum'; },
      compactNow() { calls.push('orig-now'); return 'orig-now'; },
      compactPressure() { calls.push('orig-press'); return 'orig-press'; },
    };
    setFixture(baseFixture);
    const baseDescriptors = descriptors();
    const makeTower = (tag) => ({
      rememberEngine() {},
      compactIfNeeded() { calls.push(`${tag}-if`); return `${tag}-if`; },
      serveSummary() { calls.push(`${tag}-sum`); return `${tag}-sum`; },
      manualCompact() { calls.push(`${tag}-now`); return `${tag}-now`; },
      compactPressure() { calls.push(`${tag}-press`); return `${tag}-press`; },
    });
    const towerA = makeTower('A');
    const towerB = makeTower('B');
    const towerC = makeTower('C');

    const p1 = installEnginePatches(towerA);
    const wrappers1 = Object.fromEntries(METHODS.map((name) => [name, proto[name]]));
    check('首次安装 patched', p1.status === 'patched' && enginePatched() === true);
    check('首次卸载成功', p1.dispose() === true);
    check('卸载后原型四描述符完全还原', METHODS.every((name) => sameDescriptor(Object.getOwnPropertyDescriptor(proto, name), baseDescriptors[name])));
    check('卸载后符号清除并走原方法', enginePatched() === false && noPatchSymbols()
      && proto.compactIfNeeded.call({}, {}, 'pressure') === 'orig-if' && calls.at(-1) === 'orig-if');
    check('重复卸载幂等', p1.dispose() === false && METHODS.every((name) => proto[name] === baseFixture[name]));

    const p2 = installEnginePatches(towerB);
    check('再启用重新包装', p2.status === 'patched' && METHODS.every((name) => proto[name] !== wrappers1[name]));
    calls.length = 0;
    check('再启用路由到新实例', proto.compactIfNeeded.call({}, {}, 'pressure') === 'B-if' && calls.join(',') === 'B-if');
    check('再启用后卸载成功', p2.dispose() === true && METHODS.every((name) => proto[name] === baseFixture[name]));

    // 旧 disposer 不得拆当前绑定；即使复用同一个 Tower 实例，owner 身份仍是本次安装。
    calls.length = 0;
    const pA = installEnginePatches(towerA);
    const activeWrapper = proto.compactIfNeeded;
    const pB = installEnginePatches(towerA);
    check('同实例重复安装为 already 且包装不嵌套', pB.status === 'already' && proto.compactIfNeeded === activeWrapper);
    check('旧 bind disposer 无效', pA.dispose() === false && enginePatched() === true && proto.compactIfNeeded === activeWrapper);
    check('旧 disposer 调用后仍绑定当前 owner', proto.compactIfNeeded.call({}, {}, 'pressure') === 'A-if' && calls.join(',') === 'A-if');
    check('当前 owner disposer 才卸载', pB.dispose() === true && METHODS.every((name) => proto[name] === baseFixture[name]) && noPatchSymbols());
    calls.length = 0;
    check('卸载后原方法恢复', proto.compactIfNeeded.call({}, {}, 'pressure') === 'orig-if' && calls.join(',') === 'orig-if');

    // 模块重载：新模块实例识别并复用旧模块的安装状态/包装，旧 disposer 不得拆新绑定。
    const reloaded = await import('../lib/engine.js?lifecycle=reload');
    const pOld = installEnginePatches(towerA);
    const oldWrapper = proto.compactIfNeeded;
    calls.length = 0;
    const pNew = reloaded.installEnginePatches(towerB);
    check('模块重载复用安装状态', pNew.status === 'already' && proto.compactIfNeeded === oldWrapper && reloaded.enginePatched() === true);
    check('旧模块 disposer 不拆新模块绑定', pOld.dispose() === false && proto.compactIfNeeded === oldWrapper);
    check('新绑定已指向新实例', proto.compactIfNeeded.call({}, {}, 'pressure') === 'B-if' && calls.join(',') === 'B-if');
    check('新模块 disposer 恢复原方法', pNew.dispose() === true && METHODS.every((name) => proto[name] === baseFixture[name]) && noPatchSymbols());
    const pReloadFresh = reloaded.installEnginePatches(towerC);
    calls.length = 0;
    check('重载后重新启用可重新打补丁', pReloadFresh.status === 'patched' && proto.compactIfNeeded !== oldWrapper
      && proto.compactIfNeeded.call({}, {}, 'pressure') === 'C-if');
    check('重载后卸载恢复', pReloadFresh.dispose() === true && METHODS.every((name) => proto[name] === baseFixture[name]) && noPatchSymbols());
  }

  // ── 3. 第三方后来覆盖：保留其属性；被捕获的旧包装失活后原样转发宿主方法 ──
  {
    const towerCalls = [];
    const thrown = new Error('host-summarize-throws');
    const sentinelPromise = Promise.resolve('sentinel-now');
    const original = {
      compactIfNeeded(...args) { return { kind: 'orig-if', self: this, args }; },
      summarize(...args) { throw thrown; },
      compactNow(...args) { return sentinelPromise; },
      compactPressure(...args) { return { kind: 'orig-press', self: this, args }; },
    };
    setFixture(original);
    const fixtureDescriptors = descriptors();
    const patch = installEnginePatches({
      rememberEngine() { towerCalls.push('remember'); },
      compactIfNeeded() { towerCalls.push('tower-if'); return 'tower-if'; },
      serveSummary() { towerCalls.push('tower-sum'); return 'tower-sum'; },
      manualCompact() { towerCalls.push('tower-now'); return 'tower-now'; },
      compactPressure() { towerCalls.push('tower-press'); return 'tower-press'; },
    });
    const capturedIf = proto.compactIfNeeded;
    const capturedSum = proto.summarize;
    const capturedNow = proto.compactNow;
    const capturedPress = proto.compactPressure;
    const thirdParty = {
      compactIfNeeded(...args) { return capturedIf.apply(this, args); },
      summarize(...args) { return capturedSum.apply(this, args); },
      compactNow(...args) { return capturedNow.apply(this, args); },
      compactPressure(...args) { return capturedPress.apply(this, args); },
    };
    // 前三个被第三方替换；compactPressure 保持本次包装，应被还原。
    proto.compactIfNeeded = thirdParty.compactIfNeeded;
    proto.summarize = thirdParty.summarize;
    proto.compactNow = thirdParty.compactNow;
    towerCalls.length = 0;
    const disposed = patch.dispose();
    check('非自身覆盖仍能卸载成功', disposed === true);
    check('第三方替换的三个属性原样保留',
      proto.compactIfNeeded === thirdParty.compactIfNeeded
      && proto.summarize === thirdParty.summarize
      && proto.compactNow === thirdParty.compactNow);
    check('未替换的属性恢复原描述符',
      proto.compactPressure === original.compactPressure
      && sameDescriptor(Object.getOwnPropertyDescriptor(proto, 'compactPressure'), fixtureDescriptors.compactPressure));
    check('非自身覆盖卸载后标记清除', enginePatched() === false && noPatchSymbols()
      && proto[PATCH_STATE] === undefined && proto[TOWER] === undefined);

    const thisArg = { who: 'third-party-this' };
    const argsIf = [{ id: 'a' }, 'pressure', { s: 1 }, 'extra-argument'];
    const rIf = proto.compactIfNeeded.apply(thisArg, argsIf);
    check('失活旧包装转发：this/全部参数/返回值原样',
      rIf.kind === 'orig-if' && rIf.self === thisArg && rIf.args.length === argsIf.length
      && argsIf.every((value, index) => rIf.args[index] === value)
      && towerCalls.length === 0, JSON.stringify(rIf));
    let caught;
    try { proto.summarize.call(thisArg, { messages: [] }, { id: 'a' }, { signal: 1 }); } catch (error) { caught = error; }
    check('失活旧包装转发：异常原样抛出', caught === thrown && towerCalls.length === 0);
    const rNow = proto.compactNow.call(thisArg, { id: 'a' }, { signal: 1 }, 'cmd');
    check('失活旧包装转发：返回 Promise 原身份', rNow === sentinelPromise && towerCalls.length === 0
      && await rNow === 'sentinel-now');
    const rPress = proto.compactPressure.call(thisArg, { id: 'a' }, { h: 1 }, { signal: 1 }, false);
    check('未替换属性恢复后也不触碰旧 Tower', rPress.kind === 'orig-press' && rPress.self === thisArg && towerCalls.length === 0);
  }

  // ── 4. 可选方法：宿主没有就不装；后来出现再装并还原 ────────────────────
  {
    const makeOrig = (tag) => function original() { return tag; };
    const origIf = makeOrig('orig-if');
    const origSum = makeOrig('orig-sum');
    setFixture({ compactIfNeeded: origIf, summarize: origSum });
    const twoDescriptors = descriptors();
    check('夹具确实缺少两个可选方法', proto.compactNow === undefined && proto.compactPressure === undefined);
    const patch2 = installEnginePatches({ rememberEngine() {}, compactIfNeeded() { return 't'; }, serveSummary() { return 't'; } });
    check('只装宿主提供的两个方法', patch2.status === 'patched'
      && proto.compactIfNeeded !== origIf && proto.summarize !== origSum
      && !Object.hasOwn(proto, 'compactNow') && !Object.hasOwn(proto, 'compactPressure'));
    check('缺可选方法时卸载仍干净', patch2.dispose() === true
      && sameDescriptor(Object.getOwnPropertyDescriptor(proto, 'compactIfNeeded'), twoDescriptors.compactIfNeeded)
      && sameDescriptor(Object.getOwnPropertyDescriptor(proto, 'summarize'), twoDescriptors.summarize)
      && proto.compactNow === undefined && proto.compactPressure === undefined && noPatchSymbols());

    const origNow = makeOrig('orig-now');
    setFixture({ compactIfNeeded: origIf, summarize: origSum, compactNow: origNow });
    const threeDescriptors = descriptors();
    const patch3 = installEnginePatches({
      rememberEngine() {}, compactIfNeeded() { return 't'; }, serveSummary() { return 't'; },
      manualCompact() { return 'tower-now'; },
    });
    check('只有 compactNow 时只补三个', patch3.status === 'patched'
      && proto.compactNow.name === 'patchedCompactNow'
      && !Object.hasOwn(proto, 'compactPressure'));
    check('三方法卸载恢复', patch3.dispose() === true
      && ['compactIfNeeded', 'summarize', 'compactNow'].every((name) => sameDescriptor(Object.getOwnPropertyDescriptor(proto, name), threeDescriptors[name]))
      && proto.compactPressure === undefined && noPatchSymbols());

    // 后来第三方/宿主补上可选方法，再启用时必须重新识别并接管。
    const latePressure = function latePressure() { return 'late-orig-press'; };
    Object.defineProperty(proto, 'compactPressure', { value: latePressure, writable: true, configurable: true, enumerable: false });
    const lateDescriptor = Object.getOwnPropertyDescriptor(proto, 'compactPressure');
    const patchLate = installEnginePatches({
      rememberEngine() {}, compactIfNeeded() { return 't'; }, serveSummary() { return 't'; }, compactNow() { return 't'; },
      compactPressure() { return 'tower-press'; },
    });
    check('后来出现的可选方法被接管', patchLate.status === 'patched' && proto.compactPressure.name === 'patchedCompactPressure'
      && proto.compactPressure.call({}, {}, {}, {}, true) === 'tower-press');
    check('后来出现的可选方法卸载丢弃本次自有属性', patchLate.dispose() === true
      && sameDescriptor(Object.getOwnPropertyDescriptor(proto, 'compactPressure'), lateDescriptor)
      && noPatchSymbols());
  }

  // ── 5. legacy 0.1.59 标记：拒绝覆盖/嵌套，明确要求完整重启 ──────────────
  {
    setFixture({
      compactIfNeeded() { return 'legacy-if'; },
      summarize() { return 'legacy-sum'; },
      compactNow() { return 'legacy-now'; },
      compactPressure() { return 'legacy-press'; },
    });
    const legacyTower = { legacy: true };
    Object.defineProperty(proto, PATCHED, { value: true, configurable: true });
    proto[TOWER] = legacyTower;
    const beforeRefs = Object.fromEntries(METHODS.map((name) => [name, proto[name]]));
    const beforeDescriptors = descriptors();
    let newTowerCalled = 0;
    const result = installEnginePatches({
      rememberEngine() { newTowerCalled += 1; },
      compactIfNeeded() { newTowerCalled += 1; return 'new-if'; },
      serveSummary() { newTowerCalled += 1; return 'new-sum'; },
      manualCompact() { newTowerCalled += 1; return 'new-now'; },
      compactPressure() { newTowerCalled += 1; return 'new-press'; },
    });
    check('legacy 标记明确返回 legacy', result.status === 'legacy' && result.dispose() === false);
    check('legacy 不覆盖不嵌套方法', METHODS.every((name) => proto[name] === beforeRefs[name])
      && METHODS.every((name) => sameDescriptor(Object.getOwnPropertyDescriptor(proto, name), beforeDescriptors[name])));
    check('legacy 符号原样保留', proto[PATCHED] === true && proto[TOWER] === legacyTower && proto[PATCH_STATE] === undefined);
    check('legacy 调用不进入新 Tower', proto.compactIfNeeded.call({}, {}, 'pressure') === 'legacy-if' && newTowerCalled === 0);

    // 异常/损坏的新状态也不能被误当可复用或当原生保存。
    proto[PATCH_STATE] = { version: 1, proto, active: true, draining: false, entries: null };
    const bad = installEnginePatches({});
    check('损坏的补丁状态 fail-safe', bad.status === 'legacy' && proto[PATCH_STATE] !== undefined
      && METHODS.every((name) => proto[name] === beforeRefs[name]));
    delete proto[PATCH_STATE];

    let applyError;
    let sideEffects = 0;
    const fakeCtx = {
      logger: { info() {}, warn() {}, error() {} },
      effect() { sideEffects += 1; },
      on() { sideEffects += 1; },
      plugin() { sideEffects += 1; },
    };
    try { apply(fakeCtx, {}); } catch (error) { applyError = error; }
    check('legacy 时 apply 拒绝激活并提示完整重启',
      applyError instanceof Error && applyError.message.includes('重启') && applyError.message.includes('不会覆盖或嵌套旧包装'));
    check('legacy 拒绝发生在注册工具/监听/effect 之前', sideEffects === 0);
  }

  // ── 6. 异步停用：新调用立刻走原生；在途提交按原 Tower 摘要完成后再还原 ───
  {
    const trace = [];
    const origSum = function originalSummarize() { trace.push('orig-sum'); return { summary: [{ type: 'text', text: 'orig-summary' }] }; };
    const origIf = function originalIf() { trace.push('orig-if'); return 'orig-if'; };
    const origNow = function originalNow() { trace.push('orig-now'); return 'orig-now'; };
    const origPress = function originalPress() { trace.push('orig-press'); return 'orig-press'; };
    setFixture({ compactIfNeeded: origIf, summarize: origSum, compactNow: origNow, compactPressure: origPress });
    const fixtureDescriptors = descriptors();
    const entered = deferred();
    const release = deferred();
    let originalSeen;
    const tower = {
      rememberEngine() {},
      compactIfNeeded(engine, agent, trigger, signal) { trace.push('tower-if'); return engine.compactRegion(1, 2, agent, signal); },
      serveSummary(engine, original, input, agent, signal) {
        originalSeen = original;
        trace.push('tower-sum');
        return { summary: [{ type: 'text', text: 'tower-summary' }] };
      },
      manualCompact() { trace.push('tower-now'); return null; },
      compactPressure() { trace.push('tower-press'); return null; },
    };
    const patch = installEnginePatches(tower);
    const wrapperIf = proto.compactIfNeeded;
    const wrapperSum = proto.summarize;
    const engine = Object.create(proto);
    engine.compactRegion = async function compactRegion() {
      trace.push('region-enter');
      entered.resolve();
      await release.promise;
      const summary = await this.summarize({ messages: [] }, { id: 'agent' }, { signal: 1 });
      return { summaryText: summary.summary[0].text };
    };
    const operation = proto.compactIfNeeded.call(engine, { id: 'agent' }, 'pressure', { signal: 1 });
    await entered.promise;
    const disposing = patch.dispose();
    check('在途时 dispose 返回等待排空的 Promise', disposing !== null && typeof disposing.then === 'function');
    check('排空期间包装暂留以接住在途嵌套调用', enginePatched() === true
      && proto.compactIfNeeded === wrapperIf && proto.summarize === wrapperSum);
    const duringDrain = installEnginePatches({
      rememberEngine() {}, compactIfNeeded() { return 'late'; }, serveSummary() { return 'late'; },
      manualCompact() { return 'late'; }, compactPressure() { return 'late'; },
    });
    check('排空期间拒绝安装嵌套包装', duringDrain.status === 'draining' && duringDrain.dispose() === false
      && proto.compactIfNeeded === wrapperIf && proto.summarize === wrapperSum);

    trace.length = 0;
    const newCall = proto.compactIfNeeded.call({ who: 'new-caller' }, { id: 'agent2' }, 'pressure', { signal: 2 });
    check('停用后新调用立即走原生而非旧 Tower', newCall === 'orig-if' && trace.includes('orig-if') && !trace.includes('tower-if'), trace.join(','));
    trace.length = 0;
    const newSummary = proto.summarize.call({ who: 'new-caller' }, { messages: [] }, { id: 'agent2' }, { signal: 2 });
    check('停用后新 summarize 也立即走原生', newSummary.summary[0].text === 'orig-summary'
      && trace.includes('orig-sum') && !trace.includes('tower-sum'), trace.join(','));

    trace.length = 0;
    release.resolve();
    const result = await operation;
    check('在途提交继续用原 Tower 摘要完成', result.summaryText === 'tower-summary'
      && originalSeen === origSum && trace.includes('tower-sum') && !trace.includes('orig-sum'), trace.join(','));
    check('排空结束后 dispose 才完成', await disposing === true);
    check('排空后原型描述符恢复且符号清除', METHODS.every((name) => sameDescriptor(Object.getOwnPropertyDescriptor(proto, name), fixtureDescriptors[name]))
      && noPatchSymbols() && enginePatched() === false);
  }

  // ── 7. 在途提交抛错也要结算并恢复，不能永远卡住停用 ─────────────────────
  {
    const failure = new Error('tower-in-flight-failure');
    const entered = deferred();
    const release = deferred();
    setFixture({
      compactIfNeeded() { return 'fixture-if'; },
      summarize() { return 'fixture-sum'; },
      compactNow() { return 'fixture-now'; },
      compactPressure() { return 'fixture-press'; },
    });
    const fixtureDescriptors = descriptors();
    const patch = installEnginePatches({
      rememberEngine() {},
      compactIfNeeded() { return (async () => { entered.resolve(); await release.promise; throw failure; })(); },
      serveSummary() { return null; }, manualCompact() { return null; }, compactPressure() { return null; },
    });
    const operation = proto.compactIfNeeded.call({}, { id: 'agent' }, 'pressure', { signal: 1 });
    const caughtByCaller = operation.catch((error) => error);
    await entered.promise;
    const disposing = patch.dispose();
    release.resolve();
    check('在途 rejection 原样交给调用方', await caughtByCaller === failure);
    check('在途 rejection 后仍完成卸载', await disposing === true
      && METHODS.every((name) => sameDescriptor(Object.getOwnPropertyDescriptor(proto, name), fixtureDescriptors[name]))
      && noPatchSymbols() && enginePatched() === false);
  }
} finally {
  restorePristine();
  rmSync(home, { recursive: true, force: true });
}

if (failures.length === 0) {
  console.log(`✅ engine-lifecycle: ${passed} 项全部通过`);
} else {
  console.error(`❌ engine-lifecycle: ${failures.length} 项失败`);
  for (const failure of failures) console.error(`   - ${failure}`);
  process.exitCode = 1;
}
