/** Normalized viewport rectangle in top-left CSS coordinates (`0..1`). Node-safe. */
export interface ViewportRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type SplitLayout = 'horizontal' | 'vertical';

/**
 * Computes non-overlapping normalized screen rectangles for 1..4 local viewports.
 * - 1 player: full screen
 * - 2 players: top/bottom horizontal split (default, wide FOV) or left/right vertical split
 * - 3 players: TL, TR, BL (2x2 grid leaving BR for live standings/minimap without a 4th 3D pass)
 * - 4 players: TL, TR, BL, BR 2x2 grid
 */
export function splitViewports(count: number, layout: SplitLayout = 'horizontal'): ViewportRect[] {
  if (count <= 1) return [{ x: 0, y: 0, w: 1, h: 1 }];
  if (count === 2) {
    return layout === 'vertical'
      ? [{ x: 0, y: 0, w: 0.5, h: 1 }, { x: 0.5, y: 0, w: 0.5, h: 1 }]
      : [{ x: 0, y: 0, w: 1, h: 0.5 }, { x: 0, y: 0.5, w: 1, h: 0.5 }];
  }
  const quads: ViewportRect[] = [
    { x: 0, y: 0, w: 0.5, h: 0.5 },
    { x: 0.5, y: 0, w: 0.5, h: 0.5 },
    { x: 0, y: 0.5, w: 0.5, h: 0.5 },
  ];
  if (count >= 4) quads.push({ x: 0.5, y: 0.5, w: 0.5, h: 0.5 });
  return quads;
}

/** Normalized rectangle for the 4th info/minimap quadrant in 3-player splitscreen, else null. */
export function splitInfoRect(count: number): ViewportRect | null {
  return count === 3 ? { x: 0.5, y: 0.5, w: 0.5, h: 0.5 } : null;
}
