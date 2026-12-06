// Track tuning. Objects are mutable so tools can tweak them live; read values at the point of use.

export const TRACK = {
  halfWidth: 13, // road is 26 m wide
  wallHeight: 1.2,
  samples: 1600,
  minRadiusWarn: 80, // dev warning if any curve is tighter than this
  archSpacing: 160,
  startS: 130, // start line sits on the front straight; grid lines up behind it
};
