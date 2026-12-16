import data from "../../../docs/operation-warnings.json";

interface Notice {
  note?: string;
  warnings: { tasks: string[]; text: string }[];
}

export const notices: Record<string, Notice> = data;
export const warningFor = new Map<string, string>();

for (const [slug, notice] of Object.entries(notices)) {
  for (const { tasks, text } of notice.warnings) {
    if (!tasks.length || !text.trim()) throw new Error(`Empty warning in ${slug}`);
    for (const name of tasks) {
      if (warningFor.has(name)) throw new Error(`Duplicate warning for ${name}`);
      warningFor.set(name, text);
    }
  }
}
