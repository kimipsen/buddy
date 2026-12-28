// The search text of a picker (meal picker, task picker) that is typed in while it is closed. The
// field then still holds the selection's label plus the new text, so only what was typed after the
// label counts. If the label itself was edited, the text is searched as it is.
//
// Typing reopens the picker, and opening clears the query: work out this text before opening, and set
// it as the query afterwards.
export function typedAfterLabel(value: string, label: string): string {
  return value.startsWith(label) ? value.slice(label.length) : value;
}
