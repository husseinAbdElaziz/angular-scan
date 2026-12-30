import {
  createBindingTracker,
  type BindingTracker,
} from '../../../angular-scan/src/lib/utils/binding-tracker/binding-tracker';
import { createWhyTracker } from '../../../angular-scan/src/lib/utils/why-tracker/why-tracker';
import {
  connectAgentBridge,
  isLocalOrigin,
} from '../../../angular-scan/src/lib/utils/agent-bridge/agent-bridge';
import {
  registerAgentTools,
  toScanReport,
} from '../../../angular-scan/src/lib/utils/agent-tools/agent-tools';
import type { ScanReport } from '../../../angular-scan/src/lib/models/ScanReport';
import { PROFILER_EVENTS as PE } from '../../../angular-scan/src/lib/models/ProfilerEvents';
import { readComponentFacts } from '../../../angular-scan/src/lib/utils/component-facts/component-facts';
import { createRenderTimer } from '../../../angular-scan/src/lib/utils/render-timer/render-timer';
import { createRunLog } from '../../../angular-scan/src/lib/utils/run-log/run-log';
import type { ComponentReport, Fps, PageOutbound } from '@shared/messages';
import { NS } from '@shared/messages';
import { groupComponents } from '@shared/group';
import { getNgDebugApi, type NgDebugApi } from '@shared/detection';
import type { ScanOptions, TickSummary } from '@shared/settings';
import { FpsMeter } from './fps-meter';
import { askExtensionToAllow } from './mcp-allow';
import { Overlay } from './overlay';
import { resolveSourceLocation } from './source-location';
import { refreshSourceMapIndex, resolveFromSourceMap } from './source-map-resolver';
import { Tracker, type ComponentEntry } from './tracker';

const RPS_WINDOW_MS = 5000;
const PEAK_WINDOW_MS = 1000;
const HIGHLIGHT_DURATION_MS = 1500;
const PRUNE_EVERY_TICKS = 50;

export class Scanner {
  private readonly tracker = new Tracker();
  private readonly overlay = new Overlay();
  private readonly fpsMeter = new FpsMeter();
  private observer: MutationObserver | null = null;
  private mutatedNodes = new Set<Node>();
  private tickInstances = new Set<object>();
  private bindings: BindingTracker | null = null;
  private readonly why = createWhyTracker();
  private readonly timer = createRenderTimer();
  private readonly runs = createRunLog();
  private paused = false;
  private inTick = false;
  private inSync = false;
  private removeProfiler: (() => void) | null = null;
  private removeAgentTools: (() => void) | null = null;
  private closeAgentBridge: (() => void) | null = null;
  private ng: NgDebugApi | null = null;
  private tickId = 0;
  private options: ScanOptions;

  constructor(options: ScanOptions) {
    this.options = options;
    this.overlay.setDuration(options.flashDurationMs);
    this.overlay.setComponents(() => this.tracker.list());
  }

  start(): boolean {
    if (this.removeProfiler) return true;
    const ng = getNgDebugApi();
    if (!ng) return false;
    this.ng = ng;
    this.bindings = createBindingTracker(ng);
    this.overlay.setFlashEnabled(this.options.showOverlay);
    this.overlay.setBadgesEnabled(this.options.showBadges);
    this.overlay.setHeatmapEnabled(this.options.showHeatmap);
    this.fpsMeter.start();
    this.observer = new MutationObserver((records) => {
      for (const r of records) {
        this.mutatedNodes.add(r.target);
        r.addedNodes.forEach((n) => this.mutatedNodes.add(n));
        r.removedNodes.forEach((n) => this.mutatedNodes.add(n));
      }
    });
    this.removeProfiler = ng.ɵsetProfiler(this.profilerCallback);
    this.removeAgentTools = registerAgentTools(window, this.agentApi);
    this.connectBridge();
    // Some builds don't say in which file a component is, so we read the source maps too
    refreshSourceMapIndex(true);
    this.seedExisting(ng);
    return true;
  }

  // Components that are already on the page don't render until something happens
  // So add them now with zero renders, or the list would be empty
  private seedExisting(ng: NgDebugApi): void {
    for (const el of document.body.querySelectorAll('*')) {
      let instance: object | null = null;
      try {
        instance = ng.getComponent(el);
      } catch {
        continue;
      }
      if (!instance) continue;
      const name = componentName(instance);
      const sourceLocation = resolveSourceLocation(instance, ng);
      this.tracker.ensure(instance, el, name, sourceLocation);
      this.why.remember(instance);
    }
  }

  stop(): void {
    this.removeProfiler?.();
    this.removeProfiler = null;
    this.removeAgentTools?.();
    this.removeAgentTools = null;
    this.closeAgentBridge?.();
    this.closeAgentBridge = null;
    this.observer?.disconnect();
    this.observer = null;
    this.mutatedNodes.clear();
    this.tickInstances.clear();
    this.bindings = null;
    this.inTick = false;
    this.inSync = false;
    this.overlay.disable();
    this.fpsMeter.stop();
  }

  setOptions(patch: Partial<ScanOptions>): void {
    const before = this.options;
    const wasEnabled = before.enabled;
    this.options = { ...before, ...patch };
    if (patch.flashDurationMs != null) this.overlay.setDuration(patch.flashDurationMs);
    if (patch.showOverlay != null)
      this.overlay.setFlashEnabled(patch.showOverlay && !!this.removeProfiler);
    if (patch.showBadges != null)
      this.overlay.setBadgesEnabled(patch.showBadges && !!this.removeProfiler);
    if (patch.showHeatmap != null)
      this.overlay.setHeatmapEnabled(patch.showHeatmap && !!this.removeProfiler);
    // The extension sends all options every time, so look at what really changed
    // A new connection for nothing would lose the question an agent just asked
    if (this.options.mcp !== before.mcp || this.options.mcpPort !== before.mcpPort)
      this.reconnectMcp();
    if (patch.enabled != null && patch.enabled !== wasEnabled) {
      if (patch.enabled) this.start();
      else this.stop();
    }
  }

  /** Connects now, the next try by itself can be 30 seconds away */
  reconnectMcp(): void {
    if (!this.removeProfiler) return;
    this.closeAgentBridge?.();
    this.connectBridge();
  }

  reset(): void {
    this.tracker.reset();
    this.runs.reset();
    this.fpsMeter.reset();
  }

  /** Keeps the numbers as they are, until it is called again with `false` */
  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.ng || !this.removeProfiler) return;
    if (paused) {
      this.fpsMeter.stop();
    } else {
      this.fpsMeter.start();
      // The fields changed in the meantime, so remember the new values
      this.seedExisting(this.ng);
    }
  }

  fps(): Fps {
    return this.fpsMeter.read();
  }

  report(): ComponentReport[] {
    const now = performance.now();
    // Lazy routes load new files, so look for them again
    refreshSourceMapIndex();
    return this.tracker.list().map((e) => ({
      id: e.id,
      name: e.name,
      renders: e.renders,
      wasted: e.wasted,
      newCopies: [...e.newCopies],
      why: [...e.why.values()].sort((a, b) => b.count - a.count),
      rps5s: computeRecentRate(e.timestamps, now, RPS_WINDOW_MS),
      rpsPeak: computePeakRate(e.timestamps, PEAK_WINDOW_MS),
      // Angular's own file info wins, if the build has it
      // Don't save the source map result in the entry, a better file can show up later
      sourceLocation: e.sourceLocation ?? resolveFromSourceMap(e.name),
    }));
  }

  private readonly agentApi = {
    getReport: (): ScanReport => this.agentReport(),
    // A stopped recording belongs to the user, an agent must not empty it
    reset: (): void => {
      if (!this.paused) this.reset();
    },
  };

  private connectBridge(): void {
    // A site that is not local gets in only after the extension tells the server that the user allowed it
    const beforeConnect = isLocalOrigin(window.location.origin) ? undefined : askExtensionToAllow;
    this.closeAgentBridge = connectAgentBridge(
      window,
      this.agentApi,
      this.options.mcp && { port: this.options.mcpPort },
      beforeConnect,
    );
  }

  /** The report for AI agents: one row per component, most wasted first */
  private agentReport(): ScanReport {
    const ng = this.ng;
    const components = groupComponents(this.report())
      // After a reset the list still has the components that did not render since
      .filter((group) => group.renders > 0)
      .sort((a, b) => b.wasted - a.wasted || b.renders - a.renders)
      .map((group) => {
        const copies = group.ids
          .map((id) => this.tracker.byIdLookup(id))
          .filter((entry) => entry !== undefined);
        const hosts = copies.map((entry) => entry.host);
        return {
          name: group.name,
          copies: group.ids.length,
          renders: group.renders,
          wasted: group.wasted,
          ms: copies.reduce((sum, entry) => sum + entry.ms, 0),
          wastedMs: copies.reduce((sum, entry) => sum + entry.wastedMs, 0),
          newCopies: group.newCopies,
          why: group.why,
          ...(ng ? readComponentFacts(ng, hosts) : { parents: [] }),
          source: group.source,
        };
      });
    const report = toScanReport('extension', components, this.runs.read());
    // Nothing is counted while paused, so the agent must know
    return this.paused ? { ...report, paused: true } : report;
  }

  highlight(componentIds: string[]): void {
    const entries = componentIds
      .map((id) => this.tracker.byIdLookup(id))
      .filter((entry): entry is ComponentEntry => !!entry?.host.isConnected);
    entries[0]?.host.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    for (const entry of entries) this.overlay.pulse(entry, HIGHLIGHT_DURATION_MS);
  }

  private profilerCallback = (event: number, instance: object | null, context?: unknown): void => {
    const ng = this.ng;
    const observer = this.observer;
    if (!ng || !observer) return;
    switch (event) {
      case PE.ChangeDetectionStart: {
        if (this.inTick || this.paused) return;
        this.inTick = true;
        this.mutatedNodes.clear();
        this.tickInstances.clear();
        this.bindings?.clear();
        this.why.clear();
        observer.observe(document.body, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true,
        });
        this.timer.runStart();
        return;
      }
      case PE.OutputStart:
        // A listener inside a run did not start that run
        if (!this.inTick && !this.paused) this.runs.listener(context);
        return;
      // Angular checks everything a second time in dev mode. Only the first time counts
      case PE.ComponentStart:
        if (this.inSync) this.timer.start();
        return;
      case PE.ComponentEnd:
        if (this.inSync) this.timer.end(instance);
        return;
      case PE.ChangeDetectionSyncStart:
        // Not while paused, or the components checked in that time would stay in memory
        this.inSync = this.inTick;
        return;
      case PE.ChangeDetectionSyncEnd:
        this.inSync = false;
        return;
      case PE.TemplateCreateStart:
        if (instance) this.bindings?.created(instance);
        return;
      case PE.TemplateUpdateStart:
        if (this.inSync && instance) {
          this.tickInstances.add(instance);
          this.timer.skip(() => this.bindings?.beforeUpdate(instance));
        }
        return;
      case PE.ChangeDetectionEnd: {
        if (!this.inTick) return;
        // Stop the clock first, so our own work below is not counted
        const durationMs = this.timer.runEnd();
        this.inTick = false;
        this.inSync = false;
        const pending = observer.takeRecords();
        for (const r of pending) {
          this.mutatedNodes.add(r.target);
          r.addedNodes.forEach((n) => this.mutatedNodes.add(n));
          r.removedNodes.forEach((n) => this.mutatedNodes.add(n));
        }
        observer.disconnect();
        this.flush(durationMs);
        return;
      }
      default:
        return;
    }
  };

  private flush(durationMs: number): void {
    const ng = this.ng;
    if (!ng || !this.bindings) return;
    const now = performance.now();
    const mutatedHosts = buildMutatedHosts(this.mutatedNodes, document.body, ng);
    let rendered = 0;
    let unnecessary = 0;
    let wastedMs = 0;
    let checked = 0;
    for (const instance of this.tickInstances) {
      let host: Element | null = null;
      try {
        host = ng.getHostElement(instance);
      } catch {
        continue;
      }
      // With `@if (expr; as x)` Angular can send a directive on an <ng-template> here
      // Its host is a comment node, not an Element
      if (!(host instanceof Element)) continue;
      checked++;
      const name = componentName(instance);
      const sourceLocation = resolveSourceLocation(instance, ng);
      const entry = this.tracker.ensure(instance, host, name, sourceLocation);
      const ms = this.timer.msOf(instance);
      entry.renders++;
      entry.ms += ms;
      this.tracker.recordRender(entry, now);
      const { didWork: isRender, newCopies } = this.bindings.check(instance, host, mutatedHosts);
      newCopies.forEach((input) => entry.newCopies.add(input));
      for (const reason of this.why.explain(instance, isRender))
        this.tracker.recordWhy(entry, reason);
      if (isRender) {
        rendered++;
      } else {
        unnecessary++;
        wastedMs += ms;
        entry.wasted++;
        entry.wastedMs += ms;
      }
      this.overlay.flash(entry, isRender ? 'render' : 'wasted');
      if (this.options.log) {
        // eslint-disable-next-line no-console
        console.log('[angular-scan]', name, entry.renders, isRender ? 'render' : 'wasted');
      }
    }
    this.runs.add({ ms: durationMs, renders: checked, wasted: unnecessary, wastedMs });
    this.tickId++;
    if (this.tickId % PRUNE_EVERY_TICKS === 0) this.tracker.prune();
    const summary: TickSummary = {
      tickId: this.tickId,
      checked,
      rendered,
      unnecessary,
      durationMs,
    };
    emit({ ns: NS, dir: 'out', cmd: 'tick', payload: summary });
  }
}

function buildMutatedHosts(nodes: Set<Node>, body: Element, ng: NgDebugApi): Set<Element> {
  const hosts = new Set<Element>();
  for (const node of nodes) {
    let current: Node | null = node;
    while (current && current !== body) {
      if (current instanceof Element) {
        try {
          if (ng.getComponent(current)) {
            hosts.add(current);
            break;
          }
        } catch {
          // The node is gone
        }
      }
      current = current.parentNode;
    }
  }
  return hosts;
}

function componentName(instance: object): string {
  return instance.constructor?.name ?? 'Anonymous';
}

function computeRecentRate(timestamps: number[], now: number, windowMs: number): number {
  if (timestamps.length === 0) return 0;
  const cutoff = now - windowMs;
  let count = 0;
  for (let i = timestamps.length - 1; i >= 0; i--) {
    if (timestamps[i] >= cutoff) count++;
    else break;
  }
  return +(count / (windowMs / 1000)).toFixed(2);
}

function computePeakRate(timestamps: number[], windowMs: number): number {
  if (timestamps.length === 0) return 0;
  let peak = 0;
  let head = 0;
  for (let tail = 0; tail < timestamps.length; tail++) {
    while (timestamps[tail] - timestamps[head] > windowMs) head++;
    const span = tail - head + 1;
    if (span > peak) peak = span;
  }
  return +(peak / (windowMs / 1000)).toFixed(2);
}

function emit(msg: PageOutbound): void {
  window.postMessage(msg, window.location.origin);
}

// re-export for typecheck
export type { ComponentEntry };
