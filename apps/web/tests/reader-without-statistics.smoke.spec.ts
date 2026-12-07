/**
 * @license BSD-3-Clause
 * Copyright (c) 2026, ッツ Reader Authors
 * All rights reserved.
 */

import { expect, test, type Page } from '@playwright/test';
import { Buffer } from 'node:buffer';
import { createEpub, epubTitle, secondChapter } from './fixtures/arabic-book-formats';

const title = 'Reader without statistics';
const paragraph = 'هذا كتاب للقراءة باللغة العربية. نقرأ صفحة ثم نواصل القراءة.';

async function openBook(page: Page, tracking: boolean) {
  await page.addInitScript((enabled) => {
    // Match writableBooleanLocalStorageSubject's numeric boolean encoding.
    localStorage.setItem('statisticsEnabled', enabled ? '1' : '0');
    localStorage.setItem('trackerAutoStartTime', '1');
    localStorage.setItem('addCharactersOnCompletion', '1');
    localStorage.setItem('openTrackerOnCompletion', '1');
    localStorage.setItem('autoBookmark', '0');
    localStorage.setItem('confirmClose', '0');
  }, tracking);
  await page.goto('/manage');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import Files', exact: true }).click();
  await (
    await chooser
  ).setFiles({
    name: `${title}.txt`,
    mimeType: 'text/plain',
    buffer: Buffer.from(`${paragraph}\n\n`.repeat(100))
  });
  await page.getByRole('button', { name: title, exact: true }).click();
  await expect(page.locator('.book-content')).toContainText(paragraph);
}

async function readState(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('books');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const stores = Array.from(db.objectStoreNames);
      const transaction = db.transaction(stores);
      const read = <T>(request: IDBRequest<T>) =>
        new Promise<T>((resolve, reject) => {
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      const [statistics, bookmarks, modified] = await Promise.all([
        stores.includes('statistic')
          ? read(transaction.objectStore('statistic').getAll())
          : Promise.resolve([]),
        read(transaction.objectStore('bookmark').getAll()),
        stores.includes('lastModified')
          ? read(transaction.objectStore('lastModified').getAll())
          : Promise.resolve([])
      ]);
      return { statistics, bookmarks, modified, stores };
    } finally {
      db.close();
    }
  });
}

for (const tracking of [false, true]) {
  test(`completes without tracking when the legacy preference is ${tracking ? 'enabled' : 'disabled'}`, async ({
    page
  }) => {
    await openBook(page, tracking);
    await expect(
      page.getByTitle('Click to open Tracker Menu or Double Click to toggle Tracker')
    ).toHaveCount(0);
    const before = await readState(page);
    expect(before.stores).not.toContain('statistic');
    expect(before.stores).not.toContain('readingGoal');
    expect(before.statistics).toEqual([]);
    expect(before.modified).toEqual([]);
    await page.getByRole('button', { name: 'Show reader controls', exact: true }).click();
    await page.getByTitle('Complete Book', { exact: true }).click();
    await expect(
      page.getByText('Would you like to complete this Book?', { exact: true })
    ).toBeVisible();
    await page.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect.poll(async () => (await readState(page)).bookmarks[0]?.progress).toBe(1);
    const after = await readState(page);
    expect(after.statistics).toEqual(before.statistics);
    expect(after.modified).toEqual(before.modified);
    expect(after.bookmarks[0].includesArabicCharacters).toBe(true);
    expect(after.bookmarks[0].exploredCharCount).toBeGreaterThan(0);
    await expect(
      page.getByText('Would you like to complete this Book?', { exact: true })
    ).toBeHidden();
    await expect(page.getByTitle('Close Tracker Menu', { exact: true })).toBeHidden();
  });
}

test('legacy tracker settings and shortcuts do not collect activity or block exit', async ({
  page
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openBook(page, true);
  await page.clock.install();
  await page.evaluate(() => {
    const original = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (stores, mode, options) {
      const names = typeof stores === 'string' ? [stores] : Array.from(stores);
      if (mode === 'readwrite' && names.includes('statistic')) {
        throw new DOMException('Unexpected statistics write', 'QuotaExceededError');
      }
      return original.call(this, stores, mode, options);
    };
  });
  await page.keyboard.press('p');
  await page.keyboard.press('f');
  await page.keyboard.press('ArrowLeft');
  const progress = page.getByTitle('Click to copy Progress', { exact: true });
  await expect.poll(async () => Number.parseInt(await progress.innerText(), 10)).toBeGreaterThan(0);
  await page.clock.fastForward(12000);
  expect((await readState(page)).statistics).toEqual([]);
  await expect(page.getByTitle('Close Tracker Menu')).toHaveCount(0);
  await page.getByRole('button', { name: 'Show reader controls', exact: true }).click();
  await expect(page.getByTitle('Go to Statistics')).toHaveCount(0);
  await page.getByTitle('Go to Book Manager', { exact: true }).click();
  await expect(page).toHaveURL(/\/manage$/);
  await expect(page.getByRole('button', { name: title, exact: true })).toBeVisible();
  const state = await readState(page);
  expect(state.bookmarks[0]?.exploredCharCount).toBeGreaterThan(0);
  expect(state.statistics).toEqual([]);
  expect(state.modified).toEqual([]);
  expect(errors).toEqual([]);
});

test('shows only reading/data settings and redirects old statistics links', async ({ page }) => {
  await page.goto('/settings');
  const navigation = page.getByRole('navigation', { name: 'Settings', exact: true });
  await expect(navigation.getByRole('button')).toHaveText(['Reader', 'Data']);
  await navigation.getByRole('button', { name: 'Data', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Automatic sync', exact: true })).toBeVisible();
  await expect(page.getByText('Track reading statistics', { exact: true })).toHaveCount(0);
  await expect(page.getByTitle('Go to Statistics')).toHaveCount(0);
  await page.goto('/statistics');
  await expect(page).toHaveURL(/\/manage$/);
});

for (const mode of ['paginated', 'continuous']) {
  test('chapter selection closes the TOC and navigates in ' + mode + ' mode', async ({ page }) => {
    await page.goto('/settings');
    await page.getByRole('combobox', { name: 'View mode', exact: true }).selectOption(mode);
    await page.goto('/manage');
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Import Files', exact: true }).click();
    await (
      await chooser
    ).setFiles({
      name: 'chapters.epub',
      mimeType: 'application/epub+zip',
      buffer: await createEpub()
    });
    await page.getByRole('button', { name: epubTitle, exact: true }).click();
    await expect(page.locator('.book-content')).toBeVisible();
    await page.getByRole('button', { name: 'Show reader controls', exact: true }).click();
    await page.getByTitle('Open Table of Contents', { exact: true }).click();
    await page.getByTitle('Go to ' + secondChapter, { exact: true }).click();
    await expect(page.getByTitle('Close Table of Contents')).toHaveCount(0);
    await expect(
      page.locator('.book-content').getByText(secondChapter, { exact: true })
    ).toBeInViewport();
    await page.keyboard.press('ArrowLeft');
    await expect(
      page.getByRole('button', { name: 'Show reader controls', exact: true })
    ).toBeVisible();
  });
}
