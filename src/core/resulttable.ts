import { stripComments } from './testing';

export interface ResultTableData {
  columns: string[];
  rows: unknown[][];
}

/** Returns a table shape only for arrays whose items are all JSON objects. */
export function resultTableFromJson(text: string): ResultTableData | undefined {
  const value: unknown = JSON.parse(stripComments(text));
  if (!Array.isArray(value) || value.some((row) => row === null || typeof row !== 'object' || Array.isArray(row))) {
    return undefined;
  }

  const records = value as Record<string, unknown>[];
  const columns = [...new Set(records.flatMap((row) => Object.keys(row)))];
  return { columns, rows: records.map((row) => columns.map((column) => (Object.hasOwn(row, column) ? row[column] : ''))) };
}

function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (/^[\u0000-\u0020]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function resultTableToCsv(table: ResultTableData): string {
  return [table.columns, ...table.rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}
