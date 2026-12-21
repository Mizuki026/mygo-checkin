export interface QueryResult<T> {
  rows: T[];
}
export interface SqlClient {
  query<T = Record<string, unknown>>(sql: string, parameters?: unknown[]): Promise<QueryResult<T>>;
  exec(sql: string): Promise<void>;
}
export interface Database extends SqlClient {
  transaction<T>(work: (client: SqlClient) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
