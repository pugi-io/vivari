/** Keep a manually edited directory, including an intentionally empty one. */
export function resolveProjectDirectory(
  name: string,
  directory: string,
  touched: boolean,
  defaultDirectory: (name: string) => string,
): string {
  if (touched) return directory;
  if (!name.trim()) return "";
  return defaultDirectory(name);
}

export function templateLanguageSuffix(language: string): string {
  switch (language) {
    case "TypeScript": return "ts";
    case "Python": return "py";
    default: return "js";
  }
}
