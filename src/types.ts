import type { EditorFontId } from "./lib/fonts";
import type { UiLocale } from "./lib/i18n";

export interface NoteMeta {
  id: string;
  title: string;
  path: string;
  relativePath: string;
  mtime: number;
  createdAt: number | null;
}

export interface AppSettings {
  libraryPath: string | null;
  theme: "light" | "dark";
  focusMode: boolean;
  typewriter: boolean;
  showBacklinks: boolean;
  lastOpenPath: string | null;
  editorFont: EditorFontId;
  sortBy: "title" | "createdAt";
  sortDirection: "asc" | "desc";
  uiLocale: UiLocale;
  /** Default: remote http(s) images in preview are blocked (tracking-pixel mitigation). */
  previewRemoteImagesGlobal: boolean;
  /** Per-note override for remote images in preview (path → allow). */
  previewRemoteImagesNotes: Record<string, boolean>;
  /** Editor + preview text size in pixels (14–26). */
  editorFontSize: number;
  /** Writing column width for editor and preview. */
  lineWidth: LineWidth;
}

export type LineWidth = "narrow" | "normal" | "wide";

export const LINE_WIDTH_REMS: Record<LineWidth, string> = {
  narrow: "34rem",
  normal: "42rem",
  wide: "54rem",
};

export const FONT_SIZE_MIN = 14;
export const FONT_SIZE_MAX = 26;
export const FONT_SIZE_DEFAULT = 19;

export interface WikiTarget {
  raw: string;
  title: string;
  alias?: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  libraryPath: null,
  theme: "light",
  focusMode: false,
  typewriter: false,
  showBacklinks: true,
  lastOpenPath: null,
  editorFont: "literata",
  sortBy: "title",
  sortDirection: "asc",
  uiLocale: "en",
  previewRemoteImagesGlobal: false,
  previewRemoteImagesNotes: {},
  editorFontSize: FONT_SIZE_DEFAULT,
  lineWidth: "normal",
};
