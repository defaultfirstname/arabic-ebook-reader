/**
 * @license BSD-3-Clause
 * Copyright (c) 2026, ッツ Reader Authors
 * All rights reserved.
 */

import { expect, test, type Page } from '@playwright/test';
import {
  BlobReader,
  TextReader,
  Uint8ArrayReader,
  Uint8ArrayWriter,
  ZipReader,
  ZipWriter
} from '@zip.js/zip.js';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';

const title = 'Legacy transfer book';

async function archive(progress = 0.1, modified = 100) {
  const book = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false });
  await book.add(
    'staticdata.json',
    new TextReader(
      JSON.stringify({
        title,
        elementHtml: `<div id="section-1">${'<p>هذا كتاب عربي للقراءة.</p>'.repeat(100)}</div>`
      })
    )
  );
  const backup = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false });
  await backup.add(`${title}/bookdata_1_6_400_1_0.zip`, new Uint8ArrayReader(await book.close()));
  await backup.add(
    `${title}/progress_1_6_${modified}_${progress}.json`,
    new TextReader(
      JSON.stringify({
        dataId: 99,
        exploredCharCount: Math.round(400 * progress),
        includesArabicCharacters: true,
        progress,
        lastBookmarkModified: modified
      })
    )
  );
  // Deliberately unreadable: supported data must restore without parsing retired entries.
  await backup.add(`${title}/statistics_1_6_100.json`, new TextReader('invalid history JSON'));
  await backup.add('History only/statistics_1_6_100.json', new TextReader('invalid history JSON'));
  await backup.add('ttu-user-goals_1_6_100.json', new TextReader('invalid goals JSON'));
  return Buffer.from(await backup.close());
}

async function restore(page: Page, buffer: Buffer) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import Backup', exact: true }).click();
  await (await chooser).setFiles({ name: 'legacy.zip', mimeType: 'application/zip', buffer });
  await expect(page.getByRole('button', { name: title, exact: true })).toBeVisible();
  // The cancel control goes away when every supported transfer operation finishes.
  await expect(page.getByTitle('Cancel Operation', { exact: true })).toHaveCount(0);
}

async function state(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('books');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const tx = db.transaction(['data', 'bookmark', 'statistic', 'readingGoal']);
      const read = <T>(request: IDBRequest<T>) =>
        new Promise<T>((resolve, reject) => {
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      const [books, bookmarks, statistics, goals] = await Promise.all([
        read(tx.objectStore('data').getAll()),
        read(tx.objectStore('bookmark').getAll()),
        read(tx.objectStore('statistic').getAll()),
        read(tx.objectStore('readingGoal').getAll())
      ]);
      return { titles: books.map((book) => book.title), bookmarks, statistics, goals };
    } finally {
      db.close();
    }
  });
}

test('restores legacy book data, filters saved export types, and exports without history', async ({
  page,
  browser
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'lastExportedTypes',
      JSON.stringify(['statistic', 'bookmark', 'readingGoal'])
    )
  );
  await page.goto('/manage');
  await restore(page, await archive());
  const imported = await state(page);
  expect(imported.titles).toEqual([title]);
  expect(imported.bookmarks[0].progress).toBe(0.1);
  expect(imported.statistics).toEqual([]);
  expect(imported.goals).toEqual([]);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lastExportedTypes')!))).toEqual(
    ['bookmark']
  );

  // Dormant history from an existing installation must remain unchanged, but never export.
  await page.evaluate(async (bookTitle) => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('books');
      request.onsuccess = () => resolve(request.result);
    });
    try {
      const tx = db.transaction(['statistic', 'readingGoal'], 'readwrite');
      tx.objectStore('statistic').put({
        title: bookTitle,
        dateKey: '2026-12-07',
        charactersRead: 10,
        readingTime: 5
      });
      tx.objectStore('readingGoal').put({
        goalStartDate: '2026-12-07',
        goalEndDate: '',
        timeGoal: 60
      });
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }, title);
  const before = await state(page);
  await page.getByTitle('Enable Book Selection').getByRole('button').click();
  await page.getByRole('button', { name: title, exact: true }).click();
  await page.getByTitle('Open Export Menu', { exact: true }).click();
  await expect(page.getByRole('checkbox', { name: 'Statistics', exact: true })).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: 'Bookmark', exact: true })).toBeChecked();
  await page.getByRole('checkbox', { name: 'Book Data', exact: true }).check();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  const file = await download;
  const buffer = await readFile((await file.path())!);
  const reader = new ZipReader(new BlobReader(new Blob([buffer])), { useWebWorkers: false });
  const names = (await reader.getEntries()).map((entry) => entry.filename);
  await reader.close();
  expect(names.some((name) => name.startsWith(`${title}/bookdata_`))).toBe(true);
  expect(names.some((name) => name.startsWith(`${title}/progress_`))).toBe(true);
  expect(names.some((name) => /statistics_|ttu-user-goals_/.test(name))).toBe(false);
  expect(await state(page)).toEqual(before);

  const context = await browser.newContext();
  try {
    const fresh = await context.newPage();
    await fresh.goto('http://127.0.0.1:4180/manage');
    await restore(fresh, buffer);
    const restored = await state(fresh);
    expect(restored.titles).toEqual([title]);
    expect(restored.bookmarks[0].progress).toBe(0.1);
    expect(restored.statistics).toEqual([]);
    expect(restored.goals).toEqual([]);
  } finally {
    await context.close();
  }
});

test('preserves newer bookmarks by default and restores older ones with explicit overwrite', async ({
  page
}) => {
  await page.goto('/manage');
  await restore(page, await archive(0.5, 200));
  await restore(page, await archive(0.1, 100));
  expect((await state(page)).bookmarks[0].progress).toBe(0.5);
  expect((await state(page)).bookmarks[0].lastBookmarkModified).toBe(200);
  await page.goto('/settings');
  await page
    .getByRole('navigation', { name: 'Settings', exact: true })
    .getByRole('button', { name: 'Data', exact: true })
    .click();
  await page
    .getByRole('combobox', { name: 'When to overwrite data', exact: true })
    .selectOption('overwrite');
  await page.goto('/manage');
  await restore(page, await archive(0.1, 100));
  const restored = await state(page);
  expect(restored.bookmarks[0].progress).toBe(0.1);
  expect(restored.bookmarks[0].lastBookmarkModified).toBe(100);
  expect(restored.statistics).toEqual([]);
  expect(restored.goals).toEqual([]);
});
