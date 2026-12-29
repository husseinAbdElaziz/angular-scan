export interface DrawnText {
  text: string;
  x: number;
  y: number;
}

/** A fake canvas context that remembers the text it draws. Each letter is 6px wide */
export function makeFakeContext() {
  const texts: DrawnText[] = [];
  const nothing = () => {};
  const ctx = {
    beginPath: nothing,
    clearRect: nothing,
    fill: nothing,
    fillText: (text: string, x: number, y: number) => texts.push({ text, x, y }),
    measureText: (text: string) => ({ width: text.length * 6 }),
    roundRect: nothing,
    setTransform: nothing,
    stroke: nothing,
  } as unknown as CanvasRenderingContext2D;
  return { ctx, texts };
}

/** Adds an element to the page with a fixed position and size. jsdom has no layout */
export function makeHost(left: number, top: number, width: number, height: number): HTMLElement {
  const host = document.body.appendChild(document.createElement('div'));
  const rect = { left, top, width, height, right: left + width, bottom: top + height } as DOMRect;
  host.getBoundingClientRect = () => rect;
  return host;
}
