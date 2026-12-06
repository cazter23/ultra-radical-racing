// Control points (x, z) in metres for a wide, sweeping closed loop.
// Long front straight (heading +Z), big right-hand sweeper, an S-bend down the
// back, and a long arc home. Keep neighbouring direction changes gentle.
export const TRACK_POINTS: [number, number][] = [
  [0, -300],
  [0, 100],
  [40, 340],
  [190, 480],
  [410, 470],
  [560, 330],
  [560, 140],
  [440, 10],
  [440, -170],
  [560, -320],
  [530, -520],
  [330, -630],
  [130, -570],
];
