import { CAR_GROUPS } from '../physics/collisionGroups';
import { RAPIER } from '../physics/rapier';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { wallLine } from '../physics/trackWalls';
import type { RaceRoute } from '../track/route';

/**
 * The car's footprint and its Rapier body, shared by the physics step and near-miss sensing.
 * The collider is a capsule lying along the car (decision 0009), sized to keep the old numbers
 * where they matter: the centre stops 1.1 m from a wall it runs along, and two cars nose to tail
 * bump at 3 m between centres.
 */

/** Height above the support point where ground rays start (m). */
export const PROBE_LIFT = 1.5;
/** Vertical tolerance for takeoff and landing (m). */
export const LAND_EPS = 0.005;
/** Time horizon of the launch probe (s). */
export const LAUNCH_LOOKAHEAD = 0.05;

/** Capsule radius = half the car's width (m). */
export const CAR_HALF_WIDTH = 1.1;
/** Half the capsule's length, tip to tip (m). */
export const CAR_HALF_LENGTH = 1.5;
/** Car-vs-car bounciness (Rapier restitution). Walls use 0 in Rapier and the car's own response instead. */
export const CAR_RESTITUTION = 0.3;
/**
 * Soft-CCD prediction distance (m). Larger than a car moves in one step at top speed with nitro,
 * so Rapier catches a contact in the step it happens instead of letting the car sink in first.
 * Every stock car and upgrade build stays below `UPGRADE_BOOST_CEILING` (103 m/s → 0.86 m a step,
 * test/carStats.test.ts). TrafficRuntime raises only oncoming-route participants to at least 2 m (0012 T4).
 */
export const CAR_CCD_PREDICTION = 1;

/** Furthest the car's centre may sit from the centreline before its side touches a wall (m). */
export function wallLimit(track: RaceRoute, s = 0, side: 1 | -1 = 1) {
  return wallLine(track, s, side) - CAR_HALF_WIDTH;
}

/** Quaternion for a yaw of `heading` about +Y (car meshes face +Z with rotation.y = heading). */
export function yawRotation(heading: number) {
  return { x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) };
}

export interface CarBodyOptions {
  /** Whether the rigid body and collider start enabled in Rapier (default true). */
  enabled?: boolean;
  /** Lock yaw rotation (true for racers whose heading belongs to handling; false for civilians per 0012 §1). */
  lockYaw?: boolean;
}

/**
 * A dynamic body with free translation and every rotation locked by default, because heading belongs
 * to handling. Unit mass, so impulses read as velocity changes (m/s). No friction: a bump only pushes
 * along the contact normal, as before.
 * When `opts` is omitted, runs the exact default racer creation path.
 */
export function createCarBody(physics: PhysicsWorld, opts?: CarBodyOptions) {
  const enabled = opts?.enabled ?? true;
  const lockYaw = opts?.lockYaw ?? true;
  const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
    .enabledTranslations(true, enabled, true)
    .setGravityScale(0)
    .setCanSleep(false)
    .setSoftCcdPrediction(CAR_CCD_PREDICTION);
  if (lockYaw) bodyDesc.lockRotations();
  else bodyDesc.enabledRotations(false, true, false);
  if (!enabled) bodyDesc.setEnabled(false);

  const body = physics.world.createRigidBody(bodyDesc);
  const q = Math.SQRT1_2; // capsules run along local Y; turn it to lie along the car (+Z)
  const colDesc = RAPIER.ColliderDesc.capsule(CAR_HALF_LENGTH - CAR_HALF_WIDTH, CAR_HALF_WIDTH)
    .setRotation({ x: q, y: 0, z: 0, w: q })
    .setCollisionGroups(CAR_GROUPS)
    .setMass(1)
    .setFriction(0)
    .setRestitution(CAR_RESTITUTION);
  if (!enabled) colDesc.setEnabled(false);
  const collider = physics.world.createCollider(colDesc, body);
  return { body, collider };
}
