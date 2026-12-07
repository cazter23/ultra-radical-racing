// Cosmetic gear / RPM model tuning. It only drives sound and camera kicks; it never feeds back into
// physics. Objects are mutable so the lil-gui panel can tweak them live.

export const DRIVETRAIN = {
  referenceMaxSpeed: 70, // authored speed scale for cosmetic gearbox/audio curves (0013)
  /** Road speed (m/s) per 1000 rpm in each gear. The array length is the gear count (6). Top speed without nitro is ~62 m/s, so 6th is the cruising gear. */
  gearSpeedPerKrpm: [2.45, 4.1, 5.7, 7.0, 8.15, 10.4],
  idleRpm: 900,
  redlineRpm: 8000,
  /** Upshift when rpm passes this on full throttle... */
  shiftUpRpm: 7000,
  /** ...or this when coasting (a lifted throttle shifts up early). Blended by throttle. */
  shiftUpLiftRpm: 5200,
  /** Downshift when rpm falls below this on full throttle (kickdown)... */
  shiftDownRpm: 3800,
  /** ...or this when coasting or braking. Blended by throttle. */
  shiftDownLiftRpm: 2800,
  /** Minimum seconds between shifts. */
  minShiftTime: 0.22,
  /** In 1st gear at a standstill, full throttle revs the engine to about this. */
  launchRpm: 5200,
  /** The launch rev fades out by this speed (m/s). */
  launchSpeed: 9,
};
