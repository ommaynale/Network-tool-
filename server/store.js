import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

const EMPTY = { extraSpot: null, readings: {} };

/** JSON file store. Writes are queued and atomic so a crash can't truncate it. */
export function createStore(file) {
  let queue = Promise.resolve();

  async function read() {
    let text;
    try {
      text = await readFile(file, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') return structuredClone(EMPTY);
      throw err;
    }
    // A damaged file throws here, so it is never silently overwritten.
    const data = JSON.parse(text);
    if (!data || typeof data.readings !== 'object' || data.readings === null) {
      throw new Error(`${file} does not contain readings`);
    }
    return { extraSpot: data.extraSpot ?? null, readings: data.readings };
  }

  async function write(data) {
    await mkdir(path.dirname(file), { recursive: true });
    const temp = `${file}.tmp`;
    await writeFile(temp, JSON.stringify(data, null, 2));
    for (let attempt = 1; ; attempt++) {
      try {
        return await rename(temp, file);
      } catch (err) {
        // On Windows, antivirus or indexing can briefly lock the file.
        if (attempt === 5 || !['EPERM', 'EACCES', 'EBUSY'].includes(err.code)) throw err;
        await new Promise((resolve) => setTimeout(resolve, 40 * attempt));
      }
    }
  }

  /** Runs `change(data)` on the current data, saves it and returns it. */
  function update(change) {
    const result = queue.then(async () => {
      const data = await read();
      change(data);
      await write(data);
      return data;
    });
    queue = result.catch(() => {});
    return result;
  }

  return { read, update };
}
