import { describe, it, expect } from 'vitest';
import { evaluateGpsMatch } from '../edge-functions/enrich-gps-course/enrich-gps-course.ts';

describe('automatic GPS course matching', () => {
  const course = { name: 'Pebble Beach Golf Links', location: 'Pebble Beach, CA' };

  it('accepts one exact name and city/state match', () => {
    const result = evaluateGpsMatch(course, [{
      externalId: 'pebble-1',
      courseName: 'Pebble Beach Golf Links',
      city: 'Pebble Beach',
      state: 'CA',
    }]);
    expect(result.status).toBe('linked_candidate');
    expect(result.candidate.externalId).toBe('pebble-1');
  });

  it('rejects the same name in a different state', () => {
    const result = evaluateGpsMatch(course, [{
      externalId: 'wrong-state',
      courseName: 'Pebble Beach Golf Links',
      city: 'Pebble Beach',
      state: 'FL',
    }]);
    expect(result.status).toBe('no_match');
  });

  it('rejects a same-city course with a different name', () => {
    const result = evaluateGpsMatch(course, [{
      externalId: 'wrong-name',
      courseName: 'Spyglass Hill Golf Course',
      city: 'Pebble Beach',
      state: 'CA',
    }]);
    expect(result.status).toBe('no_match');
  });

  it('marks multiple plausible matches ambiguous', () => {
    const result = evaluateGpsMatch(course, [
      { externalId: 'a', courseName: 'Pebble Beach Golf Links', city: 'Pebble Beach', state: 'CA' },
      { externalId: 'b', clubName: 'Pebble Beach Golf Links', city: 'Pebble Beach', state: 'CA' },
    ]);
    expect(result.status).toBe('ambiguous');
  });

  it('requires both city and state location data', () => {
    expect(evaluateGpsMatch({ name: 'Old Course', location: 'St Andrews' }, []).status).toBe('no_match');
  });

  it('matches a full state name to the provider state code', () => {
    const result = evaluateGpsMatch(
      { name: 'Augusta National Golf Club', location: 'Augusta, Georgia' },
      [{ externalId: 'augusta', courseName: 'Augusta National Golf Club', city: 'Augusta', state: 'GA' }]
    );
    expect(result.status).toBe('linked_candidate');
  });

  it('matches an international course by city and country ISO code', () => {
    const result = evaluateGpsMatch(
      { name: 'Royal Melbourne Golf Club', location: 'Black Rock, Australia' },
      [{
        externalId: 'royal-melbourne',
        courseName: 'Royal Melbourne Golf Club',
        city: 'Black Rock',
        state: 'VIC',
        countryIso: 'AU'
      }]
    );
    expect(result.status).toBe('linked_candidate');
  });

  it('uses the region as an additional check for city, region, country locations', () => {
    const result = evaluateGpsMatch(
      { name: 'Royal Melbourne Golf Club', location: 'Black Rock, VIC, Australia' },
      [{
        externalId: 'wrong-region',
        courseName: 'Royal Melbourne Golf Club',
        city: 'Black Rock',
        state: 'NSW',
        countryIso: 'AU'
      }]
    );
    expect(result.status).toBe('no_match');
  });

  it('does not match an international course in a different country', () => {
    const result = evaluateGpsMatch(
      { name: 'Royal Melbourne Golf Club', location: 'Black Rock, Australia' },
      [{
        externalId: 'wrong-country',
        courseName: 'Royal Melbourne Golf Club',
        city: 'Black Rock',
        state: 'VIC',
        countryIso: 'NZ'
      }]
    );
    expect(result.status).toBe('no_match');
  });

});
