import { describe, expect, it } from 'vitest';
import { fromUnit, modeOf, readings, setHeight, setMode, snapToGround, startZ, toUnit } from '../src/placement';
import type { Instance } from '../src/types';
const inst = (height?: Instance['height']): Instance => ({ id: 'a', objectId: 'o', x: 0, y: 0, ...(height ? { height } : {}) });
describe('placement', () => {
  it('an older copy (no height) touches the surface', () => { expect(modeOf(inst())).toBe('touch'); expect(startZ(inst(), 40)).toBe(0); });
  it('above ground follows the ground; altitude stays put', () => {
    expect(startZ(inst({ mode: 'agl', v: 10 }), 40)).toBe(10);
    expect(startZ(inst({ mode: 'msl', v: 100 }), 40)).toBe(60);
    expect(startZ(inst({ mode: 'msl', v: 100 }), 150)).toBe(-50); // below the surface is allowed
  });
  it('readings give both ways', () => { expect(readings(inst({ mode: 'agl', v: 10 }), 40)).toEqual({ agl: 10, msl: 50 }); });
  it('switching mode keeps where it is', () => {
    const i = inst({ mode: 'agl', v: 10 }); setMode(i, 'msl', 40); expect(i.height).toEqual({ mode: 'msl', v: 50 });
    setMode(i, 'touch', 40); expect(i.height).toBeUndefined();
  });
  it('snap to ground and typing a height', () => {
    const i = inst({ mode: 'agl', v: 9 }); snapToGround(i); expect(i.height).toBeUndefined();
    setHeight(i, 12); expect(i.height).toEqual({ mode: 'agl', v: 12 }); setHeight(i, -3); expect(i.height?.v).toBe(-3);
  });
  it('units convert the display, not the world', () => {
    expect(toUnit(32, 'm', 32)).toBe(1); expect(toUnit(32, 'cm', 32)).toBe(100); expect(fromUnit(1, 'km', 32)).toBe(32000);
  });
});
