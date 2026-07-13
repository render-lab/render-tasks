export interface CatalogTask {
  exportName: string;
  registeredName: string;
  summary: string;
  inputType: string;
  outputType: string;
  sourcePath: string;
}

export interface CatalogPackage {
  slug: string;
  name: string;
  version: string;
  description: string;
  readmePath: string;
  tasks: CatalogTask[];
}

export interface Catalog {
  generatedAt: string;
  packages: CatalogPackage[];
}

export class CatalogValidationError extends Error {
  override name = "CatalogValidationError";
}
