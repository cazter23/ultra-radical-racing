import { vi } from 'vitest';

/**
 * Shared 2D-canvas stub for headless tests.
 * Stubs `document.createElement('canvas')` contexts and `Path2D`;
 * every `fillStyle` write is recorded in the returned `fills` array.
 */
export function stubCanvas(): string[] {
  const fills: string[] = [];
  const pixels = (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
  const paint = { addColorStop() {}, setTransform() {} };
  const noop = () => {};

  const target: Record<string, unknown> = {
    strokeStyle: '#000',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    getImageData: (_x: number, _y: number, w: number, h: number) => pixels(w, h),
    createImageData: (w: number, h: number) => pixels(w, h),
    measureText: () => ({ width: 10 }),
    createLinearGradient: () => paint,
    createRadialGradient: () => paint,
    createPattern: () => paint,
  };
  let currentFill: unknown = '#000';
  Object.defineProperty(target, 'fillStyle', {
    get: () => currentFill,
    set: (v: unknown) => {
      currentFill = v;
      if (typeof v === 'string') fills.push(v);
    },
    enumerable: true,
    configurable: true,
  });

  const context = new Proxy(target, {
    get: (object, key) => (key in object ? Reflect.get(object, key) : noop),
    set: (object, key, value) => {
      Reflect.set(object, key, value);
      return true;
    },
  });

  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => context }) });
  vi.stubGlobal('Path2D', class {});
  return fills;
}
