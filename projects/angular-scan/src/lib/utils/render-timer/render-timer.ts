/** Measures how long Angular works on each component in one run */
export interface RenderTimer {
  runStart(): void;
  /** Call when the run ends. Returns its time in ms, without our own work */
  runEnd(): number;
  /** Call when Angular starts to check a component */
  start(): void;
  /** Call when Angular is done with the component */
  end(instance: object | null): void;
  /** Runs our own work, and keeps its time out of the numbers */
  skip(work: () => void): void;
  /** The time of a component in this run, without its child components */
  msOf(instance: object): number;
}

interface Frame {
  startedAt: number;
  /** Time of the child components and of our own work */
  notMine: number;
}

export function createRenderTimer(now: () => number = () => performance.now()): RenderTimer {
  // One frame per component that Angular is in right now. A child is on top of its parent
  let stack: Frame[] = [];
  const ms = new Map<object, number>();
  let runStartedAt = 0;
  let skipped = 0;

  return {
    runStart() {
      stack = [];
      ms.clear();
      skipped = 0;
      runStartedAt = now();
    },

    runEnd() {
      return now() - runStartedAt - skipped;
    },

    start() {
      stack.push({ startedAt: now(), notMine: 0 });
    },

    end(instance) {
      const frame = stack.pop();
      if (!frame) return;
      const total = now() - frame.startedAt;
      const parent = stack.at(-1);
      if (parent) parent.notMine += total;
      // A new component is created and then updated in the same run, so add them up
      if (instance) ms.set(instance, (ms.get(instance) ?? 0) + total - frame.notMine);
    },

    skip(work) {
      const startedAt = now();
      try {
        work();
      } finally {
        const took = now() - startedAt;
        skipped += took;
        const frame = stack.at(-1);
        if (frame) frame.notMine += took;
      }
    },

    msOf(instance) {
      return ms.get(instance) ?? 0;
    },
  };
}
