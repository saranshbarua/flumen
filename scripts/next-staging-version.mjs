#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const VALID_INCREMENTS = new Set(['patch', 'minor', 'major']);

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function computeNextStagingVersion({
  currentVersion,
  increment = 'minor',
  existingTags = [],
}) {
  if (!VALID_INCREMENTS.has(increment)) {
    throw new Error(
      `Invalid increment "${increment}". Expected one of: patch, minor, major.`
    );
  }

  const normalized = String(currentVersion ?? '').trim().replace(/^v/, '');
  const match = normalized.match(/^(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!match) {
    throw new Error(
      `Invalid semver version in package.json: "${currentVersion}".`
    );
  }

  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);

  let nextBase;
  if (increment === 'major') {
    nextBase = `${major + 1}.0.0`;
  } else if (increment === 'minor') {
    nextBase = `${major}.${minor + 1}.0`;
  } else {
    nextBase = `${major}.${minor}.${patch + 1}`;
  }

  const cleanTags = existingTags
    .map((tag) => String(tag).trim())
    .filter(Boolean);

  const finalTag = `v${nextBase}`;
  if (cleanTags.includes(finalTag)) {
    throw new Error(
      `Release tag ${finalTag} already exists. Sync with main or choose a larger increment.`
    );
  }

  const stagingPattern = new RegExp(`^v${escapeRegex(nextBase)}-staging\\.(\\d+)$`);
  let maxStagingNumber = 0;
  for (const tag of cleanTags) {
    const tagMatch = tag.match(stagingPattern);
    if (tagMatch) {
      const num = Number(tagMatch[1]);
      if (Number.isSafeInteger(num) && num > maxStagingNumber) {
        maxStagingNumber = num;
      }
    }
  }

  const nextStagingNumber = maxStagingNumber + 1;
  const version = `${nextBase}-staging.${nextStagingNumber}`;
  const tag = `v${version}`;

  return {
    baseVersion: nextBase,
    stagingNumber: nextStagingNumber,
    version,
    tag,
  };
}

function parseArgs(argv) {
  const options = {
    increment: 'minor',
    packageJsonPath: 'package.json',
    format: 'tag',
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--increment' && argv[i + 1]) {
      options.increment = argv[++i];
    } else if (arg.startsWith('--increment=')) {
      options.increment = arg.slice('--increment='.length);
    } else if (arg === '--package-json' && argv[i + 1]) {
      options.packageJsonPath = argv[++i];
    } else if (arg === '--format' && argv[i + 1]) {
      options.format = argv[++i];
    } else if (arg.startsWith('--format=')) {
      options.format = arg.slice('--format='.length);
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: node scripts/next-staging-version.mjs [--increment patch|minor|major] [--format tag|version|json]'
      );
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return options;
}

function runCli() {
  const options = parseArgs(process.argv.slice(2));
  const pkgPath = resolve(process.cwd(), options.packageJsonPath);
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  const rawTags = execFileSync('git', ['tag', '-l', 'v*'], {
    encoding: 'utf8',
  });
  const existingTags = rawTags.split(/\r?\n/).filter(Boolean);

  const result = computeNextStagingVersion({
    currentVersion: pkg.version,
    increment: options.increment,
    existingTags,
  });

  if (options.format === 'json') {
    console.log(JSON.stringify(result));
  } else if (options.format === 'version') {
    console.log(result.version);
  } else {
    console.log(result.tag);
  }
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  try {
    runCli();
  } catch (error) {
    console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
