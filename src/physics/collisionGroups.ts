// Rapier interaction groups: upper 16 bits = membership, lower 16 bits = filter.
// Reserve ground/probe identities now so E2 can add queries without renumbering (decision 0011).
export const CAR = 1 << 0;
export const WALL = 1 << 1;
export const GROUND = 1 << 2;
export const PROBE = 1 << 3;

export const CAR_GROUPS = (CAR << 16) | CAR | WALL;
export const WALL_GROUPS = (WALL << 16) | CAR;
