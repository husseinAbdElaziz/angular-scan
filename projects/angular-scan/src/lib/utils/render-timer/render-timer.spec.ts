import { createRenderTimer } from './render-timer';

/** A clock that the test moves by hand */
function makeClock() {
  let time = 0;
  return { now: () => time, wait: (ms: number) => (time += ms) };
}

describe('createRenderTimer', () => {
  it('gives a parent its own time, without the time of its children', () => {
    const { now, wait } = makeClock();
    const timer = createRenderTimer(now);
    const parent = {};
    const child = {};

    timer.runStart();
    timer.start();
    wait(2);
    timer.start();
    wait(5);
    timer.end(child);
    wait(1);
    timer.end(parent);

    expect(timer.msOf(child)).toBe(5);
    expect(timer.msOf(parent)).toBe(3);
    expect(timer.runEnd()).toBe(8);
  });

  it('keeps our own work out of the component and out of the run', () => {
    const { now, wait } = makeClock();
    const timer = createRenderTimer(now);
    const component = {};

    timer.runStart();
    timer.start();
    wait(2);
    timer.skip(() => wait(10));
    timer.end(component);

    expect(timer.msOf(component)).toBe(2);
    expect(timer.runEnd()).toBe(2);
  });

  it('adds up a component that Angular checks twice in one run', () => {
    const { now, wait } = makeClock();
    const timer = createRenderTimer(now);
    const component = {};

    timer.runStart();
    for (let i = 0; i < 2; i++) {
      timer.start();
      wait(3);
      timer.end(component);
    }

    expect(timer.msOf(component)).toBe(6);
  });

  it('forgets the old times when a new run starts', () => {
    const { now, wait } = makeClock();
    const timer = createRenderTimer(now);
    const component = {};

    timer.runStart();
    timer.start();
    wait(3);
    timer.end(component);
    timer.runStart();

    expect(timer.msOf(component)).toBe(0);
  });

  it('does not throw on an end without a start', () => {
    const timer = createRenderTimer();
    expect(() => timer.end({})).not.toThrow();
  });
});
