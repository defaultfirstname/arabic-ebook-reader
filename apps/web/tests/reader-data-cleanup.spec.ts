/**
 * @license BSD-3-Clause
 * Copyright (c) 2026, ッツ Reader Authors
 * All rights reserved.
 */

import 'fake-indexeddb/auto';
import { expect, test } from '@playwright/test';
import { openDB, deleteDB } from 'idb';
import { createBooksDb } from '../src/lib/data/database/books-db/factory';
import { clearLegacyTrackingSettings } from '../src/lib/data/database/books-db/clear-legacy-tracking-settings';

const activeStores = [
  'audioBook',
  'bookmark',
  'data',
  'lastItem',
  'pdfBook',
  'pdfFile',
  'storageSource',
  'subtitle'
];
const book = {
  id: 7,
  title: 'Saved Arabic book',
  language: 'ar',
  elementHtml: '<p>كتاب عربي</p>',
  styleSheet: '',
  blobs: {},
  hasThumb: false,
  characters: 8,
  lastBookModified: 1,
  lastBookOpen: 2
};
const bookmark = {
  dataId: 7,
  exploredCharCount: 4,
  includesArabicCharacters: true,
  progress: 0.5,
  lastBookmarkModified: 3
};
const source = {
  name: 'Saved filesystem',
  type: 'fs',
  data: { directoryHandle: { kind: 'directory', name: 'books' } },
  storedInManager: true,
  encryptionDisabled: false,
  lastSourceModified: 5
};
const pdf = {
  id: 9,
  title: 'Saved PDF',
  backupId: 'original-pdf-identity',
  pageCount: 10,
  page: 4,
  layout: 'single',
  lastBookModified: 2
};
const audio = { title: book.title, playbackPosition: 12, lastAudioBookModified: 4 };
const subtitle = {
  title: book.title,
  subtitleData: { name: 'Saved subtitles', subtitles: [] },
  lastSubtitleDataModified: 5
};

async function seed(name: string, version: number) {
  const db = await openDB(name, version, {
    upgrade(db) {
      db.createObjectStore('data', { keyPath: 'id', autoIncrement: true }).createIndex(
        'title',
        'title'
      );
      db.createObjectStore('bookmark', { keyPath: 'dataId' });
      db.createObjectStore('lastItem');
      if (version >= 4) db.createObjectStore('storageSource', { keyPath: 'name' });
      if (version >= 5) {
        const statistics = db.createObjectStore('statistic', { keyPath: ['title', 'dateKey'] });
        statistics.createIndex('dateKey', 'dateKey');
        statistics.createIndex('completedBook', ['completedBook', 'title']);
        db.createObjectStore('readingGoal', { keyPath: 'goalStartDate' }).createIndex(
          'goalEndDate',
          'goalEndDate'
        );
        db.createObjectStore('lastModified', { keyPath: ['title', 'dataType'] });
      }
      if (version >= 6) {
        db.createObjectStore('audioBook', { keyPath: 'title' });
        db.createObjectStore('subtitle', { keyPath: 'title' });
        db.createObjectStore('handle', { keyPath: ['title', 'dataType'] });
      }
      if (version >= 7) {
        db.createObjectStore('pdfBook', { keyPath: 'id', autoIncrement: true });
        db.createObjectStore('pdfFile');
      }
    }
  });
  await db.put('data', book);
  await db.put('bookmark', bookmark);
  await db.put('lastItem', version >= 7 ? { format: 'pdf', dataId: 9 } : { dataId: 7 }, 0);
  if (version >= 4) await db.put('storageSource', source);
  if (version >= 5) {
    await db.put('statistic', { title: book.title, dateKey: '2026-12-07', readingTime: 50 });
    await db.put('readingGoal', { goalStartDate: '2026-12-07', goalEndDate: '', timeGoal: 60 });
    await db.put('lastModified', {
      title: book.title,
      dataType: 'statistic',
      lastModifiedValue: 5
    });
  }
  if (version >= 6) {
    await db.put('audioBook', audio);
    await db.put('subtitle', subtitle);
    await db.put('handle', {
      title: book.title,
      dataType: 'bookmark',
      handle: 'unused legacy reference'
    });
  }
  if (version >= 7) {
    await db.put('pdfBook', pdf);
    await db.put('pdfFile', new Uint8Array([37, 80, 68, 70]).buffer, 9);
  }
  db.close();
}

for (const version of [3, 4, 5, 6, 7]) {
  test(`upgrades v${version} atomically while preserving supported data`, async () => {
    const name = `reader-cleanup-v${version}`;
    await seed(name, version);
    let db = await createBooksDb(name);
    try {
      expect(db.version).toBe(8);
      expect([...db.objectStoreNames]).toEqual(activeStores);
      expect(await db.get('data', 7)).toEqual(book);
      expect(await db.get('bookmark', 7)).toEqual(bookmark);
      expect(await db.get('lastItem', 0)).toEqual(
        version >= 7 ? { format: 'pdf', dataId: 9 } : { dataId: 7 }
      );
      expect(await db.getAll('storageSource')).toEqual(version >= 4 ? [source] : []);
      expect(await db.getAll('audioBook')).toEqual(version >= 6 ? [audio] : []);
      expect(await db.getAll('subtitle')).toEqual(version >= 6 ? [subtitle] : []);
      expect(await db.getAll('pdfBook')).toEqual(version >= 7 ? [pdf] : []);
      if (version >= 7)
        expect(new Uint8Array((await db.get('pdfFile', 9)) as ArrayBuffer)).toEqual(
          new Uint8Array([37, 80, 68, 70])
        );
      db.close();
      db = await createBooksDb(name);
      expect(await db.get('bookmark', 7)).toEqual(bookmark);
      expect([...db.objectStoreNames]).toEqual(activeStores);
    } finally {
      db.close();
      await deleteDB(name);
    }
  });
}

test('creates a fresh database without retired stores', async () => {
  const name = 'reader-cleanup-fresh';
  const db = await createBooksDb(name);
  expect([...db.objectStoreNames]).toEqual(activeStores);
  db.close();
  await deleteDB(name);
});

test('upgrades v2 book, scroll position and last-opened entry', async () => {
  const name = 'reader-cleanup-v2';
  const legacy = await openDB(name, 2, {
    upgrade(db) {
      db.createObjectStore('keyvaluepairs');
      db.createObjectStore('local-forage-detect-blob-support');
    }
  });
  await legacy.put(
    'keyvaluepairs',
    JSON.stringify({ title: 'Original book', styleSheet: '', elementHtml: '<p>النص</p>' }),
    'data-0'
  );
  await legacy.put('keyvaluepairs', '123', 'scrollX-0');
  await legacy.put('keyvaluepairs', '0', 'lastItem');
  legacy.close();
  const db = await createBooksDb(name);
  try {
    const [saved] = await db.getAll('data');
    expect(saved.title).toBe('Original book');
    expect((await db.get('bookmark', saved.id))?.scrollX).toBe(123);
    expect(await db.get('lastItem', 0)).toEqual({ dataId: saved.id });
    expect([...db.objectStoreNames]).toEqual(activeStores);
  } finally {
    db.close();
    await deleteDB(name);
  }
});

test('rolls back the entire schema upgrade if cleanup fails', async () => {
  const name = 'reader-cleanup-rollback';
  await seed(name, 7);
  const original = IDBDatabase.prototype.deleteObjectStore;
  IDBDatabase.prototype.deleteObjectStore = function (store) {
    if (store === 'readingGoal') throw new Error('Simulated cleanup failure');
    return original.call(this, store);
  };
  try {
    await expect(createBooksDb(name)).rejects.toMatchObject({ name: 'AbortError' });
  } finally {
    IDBDatabase.prototype.deleteObjectStore = original;
  }
  const db = await openDB(name);
  try {
    expect(db.version).toBe(7);
    expect(await db.get('data', 7)).toEqual(book);
    expect(await db.get('bookmark', 7)).toEqual(bookmark);
    expect(await db.getAll('statistic')).toHaveLength(1);
    expect(await db.getAll('readingGoal')).toHaveLength(1);
    expect(await db.get('pdfBook', 9)).toEqual(pdf);
  } finally {
    db.close();
    await deleteDB(name);
  }
});

test('releases its connection when another tab requests a schema upgrade', async () => {
  const name = 'reader-cleanup-blocking';
  await createBooksDb(name);
  const next = await openDB(name, 9);
  expect(next.version).toBe(9);
  next.close();
  await deleteDB(name);
});

test('cleans only exact retired settings keys and is safe to repeat', () => {
  const values = new Map(
    Object.entries({
      statisticsEnabled: '1',
      readingGoal: '{invalid old JSON',
      trackerIdleTime: '30',
      statisticsMergeMode: 'merge',
      readingGoalsMergeMode: 'merge',
      lastStatisticsTab: 'Overview',
      lastSyncedSettingsSource: 'old goal source',
      fontSize: '24',
      theme: 'dark',
      autoBookmark: '1',
      syncTarget: 'Saved filesystem',
      lastExportedTypes: '["bookmark"]',
      statisticsEnabledForOtherFeature: 'keep'
    })
  );
  const storage = {
    removeItem: (key: string) => {
      values.delete(key);
    }
  };
  clearLegacyTrackingSettings(storage);
  clearLegacyTrackingSettings(storage);
  expect(Object.fromEntries(values)).toEqual({
    fontSize: '24',
    theme: 'dark',
    autoBookmark: '1',
    syncTarget: 'Saved filesystem',
    lastExportedTypes: '["bookmark"]',
    statisticsEnabledForOtherFeature: 'keep'
  });
});
