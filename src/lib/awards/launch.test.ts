import { describe, expect, it } from 'vitest';
import { couplerExt, TRAIN, trainCar, trainTravel } from './launch';

describe('trainTravel', () => {
  it('starts at d0, ends at 0, never increases', () => {
    expect(trainTravel(0)).toBe(TRAIN.d0);
    expect(trainTravel(TRAIN.stop)).toBe(0);
    expect(trainTravel(99)).toBe(0);
    let prev = Infinity;
    for (let t = 0; t <= 5; t += 0.05) {
      const d = trainTravel(t);
      expect(d).toBeLessThanOrEqual(prev);
      prev = d;
    }
  });
});

describe('trainCar', () => {
  it('cars trail stretched while running and settle exactly on their stop', () => {
    expect(trainCar(2, 15).dx).toBeCloseTo(trainTravel(2) + 16 * TRAIN.slack);
    expect(couplerExt(1, 3)).toBe(TRAIN.slack);
    for (let i = -1; i < 16; i++) {
      expect(Math.abs(trainCar(8, i).dx)).toBeLessThan(1e-3);
      expect(Math.abs(trainCar(8, i).tilt)).toBeLessThan(1e-3);
    }
  });
  it('a coupler bumps past zero after the hit', () => {
    let min = Infinity;
    for (let t = TRAIN.waveAt; t < TRAIN.waveAt + 0.5; t += 0.005) min = Math.min(min, couplerExt(t, 0));
    expect(min).toBeLessThan(0);
  });
});
