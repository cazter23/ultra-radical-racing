// Runtime routes: preserve the exact flat sampler path while wiring 3D networks.
import type { Track } from './Track';
import type { NetworkRoute } from './NetworkRoute';

export type DrivingRoute = Track | NetworkRoute;
