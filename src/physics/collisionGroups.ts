// Rapier interaction groups: upper 16 bits = membership, lower 16 bits = filter.
// GROUND/PROBE remain reserved; E2 ground uses its own f64 query, outside Rapier.
export const CAR = 1 << 0;
export const WALL = 1 << 1;
export const GROUND = 1 << 2;
export const PROBE = 1 << 3;

export const CAR_GROUPS = (CAR << 16) | CAR | WALL;
export const WALL_GROUPS = (WALL << 16) | CAR;
