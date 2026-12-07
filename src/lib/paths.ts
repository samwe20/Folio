const MD_EXT = /\.md$/i;

export function titleFromPath(path: string): string {
  const name = path.split(/[/\\]/).pop() ?? path;
  return name.replace(MD_EXT, "");
}

export function noteIdFromRelative(relativePath: string): string {
  return relativePath.replace(/\\/g, "/").replace(MD_EXT, "").toLowerCase();
}

export interface TrashItem {
  /** Absolute (native) or store-relative (web) path of the trashed file. */
  path: string;
  /** Original file name shown in the Trash dialog. */
  name: string;
  /** When the note was moved to trash (epoch ms). */
  deletedAt: number;
}

/** Folder inside the library where deleted notes wait. Skipped by the scanner (dot-folders). */
export const TRASH_DIR = ".trash";

/** Trash files are stored as "<timestamp>-<name>.md"; show the original name. */
export function trashDisplayName(fileName: string): string {
  const prefixed = /^\d{13,}-(.+)$/.exec(fileName);
  return prefixed ? prefixed[1] : fileName;
}
