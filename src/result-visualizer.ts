import { randomBytes } from 'node:crypto';
import * as vscode from 'vscode';
import { resultTableFromJson, resultTableToCsv, type ResultTableData } from './core/resulttable';
import { scanJson, type PathSegment } from './core/navigate';
import type { SessionManager } from './session';

type VisualizerData =
  | { available: true; table: ResultTableData; json: string }
  | { available: false; message: string };

export class ResultVisualizer implements vscode.Disposable {
  private panel?: vscode.WebviewPanel;
  private readonly evaluationListener: vscode.Disposable;
  private readonly documentListener: vscode.Disposable;
  private current?: VisualizerData;
  private documentText?: string;
  private documentUri?: vscode.Uri;
  private documentPath?: PathSegment[];

  constructor(private readonly session: SessionManager) {
    this.evaluationListener = session.onDidEvaluate(() => this.refresh());
    this.documentListener = vscode.workspace.onDidChangeTextDocument((event) => {
      if (this.documentUri?.toString() === event.document.uri.toString()) {
        const text = event.document.getText();
        this.documentText = this.valueTextAtPath(text);
        this.refresh();
      }
    });
  }

  show(documentText?: string, documentUri?: vscode.Uri, documentPath?: PathSegment[]): void {
    this.documentText = documentText;
    this.documentUri = documentUri;
    this.documentPath = documentPath;
    if (!this.panel) {
      this.panel = vscode.window.createWebviewPanel(
        'jsonataResultVisualizer',
        'JSONata Result Table',
        { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
        { enableScripts: true, retainContextWhenHidden: true }
      );
      this.panel.onDidDispose(() => {
        this.panel = undefined;
        this.current = undefined;
      });
      this.panel.webview.onDidReceiveMessage((message: unknown) => {
        void this.handleMessage(message).catch((error: unknown) => {
          const detail = error instanceof Error ? error.message : String(error);
          void vscode.window.showErrorMessage(`JSONata result visualizer: ${detail}`);
        });
      });
      this.panel.webview.html = this.html();
    } else {
      this.panel.reveal(vscode.ViewColumn.Beside, true);
    }
    this.refresh();
  }

  private refresh(): void {
    if (!this.panel) return;
    const document = this.documentUri
      ? vscode.workspace.textDocuments.find((candidate) => candidate.uri.toString() === this.documentUri?.toString())
      : undefined;
    const fullDocumentText = document?.getText();
    const documentText = fullDocumentText === undefined
      ? this.documentText
      : this.documentPath
        ? this.valueTextAtPath(fullDocumentText) ?? ''
        : fullDocumentText;
    const result = documentText === undefined
      ? this.session.last
      : { status: 'ok', text: documentText };
    if (result?.status !== 'ok') {
      this.current = {
        available: false,
        message: 'A successful array-of-objects result is needed. The view updates as you edit the expression.'
      };
    } else {
      try {
        const table = resultTableFromJson(result.text);
        this.current = table
          ? { available: true, table, json: result.text }
          : {
              available: false,
              message: this.documentUri
                ? 'This value is not an array of objects. To open a nested array, right-click its key in the JSON editor and choose JSONata: Open Value in Table.'
                : 'This result is not an array of objects. The view updates when the expression returns one. To open a nested array, right-click its key in the result and choose JSONata: Open Value in Table.'
            };
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
        this.current = {
          available: false,
          message: 'The current result cannot be displayed as JSON. The view updates when the expression returns an array of objects.'
        };
      }
    }
    void this.panel.webview.postMessage({ type: 'data', data: this.current });
  }

  private valueTextAtPath(text: string): string | undefined {
    if (!this.documentPath) return text;
    const node = scanJson(text).find((candidate) =>
      candidate.path.length === this.documentPath?.length &&
      candidate.path.every((segment, index) => segment === this.documentPath?.[index])
    );
    return node ? text.slice(node.start, node.end) : undefined;
  }

  private async handleMessage(message: unknown): Promise<void> {
    if (!message || typeof message !== 'object' || !('type' in message)) return;
    const type = (message as { type: unknown }).type;
    if (type === 'ready') {
      this.refresh();
      return;
    }
    if (!this.current?.available) return;

    const csv = resultTableToCsv(this.current.table);
    if (type === 'copyCsv') {
      await vscode.env.clipboard.writeText(csv);
      void vscode.window.setStatusBarMessage('JSONata result CSV copied', 2000);
    } else if (type === 'copyJson') {
      await vscode.env.clipboard.writeText(this.current.json);
      void vscode.window.setStatusBarMessage('JSONata result copied as JSON', 2000);
    } else if (type === 'exportCsv') {
      const folder = vscode.workspace.workspaceFolders?.[0]?.uri;
      const uri = await vscode.window.showSaveDialog({
        title: 'Export JSONata result as CSV',
        saveLabel: 'Export CSV',
        filters: { CSV: ['csv'] },
        defaultUri: folder ? vscode.Uri.joinPath(folder, 'jsonata-result.csv') : undefined
      });
      if (!uri) return;
      await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(csv));
      void vscode.window.setStatusBarMessage(`JSONata result exported to ${uri.fsPath}`, 3000);
    }
  }

  private html(): string {
    const nonce = randomBytes(16).toString('base64');
    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>
body{font-family:var(--vscode-font-family);color:var(--vscode-foreground);padding:12px 18px}
.toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px}
button{font:inherit;color:var(--vscode-button-foreground);background:var(--vscode-button-background);border:0;border-radius:2px;padding:5px 10px;cursor:pointer}
button:hover:not(:disabled){background:var(--vscode-button-hoverBackground)}
button:disabled{opacity:.55;cursor:default}
.tabs{display:flex;gap:4px;margin-right:auto}
.tabs button{color:var(--vscode-foreground);background:transparent}
.tabs button.active{background:var(--vscode-toolbar-hoverBackground);outline:1px solid var(--vscode-focusBorder)}
#summary,.muted{color:var(--vscode-descriptionForeground)}
#search{font:inherit;color:var(--vscode-input-foreground);background:var(--vscode-input-background);border:1px solid var(--vscode-input-border,var(--vscode-widget-border));padding:5px 8px;min-width:180px}
#message{margin:28px 0;color:var(--vscode-descriptionForeground)}
.table-wrap{overflow:auto;max-height:calc(100vh - 130px);border:1px solid var(--vscode-widget-border)}
table{border-collapse:collapse;min-width:100%;width:max-content}
th,td{border-bottom:1px solid var(--vscode-widget-border);padding:6px 10px;text-align:left;vertical-align:top;max-width:420px;white-space:pre-wrap;overflow-wrap:anywhere}
th{position:sticky;top:0;background:var(--vscode-editor-background);z-index:1}
th button{color:var(--vscode-foreground);background:transparent;padding:2px;font-weight:600}
tbody tr:hover{background:var(--vscode-list-hoverBackground)}
#raw{font-family:var(--vscode-editor-font-family);white-space:pre;overflow:auto;max-height:calc(100vh - 130px);padding:12px;background:var(--vscode-textCodeBlock-background)}
#pager{display:flex;align-items:center;justify-content:flex-end;gap:10px;margin-top:8px}
[hidden]{display:none!important}
</style></head>
<body>
<div class="toolbar">
  <div class="tabs"><button id="tableTab" class="active" aria-pressed="true">Table</button><button id="rawTab" aria-pressed="false">Raw JSON</button></div>
  <span id="summary"></span>
  <input id="search" type="search" placeholder="Filter rows" aria-label="Filter rows">
  <button id="copyCsv" disabled>Copy CSV</button><button id="exportCsv" disabled>Export CSV</button><button id="copyJson" disabled>Copy JSON</button>
</div>
<p id="message" role="status">Waiting for the current result…</p>
<section id="tableView" hidden>
  <div class="table-wrap"><table><thead><tr id="headers"></tr></thead><tbody id="rows"></tbody></table></div>
  <div id="pager"><button id="previous">Previous</button><span id="pageInfo" class="muted"></span><button id="next">Next</button></div>
</section>
<pre id="raw" hidden></pre>
<script nonce="${nonce}">
const vscode = acquireVsCodeApi();
const PAGE_SIZE = 100;
let data;
let mode = 'table';
let sortColumn = -1;
let sortDescending = false;
let page = 0;
const collator = new Intl.Collator(undefined, {numeric:true, sensitivity:'base'});
const $ = id => document.getElementById(id);
function display(value) {
  if (value === undefined) return '';
  if (value === null) return 'null';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}
function compare(a, b) {
  if (a === b) return 0;
  if (a === undefined || a === null) return 1;
  if (b === undefined || b === null) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  return collator.compare(display(a), display(b));
}
function render() {
  const available = !!data?.available;
  $('tableTab').classList.toggle('active', mode === 'table');
  $('rawTab').classList.toggle('active', mode === 'raw');
  $('tableTab').setAttribute('aria-pressed', String(mode === 'table'));
  $('rawTab').setAttribute('aria-pressed', String(mode === 'raw'));
  $('message').hidden = available;
  $('message').textContent = available ? '' : (data?.message || 'Waiting for the current result…');
  $('summary').textContent = available ? data.table.rows.length + ' rows · ' + data.table.columns.length + ' columns' : '';
  for (const id of ['copyCsv','exportCsv','copyJson']) $(id).disabled = !available;
  $('tableView').hidden = !available || mode !== 'table';
  $('raw').hidden = !available || mode !== 'raw';
  $('search').hidden = !available || mode !== 'table';
  if (!available) return;

  $('raw').textContent = data.json;
  const columns = data.table.columns;
  if (sortColumn >= columns.length) sortColumn = -1;
  const header = $('headers');
  header.replaceChildren();
  columns.forEach((column, i) => {
    const th = document.createElement('th');
    const button = document.createElement('button');
    button.textContent = column + (sortColumn === i ? (sortDescending ? ' ↓' : ' ↑') : '');
    button.addEventListener('click', () => {
      if (sortColumn === i) sortDescending = !sortDescending;
      else { sortColumn = i; sortDescending = false; }
      page = 0;
      render();
    });
    th.append(button);
    header.append(th);
  });

  const query = $('search').value.trim().toLocaleLowerCase();
  let visible = data.table.rows.map((row, index) => ({row, index}));
  if (query) visible = visible.filter(({row}) => row.some(value => display(value).toLocaleLowerCase().includes(query)));
  if (sortColumn >= 0) visible.sort((a,b) => {
    const result = compare(a.row[sortColumn], b.row[sortColumn]) * (sortDescending ? -1 : 1);
    return result || a.index - b.index;
  });
  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  page = Math.min(page, pages - 1);
  const start = page * PAGE_SIZE;
  const body = $('rows');
  body.replaceChildren();
  for (const {row} of visible.slice(start, start + PAGE_SIZE)) {
    const tr = document.createElement('tr');
    for (const value of row) {
      const td = document.createElement('td');
      td.textContent = display(value);
      tr.append(td);
    }
    body.append(tr);
  }
  $('pageInfo').textContent = visible.length ? (start + 1) + '–' + Math.min(start + PAGE_SIZE, visible.length) + ' of ' + visible.length : 'No matching rows';
  $('previous').disabled = page === 0;
  $('next').disabled = page >= pages - 1;
}
$('tableTab').addEventListener('click', () => { mode = 'table'; render(); });
$('rawTab').addEventListener('click', () => { mode = 'raw'; render(); });
$('search').addEventListener('input', () => { page = 0; render(); });
$('previous').addEventListener('click', () => { page--; render(); });
$('next').addEventListener('click', () => { page++; render(); });
$('copyCsv').addEventListener('click', () => vscode.postMessage({type:'copyCsv'}));
$('exportCsv').addEventListener('click', () => vscode.postMessage({type:'exportCsv'}));
$('copyJson').addEventListener('click', () => vscode.postMessage({type:'copyJson'}));
window.addEventListener('message', event => {
  if (event.data?.type !== 'data') return;
  data = event.data.data;
  page = 0;
  render();
});
vscode.postMessage({type:'ready'});
</script></body></html>`;
  }

  dispose(): void {
    this.evaluationListener.dispose();
    this.documentListener.dispose();
    this.panel?.dispose();
  }
}
