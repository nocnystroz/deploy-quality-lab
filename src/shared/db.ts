import type { Job, StepResult } from './job';
import { ignoreUnsetErrorChecks } from './smoke';
import type { Series, SmokeRun, SmokeSuite, TestProfile } from './types';

const DB_NAME = 'deploy-speed-tester';
const VERSION = 4;
type Store = 'profiles' | 'series' | 'smokeSuites' | 'smokeRuns' | 'jobs' | 'jobResults';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, VERSION);
    request.onupgradeneeded = event => {
      const db = request.result;
      if (!db.objectStoreNames.contains('profiles')) db.createObjectStore('profiles', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('series')) {
        const store = db.createObjectStore('series', { keyPath: 'id' });
        store.createIndex('profileId', 'profileId');
        store.createIndex('createdAt', 'createdAt');
      }
      if (!db.objectStoreNames.contains('smokeSuites')) db.createObjectStore('smokeSuites', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('jobs')) db.createObjectStore('jobs', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('jobResults')) db.createObjectStore('jobResults', { keyPath: ['jobId', 'index'] });
      if (!db.objectStoreNames.contains('smokeRuns')) {
        const store = db.createObjectStore('smokeRuns', { keyPath: 'id' });
        store.createIndex('suiteId', 'suiteId'); store.createIndex('createdAt', 'createdAt');
      }
      // A fresh install (0) has nothing saved, so the checks stay on there.
      if (event.oldVersion > 0 && event.oldVersion < 4) disableErrorChecksOfSavedSuites(request.transaction!);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Suites saved before the error checks existed must not start failing on their own. */
function disableErrorChecksOfSavedSuites(transaction: IDBTransaction) {
  const rewrite = <T>(store: Store, change: (value: T) => T) => {
    const cursorRequest = transaction.objectStore(store).openCursor();
    cursorRequest.onsuccess = () => {
      const cursor = cursorRequest.result;
      if (!cursor) return;
      cursor.update(change(cursor.value as T));
      cursor.continue();
    };
  };
  rewrite<SmokeSuite>('smokeSuites', ignoreUnsetErrorChecks);
  // A job interrupted by the update carries its own copy of the suite.
  rewrite<JobRecord>('jobs', record => {
    const suite = record.job?.request.suite;
    return suite ? { ...record, job: { ...record.job!, request: { ...record.job!.request, suite: ignoreUnsetErrorChecks(suite) } } as Job } : record;
  });
}

async function request<T>(store: Store, mode: IDBTransactionMode, operation: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, mode);
    const req = operation(transaction.objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    transaction.oncomplete = () => db.close();
    transaction.onerror = () => reject(transaction.error);
  });
}

type JobRecord = { id: string; job?: Job; jobId?: string };
const jobRange = (jobId: string) => IDBKeyRange.bound([jobId, 0], [jobId, Number.MAX_SAFE_INTEGER]);

export const db = {
  /** Checkpoints of the single running job, so it survives service worker restarts. */
  job: {
    load: async () => (await request<JobRecord | undefined>('jobs', 'readonly', s => s.get('current')))?.job,
    save: (job: Job) => request<IDBValidKey>('jobs', 'readwrite', s => s.put({ id: 'current', job })),
    results: async (jobId: string) => (await request<{ result: StepResult }[]>('jobResults', 'readonly', s => s.getAll(jobRange(jobId)))).map(row => row.result),
    addResult: (jobId: string, index: number, result: StepResult) => request<IDBValidKey>('jobResults', 'readwrite', s => s.put({ jobId, index, result })),
    stopRequested: async (jobId: string) => (await request<JobRecord | undefined>('jobs', 'readonly', s => s.get('stop')))?.jobId === jobId,
    requestStop: (jobId: string) => request<IDBValidKey>('jobs', 'readwrite', s => s.put({ id: 'stop', jobId })),
    clear: async (jobId: string) => {
      await request<undefined>('jobResults', 'readwrite', s => s.delete(jobRange(jobId)));
      await request<undefined>('jobs', 'readwrite', s => s.clear());
    }
  },
  profiles: {
    list: () => request<TestProfile[]>('profiles', 'readonly', s => s.getAll()),
    put: (profile: TestProfile) => request<IDBValidKey>('profiles', 'readwrite', s => s.put(profile)),
    delete: (id: string) => request<undefined>('profiles', 'readwrite', s => s.delete(id))
  },
  series: {
    list: () => request<Series[]>('series', 'readonly', s => s.getAll()),
    put: (series: Series) => request<IDBValidKey>('series', 'readwrite', s => s.put(series)),
    delete: (id: string) => request<undefined>('series', 'readwrite', s => s.delete(id)),
    clear: () => request<undefined>('series', 'readwrite', s => s.clear()),
    /** Retains the newest series records and their artifacts. */
    prune: async (keep: number) => {
      if (!Number.isInteger(keep) || keep < 1 || keep > 1000) {
        throw new RangeError('Retention must be an integer between 1 and 1000.');
      }
      const all = await request<Series[]>('series', 'readonly', s => s.getAll());
      const expired = all.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(keep);
      await Promise.all(expired.map(item => request<undefined>('series', 'readwrite', s => s.delete(item.id))));
      return expired.length;
    }
  },
  smokeSuites: {
    list: () => request<SmokeSuite[]>('smokeSuites', 'readonly', s => s.getAll()),
    put: (suite: SmokeSuite) => request<IDBValidKey>('smokeSuites', 'readwrite', s => s.put(suite)),
    delete: (id: string) => request<undefined>('smokeSuites', 'readwrite', s => s.delete(id))
  },
  smokeRuns: {
    list: () => request<SmokeRun[]>('smokeRuns', 'readonly', s => s.getAll()),
    put: (run: SmokeRun) => request<IDBValidKey>('smokeRuns', 'readwrite', s => s.put(run)),
    delete: (id: string) => request<undefined>('smokeRuns', 'readwrite', s => s.delete(id)),
    clear: () => request<undefined>('smokeRuns', 'readwrite', s => s.clear())
  }
};
