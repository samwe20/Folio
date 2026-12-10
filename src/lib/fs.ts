import type { NoteMeta } from "../types";
import * as web from "./fs-web";
import { isTauri } from "./runtime";

export { titleFromPath, noteIdFromRelative } from "./paths";
export type { TrashItem } from "./paths";
export { WEB_LIBRARY_PATH } from "./runtime";

async function tauri() {
  return import("./fs-tauri");
}

export async function getDefaultLibraryPath(): Promise<string> {
  if (!isTauri()) return web.getDefaultLibraryPath();
  return (await tauri()).getDefaultLibraryPath();
}

export async function listNotes(libraryPath: string): Promise<NoteMeta[]> {
  if (!isTauri()) return web.listNotes(libraryPath);
  return (await tauri()).listNotes(libraryPath);
}

/** Notes plus every directory, including folders that do not contain a note yet. */
export async function listLibrary(
  libraryPath: string,
): Promise<{ notes: NoteMeta[]; folders: string[] }> {
  if (!isTauri()) return { notes: await web.listNotes(libraryPath), folders: [] };
  return (await tauri()).listLibrary(libraryPath);
}

export async function readNote(path: string): Promise<string> {
  if (!isTauri()) return web.readNote(path);
  return (await tauri()).readNote(path);
}

export async function writeNote(path: string, content: string): Promise<void> {
  if (!isTauri()) return web.writeNote(path, content);
  return (await tauri()).writeNote(path, content);
}

export async function createNote(
  libraryPath: string,
  title: string,
  content = "",
  relativeDir = "",
): Promise<string> {
  if (!isTauri()) return web.createNote(libraryPath, title, content, relativeDir);
  return (await tauri()).createNote(libraryPath, title, content, relativeDir);
}

export async function renameNote(oldPath: string, newTitle: string): Promise<string> {
  if (!isTauri()) return web.renameNote(oldPath, newTitle);
  return (await tauri()).renameNote(oldPath, newTitle);
}

export async function deleteNote(path: string): Promise<void> {
  if (!isTauri()) return web.deleteNote(path);
  return (await tauri()).deleteNote(path);
}

export async function createDemoLibrary(libraryPath: string): Promise<string> {
  if (!isTauri()) return web.createDemoLibrary(libraryPath);
  return (await tauri()).createDemoLibrary(libraryPath);
}

export async function ensureEnglishTutorialIfNeeded(libraryPath: string): Promise<string | null> {
  if (!isTauri()) return web.ensureEnglishTutorialIfNeeded(libraryPath);
  return (await tauri()).ensureEnglishTutorialIfNeeded(libraryPath);
}

export async function writeLibraryImage(libraryPath: string, file: File): Promise<string> {
  if (!isTauri()) return web.writeLibraryImage(libraryPath, file);
  return (await tauri()).writeLibraryImage(libraryPath, file);
}

export async function writeLibraryImageBytes(
  libraryPath: string,
  bytes: Uint8Array,
  originalName: string,
  mime: string,
): Promise<string> {
  if (!isTauri()) return web.writeLibraryImageBytes(libraryPath, bytes, originalName, mime);
  return (await tauri()).writeLibraryImageBytes(libraryPath, bytes, originalName, mime);
}

export async function join(...parts: string[]): Promise<string> {
  if (!isTauri()) return parts.join("/").replace(/\/+/g, "/");
  return (await tauri()).join(...parts);
}

export async function statNoteMtime(path: string): Promise<number | null> {
  if (!isTauri()) return web.statNoteMtime(path);
  return (await tauri()).statNoteMtime(path);
}

export async function moveToTrash(libraryPath: string, path: string): Promise<void> {
  if (!isTauri()) return web.moveToTrash(path);
  return (await tauri()).moveToTrash(libraryPath, path);
}

export async function listTrash(libraryPath: string) {
  if (!isTauri()) return web.listTrash(libraryPath);
  return (await tauri()).listTrash(libraryPath);
}

export async function restoreFromTrash(libraryPath: string, trashPath: string): Promise<string> {
  if (!isTauri()) return web.restoreFromTrash(trashPath);
  return (await tauri()).restoreFromTrash(libraryPath, trashPath);
}

export async function purgeFromTrash(libraryPath: string, trashPath: string): Promise<void> {
  if (!isTauri()) return web.purgeFromTrash(trashPath);
  return (await tauri()).purgeFromTrash(libraryPath, trashPath);
}
