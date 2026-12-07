/**
 * @license BSD-3-Clause
 * Copyright (c) 2026, ッツ Reader Authors
 * All rights reserved.
 */

import { expect, test } from '@playwright/test';

test('activates an updated worker, removes obsolete assets and redirects statistics offline', async ({
  page,
  context
}) => {
  await page.goto('/manage');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  // The initial worker does not claim clients; a navigation gives it control.
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);

  await page.evaluate(async () => {
    const oldBuild = await caches.open('build:retired-tracker-fixture');
    await oldBuild.put('/obsolete-tracker-fixture.js', new Response('retired tracker'));
    const fonts = await caches.open('ttu-userfonts');
    await fonts.put('/userfonts/update-fixture.ttf', new Response('preserved font fixture'));

    const current = await navigator.serviceWorker.ready;
    // A changed script URL exercises installation/activation of the real bundled
    // worker. The old cache is a fixture, not a complete historical deployment.
    const script = new URL(current.active!.scriptURL);
    script.searchParams.set('offline-update-test', '1');
    await navigator.serviceWorker.register(script.href, { scope: current.scope });
  });

  await expect
    .poll(() =>
      page.evaluate(() =>
        navigator.serviceWorker.controller?.scriptURL.includes('offline-update-test')
      )
    )
    .toBe(true);
  await expect
    .poll(() =>
      page.evaluate(async () => (await caches.keys()).includes('build:retired-tracker-fixture'))
    )
    .toBe(false);

  const cachedState = await page.evaluate(async () => {
    const font = await caches.match('/userfonts/update-fixture.ttf', {
      cacheName: 'ttu-userfonts'
    });
    const buildNames = (await caches.keys()).filter((name) => name.startsWith('build:'));
    const build = await caches.open(buildNames[0]);
    return {
      font: await font?.text(),
      buildNames,
      hasOldRoute: Boolean(await build.match('/statistics')),
      hasManager: Boolean(await build.match('/manage')),
      hasObsoleteAsset: Boolean(await caches.match('/obsolete-tracker-fixture.js'))
    };
  });
  expect(cachedState.font).toBe('preserved font fixture');
  expect(cachedState.buildNames).toHaveLength(1);
  expect(cachedState.hasOldRoute).toBe(true);
  expect(cachedState.hasManager).toBe(true);
  expect(cachedState.hasObsoleteAsset).toBe(false);

  await context.setOffline(true);
  await page.goto('/statistics');
  await expect(page).toHaveURL(/\/manage$/);
  await expect(page.getByRole('button', { name: 'Import Files', exact: true })).toBeVisible();
});
