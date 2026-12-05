import { describe, expect, it } from 'vitest';
import { computeNextStagingVersion } from '../../scripts/next-staging-version.mjs';

describe('computeNextStagingVersion', () => {
  it('computes v2.5.0-staging.1 from 2.4.0 and ignores stale v2.0.0-staging.* tags', () => {
    const result = computeNextStagingVersion({
      currentVersion: '2.4.0',
      increment: 'minor',
      existingTags: [
        'v2.0.0-staging.1',
        'v2.0.0-staging.8',
        'v2.0.0-staging.10',
        'v2.0.0',
        'v2.1.0',
        'v2.2.0',
        'v2.3.0',
        'v2.4.0',
      ],
    });

    expect(result).toEqual({
      baseVersion: '2.5.0',
      stagingNumber: 1,
      version: '2.5.0-staging.1',
      tag: 'v2.5.0-staging.1',
    });
  });

  it('increments numerically past double-digit staging numbers', () => {
    const result = computeNextStagingVersion({
      currentVersion: '2.4.0',
      increment: 'minor',
      existingTags: [
        'v2.5.0-staging.1',
        'v2.5.0-staging.2',
        'v2.5.0-staging.9',
        'v2.5.0-staging.10',
      ],
    });

    expect(result.tag).toBe('v2.5.0-staging.11');
    expect(result.version).toBe('2.5.0-staging.11');
  });

  it('supports patch and major increments', () => {
    expect(
      computeNextStagingVersion({
        currentVersion: '2.4.0',
        increment: 'patch',
        existingTags: ['v2.4.0'],
      }).tag
    ).toBe('v2.4.1-staging.1');

    expect(
      computeNextStagingVersion({
        currentVersion: '2.4.0',
        increment: 'major',
        existingTags: ['v2.4.0'],
      }).tag
    ).toBe('v3.0.0-staging.1');
  });

  it('strips prerelease suffix from currentVersion before bumping', () => {
    const result = computeNextStagingVersion({
      currentVersion: '2.4.0-staging.3',
      increment: 'minor',
      existingTags: ['v2.4.0-staging.3'],
    });

    expect(result.tag).toBe('v2.5.0-staging.1');
  });

  it('throws if the target final release tag already exists', () => {
    expect(() =>
      computeNextStagingVersion({
        currentVersion: '2.4.0',
        increment: 'minor',
        existingTags: ['v2.4.0', 'v2.5.0'],
      })
    ).toThrow(/v2\.5\.0 already exists/);
  });

  it('throws on invalid increment or invalid semver', () => {
    expect(() =>
      computeNextStagingVersion({
        currentVersion: '2.4.0',
        increment: 'prerelease' as unknown as 'minor',
        existingTags: [],
      })
    ).toThrow(/Invalid increment/);

    expect(() =>
      computeNextStagingVersion({
        currentVersion: 'not-a-version',
        increment: 'minor',
        existingTags: [],
      })
    ).toThrow(/Invalid semver/);
  });
});
