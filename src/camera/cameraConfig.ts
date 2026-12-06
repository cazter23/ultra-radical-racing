// Chase camera tuning. Objects are mutable so the lil-gui panel can tweak them live.

export const CAMERA = {
  distance: 7.2,
  distanceSpeedAdd: 1.6,
  height: 2.9,
  lookAhead: 7,
  posSharpness: 12, // how fast the camera swings round behind the car (1/s)
  lookSharpness: 20,
  baseFov: 68,
  speedFov: 14,
  nitroFov: 10,
  velocityBlend: 0.15, // how much drift angle shows in the camera direction
};
