import type { BrowserWindow } from '../models/BrowserWindow';
import { createCanvasOverlay } from './canvas-overlay';
import { makeFakeContext } from './canvas.fixtures';

function makeMockWin(): BrowserWindow {
  return {
    innerWidth: 800,
    innerHeight: 600,
    performance: { now: () => 0 },
    requestAnimationFrame: vi.fn().mockReturnValue(1),
    cancelAnimationFrame: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    getComputedStyle: vi.fn().mockReturnValue({ position: 'static' }),
  } as unknown as BrowserWindow;
}

describe('createCanvasOverlay', () => {
  describe('initialization', () => {
    it('appends a canvas element to document.body', () => {
      const win = makeMockWin();
      createCanvasOverlay(document, win);
      const canvas = document.body.querySelector('canvas');
      expect(canvas).not.toBeNull();
      canvas?.remove();
    });

    it('sets aria-hidden="true" and role="presentation" on the canvas', () => {
      const win = makeMockWin();
      createCanvasOverlay(document, win);
      const canvas = document.body.querySelector('canvas')!;
      expect(canvas.getAttribute('aria-hidden')).toBe('true');
      expect(canvas.getAttribute('role')).toBe('presentation');
      canvas.remove();
    });

    it('starts the animation loop via requestAnimationFrame', () => {
      const win = makeMockWin();
      createCanvasOverlay(document, win);
      expect(win.requestAnimationFrame).toHaveBeenCalled();
      document.body.querySelector('canvas')?.remove();
    });

    it('uses more pixels on sharp screens', () => {
      const win = { ...makeMockWin(), devicePixelRatio: 2 } as BrowserWindow;
      const overlay = createCanvasOverlay(document, win);
      const canvas = document.body.querySelector('canvas')!;
      expect([canvas.width, canvas.style.width]).toEqual([1600, '800px']);
      overlay.detach();
    });

    it('attaches a resize listener', () => {
      const win = makeMockWin();
      createCanvasOverlay(document, win);
      expect(win.addEventListener).toHaveBeenCalledWith('resize', expect.any(Function));
      document.body.querySelector('canvas')?.remove();
    });
  });

  describe('flash', () => {
    it('draws one flash per element, and none for elements without a size', () => {
      const { ctx } = makeFakeContext();
      const fill = vi.spyOn(ctx, 'fill');
      const getContext = vi
        .spyOn(HTMLCanvasElement.prototype, 'getContext')
        .mockReturnValue(ctx as unknown as null);
      const win = makeMockWin();
      const overlay = createCanvasOverlay(document, win);
      const box = { left: 0, top: 0, width: 10, height: 10 } as DOMRect;
      const [a, b] = [document.createElement('div'), document.createElement('div')];
      a.getBoundingClientRect = b.getBoundingClientRect = () => box;

      for (let i = 0; i < 5; i++) overlay.flash(a, 'render', 500);
      overlay.flash(b, 'render', 500);
      // In jsdom an element has no size by default
      overlay.flash(document.createElement('div'), 'render', 500);
      const drawFrame = vi.mocked(win.requestAnimationFrame).mock.calls[0][0];
      drawFrame(0);

      expect(fill).toHaveBeenCalledTimes(2);
      overlay.detach();
      getContext.mockRestore();
    });
  });

  describe('detach', () => {
    it('removes the canvas from the DOM', () => {
      const win = makeMockWin();
      const overlay = createCanvasOverlay(document, win);
      expect(document.body.querySelector('canvas')).not.toBeNull();
      overlay.detach();
      expect(document.body.querySelector('canvas')).toBeNull();
    });

    it('cancels the animation frame', () => {
      const win = makeMockWin();
      const overlay = createCanvasOverlay(document, win);
      overlay.detach();
      expect(win.cancelAnimationFrame).toHaveBeenCalled();
    });

    it('removes the resize listener', () => {
      const win = makeMockWin();
      const overlay = createCanvasOverlay(document, win);
      overlay.detach();
      expect(win.removeEventListener).toHaveBeenCalledWith('resize', expect.any(Function));
    });
  });
});
