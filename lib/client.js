/**
 * Tower 的浏览器半侧：会话面板里的一个 tab，显示压缩状态并提供手动操作。
 *
 * 这个文件是**已构建产物**的形态（`window.__ModuleLoader__.load` + 惰性 factory），
 * 不是源码：DSH 的客户端插件必须这样声明，宿主才知道怎么把它装进页面。
 * 所以这里直接用 `React.createElement`，不依赖任何构建链。
 *
 * 数据来自宿主半侧的三条路由（同源，相对路径即可）：
 *   GET  /tower/state  → 快照
 *   POST /tower/action → 手动蒸馏 / 提交 / 合并
 *   GET  /tower/config · POST /tower/config → 配置读写
 *
 * 两个挂载点：会话里的 `conversation.view` tab（Tower），
 * 插件页里插件卡片下的配置表单（`plugins.bundle.config`，键是包名）。
 */
window.__ModuleLoader__.load({
  id: 'dsh-compaction-tower',
  factory: (require) => {
    const React = require('react');
    const h = React.createElement;
    const Fragment = React.Fragment;

    const NS = 'compaction-tower';
    const inject = ['slots', 'locale'];
    const REFRESH_MS = 3000;

    // 界面文案：中文为回落底稿，英文与之一一对应。真正的语言选择来自宿主 locale。
    const TEXT = {
      zh: {
        tab: '压缩',
        'title.record': '压缩记录',
        'title.config': '压缩参数',
        'session.label': '会话',
        'session.aria': '会话 {id}',
        'actions.label': '压缩操作',
        'actions.distill': '立即总结',
        'actions.commit': '立即提交',
        'actions.merge': '合并选中',
        'actions.mergeHint': '勾选两个同层且已进入上下文的块',
        'actions.settings': '设置',
        'actions.back': '返回',
        'actions.settingsOpen': '打开压缩参数',
        'actions.settingsClose': '回到压缩记录',
        'actions.busy': '处理中…',
        'stats.line': '总结 {distilled} · 提交 {committed} · 摘要查表 {served} · 失败 {failures}',
        'usage.title': '上下文用量',
        'usage.windowUsed': '窗口占用',
        'usage.used': '{used} / {limit}',
        'usage.noWindow': '拿不到模型上下文窗口',
        'usage.over': '已越过触发线 {amount}',
        'usage.under': '未越线 · 余量 {amount}',
        'usage.content': '内容 {value}',
        'usage.fixed': '固定 {value}',
        'usage.trigger': '触发线 {value}（可用预算 {usable}）',
        'usage.target': '目标线 {value}（可用预算 {usable}）',
        'usage.triggerRatio': '触发线 {value}（可用预算 {usable} × {ratio}）',
        'usage.targetRatio': '目标线 {value}（可用预算 {usable} × {ratio}）',
        'usage.denominator': '总窗口 {window}（{windowExact}）；固定 {fixed}（{fixedExact}）；可用预算 = 总窗口 − 固定 = {usable}（{usableExact}）。目标线 / 触发线按可用预算计算。',
        'usage.denominatorNoFixed': '总窗口 {window}（{windowExact}）；可用预算 {usable}（{usableExact}）。目标线 / 触发线按可用预算计算。',
        'composition.label': '当前组装',
        'composition.tier': 'T{tier} ×{count}',
        'composition.raw': '原文 ×{raw}',
        'pressure.label': '上次判定',
        'observation.label': '上次观察',
        'pressure.never': '还没跑过',
        'pressure.calls': '（第 {n} 次判定）',
        'pressure.below': '未到触发线（内容 {content} / 触发线 {trigger}）{calls}',
        'pressure.noWindow': '量不到上下文窗口，这次不压',
        'pressure.noRange': '可压区为空（老材料都在保护区里，或已经进了块）',
        'pressure.noBlock': '没有可提交的块（账本 {blocks} 块，可压区 {run} 条）',
        'pressure.commitPlanned': '计划提交 {count} 块（{ids}）{projected}',
        'pressure.commitProjected': ' → {projected}',
        'pressure.commitZero': '计划提交 {planned} 块，实际 0 块（{error}）',
        'pressure.commitDone': '提交 {succeeded}/{planned} 块{error}',
        'pressure.commitError': '，中途失败：{error}',
        'pressure.unknown': '{kind}',
        'pressure.unknownKind': '未知',
        'pressure.emptyError': 'compactRegion 返回空',
        'observation.never': '还没跑过',
        'observation.noMaterial': '没有可总结的材料（不够一个单位 {unit} tok，或已经进了块）',
        'observation.stocked': '库存已够，先不总结（防浪费）',
        'observation.noQuota': '并发名额已被排在前面的层占满',
        'observation.noEngine': '等首次请求（引擎实例还没露面）',
        'observation.noWindow': '量不到上下文窗口',
        'observation.launched': '发起 {jobs}（单位 {unit} tok{budget}）{short}',
        'observation.launchedOne': '一批',
        'observation.target': '，目标 {target} 还差 {need}',
        'observation.short': ' · 材料只够 {material} 份',
        'observation.unknown': '{kind}',
        'unknown': '未知',
        'status.committed': '已进入上下文',
        'status.consumed': '已并入上层',
        'status.stale': '已失效',
        'status.stranded': '材料已失',
        'status.dormant': '待提交',
        'status.inflight': '总结中',
        'ledger.title': '块账本',
        'ledger.tower': '塔结构',
        'ledger.counts': '已进入 {committed} · 已并入 {consumed} · 待提交 {dormant}{failed}{inflight}',
        'ledger.failed': ' · 已失效 {n}',
        'ledger.inflight': ' · 总结中 {n}',
        'ledger.empty': '还没有块。回合结束后会自动总结，也可以点「立即总结」。',
        'ledger.total': '共 {n} 块',
        'ledger.headBlock': '块号',
        'ledger.headCover': '覆盖',
        'ledger.headSize': '原 → 摘要',
        'ledger.headStatus': '状态',
        'ledger.covers': '{n} 条',
        'ledger.size': '{covered} → {summary}',
        'ledger.ghostSize': '{covered} → 总结中…',
        'tree.empty': '空',
        'tree.meta': '{n} 条 · {covered} → {summary}',
        'view.label': '视图',
        'view.all': '全部',
        'view.list': '账本',
        'view.tree': '塔结构',
        'block.select': '选择 {id}',
        'block.toggle': '展开或收起 {id} 的摘要',
        'block.summaryAria': '{id} 的摘要',
        'closed.sessionNotOpen': '这个会话还没在引擎里打开——发送一条消息后，这里会显示压缩状态。',
        'closed.noLiveSession': '当前没有活跃会话。打开一个对话并发送一条消息后，这里会显示压缩状态。',
        'closed.follow': '面板持续跟随会话状态，恢复后这里会自动显示。',
        'error.render': '压缩面板渲染失败：{message}',
        'error.load': '读取状态失败：{message}',
        'error.action': '操作失败：{message}',
        'loading': '加载中…',
        'note.distilled': '已总结一次',
        'note.commitQueued': '已排队：下一个回合开始时提交',
        'note.commitNoTurn': '这个会话没有可排队的回合',
        'note.merged': '已合并为 {blockId}',
        'note.mergedGeneric': '已合并',
        'note.done': '已完成',
      },
      en: {
        tab: 'Compression',
        'title.record': 'Compression record',
        'title.config': 'Compression settings',
        'session.label': 'Session',
        'session.aria': 'Session {id}',
        'actions.label': 'Compression actions',
        'actions.distill': 'Distill now',
        'actions.commit': 'Commit now',
        'actions.merge': 'Merge selected',
        'actions.mergeHint': 'Select two blocks in the same tier that are in context',
        'actions.settings': 'Settings',
        'actions.back': 'Back',
        'actions.settingsOpen': 'Open compression settings',
        'actions.settingsClose': 'Back to compression record',
        'actions.busy': 'Working…',
        'stats.line': 'Distilled {distilled} · Committed {committed} · Summary lookups {served} · Failures {failures}',
        'usage.title': 'Context usage',
        'usage.windowUsed': 'Window used',
        'usage.used': '{used} / {limit}',
        'usage.noWindow': 'Context window unavailable',
        'usage.over': 'Past trigger by {amount}',
        'usage.under': 'Below trigger · {amount} left',
        'usage.content': 'Content {value}',
        'usage.fixed': 'Fixed {value}',
        'usage.trigger': 'Trigger {value} (available {usable})',
        'usage.target': 'Target {value} (available {usable})',
        'usage.triggerRatio': 'Trigger {value} (available {usable} × {ratio})',
        'usage.targetRatio': 'Target {value} (available {usable} × {ratio})',
        'usage.denominator': 'Total window {window} ({windowExact}); fixed {fixed} ({fixedExact}); available budget = window − fixed = {usable} ({usableExact}). Target and trigger are computed from the available budget.',
        'usage.denominatorNoFixed': 'Total window {window} ({windowExact}); available budget {usable} ({usableExact}). Target and trigger are computed from the available budget.',
        'composition.label': 'Composition',
        'composition.tier': 'T{tier} ×{count}',
        'composition.raw': 'Raw ×{raw}',
        'pressure.label': 'Last check',
        'observation.label': 'Last observation',
        'pressure.never': 'not run yet',
        'pressure.calls': ' (check #{n})',
        'pressure.below': 'below trigger (content {content} / trigger {trigger}){calls}',
        'pressure.noWindow': 'context window unavailable; skipped',
        'pressure.noRange': 'no compactable range (older material is protected or already in blocks)',
        'pressure.noBlock': 'no block to commit ({blocks} blocks in ledger, {run} compactable messages)',
        'pressure.commitPlanned': 'planned {count} blocks ({ids}){projected}',
        'pressure.commitProjected': ' → {projected}',
        'pressure.commitZero': 'planned {planned} blocks, committed 0 ({error})',
        'pressure.commitDone': 'committed {succeeded}/{planned} blocks{error}',
        'pressure.commitError': ', failed midway: {error}',
        'pressure.unknown': '{kind}',
        'pressure.unknownKind': 'unknown',
        'pressure.emptyError': 'compactRegion returned nothing',
        'observation.never': 'not run yet',
        'observation.noMaterial': 'no material to distill (below one unit of {unit} tok, or already in blocks)',
        'observation.stocked': 'stock is sufficient; nothing distilled',
        'observation.noQuota': 'concurrency quota used by earlier tiers',
        'observation.noEngine': 'waiting for the first request (engine instance not loaded yet)',
        'observation.noWindow': 'context window unavailable',
        'observation.launched': 'started {jobs} (unit {unit} tok{budget}){short}',
        'observation.launchedOne': 'a batch',
        'observation.target': ', target {target} with {need} remaining',
        'observation.short': ' · material only has {material} units',
        'observation.unknown': '{kind}',
        'unknown': 'unknown',
        'status.committed': 'In context',
        'status.consumed': 'Merged up',
        'status.stale': 'Stale',
        'status.stranded': 'Source gone',
        'status.dormant': 'Pending commit',
        'status.inflight': 'Summarizing',
        'ledger.title': 'Block ledger',
        'ledger.tower': 'Tower structure',
        'ledger.counts': 'In context {committed} · Merged {consumed} · Pending {dormant}{failed}{inflight}',
        'ledger.failed': ' · Stale {n}',
        'ledger.inflight': ' · Summarizing {n}',
        'ledger.empty': 'No blocks yet. A turn’s end distills automatically; you can also choose “Distill now”.',
        'ledger.total': '{n} blocks',
        'ledger.headBlock': 'Block',
        'ledger.headCover': 'Covers',
        'ledger.headSize': 'Source → summary',
        'ledger.headStatus': 'Status',
        'ledger.covers': '{n} messages',
        'ledger.size': '{covered} → {summary}',
        'ledger.ghostSize': '{covered} → summarizing…',
        'tree.empty': 'Empty',
        'tree.meta': '{n} messages · {covered} → {summary}',
        'view.label': 'View',
        'view.all': 'All',
        'view.list': 'Ledger',
        'view.tree': 'Tower',
        'block.select': 'Select {id}',
        'block.toggle': 'Toggle summary for {id}',
        'block.summaryAria': 'Summary for {id}',
        'closed.sessionNotOpen': 'This session is not open in the engine yet. Send a message and its compression state will appear here.',
        'closed.noLiveSession': 'No live session. Open a conversation and send a message to see its compression state here.',
        'closed.follow': 'The panel keeps following the session and will update when it is active again.',
        'error.render': 'Compression panel render failed: {message}',
        'error.load': 'Failed to load state: {message}',
        'error.action': 'Action failed: {message}',
        'loading': 'Loading…',
        'note.distilled': 'Distilled once',
        'note.commitQueued': 'Queued: commit at the start of the next turn',
        'note.commitNoTurn': 'This session has no turn to queue a commit',
        'note.merged': 'Merged into {blockId}',
        'note.mergedGeneric': 'Merged',
        'note.done': 'Done',
      },
    };

    /** 测试或旧宿主没有给 t 时使用中文底稿；参数替换与宿主的 {name} 规则一致。 */
    function fallbackTranslate(key, params) {
      const template = TEXT.zh[key] ?? key;
      if (params === undefined) return template;
      return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match));
    }

    function translator(t) {
      return typeof t === 'function' ? t : fallbackTranslate;
    }

    // ── 样式：一次性注入，类名前缀避免与宿主冲突 ──────────────────────
    const STYLE_ID = 'dsh-compaction-tower-style';
    const CSS = `
.tw-root{
  container:tw-panel / inline-size;
  display:block;box-sizing:border-box;height:100%;min-height:100%;overflow:auto;
  padding:16px 16px 160px;color:var(--dsw-alias-label-primary);font-size:inherit;line-height:1.5;
}
.tw-root *,.tw-root *::before,.tw-root *::after{box-sizing:border-box}
.tw-shell{display:flex;flex-direction:column;gap:16px;min-width:0}
.tw-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px 16px;flex-wrap:wrap;min-width:0}
.tw-heading{display:flex;flex-direction:column;gap:4px;min-width:0;flex:1 1 240px}
.tw-title-row{display:flex;align-items:baseline;gap:4px 12px;flex-wrap:wrap;min-width:0}
.tw-title{font-size:1.15em;font-weight:600;line-height:1.35;margin:0;color:var(--dsw-alias-label-primary)}
.tw-session{display:inline-flex;align-items:baseline;gap:8px;min-width:0;max-width:min(100%,42ch)}
.tw-session-label{font-size:.857em;color:var(--dsw-alias-label-tertiary);white-space:nowrap}
.tw-session-id{font-size:.857em;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.tw-statline{font-size:.857em;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;line-height:1.4;overflow-wrap:anywhere}
.tw-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap;flex:0 1 auto;min-width:0}
.tw-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-block-size:32px;padding:4px 12px;border:1px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-sm,8px);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:1em;line-height:1.25;cursor:pointer;transition:background-color var(--ds-transition-duration,.2s) ease,border-color var(--ds-transition-duration,.2s) ease}
.tw-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.tw-btn:active:not(:disabled){transform:translateY(1px)}
.tw-btn:disabled{opacity:.45;cursor:not-allowed}
.tw-btn-primary{background:var(--dsw-alias-button-primary-fill);border-color:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-inverted);font-weight:600}
.tw-btn-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover);border-color:var(--dsw-alias-button-primary-hover)}
.tw-btn:focus-visible,.tw-expand:focus-visible,.tw-viewseg button:focus-visible,.tw-check input:focus-visible,.tw-table-wrap:focus-visible,.tw-tree:focus-visible,.tw-cfg input:focus-visible,.tw-cfg select:focus-visible,.tw-cfg textarea:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}
.tw-busy{font-size:.857em;color:var(--dsw-alias-label-tertiary)}
.tw-section-title{font-size:1.15em;font-weight:600;line-height:1.35;margin:0;color:var(--dsw-alias-label-primary)}
.tw-section-head{display:flex;align-items:center;justify-content:space-between;gap:8px 12px;flex-wrap:wrap;min-width:0}
.tw-usage{display:flex;flex-direction:column;gap:12px;padding:16px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-card-fill)}
.tw-usage-body{display:flex;flex-direction:column;gap:12px;min-width:0}
.tw-usage-top{display:flex;align-items:flex-end;justify-content:space-between;gap:8px 16px;flex-wrap:wrap}
.tw-usage-metric{display:flex;flex-direction:column;gap:4px;min-width:0}
.tw-usage-label{font-size:.857em;color:var(--dsw-alias-label-secondary)}
.tw-usage-value{font-size:1.6em;font-weight:600;line-height:1.2;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary)}
.tw-badge{display:inline-flex;align-items:center;min-block-size:28px;padding:4px 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-xl,20px);font-size:.857em;font-weight:600;line-height:1.2}
.tw-badge-calm{color:var(--dsw-alias-label-secondary)}
.tw-badge-hot{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-secondary)}
.tw-gauge{position:relative;block-size:16px;border-radius:var(--dsw-radius-xs,4px);background:var(--dsw-alias-bg-skeleton);overflow:hidden;border:1px solid var(--dsw-alias-border-l2)}
.tw-bar-fixed{position:absolute;inset-block:0;left:0;background:var(--dsw-alias-label-tertiary)}
.tw-bar-real{position:absolute;inset-block:0;background:var(--dsw-alias-state-business-primary);transition:left var(--ds-transition-duration,.2s) ease,width var(--ds-transition-duration,.2s) ease}
.tw-bar-over{position:absolute;inset-block:0;background:var(--dsw-alias-state-error-primary);transition:left var(--ds-transition-duration,.2s) ease,width var(--ds-transition-duration,.2s) ease}
.tw-bar-stripes{position:absolute;inset-block:0;background:repeating-linear-gradient(135deg,var(--dsw-alias-state-business-tertiary) 0 4px,transparent 4px 8px);transition:left var(--ds-transition-duration,.2s) ease,width var(--ds-transition-duration,.2s) ease}
.tw-bar-dead{position:absolute;inset-block:0;right:0;background:repeating-linear-gradient(135deg,transparent 0 8px,var(--dsw-alias-border-l2) 8px 9px)}
.tw-tick{position:absolute;inset-block:0;inline-size:2px}
.tw-tick-trigger{background:var(--dsw-alias-state-warn-primary)}
.tw-tick-target{background:repeating-linear-gradient(to bottom,var(--dsw-alias-state-success-primary) 0 4px,transparent 4px 8px)}
.tw-legend{list-style:none;display:flex;flex-wrap:wrap;gap:8px 16px;margin:0;padding:0}
.tw-legend-item{display:inline-flex;align-items:center;gap:8px;font-size:.857em;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;line-height:1.35}
.tw-swatch{display:inline-block;inline-size:8px;block-size:8px;border-radius:var(--dsw-radius-xs,4px);flex:none}
.tw-swatch-fixed{background:var(--dsw-alias-label-tertiary)}
.tw-swatch-content{background:var(--dsw-alias-state-business-primary)}
.tw-swatch-trigger,.tw-swatch-target{inline-size:2px;block-size:12px;border-radius:0}
.tw-swatch-trigger{background:var(--dsw-alias-state-warn-primary)}
.tw-swatch-target{background:var(--dsw-alias-state-success-primary)}
.tw-footnote{font-size:.857em;line-height:1.5;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}
.tw-verdicts{display:flex;flex-direction:column;gap:8px;margin:0;padding:12px 0 0;border-top:1px solid var(--dsw-alias-border-l1)}
.tw-verdict{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:4px 12px;align-items:baseline;min-width:0}
.tw-v-label{font-size:.857em;font-weight:600;line-height:1.5;color:var(--dsw-alias-label-tertiary);white-space:nowrap}
.tw-v-text{font-size:1em;line-height:1.5;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.tw-verdict.hot .tw-v-text{color:var(--dsw-alias-state-error-primary)}
.tw-chips{display:flex;gap:8px;flex-wrap:wrap;align-items:center;min-width:0}
.tw-chip-raw{display:inline-flex;align-items:center;min-block-size:20px;padding:0 8px;border-radius:var(--dsw-radius-xs,4px);font-size:.857em;line-height:1.4;color:var(--dsw-alias-label-secondary);border:1px solid var(--dsw-alias-border-l2)}
.tw-tag{display:inline-flex;align-items:center;min-block-size:20px;padding:0 8px;border:1px solid transparent;border-radius:var(--dsw-radius-xs,4px);font-size:.857em;font-weight:600;line-height:1.4;font-variant-numeric:tabular-nums;background:var(--dsw-alias-state-business-tertiary);color:var(--dsw-alias-label-primary)}
.tw-panes{display:grid;grid-template-columns:minmax(0,1fr);gap:24px;align-items:start;min-width:0}
.tw-pane{min-width:0}
.tw-panes > .tw-pane + .tw-pane{border-top:1px solid var(--dsw-alias-border-l1);padding-top:24px}
.tw-ledger-head{display:flex;flex-direction:column;gap:4px;min-width:0}
.tw-ledger-title-row{display:flex;align-items:center;justify-content:space-between;gap:8px 12px;flex-wrap:wrap;min-width:0}
.tw-ledger-title-tools{display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap;min-width:0}
.tw-counts{font-size:.857em;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;line-height:1.4;overflow-wrap:anywhere}
.tw-viewseg{display:inline-flex;align-items:center;gap:4px;flex-wrap:wrap}
.tw-viewseg button{min-block-size:28px;padding:4px 8px;border:1px solid transparent;border-radius:var(--dsw-radius-xs,4px);background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:.857em;line-height:1.2;cursor:pointer}
.tw-viewseg button:hover{background:var(--dsw-alias-interactive-bg-hover)}
.tw-viewseg button[aria-pressed="true"]{background:var(--dsw-alias-button-ghost-active-fill);border-color:var(--dsw-alias-border-l3);color:var(--dsw-alias-label-primary);font-weight:600}
.tw-table-wrap{max-block-size:38vh;overflow:auto;overscroll-behavior:contain;scrollbar-gutter:stable;border-top:1px solid var(--dsw-alias-border-l1)}
.tw-table-head,.tw-row{display:grid;grid-template-columns:24px minmax(0,1.15fr) 56px minmax(84px,.85fr) minmax(96px,auto);column-gap:8px;align-items:center;min-width:0}
.tw-table-head{padding:8px 0;border-bottom:1px solid var(--dsw-alias-border-l1);font-size:.857em;font-weight:600;color:var(--dsw-alias-label-tertiary)}
.tw-table-head > :last-child,.tw-table-head > :nth-child(4){text-align:right}
.tw-ledger-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}
.tw-block{min-width:0}
.tw-row{min-width:0;padding:8px 0;border-bottom:1px solid var(--dsw-alias-border-l1);font-size:1em;color:var(--dsw-alias-label-primary)}
.tw-row:hover{background:var(--dsw-alias-interactive-bg-hover)}
.tw-row-selected,.tw-row-selected:hover{background:var(--dsw-alias-state-business-tertiary)}
.tw-row-ghost,.tw-row-ghost:hover{background:transparent;color:var(--dsw-alias-label-tertiary)}
.tw-row-consumed > :not(.tw-col-sel),.tw-row-stale > :not(.tw-col-sel),.tw-row-stranded > :not(.tw-col-sel){color:var(--dsw-alias-label-tertiary)}
.tw-col-sel{display:flex;align-items:center;justify-content:center;min-inline-size:24px;min-block-size:24px}
.tw-check{display:inline-flex;align-items:center;justify-content:center;min-inline-size:24px;min-block-size:24px;border-radius:var(--dsw-radius-xs,4px);cursor:pointer}
.tw-check input{inline-size:16px;block-size:16px;margin:0;accent-color:var(--dsw-alias-state-business-primary);cursor:pointer}
.tw-col-id{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-inline-size:0}
.tw-expand{display:inline-flex;align-items:center;justify-content:center;gap:4px;min-block-size:28px;padding:4px 8px;border:1px solid transparent;border-radius:var(--dsw-radius-xs,4px);background:transparent;color:inherit;font:inherit;font-size:1em;line-height:1.2;cursor:pointer}
.tw-expand:hover{background:var(--dsw-alias-interactive-bg-hover)}
.tw-id{font-variant-numeric:tabular-nums;color:inherit}
.tw-chev{display:inline-block;inline-size:0;block-size:0;border:4px solid transparent;border-top-color:currentColor;border-bottom-width:0;opacity:.6;transition:transform var(--ds-transition-duration-fast,.1s) ease}
.tw-expand[aria-expanded="true"] .tw-chev{transform:rotate(180deg)}
.tw-col-cover{font-size:.857em;color:var(--dsw-alias-label-secondary);white-space:nowrap;font-variant-numeric:tabular-nums}
.tw-col-size{font-size:.857em;color:var(--dsw-alias-label-secondary);white-space:nowrap;font-variant-numeric:tabular-nums;text-align:right;justify-self:end}
.tw-col-status{display:flex;align-items:center;justify-content:flex-end;min-width:0}
.tw-status{display:inline-flex;align-items:center;gap:8px;min-width:0;max-inline-size:100%;font-size:.857em;line-height:1.4}
.tw-dot{inline-size:8px;block-size:8px;border-radius:50%;flex:none}
.tw-dot-committed{background:var(--dsw-alias-state-success-primary)}
.tw-dot-dormant{background:var(--dsw-alias-state-business-primary)}
.tw-dot-consumed{background:var(--dsw-alias-label-tertiary)}
.tw-dot-stale{background:var(--dsw-alias-state-error-primary)}
.tw-dot-stranded{background:var(--dsw-alias-state-warn-primary)}
.tw-dot-inflight{background:var(--dsw-alias-state-business-primary)}
.tw-extra{padding:0 0 12px 32px;min-width:0}
.tw-summary{white-space:pre-wrap;font-family:inherit;font-size:.857em;line-height:1.55;overflow-wrap:anywhere;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-skeleton);border-left:2px solid var(--dsw-alias-state-business-primary);border-radius:var(--dsw-radius-sm,8px);padding:12px;margin:0}
.tw-tree{list-style:none;margin:0;padding:0;max-block-size:30vh;overflow:auto;overscroll-behavior:contain;scrollbar-gutter:stable;font-size:1em;line-height:1.5}
.tw-tree ul{list-style:none;margin:0;padding:0}
.tw-tree ul ul{margin-inline-start:16px;padding-inline-start:16px;border-inline-start:1px solid var(--dsw-alias-border-l2)}
.tw-tree li{padding:4px 0}
.tw-tree .tw-node{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.tw-tree .tw-node .tw-muted{font-size:.857em;color:var(--dsw-alias-label-tertiary)}
.tw-empty{padding:12px 0;font-size:.857em;line-height:1.5;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}
.tw-state{padding:16px 0;font-size:1em;line-height:1.5;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.tw-err{color:var(--dsw-alias-state-error-primary);font-size:.857em;line-height:1.5;overflow-wrap:anywhere}
.tw-note{padding:8px 12px;border-left:3px solid var(--dsw-alias-state-success-primary);border-radius:var(--dsw-radius-xs,4px);background:var(--dsw-alias-state-success-tertiary);color:var(--dsw-alias-label-primary);font-size:.857em;line-height:1.5;overflow-wrap:anywhere}
.tw-muted{color:var(--dsw-alias-label-tertiary)}
@container tw-panel (min-width:1000px){
  .tw-panes--both{grid-template-columns:minmax(0,1fr) minmax(240px,320px);gap:24px}
  .tw-panes--both > .tw-pane + .tw-pane{border-top:0;padding-top:0;border-inline-start:1px solid var(--dsw-alias-border-l1);padding-inline-start:24px}
}
@container tw-panel (max-width:640px){
  .tw-head{flex-direction:column;align-items:stretch;flex-wrap:nowrap}
  .tw-heading,.tw-actions{flex:0 0 auto;max-inline-size:100%;min-inline-size:0}
  .tw-actions{justify-content:flex-start}
  .tw-usage-top{align-items:flex-start}
}
@container tw-panel (max-width:600px){
  .tw-table-head{display:none}
  .tw-row{grid-template-columns:24px minmax(0,1fr) auto;grid-template-areas:"sel id status" "sel cover size";row-gap:4px;padding:12px 0;align-items:start}
  .tw-col-sel{grid-area:sel;align-self:start}
  .tw-col-id{grid-area:id}
  .tw-col-cover{grid-area:cover}
  .tw-col-size{grid-area:size;justify-self:end;text-align:right}
  .tw-col-status{grid-area:status;justify-self:end}
  .tw-extra{padding-inline-start:0}
}
@media (prefers-reduced-motion:reduce){
  .tw-btn,.tw-bar-real,.tw-bar-over,.tw-bar-stripes,.tw-chev{transition:none}
}
.tw-cfg{display:flex;flex-direction:column;gap:12px;font-size:13px}
.tw-cfg-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.tw-cfg-path{font-family:ui-monospace,Consolas,monospace;font-size:11px;opacity:.55;word-break:break-all}
.tw-cfg-group{border:1px solid rgba(127,127,127,.24);border-radius:8px;padding:10px 12px;display:flex;flex-direction:column;gap:10px}
.tw-cfg-group-title{font-weight:600;font-size:12px;opacity:.82}
.tw-cfg-field{display:grid;grid-template-columns:minmax(120px,190px) 1fr;gap:4px 12px;align-items:start}
.tw-cfg-label{font-weight:500;padding-top:3px;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.tw-cfg-body{display:flex;flex-direction:column;gap:3px;min-width:0}
.tw-cfg-input{border:1px solid rgba(127,127,127,.38);background:transparent;color:inherit;border-radius:6px;padding:3px 7px;font-size:12px;font-family:inherit;width:150px;max-width:100%}
.tw-cfg-input-wide{width:100%}
.tw-cfg-select{width:auto;min-width:220px}
.tw-cfg-textarea{width:100%;min-height:96px;resize:vertical;line-height:1.5;font-family:var(--ui-mono,ui-monospace,Consolas,monospace);padding:6px 8px}
.tw-cfg-readonly{background:rgba(127,127,127,.07);cursor:default}
.tw-cfg-hint{font-size:11px;opacity:.62}
.tw-cfg-badge{font-size:10px;padding:0 4px;border-radius:3px;background:rgba(64,150,255,.18);border:1px solid rgba(64,150,255,.3)}
.tw-cfg-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
`.trim();

    function ensureStyle() {
      if (typeof document === 'undefined') return () => {};
      let node = document.getElementById(STYLE_ID);
      if (node === null) {
        node = document.createElement('style');
        node.id = STYLE_ID;
        document.head.appendChild(node);
      }
      node.textContent = CSS;
      // 插件热更新时复用同一个 style 节点并换成最新样式；旧实例的清理不能把新样式删掉。
      return () => { if (node.textContent === CSS) node.remove(); };
    }

    // ── 数据 ────────────────────────────────────────────────────────────
    async function loadState(sessionId) {
      const query = sessionId === null ? '' : `?sessionId=${encodeURIComponent(sessionId)}`;
      const response = await fetch(`/tower/state${query}`, { headers: { accept: 'application/json' } });
      const body = await response.json();
      if (body.ok === false) {
        const error = new Error(body.error ?? `HTTP ${response.status}`);
        // 结构化错误（如「会话没在引擎里打开」）带上 code/hint，调用方据此降级渲染。
        if (typeof body.code === 'string') error.kind = body.code;
        if (typeof body.hint === 'string') error.hint = body.hint;
        throw error;
      }
      return body;
    }

    async function runAction(action) {
      const response = await fetch('/tower/action', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(action),
      });
      const body = await response.json();
      if (body.ok === false) throw new Error(body.error ?? `HTTP ${response.status}`);
      return body;
    }

    async function loadConfig() {
      const response = await fetch('/tower/config', { headers: { accept: 'application/json' } });
      const body = await response.json();
      if (body.ok === false) throw new Error(body.error ?? `HTTP ${response.status}`);
      return body;
    }

    async function writeConfig(payload) {
      const response = await fetch('/tower/config', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (body.ok === false) throw new Error(body.error ?? `HTTP ${response.status}`);
      return body;
    }

    // ── 小工具 ──────────────────────────────────────────────────────────
    function fmt(tokens) {
      if (typeof tokens !== 'number' || !Number.isFinite(tokens)) return '—';
      if (tokens < 1000) return String(Math.round(tokens));
      if (tokens < 1000000) return `${(tokens / 1000).toFixed(1)}K`;
      return `${(tokens / 1000000).toFixed(1)}M`;
    }

    /** 精确 token 数（四舍五入、千分位）：脚注用它说明分母的算式，避免 K/M 取整看起来对不上。 */
    function exactTokens(tokens) {
      if (typeof tokens !== 'number' || !Number.isFinite(tokens)) return '—';
      return String(Math.round(tokens)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }

    /** 比例转百分比：小值保留有效位，别把 0.00001 显示成 0%。 */
    function formatPercent(ratio) {
      const percent = ratio * 100;
      if (percent === 0) return '0%';
      if (percent < 0.01) return `${percent.toFixed(3)}%`;
      if (percent < 1) return `${percent.toFixed(2)}%`;
      return `${Math.round(percent * 10) / 10}%`;
    }

    function tierTag(tier) {
      return h('span', { className: 'tw-tag' }, `T${tier}`);
    }

    function statusLabel(status, t) {
      if (status === 'committed') return t('status.committed');
      if (status === 'consumed') return t('status.consumed');
      if (status === 'stale') return t('status.stale');
      if (status === 'stranded') return t('status.stranded');
      return t('status.dormant');
    }

    /**
     * 上下文占用：整窗口上的一条压力计。
     *
     * 固定开销（system + 工具 schema）在前，当前内容是品牌蓝，当前到触发线之间是浅斜纹，
     * 触发线之后是中性斜纹。后端的目标线 / 触发线都是「可用预算（总窗口 − 固定）× 比例」，
     * 所以画在 fixed + 阈值的位置；图例和脚注把总窗口、固定、可用预算和阈值直接列出来，
     * 不再把刻度文字压在窄条上。越线时越出去的一截用错误色（下次请求就会压）。
     */
    /**
     * 上一次压力判定翻译成一句人话 —— 面板上直接回答「为什么没压」。
     * @param {object|null} pressure
     * @returns {string}
     */
    function describePressure(pressure, t) {
      if (pressure === null || pressure === undefined) return t('pressure.never');
      const text = (value) => (value === null || value === undefined ? '?' : fmt(value));
      const times = pressure.calls === null || pressure.calls === undefined ? '' : t('pressure.calls', { n: pressure.calls });
      switch (pressure.kind) {
        case 'below-trigger':
          return t('pressure.below', {
            content: text(pressure.content ?? pressure.total),
            trigger: text(pressure.trigger),
            calls: times,
          });
        case 'no-window':
          return t('pressure.noWindow');
        case 'no-range':
          return t('pressure.noRange');
        case 'no-block':
          return t('pressure.noBlock', {
            blocks: pressure.blocks ?? 0,
            run: pressure.run ?? 0,
          });
        case 'commit': {
          // 关键：这里要报「实际成功几块」，只报计划会让人以为已经压下去了。
          const outcome = pressure.outcome;
          if (outcome !== null && outcome !== undefined) {
            if (outcome.succeeded === 0) {
              return t('pressure.commitZero', {
                planned: outcome.planned,
                error: outcome.error ?? t('pressure.emptyError'),
              });
            }
            return t('pressure.commitDone', {
              succeeded: outcome.succeeded,
              planned: outcome.planned,
              error: outcome.error === null || outcome.error === undefined ? '' : t('pressure.commitError', { error: outcome.error }),
            });
          }
          return t('pressure.commitPlanned', {
            count: pressure.blockCount ?? 0,
            ids: (pressure.blockIds ?? []).join(' '),
            projected: pressure.projected === null || pressure.projected === undefined
              ? ''
              : t('pressure.commitProjected', { projected: fmt(pressure.projected) }),
          });
        }
        default:
          return t('pressure.unknown', { kind: pressure.kind ?? t('pressure.unknownKind') });
      }
    }


    /**
     * 上一次观察判定翻译成一句人话 —— 面板上回答「为什么没蒸」。
     * @param {object|null} observation
     * @param {object} budget
     * @returns {string}
     */
    function describeObservation(observation, budget, t) {
      if (observation === null || observation === undefined) return t('observation.never');
      switch (observation.kind) {
        case 'no-material':
          return t('observation.noMaterial', { unit: fmt(observation.unit ?? 0) });
        case 'stocked':
          return t('observation.stocked');
        case 'no-quota':
          return t('observation.noQuota');
        case 'no-engine':
          // 进程刚起来时宿主还没调过一次 compactIfNeeded，引擎实例自然还没露面；
          // 第一次请求走完就有了。这是启动瞬间的正常状态，不是故障。
          return t('observation.noEngine');
        case 'no-window':
          return t('observation.noWindow');
        case 'launched': {
          const jobs = (observation.plan ?? []).map((job) => `T${(job.level ?? 0) + 1}×${job.count}`).join(' ');
          const planned = (observation.plan ?? []).reduce((sum, job) => sum + job.count, 0);
          const material = (observation.available ?? []).reduce((sum, item) => sum + (item[1] ?? 0), 0);
          // 发起数少于计划时，多半是材料只够这么多份 —— 直接说出来，省得以为并发没生效。
          const short = material > 0 && material <= planned
            ? t('observation.short', { material })
            : '';
          const targetBudget = typeof observation.target === 'number'
            ? t('observation.target', {
              target: fmt(observation.target),
              need: fmt(observation.need ?? 0),
            })
            : '';
          return t('observation.launched', {
            jobs: jobs || t('observation.launchedOne'),
            unit: observation.unit ?? '?',
            budget: targetBudget,
            short,
          });
        }
        default:
          return t('observation.unknown', { kind: observation.kind ?? t('unknown') });
      }
    }

    /**
     * 「当前组装」的芯片：上下文此刻由什么拼成。
     *
     * 只报表层上的东西：已提交的块按层计数，其余（还没被压掉的消息）算原文；
     * 待提交的块不在上下文里，不算。块号不写进来 —— 列表点一下就有，
     * 这一行的任务是回答「谁占得多」，不是「具体是哪一块」。
     * @param {{tiers?: Array<{tier:number,count:number}>, raw?: number}|null} composition
     * @returns {Array<object>}
     */
    function compositionChips(composition, t) {
      const tiers = composition?.tiers ?? [];
      const raw = Number(composition?.raw ?? 0);
      const nodes = tiers.map((item) => h('span', {
        key: `t${item.tier}`,
        className: 'tw-tag',
      }, t('composition.tier', { tier: item.tier, count: item.count })));
      if (raw > 0) nodes.push(h('span', { key: 'raw', className: 'tw-chip-raw' }, t('composition.raw', { raw })));
      return nodes;
    }

    function UsageBar({ budget, pressure, observation, composition, t }) {
      const limit = budget.contextWindow;
      if (typeof limit !== 'number' || limit <= 0) {
        return h('div', { className: 'tw-empty' }, t('usage.noWindow'));
      }
      // 轴是整个窗口：固定开销（system + 工具 schema）之后是内容。后端给的目标线 / 触发线
      // 都是「可用预算（窗口 − 固定）× 比例」的 token 数，所以把它们画在 fixed + 阈值的位置。
      const fixedKnown = typeof budget.fixed?.total === 'number';
      const fixed = typeof budget.fixed?.total === 'number' ? budget.fixed.total : 0;
      const content = typeof budget.content === 'number' ? budget.content : budget.total;
      const usable = typeof budget.usable === 'number' ? budget.usable : Math.max(1, limit - fixed);
      const used = Math.min(limit, fixed + content);
      const percent = Math.min(100, (used / limit) * 100);
      const fixedPct = Math.max(0, Math.min(100, (fixed / limit) * 100));
      const triggerAt = typeof budget.triggerTokens === 'number' ? fixed + budget.triggerTokens : null;
      const trigger = triggerAt === null ? null : Math.min(100, (triggerAt / limit) * 100);
      const targetAt = typeof budget.targetTokens === 'number' ? fixed + budget.targetTokens : null;
      const target = targetAt === null ? null : Math.min(100, (targetAt / limit) * 100);
      const over = trigger !== null && percent > trigger;
      const bandFrom = trigger === null ? percent : Math.min(percent, trigger);
      const bandWidth = over || trigger === null ? 0 : Math.max(0, trigger - bandFrom);
      const solid = over ? Math.max(0, trigger - fixedPct) : Math.max(0, percent - fixedPct);
      // 徽章：一眼读出「离危险多远」；数字在轴标签上，这里不重复。
      const badge = trigger === null ? null : over
        ? h('span', { key: 'badge', className: 'tw-badge tw-badge-hot' }, t('usage.over', {
          amount: fmt(Math.max(0, content - budget.triggerTokens)),
        }))
        : h('span', { key: 'badge', className: 'tw-badge tw-badge-calm' }, t('usage.under', {
          amount: fmt(Math.max(0, budget.triggerTokens - content)),
        }));
      const triggerLabel = typeof budget.triggerTokens === 'number'
        ? (typeof budget.triggerRatio === 'number'
          ? t('usage.triggerRatio', { value: fmt(budget.triggerTokens), usable: fmt(usable), ratio: formatPercent(budget.triggerRatio) })
          : t('usage.trigger', { value: fmt(budget.triggerTokens), usable: fmt(usable) }))
        : null;
      const targetLabel = typeof budget.targetTokens === 'number'
        ? (typeof budget.targetRatio === 'number'
          ? t('usage.targetRatio', { value: fmt(budget.targetTokens), usable: fmt(usable), ratio: formatPercent(budget.targetRatio) })
          : t('usage.target', { value: fmt(budget.targetTokens), usable: fmt(usable) }))
        : null;
      const legendItem = (key, swatch, text) => h('li', { key, className: 'tw-legend-item' }, [
        h('span', { key: 's', className: `tw-swatch tw-swatch-${swatch}`, 'aria-hidden': true }),
        h('span', { key: 't' }, text),
      ]);
      const legend = [
        legendItem('content', 'content', t('usage.content', { value: fmt(content) })),
        fixedKnown ? legendItem('fixed', 'fixed', t('usage.fixed', { value: fmt(fixed) })) : null,
        triggerLabel === null ? null : legendItem('trigger', 'trigger', triggerLabel),
        targetLabel === null ? null : legendItem('target', 'target', targetLabel),
      ].filter((item) => item !== null);
      const hot = pressure?.kind === 'commit' && (pressure?.outcome === null || pressure?.outcome === undefined);
      return h('div', { className: 'tw-usage-body' }, [
        h('div', { key: 'top', className: 'tw-usage-top' }, [
          h('div', { key: 'metric', className: 'tw-usage-metric' }, [
            h('span', { key: 'l', className: 'tw-usage-label' }, t('usage.windowUsed')),
            h('span', { key: 'v', className: 'tw-usage-value' }, t('usage.used', { used: fmt(used), limit: fmt(limit) })),
          ]),
          badge,
        ]),
        h('div', { key: 'bar', className: 'tw-gauge' }, [
          fixedPct <= 0 ? null : h('div', {
            key: 'fixed',
            className: 'tw-bar-fixed',
            style: { width: `${fixedPct}%` },
          }),
          trigger === null ? null : h('div', {
            key: 'dead',
            className: 'tw-bar-dead',
            style: { left: `${over ? percent : trigger}%` },
          }),
          bandWidth <= 0 ? null : h('div', {
            key: 'stripes',
            className: 'tw-bar-stripes',
            style: { left: `${bandFrom}%`, width: `${bandWidth}%` },
          }),
          h('div', {
            key: 'real',
            className: 'tw-bar-real',
            style: { left: `${fixedPct}%`, width: `${solid}%` },
          }),
          over ? h('div', {
            key: 'over',
            className: 'tw-bar-over',
            style: { left: `${trigger}%`, width: `${percent - trigger}%` },
          }) : null,
          trigger === null ? null : h('div', {
            key: 'tick-trigger',
            className: 'tw-tick tw-tick-trigger',
            style: { left: `${trigger}%` },
          }),
          target === null ? null : h('div', {
            key: 'tick-target',
            className: 'tw-tick tw-tick-target',
            style: { left: `${target}%` },
          }),
        ]),
        h('ul', { key: 'legend', className: 'tw-legend' }, legend),
        h('div', { key: 'denominator', className: 'tw-footnote' }, fixedKnown
          ? t('usage.denominator', {
            window: fmt(limit), windowExact: exactTokens(limit),
            fixed: fmt(fixed), fixedExact: exactTokens(fixed),
            usable: fmt(usable), usableExact: exactTokens(usable),
          })
          : t('usage.denominatorNoFixed', {
            window: fmt(limit), windowExact: exactTokens(limit),
            usable: fmt(usable), usableExact: exactTokens(usable),
          })),
        h('div', { key: 'verdicts', className: 'tw-verdicts' }, [
          h('div', { key: 'assembly', className: 'tw-verdict' }, [
            h('span', { key: 'l', className: 'tw-v-label' }, t('composition.label')),
            h('span', { key: 'c', className: 'tw-chips' }, compositionChips(composition, t)),
          ]),
          h('div', { key: 'pressure', className: `tw-verdict${hot ? ' hot' : ''}` }, [
            h('span', { key: 'l', className: 'tw-v-label' }, t('pressure.label')),
            h('span', { key: 't', className: 'tw-v-text' }, describePressure(pressure, t)),
          ]),
          h('div', { key: 'observer', className: 'tw-verdict' }, [
            h('span', { key: 'l', className: 'tw-v-label' }, t('observation.label')),
            h('span', { key: 't', className: 'tw-v-text' }, describeObservation(observation, budget, t)),
          ]),
        ]),
      ]);
    }

    function BlockRows({ block, selected, onToggle, t, scope }) {
      const [open, setOpen] = React.useState(false);
      // 失效的块（stale/stranded）与已并入的块同款淡化：还看得见，但一眼知道别再指望它。
      const dimmed = block.status === 'consumed' || block.status === 'stale' || block.status === 'stranded';
      const summaryId = `tw-summary-${scope}-${block.blockId}`;
      return h('li', { key: `${block.blockId}-item`, className: 'tw-block' }, [
        h('div', {
          key: `${block.blockId}-row`,
          className: `tw-row${selected ? ' tw-row-selected' : ''}${dimmed ? ` tw-row-${block.status}` : ''}`,
        }, [
          h('div', { key: 'sel', className: 'tw-col-sel' }, h('label', { className: 'tw-check' }, h('input', {
            type: 'checkbox',
            checked: selected,
            'aria-label': t('block.select', { id: block.blockId }),
            onChange: () => onToggle(block),
          }))),
          h('div', { key: 'id', className: 'tw-col-id' }, [
            h('button', {
              key: 'c',
              type: 'button',
              className: 'tw-expand',
              'aria-expanded': open,
              'aria-controls': summaryId,
              'aria-label': t('block.toggle', { id: block.blockId }),
              onClick: () => setOpen(!open),
            }, [
              h('span', { key: 'id', className: 'tw-id' }, block.blockId),
              h('span', { key: 'chev', className: 'tw-chev', 'aria-hidden': true }),
            ]),
            tierTag(block.tier),
          ]),
          h('div', { key: 'cover', className: 'tw-col-cover' }, t('ledger.covers', { n: block.covers.length })),
          h('div', { key: 'size', className: 'tw-col-size' }, t('ledger.size', { covered: block.coveredLabel, summary: block.summaryLabel })),
          h('div', { key: 'status', className: 'tw-col-status' }, h('span', { className: 'tw-status' }, [
            h('span', { key: 'd', className: `tw-dot tw-dot-${block.status}`, 'aria-hidden': true }),
            statusLabel(block.status, t),
          ])),
        ]),
        open
          ? h('div', { key: `${block.blockId}-body`, className: 'tw-extra' },
            h('div', {
              id: summaryId,
              className: 'tw-summary',
              role: 'region',
              'aria-label': t('block.summaryAria', { id: block.blockId }),
            }, block.summary))
          : null,
      ]);
    }

    function TreeView({ blocks, t }) {
      if (blocks.length === 0) return h('div', { className: 'tw-empty' }, t('tree.empty'));
      const byId = new Map(blocks.map((block) => [block.blockId, block]));
      const childIds = new Set();
      for (const block of blocks) for (const id of block.childBlockIds ?? []) childIds.add(id);
      const roots = blocks.filter((block) => !childIds.has(block.blockId));
      // 塔是自下而上合并出来的：一个块的 children 就是它合并掉的那些块。
      const childrenOf = (block) => (block.childBlockIds ?? [])
        .map((id) => byId.get(id))
        .filter((child) => child !== undefined);
      const render = (block) => {
        const kids = childrenOf(block);
        return h('li', {
          key: `${block.blockId}-${block.tier}`,
          className: childIds.has(block.blockId) ? 'tw-tree-child' : '',
        }, [
          h('span', { key: 'node', className: `tw-node${block.status === 'consumed' ? ' tw-muted' : ''}` }, [
            h('span', { key: 'id', className: 'tw-id' }, block.blockId),
            tierTag(block.tier),
            h('span', { key: 'meta', className: 'tw-muted' }, t('tree.meta', {
              n: block.covers.length,
              covered: block.coveredLabel,
              summary: block.summaryLabel,
            })),
            h('span', { key: 'dot', className: `tw-dot tw-dot-${block.status}`, 'aria-hidden': true }),
          ]),
          kids.length === 0 ? null : h('ul', { key: 'kids' }, kids.map((child) => render(child))),
        ]);
      };
      return h('ul', { className: 'tw-tree', tabIndex: 0, 'aria-label': t('ledger.tower') }, roots.map((block) => render(block)));
    }

    /**
     * 渲染兜底。
     *
     * 面板里任何一处抛错，都变成一段可读的错误文本，而不是整块空白 ——
     * 空白既查不出原因，也看不出是哪一层坏掉的。
     */
    class PanelBoundary extends React.Component {
      constructor(props) {
        super(props);
        this.state = { error: null };
      }

      static getDerivedStateFromError(error) {
        return { error };
      }

      render() {
        const { error } = this.state;
        if (error !== null && error !== undefined) {
          return h('div', { className: 'tw-root' }, [
            h('div', { key: 'h', className: 'tw-err' }, fallbackTranslate('error.render', { message: error?.message ?? String(error) })),
            h('pre', { key: 's', className: 'tw-summary' }, String(error?.stack ?? '').slice(0, 1500)),
          ]);
        }
        return this.props?.children ?? null;
      }
    }

    function SafeTowerView(props) {
      return h(PanelBoundary, null, h(TowerView, props));
    }

    function SafeConfigPanel(props) {
      return h(PanelBoundary, null, h(ConfigPanel, props));
    }

    function Panel({ state, selected, toggle, onAction, busy, error, note, showConfig, onToggleConfig, view, onView, t }) {
      const blocks = state.blocks ?? [];
      const inflight = state.inflight ?? [];
      const sessionId = typeof state.session?.id === 'string' ? state.session.id : '';
      const scope = sessionId.replace(/[^a-zA-Z0-9_-]/g, '') || 'none';
      const usageTitleId = `tw-usage-title-${scope}`;
      const ledgerTitleId = `tw-ledger-title-${scope}`;
      const towerTitleId = `tw-tower-title-${scope}`;
      const chosen = blocks.filter((block) => selected.has(block.blockId));
      const canMerge = chosen.length >= 2
        && new Set(chosen.map((block) => block.tier)).size === 1
        && chosen.every((block) => block.status === 'committed');
      const stats = state.stats ?? {};
      const countOf = (status) => blocks.filter((b) => b.status === status).length;
      const failedCount = countOf('stale') + countOf('stranded');
      const failed = failedCount > 0 ? t('ledger.failed', { n: failedCount }) : '';
      const inflightText = inflight.length > 0 ? t('ledger.inflight', { n: inflight.length }) : '';
      const counts = t('ledger.counts', {
        committed: countOf('committed'),
        consumed: countOf('consumed'),
        dormant: countOf('dormant'),
        failed,
        inflight: inflightText,
      });
      const showLedger = view !== 'tree';
      const showTower = view !== 'list';
      const viewSwitch = h('div', { key: 'seg', className: 'tw-viewseg', role: 'group', 'aria-label': t('view.label') }, [
        h('button', { key: 'all', type: 'button', 'aria-pressed': view === 'both', onClick: () => onView('both') }, t('view.all')),
        h('button', { key: 'list', type: 'button', 'aria-pressed': view === 'list', onClick: () => onView('list') }, t('view.list')),
        h('button', { key: 'tree', type: 'button', 'aria-pressed': view === 'tree', onClick: () => onView('tree') }, t('view.tree')),
      ]);

      const ledgerHead = h('div', { key: 'ledgerHead', className: 'tw-ledger-head' }, [
        h('div', { key: 'titleRow', className: 'tw-ledger-title-row' }, [
          h('h3', { key: 'title', id: ledgerTitleId, className: 'tw-section-title' }, t('ledger.title')),
          showLedger ? h('div', { key: 'tools', className: 'tw-ledger-title-tools' }, [viewSwitch]) : null,
        ]),
        h('div', { key: 'counts', className: 'tw-counts' }, counts),
      ]);
      const towerHead = h('div', { key: 'towerHead', className: 'tw-ledger-head' }, [
        h('div', { key: 'titleRow', className: 'tw-ledger-title-row' }, [
          h('h3', { key: 'title', id: towerTitleId, className: 'tw-section-title' }, t('ledger.tower')),
          showLedger ? null : h('div', { key: 'tools', className: 'tw-ledger-title-tools' }, [viewSwitch]),
        ]),
        showLedger ? null : h('div', { key: 'counts', className: 'tw-counts' }, counts),
      ]);

      const ghostRows = inflight.map((item) => h('li', { key: `ghost-${item.blockId}`, className: 'tw-row tw-row-ghost' }, [
        h('div', { key: 'sel', className: 'tw-col-sel', 'aria-hidden': true }, '·'),
        h('div', { key: 'id', className: 'tw-col-id' }, [
          h('span', { key: 'id', className: 'tw-id' }, item.blockId),
          tierTag(item.tier),
        ]),
        h('div', { key: 'cover', className: 'tw-col-cover' }, t('ledger.covers', { n: item.count })),
        h('div', { key: 'size', className: 'tw-col-size' }, t('ledger.ghostSize', { covered: item.coveredLabel })),
        h('div', { key: 'status', className: 'tw-col-status' }, h('span', { className: 'tw-status' }, [
          h('span', { key: 'd', className: 'tw-dot tw-dot-inflight', 'aria-hidden': true }),
          t('status.inflight'),
        ])),
      ]));

      const tableView = blocks.length === 0 && inflight.length === 0
        ? h('div', { key: 'empty', className: 'tw-empty' }, t('ledger.empty'))
        : h('div', { key: 'wrap', className: 'tw-table-wrap', role: 'region', tabIndex: 0, 'aria-labelledby': ledgerTitleId }, [
          h('div', { key: 'head', className: 'tw-table-head', 'aria-hidden': true }, [
            h('span', { key: 'sel' }, ''),
            h('span', { key: 'id' }, t('ledger.headBlock')),
            h('span', { key: 'cover' }, t('ledger.headCover')),
            h('span', { key: 'size' }, t('ledger.headSize')),
            h('span', { key: 'status' }, t('ledger.headStatus')),
          ]),
          h('ul', { key: 'list', className: 'tw-ledger-list' }, [
            ...blocks.map((block) => h(BlockRows, {
              key: block.blockId,
              block,
              selected: selected.has(block.blockId),
              onToggle: toggle,
              t,
              scope,
            })),
            // 正在总结的块：块号在派发时就定了，所以这里画得出来。虚线行、不可选、不可提交。
            ...ghostRows,
          ]),
        ]);

      const usage = h('section', { key: 'usage', className: 'tw-usage', 'aria-labelledby': usageTitleId }, [
        h('div', { key: 'head', className: 'tw-section-head' }, [
          h('h3', { key: 'title', id: usageTitleId, className: 'tw-section-title' }, t('usage.title')),
        ]),
        h(UsageBar, {
          key: 'bar',
          budget: state.budget ?? {},
          pressure: state.pressure ?? null,
          observation: state.observation ?? null,
          composition: state.composition ?? null,
          t,
        }),
      ]);

      const ledgerPane = showLedger
        ? h('section', { key: 'ledger', className: 'tw-pane tw-ledger', 'aria-labelledby': ledgerTitleId }, [ledgerHead, tableView])
        : null;
      const towerPane = showTower
        ? h('section', { key: 'tower', className: 'tw-pane tw-tower', 'aria-labelledby': towerTitleId }, [
          towerHead,
          h(TreeView, { key: 'tree', blocks, t }),
        ])
        : null;
      const panes = h('div', {
        key: 'panes',
        className: `tw-panes${view === 'both' ? ' tw-panes--both' : ''}`,
      }, [ledgerPane, towerPane]);

      const header = h('header', { key: 'head', className: 'tw-head' }, [
        h('div', { key: 'heading', className: 'tw-heading' }, [
          h('div', { key: 'titleRow', className: 'tw-title-row' }, [
            h('h2', { key: 't', className: 'tw-title' }, showConfig ? t('title.config') : t('title.record')),
            showConfig || sessionId === '' ? null : h('span', {
              key: 'session',
              className: 'tw-session',
              title: sessionId,
            }, [
              h('span', { key: 'label', className: 'tw-session-label' }, t('session.label')),
              h('span', { key: 'id', className: 'tw-session-id' }, sessionId),
            ]),
          ]),
          showConfig ? null : h('div', { key: 'stats', className: 'tw-statline' }, t('stats.line', {
            distilled: stats.distilled ?? 0,
            committed: stats.committed ?? 0,
            served: stats.served ?? 0,
            failures: stats.failures ?? 0,
          })),
        ]),
        h('div', {
          key: 'actions',
          className: 'tw-actions',
          role: 'group',
          'aria-label': t('actions.label'),
          'aria-busy': busy ? true : undefined,
        }, [
          showConfig ? null : h('button', {
            key: 'distill', type: 'button', className: 'tw-btn', disabled: busy,
            onClick: () => onAction({ kind: 'distill' }),
          }, t('actions.distill')),
          showConfig ? null : h('button', {
            key: 'commit', type: 'button', className: 'tw-btn tw-btn-primary', disabled: busy,
            onClick: () => onAction({ kind: 'commit' }),
          }, t('actions.commit')),
          showConfig ? null : h('button', {
            key: 'merge',
            type: 'button',
            className: 'tw-btn',
            disabled: busy || !canMerge,
            title: canMerge ? '' : t('actions.mergeHint'),
            onClick: () => onAction({ kind: 'merge', blockIds: chosen.map((block) => block.blockId) }),
          }, t('actions.merge')),
          showConfig || !busy ? null : h('span', { key: 'busy', className: 'tw-busy', role: 'status' }, t('actions.busy')),
          h('button', {
            key: 'config',
            type: 'button',
            className: 'tw-btn',
            title: showConfig ? t('actions.settingsClose') : t('actions.settingsOpen'),
            onClick: () => onToggleConfig(),
          }, showConfig ? t('actions.back') : t('actions.settings')),
        ]),
      ]);

      return h('div', { className: 'tw-root' }, h('div', { key: 'shell', className: 'tw-shell' }, [
        header,
        error === null ? null : h('div', { key: 'err', className: 'tw-err', role: 'alert' }, error),
        note === null ? null : h('div', { key: 'note', className: 'tw-note', role: 'status' }, note),
        showConfig
          ? h(ConfigPanel, { key: 'config', embedded: true })
          : h(Fragment, null, [usage, panes]),
      ]));
    }

    // ── 配置表单（挂在插件页的 plugins.bundle.config 槽上） ──────────────
    function ConfigField({ field, value, options, dirty, presetText, busy, onChange, onReset }) {
      const isBool = field.type === 'bool';
      const isText = field.type === 'text';
      const isSelect = field.type === 'select';
      const isTextarea = field.type === 'textarea';
      // 选了预设时，文本框换成「只读展示那段预设」；只有自定义档才可编辑。
      const showingPreset = isTextarea && typeof presetText === 'string';
      const blocked = busy;
      const percent = field.type === 'ratio' && typeof value === 'number' && Number.isFinite(value)
        ? `（= ${formatPercent(value)}）`
        : '';
      const current = showingPreset ? presetText : (value === undefined || value === null ? '' : String(value));
      // 目录里没有当前值（例如旧的手填值、或 provider 暂时不可用）也要能看见，别默默显示成第一项。
      const choices = (options ?? []).slice();
      if (isSelect && choices.every((option) => option.value !== current)) {
        choices.push({ value: current, label: current === '' ? '跟随当前会话' : `${current}（目录里没有）` });
      }

      const control = isBool
        ? h('input', {
          type: 'checkbox',
          checked: value === true,
          disabled: blocked,
          onChange: (event) => onChange(event.target.checked),
        })
        : isSelect
          ? h('select', {
            className: 'tw-cfg-input tw-cfg-select',
            value: current,
            disabled: blocked,
            onChange: (event) => onChange(event.target.value),
          }, choices.map((option) => h('option', { key: option.value, value: option.value }, option.label)))
          : isTextarea
            ? h('textarea', {
              className: `tw-cfg-input tw-cfg-textarea${showingPreset ? ' tw-cfg-readonly' : ''}`,
              rows: field.rows ?? 6,
              value: current,
              readOnly: showingPreset,
              disabled: blocked,
              placeholder: field.placeholder ?? '',
              onChange: (event) => onChange(event.target.value),
            })
            : h('input', {
              className: `tw-cfg-input${isText ? ' tw-cfg-input-wide' : ''}`,
              type: isText ? 'text' : 'number',
              value: current,
              min: field.min,
              max: field.max,
              step: field.step,
              disabled: blocked,
              onChange: (event) => onChange(event.target.value),
            });

      return h('div', { className: 'tw-cfg-field', 'data-field': field.key }, [
        h('div', { key: 'label', className: 'tw-cfg-label' }, [
          field.label,
          showingPreset ? h('span', { key: 'preset', className: 'tw-cfg-badge' }, '预设（只读）') : null,
          dirty ? h('span', { key: 'badge', className: 'tw-cfg-badge' }, '未保存') : null,
          field.override && !dirty && !showingPreset ? h('span', { key: 'ov', className: 'tw-cfg-badge' }, '已自定义') : null,
        ]),
        h('div', { key: 'body', className: 'tw-cfg-body' }, [
          h('div', { key: 'row', style: { display: 'flex', alignItems: isTextarea ? 'flex-start' : 'center', gap: 8, flexWrap: 'wrap' } }, [
            control,
            h('span', { key: 'unit', className: 'tw-muted', style: { fontSize: 11 } },
              [percent, field.unit ?? ''].filter(Boolean).join(' ')),
            field.override && !showingPreset
              ? h('button', {
                key: 'reset',
                className: 'tw-btn',
                style: { padding: '1px 6px', fontSize: 11 },
                disabled: blocked,
                onClick: () => onReset(field.key),
              }, '恢复默认')
              : null,
          ]),
          h('div', { key: 'hint', className: 'tw-cfg-hint' }, field.hint ?? ''),
        ]),
      ]);
    }

    function ConfigPanel(props) {
      // 嵌在「压缩」面板里时，外层已经有标题和返回按钮，这里不再重复一行标题。
      const embedded = props?.embedded === true;
      const [data, setData] = React.useState(null);
      const [draft, setDraft] = React.useState({});
      const [error, setError] = React.useState(null);
      const [note, setNote] = React.useState(null);
      const [busy, setBusy] = React.useState(false);
      // 思考等级的候选项（按所选观察者模型动态取，见下方 effect）。state 放这里、
      // fetch 放数据钩子之后，两态（加载/数据）的钩子顺序保持完全一致。
      const [efforts, setEfforts] = React.useState([]);

      const refresh = React.useCallback(() => {
        loadConfig()
          .then((next) => { setData(next); setDraft({}); setError(null); })
          .catch((cause) => setError(String(cause?.message ?? cause)));
      }, []);

      React.useEffect(() => { refresh(); }, [refresh]);

      React.useEffect(() => {
        if (note === null) return undefined;
        const timer = setTimeout(() => setNote(null), 8000);
        return () => clearTimeout(timer);
      }, [note]);

      const fields = React.useMemo(
        () => (data?.groups ?? []).flatMap((group) => group.fields.map((field) => ({ ...field, group: group.title }))),
        [data],
      );
      const byKey = React.useMemo(() => new Map(fields.map((field) => [field.key, field])), [fields]);
      const valueOf = (field) => (Object.hasOwn(draft, field.key) ? draft[field.key] : field.value);

      // 思考等级的候选按所选观察者模型动态取（各模型支持的档位不同，
      // glm-5.3 是 low/high/max，qwen3.8 是 low/medium/xhigh，硬编码枚举必然配错）。
      // 没选定模型（跟随会话）时只有空档；取不到目录就退化成空列表，不挡配置页。
      const effortPair = Object.hasOwn(draft, 'observerProvider') ? draft.observerProvider : byKey.get('observerProvider')?.value;
      const effortModelRaw = Object.hasOwn(draft, 'observerModel') ? draft.observerModel : byKey.get('observerModel')?.value;
      const effortProvider = typeof effortPair === 'string' ? effortPair : '';
      const effortModel = typeof effortModelRaw === 'string' ? effortModelRaw : '';
      React.useEffect(() => {
        if (effortProvider === '' || effortModel === '') {
          setEfforts((previous) => (previous.length === 0 ? previous : []));
          return undefined;
        }
        let cancelled = false;
        fetch(`/tower/efforts?provider=${encodeURIComponent(effortProvider)}&model=${encodeURIComponent(effortModel)}`, { headers: { accept: 'application/json' } })
          .then((response) => response.json())
          .then((body) => { if (!cancelled && Array.isArray(body?.efforts)) setEfforts(body.efforts); })
          .catch(() => { if (!cancelled) setEfforts([]); });
        return () => { cancelled = true; };
      }, [effortProvider, effortModel]);

      if (data === null) {
        return h('div', { className: 'tw-cfg' }, error === null ? '加载中…' : h('div', { className: 'tw-err' }, error));
      }

      const dirty = Object.keys(draft).length > 0;

      // 模型下拉的候选来自宿主的模型目录（服务端汇总后随配置一起下发）。
      const catalog = data.catalog ?? { providers: [], models: [] };
      const optionValue = (key) => {
        const field = byKey.get(key);
        if (field === undefined) return '';
        const raw = Object.hasOwn(draft, key) ? draft[key] : field.value;
        return raw === undefined || raw === null ? '' : String(raw);
      };
      const optionsFor = (field) => {
        // 固定候选项（例如提示词三档）直接来自字段元数据。
        if (Array.isArray(field.options)) return field.options.map((option) => ({ value: option.value, label: option.label }));
        if (field.source === 'provider') {
          return [
            { value: '', label: '跟随当前会话' },
            ...(catalog.providers ?? []).map((provider) => ({
              value: provider.id,
              label: provider.name === provider.id ? provider.id : `${provider.name}（${provider.id}）`,
            })),
          ];
        }
        if (field.source === 'effort') {
          return [
            { value: '', label: '默认（Default）' },
            ...efforts.map((item) => ({ value: item.id, label: item.name === item.id ? item.id : `${item.name}（${item.id}）` })),
          ];
        }
        const provider = field.pairKey === undefined ? '' : optionValue(field.pairKey);
        const models = (catalog.models ?? []).filter((model) => provider === '' || model.provider === provider);
        return [
          { value: '', label: '跟随当前会话' },
          ...models.map((model) => ({
            value: model.id,
            label: provider === ''
              ? `${model.provider} / ${model.name === model.id ? model.id : model.name}`
              : (model.name === model.id ? model.id : model.name),
          })),
        ];
      };

      /**
       * 这个输入框此刻该以只读方式展示哪段预设正文。
       * 返回字符串 = 只读展示它；返回 null = 可编辑（自定义档，或本来就不是提示词字段）。
       */
      const presetTextFor = (field) => {
        if (field.modeKey === undefined || field.presetFor === undefined) return null;
        const presetKey = field.presetFor[optionValue(field.modeKey)];
        if (presetKey === undefined) return null;
        const text = data.presets?.[presetKey];
        return typeof text === 'string' ? text : null;
      };

      const change = (field, value) => {
        // 从预设切到「自定义」时，把刚才只读展示的那段正文复制进草稿，
        // 用户是在一份已知可用的文本上改，而不是对着空白框重写。
        const prefill = {};
        if (field.targetKey !== undefined && value === 'custom') {
          const target = byKey.get(field.targetKey);
          const presetKey = target?.presetFor?.[optionValue(field.key)];
          const text = presetKey === undefined ? '' : (data.presets?.[presetKey] ?? '');
          if (text !== '' && optionValue(field.targetKey) === '') prefill[field.targetKey] = text;
        }
        setDraft((previous) => {
          const next = { ...previous, [field.key]: value, ...prefill };
          if (field.source === 'provider') {
            // 换了 provider，旧的 model 未必还在目录里：退回「跟随会话」，让用户重选。
            for (const other of fields) if (other.pairKey === field.key) next[other.key] = '';
          } else if (field.source === 'model' && field.pairKey !== undefined && value !== '') {
            // 从「全部模型」里挑，就把 provider 一起定下来，避免存出半截路由。
            const picked = (catalog.models ?? []).find((model) => model.id === value);
            if (picked !== undefined) next[field.pairKey] = picked.provider;
          }
          // 换了观察者模型，旧档位未必在新模型的目录里：退回「默认」，让候选重新生成。
          if (field.source === 'model') {
            for (const other of fields) if (other.pairKey === field.key) next[other.key] = '';
          }
          return next;
        });
      };

      const save = () => {
        const patch = {};
        for (const [key, raw] of Object.entries(draft)) {
          const field = byKey.get(key);
          if (field === undefined) continue;
          if (field.type === 'bool') patch[key] = raw === true;
          else if (field.type === 'text' || field.type === 'select' || field.type === 'textarea') patch[key] = String(raw ?? '');
          else {
            const numeric = typeof raw === 'number' ? raw : Number(String(raw).trim());
            if (!Number.isFinite(numeric)) {
              setError(`「${field.label}」不是有效数字`);
              return;
            }
            patch[key] = numeric;
          }
        }
        setBusy(true);
        setError(null);
        writeConfig({ patch })
          .then((next) => {
            setData(next);
            setDraft({});
            setNote('已保存，立即生效');
          })
          .catch((cause) => setError(String(cause?.message ?? cause)))
          .finally(() => setBusy(false));
      };

      const resetOne = (key) => {
        setBusy(true);
        setError(null);
        writeConfig({ reset: [key] })
          .then((next) => {
            setData(next);
            setDraft((previous) => {
              const copy = { ...previous };
              delete copy[key];
              return copy;
            });
            setNote('已恢复 profile 里的值');
          })
          .catch((cause) => setError(String(cause?.message ?? cause)))
          .finally(() => setBusy(false));
      };

      return h('div', { className: 'tw-cfg' }, [
        h('div', { key: 'head', className: 'tw-cfg-head' }, [
          h('span', { key: 't', className: 'tw-title' }, embedded ? '' : '压缩参数'),
          h('span', { key: 'sp', style: { flex: 1 } }),
          h('button', {
            key: 'save',
            className: 'tw-btn tw-btn-primary',
            disabled: busy || !dirty,
            onClick: save,
          }, busy ? '保存中…' : dirty ? `保存 ${Object.keys(draft).length} 项` : '保存'),
          h('button', {
            key: 'reload',
            className: 'tw-btn',
            disabled: busy,
            onClick: refresh,
          }, '重新读取'),
        ]),
        h('div', { key: 'path', className: 'tw-cfg-path' }, `覆盖层写入 ${data.path}`),
        error === null ? null : h('div', { key: 'err', className: 'tw-err' }, error),
        note === null ? null : h('div', { key: 'note', className: 'tw-note' }, note),
        data.problem === undefined || data.problem === null
          ? null
          : h('div', { key: 'problem', className: 'tw-err' }, data.problem),
        ...(data.groups ?? []).map((group) => h('div', { key: group.title, className: 'tw-cfg-group' }, [
          h('div', { key: 'title', className: 'tw-cfg-group-title' }, group.title),
          ...group.fields.map((field) => h(ConfigField, {
            key: field.key,
            field,
            options: optionsFor(field),
            value: valueOf(field),
            dirty: Object.hasOwn(draft, field.key),
            presetText: presetTextFor(field),
            busy,
            onChange: (value) => change(field, value),
            onReset: resetOne,
          })),
        ])),
        h('div', { key: 'foot', className: 'tw-cfg-hint' },
          '优先级：这里写的值 > profile 里 cordis.patch.yml 的 config > 内置默认。保存后立刻生效，不需要重启。'),
      ]);
    }

    function TowerView(props) {
      const t = translator(props?.t);
      const hostSessionId = typeof props?.sessionId === 'string' && props.sessionId.length > 0 ? props.sessionId : null;
      const [state, setState] = React.useState(null);
      const [error, setError] = React.useState(null);
      const [busy, setBusy] = React.useState(false);
      const [selected, setSelected] = React.useState(() => new Set());
      const [note, setNote] = React.useState(null);
      /** 面板内切换：压缩记录 ⟷ 压缩参数（右上角「设置」） */
      const [showConfig, setShowConfig] = React.useState(false);
      /** 块的镜头：总览（账本 + 塔结构）⟷ 只账本 ⟷ 只塔结构。必须排在 showConfig 之后 —— test/client.mjs 按索引抓钩子。 */
      const [view, setView] = React.useState('both');
      /** 目标会话没在引擎里打开（宿主只读投影）：显示提示而不是红字报错。 */
      const [closed, setClosed] = React.useState(null);

      const refresh = React.useCallback(() => {
        loadState(hostSessionId)
          .then((next) => { setState(next); setError(null); setClosed(null); })
          .catch((cause) => {
            // 只是查看历史对话：宿主读投影、会话还没恢复活跃——这是常态，给出人话提示。
            // 面板的 3 秒轮询继续，会话一旦打开（发出一条消息）就自动恢复显示。
            if (cause?.kind === 'session-not-open' || cause?.kind === 'no-live-session') {
              setState(null);
              setClosed({ code: cause.kind, hint: cause?.hint });
              setError(null);
              return;
            }
            setError(t('error.load', { message: String(cause?.message ?? cause) }));
          });
      }, [hostSessionId, t]);

      React.useEffect(() => {
        refresh();
        const timer = setInterval(refresh, REFRESH_MS);
        return () => clearInterval(timer);
      }, [refresh]);

      // 提示只用来回一句「已排队」，过一会儿自己消失，避免看起来像状态。
      React.useEffect(() => {
        if (note === null) return undefined;
        const timer = setTimeout(() => setNote(null), 20000);
        return () => clearTimeout(timer);
      }, [note]);

      const toggle = React.useCallback((block) => {
        setSelected((previous) => {
          const next = new Set(previous);
          if (next.has(block.blockId)) next.delete(block.blockId);
          else next.add(block.blockId);
          return next;
        });
      }, []);

      const onAction = React.useCallback((action) => {
        setBusy(true);
        setNote(null);
        runAction({ ...action, sessionId: state?.session?.id ?? hostSessionId ?? undefined })
          .then((result) => {
            setSelected(new Set());
            if (action.kind === 'merge') {
              setNote(result?.blockId === undefined || result?.blockId === null
                ? t('note.mergedGeneric')
                : t('note.merged', { blockId: String(result.blockId) }));
            } else if (action.kind === 'distill') {
              setNote(t('note.distilled'));
            } else if (action.kind === 'commit') {
              setNote(result?.queued === true ? t('note.commitQueued') : t('note.commitNoTurn'));
            } else {
              setNote(typeof result?.message === 'string' ? result.message : null);
            }
            refresh();
          })
          .catch((cause) => setError(t('error.action', { message: String(cause?.message ?? cause) })))
          .finally(() => setBusy(false));
      }, [state, hostSessionId, refresh, t]);

      // 钩子必须全部在早退之前：第一次渲染 state 还是 null，若这一行放在 return 之后，
      // 数据到位后的第二次渲染就会多出一个钩子，React 直接报 #310（Rendered more hooks…）。
      const onToggleConfig = React.useCallback(() => setShowConfig((previous) => !previous), []);

      if (state === null) {
        if (closed !== null) {
          const message = typeof closed === 'string'
            ? closed
            : closed?.code === 'session-not-open'
              ? t('closed.sessionNotOpen')
              : closed?.code === 'no-live-session'
                ? t('closed.noLiveSession')
                : (typeof closed?.hint === 'string' && closed.hint.length > 0 ? closed.hint : t('closed.noLiveSession'));
          return h('div', { className: 'tw-root' }, h('div', { key: 'shell', className: 'tw-shell' }, [
            h('div', { key: 'hint', className: 'tw-state', role: 'status' }, message),
            h('div', { key: 'follow', className: 'tw-empty' }, t('closed.follow')),
          ]));
        }
        return h('div', { className: 'tw-root' }, h('div', { key: 'shell', className: 'tw-shell' },
          error === null
            ? h('div', { key: 'loading', className: 'tw-state', role: 'status' }, t('loading'))
            : h('div', { key: 'err', className: 'tw-err', role: 'alert' }, error)));
      }

      return h(Panel, { state, selected, toggle, onAction, busy, error, note, showConfig, onToggleConfig, view, onView: setView, t });
    }

    function apply(ctx) {
      ctx.effect(() => ensureStyle(), `${NS}: styles`);
      const t = typeof ctx.locale?.bind === 'function' ? ctx.locale.bind(NS) : fallbackTranslate;
      if (typeof ctx.locale?.register === 'function') {
        ctx.effect(() => ctx.locale.register(NS, { zh: TEXT.zh, en: TEXT.en }), `${NS}: dictionaries`);
      }
      // `conversation.view` 的 owner props 里没有 sessionId（只有 inspectCall / viewRequest /
      // openView / completeViewRequest），所以用注册项自带的 inject(sessionId) 把会话号
      // 补进组件 props —— 官方 trajectory 视图就是这么拿的。
      ctx.slots.inject('conversation.view', () => ctx.slots.register({
        name: 'conversation.view',
        id: 'tower',
        order: 40,
        locale: NS,
        label: () => t('tab'),
        inject: (sessionId) => ({ sessionId }),
      }, SafeTowerView));

      // 插件页的配置表单：keyed 槽，键是 profile 里列的 bundle 包名。
      ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
        name: 'plugins.bundle.config',
        key: 'dsh-compaction-tower',
        locale: NS,
        label: () => t('title.config'),
        inject: () => ({}),
      }, SafeConfigPanel));
    }

    return { apply, inject, TowerView, ConfigPanel };
  },
});
