export type ReleaseIncrement = 'patch' | 'minor' | 'major';

export interface NextStagingVersionInput {
  currentVersion: string;
  increment?: ReleaseIncrement;
  existingTags?: string[];
}

export interface NextStagingVersionResult {
  baseVersion: string;
  stagingNumber: number;
  version: string;
  tag: string;
}

export function computeNextStagingVersion(
  input: NextStagingVersionInput
): NextStagingVersionResult;
