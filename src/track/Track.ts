import { LegacyLoop } from './LegacyLoop';
import type { TrackProjection } from './SampledRoute';
import type { FlatSample, Hint, Projection, RaceRoute, Section } from './route';

/** Route contract plus the legacy sampler view retained during the flat migration. */
export interface Track extends RaceRoute {
  readonly n: number;
  readonly ds: number;
  readonly sampleS?: Float64Array; // explicit boundary distances on authored routes
  readonly halfWidth: number;
  readonly px: Float32Array;
  readonly pz: Float32Array;
  readonly tx: Float32Array;
  readonly tz: Float32Array;
  readonly curvature: Float32Array;
  wrapIndex(i: number): number;
  sectionAt<T extends FlatSample>(index: number, out: T): T & Section;
  nearestIndex(x: number, z: number, hint?: number): number;
  project(x: number, z: number, hint: number, out: TrackProjection): TrackProjection;
  project(x: number, y: number, z: number, hint?: Hint, out?: Projection): Projection | undefined;
}

/** Existing construction sites keep today's one-edge implementation. */
export const Track = LegacyLoop;
export type { TrackProjection } from './SampledRoute';
export type { RaceRoute, Section, Projection, Hint } from './route';
