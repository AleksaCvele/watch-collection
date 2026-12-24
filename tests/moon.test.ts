import { describe, expect, test } from 'vitest';
import { simulate } from '../src/lib/simulate';
import { DAY, SYNODIC, moonAge, moonIllumination, moonPhaseName } from '../src/lib/time';
import { at, automatic, find, quartz } from './helpers';

const plus = (d: Date, days: number) => new Date(d.getTime() + days * DAY);

describe('the real moon', () => {
  // Eclipses pin it down: a solar one is always a new moon, a lunar one always a full moon.
  test.each(['2024-04-08T18:18Z', '2026-08-12T17:46Z', '2027-08-02T10:07Z'])('new moon at the solar eclipse of %s', (when) => {
    const age = moonAge(new Date(when));
    // the app uses the average moon, which runs up to about 14 hours ahead or behind
    expect(Math.min(age, SYNODIC - age)).toBeLessThan(0.7);
    expect(moonPhaseName(age)).toBe('New moon');
    expect(moonIllumination(age)).toBeLessThan(0.01);
  });
  test.each(['2025-03-14T06:59Z', '2025-09-07T18:12Z', '2026-03-03T11:34Z'])('full moon at the lunar eclipse of %s', (when) => {
    const age = moonAge(new Date(when));
    expect(Math.abs(age - SYNODIC / 2)).toBeLessThan(0.7);
    expect(moonPhaseName(age)).toBe('Full moon');
    expect(moonIllumination(age)).toBeGreaterThan(0.99);
  });
});

describe('a moonphase watch', () => {
  const set = at(2024, 1, 10);
  const w = quartz(set, { functions: ['seconds', 'moonphase'] });

  test('is a day out after about 2.6 years, and not before', () => {
    // a 59-tooth disc takes 29.5 days for a lunation that really lasts 29.53
    expect(find(w, plus(set, 960), 'moon')).toBeUndefined();
    const c = find(w, plus(set, 970), 'moon');
    expect(c).toMatchObject({ title: 'Moonphase is 1 day ahead', severity: 'soon' });
    // the disc only goes forward, so a day ahead means nearly a full turn
    expect(c!.detail).toContain('Advance the moon disc 28 clicks');
  });

  test('goes quiet once it is set', () => {
    const now = plus(set, 970);
    expect(find(find(w, now, 'moon')!.apply!(w, now), now, 'moon')).toBeUndefined();
  });

  test('is counted the short way round once it is more than half a turn out', () => {
    const old = at(1980, 1, 10);
    const s = simulate(quartz(old, { functions: ['moonphase'] }), plus(old, 15_500));
    expect(s.moonDiff).toBeGreaterThan(12);
    expect(s.moonDiff).toBeLessThan(SYNODIC / 2);
    expect(find(quartz(old, { functions: ['moonphase'] }), plus(old, 15_500), 'moon')!.title).toMatch(/days behind$/);
  });

  test('a precision disc takes about 122 years to be a day out', () => {
    const p = quartz(at(1900, 1, 10), { functions: ['precision-moonphase'] });
    expect(Math.abs(simulate(p, at(2020, 1, 10)).moonDiff)).toBeLessThan(1);
    expect(Math.abs(simulate(p, at(2024, 1, 10)).moonDiff)).toBeGreaterThan(1);
  });

  test('the disc stands still while the watch does', () => {
    const m = automatic(at(2026, 12, 1), { functions: ['seconds', 'moonphase'] });
    const atStop = moonAge(at(2026, 12, 3, 6));
    expect(simulate(m, at(2026, 12, 20)).displayedMoonAge).toBeCloseTo(atStop, 1);
    expect(simulate(m, at(2027, 1, 5)).displayedMoonAge).toBeCloseTo(atStop, 1);
  });
});
