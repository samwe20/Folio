import type { NoteMeta, WikiTarget } from "../types";
import { markdownLanguage } from "@codemirror/lang-markdown";

const WIKI_RE = /\[\[([^\]|#<>"&\n]+)(?:\|([^\]<>"&\n]+))?\]\]/g;

export type ContentHit = {
  note: NoteMeta;
  /** Plain-text window around the first match (whitespace trimmed). */
  snippet: string;
  /** Match bounds relative to `snippet`. */
  matchStart: number;
  matchEnd: number;
};

const SNIPPET_RADIUS = 56;

function snippetAround(text: string, at: number, matchLength: number) {
  const start = Math.max(0, at - SNIPPET_RADIUS);
  const end = Math.min(text.length, at + matchLength + SNIPPET_RADIUS);
  const raw = text.slice(start, end);
  const leading = raw.length - raw.trimStart().length;
  const snippet = raw.trim();
  const matchStart = at - start - leading;
  return { snippet, matchStart, matchEnd: matchStart + matchLength };
}

/** Strip fenced/inline code so example [[links]] inside code are ignored. */
export function stripCodeForLinks(text: string): string {
  const masked = text.split("");
  markdownLanguage.parser.parse(text).iterate({ enter(node) {
    if (/^(FencedCode|CodeBlock|InlineCode|HTMLBlock|HTMLTag)$/.test(node.name)) {
      masked.fill(" ", node.from, node.to);
      return false;
    }
  } });
  return masked.join("");
}

export function parseWikiTargets(text: string): WikiTarget[] {
  const out: WikiTarget[] = [];
  const scan = stripCodeForLinks(text);
  for (const match of scan.matchAll(WIKI_RE)) {
    const title = match[1]?.trim();
    if (!title) continue;
    out.push({
      raw: match[0],
      title,
      alias: match[2]?.trim(),
    });
  }
  return out;
}

export function normalizeTitle(title: string): string {
  return title.trim().replace(/\\/g, "/").replace(/\.md$/i, "").toLowerCase();
}

export class NoteIndex {
  private notes: NoteMeta[] = [];
  private byId = new Map<string, NoteMeta>();
  private byTitle = new Map<string, NoteMeta>();
  private content = new Map<string, string>();
  private outgoing = new Map<string, Set<string>>();
  private incoming = new Map<string, Set<string>>();
  private locale = "en";

  /** Locale used for backlink sorting; kept in sync with the UI language. */
  setSortLocale(locale: string) {
    this.locale = locale;
  }

  setNotes(notes: NoteMeta[]) {
    this.notes = notes;
    this.byId.clear();
    this.byTitle.clear();
    this.content.clear();
    this.outgoing.clear();
    this.incoming.clear();
    for (const note of notes) {
      this.byId.set(note.id, note);
      this.byTitle.set(normalizeTitle(note.title), note);
      this.byTitle.set(normalizeTitle(note.relativePath), note);
    }
  }

  /** Path → text for notes that already have indexed content. */
  exportContentByPath(): Map<string, string> {
    const saved = new Map<string, string>();
    for (const note of this.notes) {
      const text = this.content.get(note.id);
      if (text !== undefined) saved.set(note.path, text);
    }
    return saved;
  }

  /** Put back content kept across a sidebar rescan. Unknown paths are ignored. */
  restoreContentByPath(saved: ReadonlyMap<string, string>) {
    for (const note of this.notes) {
      const text = saved.get(note.path);
      if (text !== undefined) this.setContent(note.path, text);
    }
  }

  getNotes() {
    return this.notes;
  }

  getNoteByPath(path: string) {
    return this.notes.find((n) => n.path === path) ?? null;
  }

  resolve(title: string): NoteMeta | null {
    const key = normalizeTitle(title);
    return this.byTitle.get(key) ?? this.byId.get(key) ?? null;
  }

  setContent(path: string, text: string) {
    const note = this.getNoteByPath(path);
    if (!note) return;
    this.content.set(note.id, text);
    this.recomputeLinksFor(note.id, text);
  }

  removeNote(path: string) {
    const note = this.getNoteByPath(path);
    if (!note) return;
    this.content.delete(note.id);
    this.outgoing.delete(note.id);
    for (const [, set] of this.incoming) set.delete(note.id);
    this.incoming.delete(note.id);
  }

  private recomputeLinksFor(noteId: string, text: string) {
    const prev = this.outgoing.get(noteId) ?? new Set();
    for (const target of prev) {
      this.incoming.get(target)?.delete(noteId);
    }

    const next = new Set<string>();
    for (const link of parseWikiTargets(text)) {
      const targetId = normalizeTitle(link.title);
      next.add(targetId);
      if (!this.incoming.has(targetId)) this.incoming.set(targetId, new Set());
      this.incoming.get(targetId)!.add(noteId);
    }
    this.outgoing.set(noteId, next);
  }

  getBacklinks(path: string): NoteMeta[] {
    const note = this.getNoteByPath(path);
    if (!note) return [];
    const keys = new Set([note.id, normalizeTitle(note.title), normalizeTitle(note.relativePath)]);
    const ids = new Set<string>();
    for (const key of keys) {
      for (const id of this.incoming.get(key) ?? []) ids.add(id);
    }
    return [...ids]
      .map((id) => this.byId.get(id))
      .filter((n): n is NoteMeta => Boolean(n))
      .sort((a, b) => a.title.localeCompare(b.title, this.locale));
  }

  getOutgoing(path: string): { title: string; note: NoteMeta | null }[] {
    const note = this.getNoteByPath(path);
    if (!note) return [];
    const text = this.content.get(note.id) ?? "";
    const seen = new Set<string>();
    const out: { title: string; note: NoteMeta | null }[] = [];
    for (const link of parseWikiTargets(text)) {
      const key = normalizeTitle(link.title);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ title: link.title, note: this.resolve(link.title) });
    }
    return out;
  }

  search(query: string, limit = 12): NoteMeta[] {
    const q = query.trim().toLowerCase();
    if (!q) return this.notes.slice(0, limit);
    return this.notes
      .filter((n) => n.title.toLowerCase().includes(q) || n.relativePath.toLowerCase().includes(q))
      .slice(0, limit);
  }

  /**
   * Full-text search over note contents. Returns the first matching note with
   * a snippet around the first hit, so the palette can highlight the match.
   */
  searchContent(query: string, limit = 10, exclude?: Set<string>): ContentHit[] {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const hits: ContentHit[] = [];
    for (const note of this.notes) {
      if (exclude?.has(note.path)) continue;
      const text = this.content.get(note.id);
      if (!text) continue;
      const at = text.toLowerCase().indexOf(q);
      if (at < 0) continue;
      hits.push({ note, ...snippetAround(text, at, q.length) });
      if (hits.length >= limit) break;
    }
    return hits;
  }

  suggestTitles(query: string, limit = 8): string[] {
    const q = query.trim().toLowerCase();
    const titles = this.notes.map((n) => n.title);
    if (!q) return titles.slice(0, limit);
    return titles.filter((t) => t.toLowerCase().includes(q)).slice(0, limit);
  }
}
