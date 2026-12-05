/** What the globalSetup hands each test file. */
export interface TestDatabase {
  app: string;
  runId: string;
  template: string;
}

declare module "vitest" {
  export interface ProvidedContext {
    pocTestDatabase: TestDatabase;
  }
}
