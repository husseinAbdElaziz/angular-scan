/** The dev build renames `App` to `_App`. This gives the name people know */
export function displayName(className: string): string {
  return className.replace(/^_(?=[A-Z])/, '');
}
