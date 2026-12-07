/**
 * @license BSD-3-Clause
 * Copyright (c) 2026, ッツ Reader Authors
 * All rights reserved.
 */

import { booksSchemaVersion, type default as BooksDb } from './versions/books-db';
import type BooksDbV6 from './versions/v6/books-db-v6';
import { openDB, type IDBPDatabase } from 'idb';
import upgradeBooksDbFromV2 from './versions/v2/upgrade';

export function createBooksDb(name = 'books') {
  const database = openDB<BooksDb>(name, booksSchemaVersion, {
    upgrade(db, oldVersion, newVersion, transaction) {
      const abortUpgrade = () => {
        // The open request reports the failure; also consume idb's transaction rejection.
        void transaction.done.catch(() => {});
        try {
          transaction.abort();
        } catch {
          /* The transaction may already have aborted. */
        }
      };
      const finishUpgrade = () => {
        if (oldVersion < 4) db.createObjectStore('storageSource', { keyPath: 'name' });
        if (oldVersion < 6) {
          db.createObjectStore('audioBook', { keyPath: 'title' });
          db.createObjectStore('subtitle', { keyPath: 'title' });
        }
        // Version 7 already has PDFs. Recreating these stores would abort its upgrade.
        if (oldVersion < 7) {
          db.createObjectStore('pdfBook', { keyPath: 'id', autoIncrement: true });
          db.createObjectStore('pdfFile');
        }
        // Audited: these have no remaining consumers. Connections live in storageSource.
        const legacy = db as unknown as IDBPDatabase<BooksDbV6>;
        for (const store of ['statistic', 'readingGoal', 'lastModified', 'handle'] as const) {
          if (legacy.objectStoreNames.contains(store)) legacy.deleteObjectStore(store);
        }
      };
      if (oldVersion === 2) {
        // idb does not await upgrade callbacks: explicitly abort on async migration failure.
        void upgradeBooksDbFromV2(db, oldVersion, newVersion, transaction)
          .then(finishUpgrade)
          .catch(abortUpgrade);
      } else {
        try {
          if (oldVersion === 0) {
            db.createObjectStore('data', { keyPath: 'id', autoIncrement: true }).createIndex(
              'title',
              'title'
            );
            db.createObjectStore('bookmark', { keyPath: 'dataId' });
            db.createObjectStore('lastItem');
          }
          finishUpgrade();
        } catch {
          abortUpgrade();
        }
      }
    },
    blocking() {
      // Let another reader tab upgrade the schema rather than holding it open.
      void database.then((db) => db.close());
    }
  });
  return database;
}
