/** Nur für Tests: SQLite aus Node, damit SqliteStore echtes SQL ausführt. */
declare module 'node:sqlite' {
  interface Statement {
    run(...params: (string | number | null)[]): unknown;
    all(...params: (string | number | null)[]): unknown[];
    get(...params: (string | number | null)[]): unknown;
  }
  export class DatabaseSync {
    constructor(path: string);
    exec(source: string): void;
    prepare(source: string): Statement;
    close(): void;
  }
}
