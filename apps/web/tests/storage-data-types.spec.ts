/**
 * @license BSD-3-Clause
 * Copyright (c) 2026, ッツ Reader Authors
 * All rights reserved.
 */

import { expect, test } from '@playwright/test';
import {
  getSupportedStorageDataTypes,
  isLegacyTrackingFilename,
  StorageDataType
} from '../src/lib/data/storage/storage-types';

test('filters old export choices and deduplicates supported transfer operations', () => {
  expect(
    getSupportedStorageDataTypes([
      'statistic',
      'bookmark',
      'readingGoal',
      'bookmark',
      'data',
      'audioBook',
      'subtitle',
      'unknown'
    ])
  ).toEqual([
    StorageDataType.PROGRESS,
    StorageDataType.DATA,
    StorageDataType.AUDIOBOOK,
    StorageDataType.SUBTITLE
  ]);
});

test('keeps an empty selection empty and ignores invalid or retired-only selections', () => {
  for (const value of [[], null, 'bookmark', ['statistic', 'readingGoal'], [1, false, {}]]) {
    expect(getSupportedStorageDataTypes(value)).toEqual([]);
  }
});

test('recognizes legacy history files without excluding normal book and position files', () => {
  expect(isLegacyTrackingFilename('statistics_1_6_10.json')).toBe(true);
  expect(isLegacyTrackingFilename('ttu-user-goals_1_6_10.json')).toBe(true);
  for (const name of [
    'bookdata_1_6_10.zip',
    'progress_1_6_10_0.5.json',
    'cover_1_6.png',
    'audioBook_1_6_10_0.json',
    'subtitles_1_6_10_0.json'
  ]) {
    expect(isLegacyTrackingFilename(name)).toBe(false);
  }
});
