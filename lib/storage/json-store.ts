import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const dataRoot = path.join(process.cwd(), "data");
const liveRoot = path.join(dataRoot, "live");
const recordsRoot = path.join(dataRoot, "records");
const systemRoot = path.join(dataRoot, "system");
const writeQueues = new Map<string, Promise<void>>();

export async function ensureDataDirectories() {
  await Promise.all([
    mkdir(liveRoot, { recursive: true }),
    mkdir(recordsRoot, { recursive: true }),
    mkdir(systemRoot, { recursive: true }),
  ]);
}

export async function readJsonFile<T>(filePath: string, fallback: T): Promise<T> {
  try {
    const content = await readFile(filePath, "utf8");
    return JSON.parse(content.replace(/^\uFEFF/, "")) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return fallback;
    throw error;
  }
}

export async function writeJsonAtomically(filePath: string, value: unknown) {
  const previous = writeQueues.get(filePath) ?? Promise.resolve();
  const current = previous.catch(() => {}).then(async () => {
    await mkdir(path.dirname(filePath), { recursive: true });
    const temporaryPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    const content = `${JSON.stringify(value, null, 2)}\n`;
    await writeFile(temporaryPath, content, "utf8");
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          await rename(temporaryPath, filePath);
          break;
        } catch (error) {
          const code = (error as NodeJS.ErrnoException).code;
          if (attempt >= 6 || !["EPERM", "EBUSY", "EACCES"].includes(code ?? "")) throw error;
          await new Promise(resolve => setTimeout(resolve, 20 * (attempt + 1)));
        }
      }
    } finally {
      await rm(temporaryPath, { force: true });
    }
  });

  writeQueues.set(filePath, current);
  try {
    await current;
  } finally {
    if (writeQueues.get(filePath) === current) writeQueues.delete(filePath);
  }
}

export function deviceAccountsPath() {
  return path.join(systemRoot, "device-accounts.json");
}

export function recordActivityPath(activityId: string, date = new Date()) {
  const datePart = date.toISOString().slice(0, 10);
  return path.join(recordsRoot, `${datePart}-${activityId}.json`);
}
