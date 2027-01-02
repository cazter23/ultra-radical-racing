import * as T from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { assignBays, createOnlineMeet, type OnlineMeetPlayer } from '../src/render/onlineMeet';
import { nightPoster } from '../src/ui/screens/onlinePoster';
import { ROSTER } from '../src/car/cars';

afterEach(() => vi.unstubAllGlobals());

it('keeps each driver in the same bay through roster changes and reuses departed slots', () => {
  const full = assignBays(new Map(), [0, 1, 2, 3]);
  expect([...full.values()]).toEqual([0, 1, 2, 3]);
  const three = assignBays(full, [3, 0, 2]);
  expect([...three.entries()]).toEqual([[3, 3], [0, 0], [2, 2]]);
  const next = assignBays(three, [4, 0, 2, 3]);
  expect(next.get(4)).toBe(1);
  expect(assignBays(next, []).size).toBe(0);
});

it('renders all roster cars in the online poster with valid vector coordinates', () => {
  for (const carId of ROSTER) {
    const svg = nightPoster({ carId, slots: { paint: 'paint:cherry' } });
    expect(svg).toContain('night-traffic');
    expect(svg).not.toMatch(/NaN|undefined/);
  }
});

it('projects all four cars clear of the setup panel, swaps paint in place and cleans up', () => {
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({
    createLinearGradient: () => gradient, createRadialGradient: () => gradient,
    measureText: () => ({ width: 240 }),
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w*h*4) }),
  } as Record<string, unknown>, { get: (o, key: string) => o[key] ?? (() => {}) });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(40, 16/9, .1, 7000);
  const meet = createOnlineMeet(scene, camera, () => {});
  const players: OnlineMeetPlayer[] = [0,1,2,3].map(peerId => ({
    peerId, name: 'Driver', ready: false, isHost: !peerId, isLocal: !peerId, rttMs: 0,
    loadout: { carId: 'shinkai-rs', slots: { paint: 'paint:cherry' } },
  }));
  const xs: number[] = [];
  meet.sync(players, (_, x) => xs.push(x));
  for (const [w, h] of [[1280,720],[1024,768],[1920,1080],[2560,1080]]) {
    vi.stubGlobal('innerWidth', w);
    vi.stubGlobal('innerHeight', h);
    camera.aspect = w/h;
    xs.length = 0;
    meet.frame(performance.now(), true);
    xs.sort((a,b) => a-b);
    const width = Math.min(.12, .22*h/w);
    expect(xs.length).toBe(4);
    expect(xs[0]).toBeGreaterThan(width/2);
    expect(xs[3] + width/2).toBeLessThan(.68);
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i-1]).toBeGreaterThan(width);
  }
  const spill = vi.fn((_root: T.Object3D, light: T.MeshBasicMaterial) => {
    expect(light.visible).toBe(false);
  });
  meet.frame(performance.now(), true, spill);
  expect(spill).toHaveBeenCalledTimes(4);
  const original = scene.children[0];
  players[0].loadout.slots.paint = 'paint:bay-blue';
  players[1].ready = true;
  meet.sync(players, () => {});
  meet.frame(performance.now(), false);
  expect(scene.children[0]).toBe(original);
  players[0].loadout.carId = 'vector-s';
  meet.sync(players, () => {});
  expect(scene.children).not.toContain(original);
  meet.sync(players.slice(0, 2), () => {});
  spill.mockClear();
  meet.frame(performance.now(), true, spill);
  expect(spill).toHaveBeenCalledTimes(2);
  expect(scene.children).toHaveLength(2);
  meet.clear();
  expect(scene.children).toHaveLength(0);
  meet.sync(players, () => {});
  expect(scene.children).toHaveLength(4);
  meet.clear();
});
