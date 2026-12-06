import {
  mkdir,
  readFile,
  rename,
  writeFile,
  open,
  unlink,
  stat,
} from "node:fs/promises";

// The local launcher and the refresh command must read and write the same
// snapshots. Rename only after the complete JSON has reached disk.
export function fileBucket(directory) {
  return {
    // A noon automation and an HTTP read can reach the same board together.
    // Serialize its refresh across local Node processes, then re-read the cache.
    async withLock(key, work) {
      await mkdir(directory, { recursive: true });
      const path = new URL(`${key}.lock`, directory);
      for (;;) {
        let handle;
        try {
          handle = await open(path, "wx");
        } catch (error) {
          if (error.code !== "EEXIST") throw error;
          const file = await stat(path).catch(() => null);
          if (file && Date.now() - file.mtimeMs > 30 * 60000)
            await unlink(path).catch(() => {});
          else await new Promise((done) => setTimeout(done, 400));
          continue;
        }
        try {
          return await work();
        } finally {
          await handle.close();
          await unlink(path);
        }
      }
    },
    async get(key) {
      try {
        const content = await readFile(new URL(key, directory), "utf8");
        return { json: () => JSON.parse(content) };
      } catch (error) {
        if (error.code === "ENOENT") return null;
        throw error;
      }
    },
    async put(key, content) {
      await mkdir(directory, { recursive: true });
      const temp = new URL(`${key}.${process.pid}.tmp`, directory);
      await writeFile(temp, content, "utf8");
      await rename(temp, new URL(key, directory));
    },
  };
}
