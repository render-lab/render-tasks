import typescript from "../../../verification.json";
import catalog from "../generated/catalog.json";
import { pythonSnapshot } from "./python-packages.js";
import { coverage, validateVerification, verificationLevel } from "./verification.js";

const names = new Set(catalog.packages.flatMap((pack) =>
  pack.tasks.map((task) => task.registeredName),
));
const python = pythonSnapshot.verification;
validateVerification(typescript, names);
validateVerification(python, names);

export const languages = [
  { label: "TypeScript", data: typescript },
  { label: "Python", data: python },
];

export function summaries(tasks: { registeredName: string }[]) {
  const keys = tasks.map((task) => task.registeredName);
  return languages.map(({ label, data }) => ({ label, ...coverage(data, keys) }));
}

export function packLevel(tasks: { registeredName: string }[]) {
  return verificationLevel(summaries(tasks));
}
