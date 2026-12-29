// The search text of a picker (meal picker, task picker) that is edited while it is closed. The field
// then holds the selection's label ("<icon> <name>", the icon is empty for a pictogram) with the
// edit applied, and only what the user meant to search for counts: the icon is never part of it, and
// text typed after the name is searched on its own.
//
// Typing reopens the picker, and opening clears the query: work out this text before opening, and set
// it as the query afterwards.
export interface PickerLabel {
  icon: string;
  name: string;
}

// `replacesAll` is true when the whole name was selected before the edit (typing or pasting over it).
export function closedQuery(value: string, label: PickerLabel, replacesAll: boolean): string {
  const text = withoutIcon(value, label.icon);

  if (replacesAll || !label.name) {
    return text;
  }

  return text.length > label.name.length && text.startsWith(label.name)
    ? text.slice(label.name.length)
    : text;
}

function withoutIcon(value: string, icon: string): string {
  if (!icon || !value.startsWith(icon)) {
    return value;
  }

  const rest = value.slice(icon.length);
  return rest.startsWith(' ') ? rest.slice(1) : rest;
}
