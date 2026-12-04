import { access, copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * One JSON document on disk, copied from its seed on first use. Writes are
 * serialised and atomic (temp file + rename) so a crash can't truncate data.
 */
export class JsonFileStore<T> {
  private cache: T | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly file: string,
    private readonly seedFile: string | null,
    private readonly fallback: T,
  ) {}

  read(): Promise<T> {
    return this.enqueue(() => this.load());
  }

  /** `change` returns the next document plus a result for the caller. */
  mutate<R>(change: (current: T) => { next: T; result: R }): Promise<R> {
    return this.enqueue(async () => {
      const { next, result } = change(await this.load());
      const tmp = `${this.file}.tmp`;
      await writeFile(tmp, JSON.stringify(next, null, 2));
      await rename(tmp, this.file);
      this.cache = next;
      return result;
    });
  }

  private enqueue<R>(job: () => Promise<R>): Promise<R> {
    const run = this.queue.then(job);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async load(): Promise<T> {
    if (this.cache !== null) return this.cache;
    await mkdir(path.dirname(this.file), { recursive: true });
    try {
      await access(this.file);
    } catch {
      if (this.seedFile) await copyFile(this.seedFile, this.file);
      else await writeFile(this.file, JSON.stringify(this.fallback));
    }
    this.cache = JSON.parse(await readFile(this.file, 'utf8')) as T;
    return this.cache;
  }
}
