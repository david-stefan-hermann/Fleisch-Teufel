/**
 * The photo on its way into a device draft: read, compressed and stored, which takes a moment after the pick. One
 * job per draft, by the `kv` key its page names it with (an editor's draft, a group's added photos). It is
 * known here and not in a component, because the page can go and come back meanwhile (the way through a search)
 * and dropping the draft has to end it: a photo that arrives later must not begin the draft again.
 *
 * The page side is `hooks/useAfterPhoto.ts`. Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
interface PhotoJob {
  /** True: the photo is in the draft; false: it failed, or the draft was dropped. */
  done: Promise<boolean>;
  end: (ok: boolean) => void;
}

const jobs = new Map<string, PhotoJob>();
const listeners = new Set<() => void>();
const changed = () => {
  for (const listener of listeners) listener();
};

/**
 * Runs `work`, which brings a photo into the draft; a failure is thrown to the caller, who says it. `wanted` turns
 * false once the draft was dropped: `work` asks it before it writes, and nothing is said about a failure then.
 */
export async function runPhotoJob(
  key: string,
  work: (wanted: () => boolean) => Promise<void>,
): Promise<void> {
  dropPhotoJob(key);
  let end!: PhotoJob['end'];
  const done = new Promise<boolean>((resolve) => (end = resolve));
  const job: PhotoJob = { done, end };
  const wanted = () => jobs.get(key) === job;
  jobs.set(key, job);
  changed();
  let ok = false;
  try {
    await work(wanted);
    ok = true;
  } catch (e) {
    if (wanted()) throw e;
  } finally {
    if (wanted()) {
      jobs.delete(key);
      changed();
      end(ok);
    }
  }
}

/** The draft is gone, and so is the photo on its way into it. */
export function dropPhotoJob(key: string): void {
  const job = jobs.get(key);
  if (!job) return;
  jobs.delete(key);
  changed();
  job.end(false);
}

export const hasPhotoJob = (key: string): boolean => jobs.has(key);

/** Whether the photo on its way arrived; true without one. */
export const photoJobDone = (key: string): Promise<boolean> => jobs.get(key)?.done ?? Promise.resolve(true);

export function onPhotoJobs(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
