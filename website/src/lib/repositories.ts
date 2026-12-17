import type { Language } from "./sdk.js";

export const repositories = {
  TypeScript: "https://github.com/render-lab/render-tasks",
  Python: "https://github.com/render-lab/render-tasks-python",
} satisfies Record<Language, string>;

export function packageSourceUrl(language: Language, name: string) {
  const directory = name.replace("@render-lab/", "");
  return `${repositories[language]}/tree/main/packages/${directory}`;
}
