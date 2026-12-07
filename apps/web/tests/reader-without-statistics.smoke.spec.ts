/**
 * @license BSD-3-Clause
 * Copyright (c) 2026, ッツ Reader Authors
 * All rights reserved.
 */

import { expect, test, type Page } from '@playwright/test';
import { Buffer } from 'node:buffer';

const title = 'Reader without statistics';
const paragraph = 'هذا كتاب للقراءة باللغة العربية. نقرأ صفحة ثم نواصل القراءة.';

async function openBook(page: Page, tracking: boolean) {
  await page.addInitScript((enabled) => {
    // Match writableBooleanLocalStorageSubject's numeric boolean encoding.
    localStorage.setItem('statisticsEnabled', enabled ? '1' : '0');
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
      const transaction = db.transaction(['statistic', 'bookmark', 'lastModified']);
      const read = <T>(request: IDBRequest<T>) =>
        new Promise<T>((resolve, reject) => {
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      const [statistics, bookmarks, modified] = await Promise.all([
        read(transaction.objectStore('statistic').getAll()),
        read(transaction.objectStore('bookmark').getAll()),
        read(transaction.objectStore('lastModified').getAll())
      ]);
      return { statistics, bookmarks, modified };
    } finally {
      db.close();
    }
  });
}

for (const tracking of [false, true]) {
  test(`completes without statistics updates when tracking is ${tracking ? 'enabled' : 'disabled'}`, async ({
    page
  }) => {
    await openBook(page, tracking);
    if (tracking) {
      await expect(
        page.getByTitle('Click to open Tracker Menu or Double Click to toggle Tracker', {
          exact: true
        })
      ).toBeVisible();
    }
    const before = await readState(page);
    if (!tracking) {
      expect(before.statistics).toEqual([]);
      expect(before.modified).toEqual([]);
    }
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

test('exits with a saved position when optional statistics storage fails', async ({ page }) => {
  const warnings: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'warning') warnings.push(message.text());
  });
  await openBook(page, true);
  const tracker = page.getByTitle('Click to open Tracker Menu or Double Click to toggle Tracker', {
    exact: true
  });
  await expect(tracker).toBeVisible();
  await page.clock.install();
  await page.keyboard.press('p');
  await expect(tracker).not.toHaveClass(/text-app-danger/);
  await page.clock.fastForward(1500);
  await page.evaluate(() => {
    const original = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (stores, mode, options) {
      const names = typeof stores === 'string' ? [stores] : Array.from(stores);
      if (mode === 'readwrite' && names.includes('statistic')) {
        throw new DOMException('Simulated statistics storage failure', 'QuotaExceededError');
      }
      return original.call(this, stores, mode, options);
    };
  });
  await page.keyboard.press('ArrowLeft');
  await page.getByRole('button', { name: 'Show reader controls', exact: true }).click();
  await page.getByTitle('Go to Book Manager', { exact: true }).click();
  await expect(page).toHaveURL(/\/manage$/);
  await expect(page.getByRole('button', { name: title, exact: true })).toBeVisible();
  await expect(page.getByText('Error updating Statistics', { exact: true })).toBeHidden();
  expect(warnings.some((message) => message.includes('Could not save reading statistics'))).toBe(
    true
  );
  expect((await readState(page)).bookmarks[0]?.exploredCharCount).toBeGreaterThan(0);
});
