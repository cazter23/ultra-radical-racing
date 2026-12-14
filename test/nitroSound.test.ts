import { expect, it } from 'vitest';
import { boostPressure, roadLevel } from '../src/audio/nitroSound';

it('briefly ducks the road without silencing it and leaves it alone with SFX off', () => {
  expect(roadLevel(0, 1)).toBeGreaterThan(.5);
  expect(roadLevel(0, 1)).toBeLessThan(roadLevel(.1, 1));
  expect(roadLevel(.5, 1)).toBeGreaterThan(.9);
  expect(roadLevel(0, 0)).toBe(1);
  expect(roadLevel(0, 1.5)).toBe(roadLevel(0, 1));
});

it('builds pressure with boost duration and caps long holds', () => {
  expect(boostPressure(0)).toBe(0);
  expect(boostPressure(.1)).toBeLessThan(.3);
  expect(boostPressure(1)).toBeGreaterThan(.9);
  expect(boostPressure(60)).toBeLessThanOrEqual(1);
});
