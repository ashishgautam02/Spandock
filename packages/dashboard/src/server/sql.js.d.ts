declare module 'sql.js' {
  export class Database {
    constructor(data?: Uint8Array)
    run(sql: string, params?: unknown[]): void
    exec(sql: string): { columns: string[]; values: unknown[][] }[]
    export(): Uint8Array
    close(): void
  }

  export default function initSqlJs(): Promise<{ Database: typeof Database }>
}
