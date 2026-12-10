import { safeNoteTitle } from "./names";
import {
  exists,
  mkdir,
  readDir,
  readTextFile,
  remove,
  rename,
  stat,
  writeFile,
  writeTextFile,
} from "@tauri-apps/plugin-fs";
import {
  extensionForImageMime,
  LIBRARY_ASSETS_DIR,
  resolveImageMime,
  safeImageBaseName,
} from "./imageAssets";
import { appDataDir, dirname, documentDir, join } from "@tauri-apps/api/path";
import { LazyStore } from "@tauri-apps/plugin-store";
import type { NoteMeta } from "../types";
import {
  ensureEnglishTutorialForDemo,
  hasLegacyCzechStarter,
  replaceLegacyCzechTutorial,
} from "./tutorialLibrary";
import { noteIdFromRelative, titleFromPath, TRASH_DIR, trashDisplayName, type TrashItem } from "./paths";

const MD_EXT = /\.md$/i;
// Atomic saves replace the file, which can change its filesystem birth time.
// Preserve the original creation date outside the user's Markdown files.
const creationDates = new LazyStore("folio-creation-dates.json");

async function creationDate(path: string, birthtime: Date | null): Promise<number | null> {
  const saved = await creationDates.get<{ createdAt: number | null }>(path);
  return saved ? saved.createdAt : birthtime ? Number(birthtime) : null;
}

async function rememberCreationDate(path: string, createdAt: number | null) {
  const saved = await creationDates.get<{ createdAt: number | null }>(path);
  if (saved && saved.createdAt === createdAt) return;
  await creationDates.set(path, { createdAt });
  await creationDates.save();
}

export async function ensureDir(path: string): Promise<void> {
  if (!(await exists(path))) {
    await mkdir(path, { recursive: true });
  }
}

export async function getDefaultLibraryPath(): Promise<string> {
  try {
    const docs = await documentDir();
    if (docs) return await join(docs, "Folio", "Library");
  } catch {
    /* fall through */
  }
  const root = await appDataDir();
  return await join(root, "Folio", "Library");
}

function relativeToLibrary(root: string, full: string): string {
  return full.slice(root.length).replace(/^[/\\]/, "").replace(/\\/g, "/");
}

/** Atomic saves replace the file, so a listing can observe a path that is gone a moment later. */
function isMissingPath(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /os error 2\b|os error 3\b|not found|cannot find the (file|path)|enoent/i.test(message);
}

async function metadata(full: string) {
  try {
    return await stat(full);
  } catch (error) {
    if (!isMissingPath(error)) throw error;
    await new Promise((resolve) => setTimeout(resolve, 40));
    try {
      return await stat(full);
    } catch (retryError) {
      if (!isMissingPath(retryError)) throw retryError;
      return null;
    }
  }
}

async function walkLibrary(
  root: string,
  current: string,
  notes: NoteMeta[],
  folders: string[],
  seen: Set<string>,
): Promise<void> {
  if (seen.has(current)) return;
  seen.add(current);
  let entries;
  try {
    entries = await readDir(current);
  } catch (error) {
    if (isMissingPath(error)) return;
    throw error;
  }
  for (const entry of entries) {
    const full = await join(current, entry.name);
    if (entry.isDirectory) {
      if (entry.name.startsWith(".")) continue;
      const relativePath = relativeToLibrary(root, full);
      if (relativePath) folders.push(relativePath);
      await walkLibrary(root, full, notes, folders, seen);
      continue;
    }
    if (!MD_EXT.test(entry.name)) continue;
    const info = await metadata(full);
    if (!info) continue;
    const relativePath = relativeToLibrary(root, full);
    notes.push({
      id: noteIdFromRelative(relativePath),
      title: titleFromPath(entry.name),
      path: full,
      relativePath,
      mtime: info.mtime ? Number(info.mtime) : Date.now(),
      createdAt: await creationDate(full, info.birthtime),
    });
  }
}

export async function listLibrary(
  libraryPath: string,
): Promise<{ notes: NoteMeta[]; folders: string[] }> {
  if (!(await exists(libraryPath))) return { notes: [], folders: [] };
  const notes: NoteMeta[] = [];
  const folders: string[] = [];
  await walkLibrary(libraryPath, libraryPath, notes, folders, new Set());
  notes.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }));
  folders.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  return { notes, folders };
}

export async function listNotes(libraryPath: string): Promise<NoteMeta[]> {
  return (await listLibrary(libraryPath)).notes;
}

export async function readNote(path: string): Promise<string> {
  return await readTextFile(path);
}

export async function writeNote(path: string, content: string): Promise<void> {
  const parent = await dirname(path);
  await ensureDir(parent);
  const createdAt = await exists(path)
    ? await creationDate(path, (await stat(path)).birthtime)
    : Date.now();
  // Persist before replacing the original so an interrupted save cannot lose it.
  await rememberCreationDate(path, createdAt);
  const temporary = await join(parent, ".folio-" + crypto.randomUUID() + ".tmp");
  try {
    await writeTextFile(temporary, content);
    await rename(temporary, path);
  } finally {
    if (await exists(temporary)) await remove(temporary);
  }
}

export async function createNote(
  libraryPath: string,
  title: string,
  content = "",
  relativeDir = "",
): Promise<string> {
  const safe = safeNoteTitle(title);
  const base = relativeDir ? await join(libraryPath, relativeDir) : libraryPath;

  let fileName = `${safe}.md`;
  let path = await join(base, fileName);
  let i = 2;
  while (await exists(path)) {
    fileName = `${safe} ${i}.md`;
    path = await join(base, fileName);
    i += 1;
  }
  await writeNote(path, content);
  return path;
}

export async function renameNote(oldPath: string, newTitle: string): Promise<string> {
  const dir = await dirname(oldPath);
  const safe = safeNoteTitle(newTitle);
  let next = await join(dir, `${safe}.md`);
  if (next === oldPath) return oldPath;

  let i = 2;
  while ((await exists(next)) && next !== oldPath) {
    next = await join(dir, `${safe} ${i}.md`);
    i += 1;
  }
  const createdAt = await creationDate(oldPath, (await stat(oldPath)).birthtime);
  await rememberCreationDate(next, createdAt);
  await rename(oldPath, next);
  await creationDates.delete(oldPath);
  await creationDates.save();
  return next;
}

export async function deleteNote(path: string): Promise<void> {
  await remove(path);
  await creationDates.delete(path);
  await creationDates.save();
}

const MAX_LIBRARY_IMAGE_BYTES = 25 * 1024 * 1024;

export async function writeLibraryImage(libraryPath: string, file: File): Promise<string> {
  if (file.size > MAX_LIBRARY_IMAGE_BYTES) {
    throw new Error("Image is too large.");
  }
  const ext = extensionForImageMime(resolveImageMime(file));
  if (!ext) throw new Error("Unsupported image type.");
  const assetsDir = await join(libraryPath, LIBRARY_ASSETS_DIR);
  await ensureDir(assetsDir);
  const stem = safeImageBaseName(file.name);
  let fileName = `${stem}.${ext}`;
  let dest = await join(assetsDir, fileName);
  let suffix = 2;
  while (await exists(dest)) {
    fileName = `${stem}-${suffix}.${ext}`;
    dest = await join(assetsDir, fileName);
    suffix += 1;
  }
  const data = new Uint8Array(await file.arrayBuffer());
  await writeFile(dest, data);
  return `${LIBRARY_ASSETS_DIR}/${fileName}`;
}

export async function writeLibraryImageBytes(
  libraryPath: string,
  bytes: Uint8Array,
  originalName: string,
  mime: string,
): Promise<string> {
  if (bytes.byteLength > MAX_LIBRARY_IMAGE_BYTES) {
    throw new Error("Image is too large.");
  }
  const ext = extensionForImageMime(mime);
  if (!ext) throw new Error("Unsupported image type.");
  const assetsDir = await join(libraryPath, LIBRARY_ASSETS_DIR);
  await ensureDir(assetsDir);
  const stem = safeImageBaseName(originalName);
  let fileName = `${stem}.${ext}`;
  let dest = await join(assetsDir, fileName);
  let suffix = 2;
  while (await exists(dest)) {
    fileName = `${stem}-${suffix}.${ext}`;
    dest = await join(assetsDir, fileName);
    suffix += 1;
  }
  await writeFile(dest, bytes);
  return `${LIBRARY_ASSETS_DIR}/${fileName}`;
}

async function tutorialSeedDeps(libraryPath: string) {
  return {
    libraryPath,
    join,
    writeNote,
    deleteNote,
  };
}

export async function ensureEnglishTutorialIfNeeded(libraryPath: string): Promise<string | null> {
  await ensureDir(libraryPath);
  const existing = await listNotes(libraryPath);
  if (!hasLegacyCzechStarter(existing)) return null;
  return replaceLegacyCzechTutorial(existing, await tutorialSeedDeps(libraryPath));
}

export async function createDemoLibrary(libraryPath: string): Promise<string> {
  await ensureDir(libraryPath);
  const existing = await listNotes(libraryPath);
  return ensureEnglishTutorialForDemo(existing, await tutorialSeedDeps(libraryPath));
}

/** Current on-disk modification time; used to spot external edits (synced folders). */
export async function statNoteMtime(path: string): Promise<number | null> {
  try {
    const info = await stat(path);
    return info.mtime ? Number(info.mtime) : null;
  } catch {
    return null;
  }
}

async function ensureTrashDir(libraryPath: string): Promise<string> {
  const dir = await join(libraryPath, TRASH_DIR);
  await ensureDir(dir);
  return dir;
}

/** Move a note into `<library>/.trash/` instead of deleting it outright. */
export async function moveToTrash(libraryPath: string, notePath: string): Promise<void> {
  const dir = await ensureTrashDir(libraryPath);
  const fileName = notePath.split(/[/\\]/).pop() ?? "note.md";
  const dest = await join(dir, `${Date.now()}-${fileName}`);
  let createdAt: number | null = null;
  try {
    createdAt = await creationDate(notePath, (await stat(notePath)).birthtime);
  } catch {
    /* keep null; restore falls back to filesystem birth time */
  }
  await rememberCreationDate(dest, createdAt);
  await creationDates.delete(notePath);
  await creationDates.save();
  await rename(notePath, dest);
}

export async function listTrash(libraryPath: string): Promise<TrashItem[]> {
  const dir = await join(libraryPath, TRASH_DIR);
  if (!(await exists(dir))) return [];
  const entries = await readDir(dir);
  const items: TrashItem[] = [];
  for (const entry of entries) {
    if (entry.isDirectory || !MD_EXT.test(entry.name)) continue;
    const full = await join(dir, entry.name);
    const info = await stat(full);
    items.push({
      path: full,
      name: trashDisplayName(entry.name),
      deletedAt: info.mtime ? Number(info.mtime) : Date.now(),
    });
  }
  items.sort((a, b) => b.deletedAt - a.deletedAt);
  return items;
}

/** Restore a trashed note into the library root, keeping its creation date. */
export async function restoreFromTrash(libraryPath: string, trashPath: string): Promise<string> {
  const fileName = trashPath.split(/[/\\]/).pop() ?? "note.md";
  const name = trashDisplayName(fileName);
  const stem = name.replace(MD_EXT, "");
  let dest = await join(libraryPath, `${stem}.md`);
  let i = 2;
  while (await exists(dest)) {
    dest = await join(libraryPath, `${stem} ${i}.md`);
    i += 1;
  }
  const createdAt = await creationDate(trashPath, null);
  await rename(trashPath, dest);
  await rememberCreationDate(dest, createdAt);
  await creationDates.delete(trashPath);
  await creationDates.save();
  return dest;
}

export async function purgeFromTrash(_libraryPath: string, trashPath: string): Promise<void> {
  await remove(trashPath);
  await creationDates.delete(trashPath);
  await creationDates.save();
}

export { join };
