import { keymap, type EditorView } from "@codemirror/view";

/** Markdown formatting commands: toggle marks, headings, task checkboxes. */

function editable(view: EditorView): boolean {
  return !view.state.readOnly;
}

/**
 * Toggle a wrapping mark (`**`, `*`, `` ` ``, `~~`) around the selection:
 * unwrap when the selection is already wrapped or sits inside the pair,
 * otherwise wrap. Empty selection inserts an empty pair with the caret inside.
 */
function toggleWrap(view: EditorView, mark: string): boolean {
  if (!editable(view)) return false;
  const { state } = view;
  const { from, to } = state.selection.main;
  const doc = state.doc;
  const len = mark.length;
  const text = doc.sliceString(from, to);

  // Selection includes the pair at both ends → remove one layer.
  if (text.length >= len * 2 && text.startsWith(mark) && text.endsWith(mark)) {
    const inner = text.slice(len, text.length - len);
    view.dispatch({
      changes: { from, to, insert: inner },
      selection: { anchor: from, head: from + inner.length },
    });
    return true;
  }

  // Caret/selection sits directly inside an existing pair → unwrap around it.
  const before = from >= len ? doc.sliceString(from - len, from) : "";
  const after = to + len <= doc.length ? doc.sliceString(to, to + len) : "";
  if (before === mark && after === mark) {
    view.dispatch({
      changes: [
        { from: from - len, to: from },
        { from: to, to: to + len },
      ],
      selection: { anchor: from - len, head: to - len },
    });
    return true;
  }

  // Wrap (or insert an empty pair).
  view.dispatch({
    changes: { from, to, insert: mark + text + mark },
    selection: text
      ? { anchor: from + len, head: from + len + text.length }
      : { anchor: from + len },
  });
  return true;
}

/** Set (level 1–3) or clear (level 0) the heading prefix of the current line. */
function setHeading(view: EditorView, level: number): boolean {
  if (!editable(view)) return false;
  const { state } = view;
  const head = state.selection.main.head;
  const line = state.doc.lineAt(head);
  const match = /^(#{1,6})\s+/.exec(line.text);
  const prefix = level ? `${"#".repeat(level)} ` : "";
  const body = line.text.replace(/^#{1,6}\s+/, "");
  if (prefix + body === line.text) return false;
  const bodyStart = line.from + (match ? match[0].length : 0);
  const caret = Math.max(bodyStart, head - (match ? match[0].length : 0) + prefix.length);
  view.dispatch({
    changes: { from: line.from, to: line.to, insert: prefix + body },
    selection: { anchor: Math.min(caret, line.from + prefix.length + body.length) },
  });
  return true;
}

/** Toggle a `- [ ]` / `- [x]` task checkbox on the current line. */
function toggleTask(view: EditorView): boolean {
  if (!editable(view)) return false;
  const { state } = view;
  const line = state.doc.lineAt(state.selection.main.head);
  const text = line.text;
  const unchecked = /^(\s*(?:[-*+]|\d+[.)])\s+)\[ \]\s?/.exec(text);
  const checked = /^(\s*(?:[-*+]|\d+[.)])\s+)\[[xX]\]\s?/.exec(text);
  let insert: string | null = null;
  if (unchecked) insert = unchecked[1] + "[x] " + text.slice(unchecked[0].length);
  else if (checked) insert = checked[1] + "[ ] " + text.slice(checked[0].length);
  else if (text.trim()) insert = "- [ ] " + text.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "");
  if (insert == null) return false;
  view.dispatch({
    changes: { from: line.from, to: line.to, insert },
    selection: { anchor: line.from + insert.length },
  });
  return true;
}

export function formattingExtensions() {
  return keymap.of([
    { key: "Mod-b", run: (view) => toggleWrap(view, "**") },
    { key: "Mod-i", run: (view) => toggleWrap(view, "*") },
    { key: "Mod-`", run: (view) => toggleWrap(view, "`") },
    { key: "Mod-Shift-s", run: (view) => toggleWrap(view, "~~") },
    { key: "Alt-1", run: (view) => setHeading(view, 1) },
    { key: "Alt-2", run: (view) => setHeading(view, 2) },
    { key: "Alt-3", run: (view) => setHeading(view, 3) },
    { key: "Alt-0", run: (view) => setHeading(view, 0) },
    { key: "Mod-Enter", run: toggleTask },
  ]);
}
