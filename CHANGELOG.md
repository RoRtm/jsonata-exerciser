# Changelog

## 1.11.0

- Add a sortable, filterable table view for array-of-object results, with raw JSON toggle, copy actions and CSV export.
- Visualize arrays of objects in JSON and JSONC files, or right-click a nested array's key in an editor or result pane and choose *Open Value in Table*.

## 1.10.0

- **Removed the `@jsonata` chat participant** (`/write`, `/explain`, `/fix`). VS Code deprecated chat participants and the Copilot harness does not support them (the Local harness, which still does, is being retired by February 2027). Everything it did remains available: the language model tools (`#jsonataEvaluate`, `#jsonataInspect`, `#jsonataRunTests`, `#jsonataExerciserState`, `#jsonataExerciserUpdate`, ...) are called by the Copilot agent itself, and the MCP server serves Claude and other clients.
- *Add Copilot / Claude Instructions to Workspace...* now creates a **skill** (`.github/skills/jsonata/SKILL.md`, run with `/jsonata`) and a **custom agent** (`.github/agents/jsonata.agent.md`) instead of a prompt file, which only the Local harness loads. Existing prompt files are left untouched.
- The internal *Apply Expression to Exerciser* command (used by the participant's button) is gone; ask the agent to apply an expression with `#jsonataExerciserUpdate`.

## 1.9.2

- Fix: the JSONata status bar item kept showing the last "ok" or error after the Exerciser was closed. When the expression and result editors are both closed, the Exerciser is deactivated: evaluation stops, runtime error markers and the status are cleared, and the item only remains as a neutral entry while a JSON or JSONata editor is active. Opening the Exerciser again starts a fresh session.

## 1.9.1

- Fix: the JSONata and demo buttons were still shown on `*.test.json` files because the `when` clause used an operator VS Code does not support (`!~`). It now uses a valid regular expression, and a test checks all `when` clauses.
- Fix: after an update, clicking the JSONata button could do nothing. Opens can no longer block each other for good (a stuck open is abandoned after 25 s with a *Reload Window* hint), command errors are shown instead of swallowed, and every open is logged in the new output channel *JSONata Exerciser* (View > Output) so a recurring case can be diagnosed.
- The test window also works for the scratch expression of an opened JSON file: if `<input>.test.json` exists next to the input it opens that, otherwise a new file named after the input is created in memory (not saved): the current input and result as first case, or the commented structure skeleton when the result is empty or failing. `Ctrl+S` offers the matching file name in the input's folder; the expression's Save dialog suggests `<input>.jsonata`. Tests of a demo no longer apply once you open your own JSON file.
- Exported demos name their input file `<demo>.json` instead of `<demo>.input.json`; test files keep `.test.json`.

## 1.9.0

- **Test window button:** a checklist button in the title bar of `.jsonata` editors opens the test file in a full-height column to the right of the three panes. A missing file is created: the current input and result become the first case when the expression works; for an empty or failing result the file starts with the input structure as comments and a case skeleton.
- *Add Current Input and Result as Test Case* now keeps comments and formatting of an existing test file instead of refusing to rewrite it.
- Fix: opening a `*.test.json` file while the Exerciser is open no longer turns it into the input pane; the Exerciser buttons are hidden on test files.

## 1.8.0

- **Test cases:** `name.test.json` next to `name.jsonata` holds cases (input or `inputFile`, `expected` / `expectUndefined` / `expectError`, optional `tolerance`). A CodeLens above the expression shows the live result (`3/3 tests passing`), the Testing view lists and runs the cases with diffs for failures, and *Add Current Input and Result as Test Case* creates cases from what the Exerciser shows.
- **Demos ship with test cases** (31 cases for the 13 demos, including edge cases such as empty input and JSONata's single-item unwrapping). They run live in the Exerciser; *Export Demo with Test Cases to Folder...* writes the demo as `.jsonata`, input and `.test.json` files.
- **CI runner:** `dist/test-cli.js` runs all `*.test.json` files (exit code 1 on failures, `--json` output); *Copy CI Test Command* gives the command with the installed path.
- **AI:** new tool `#jsonataRunTests` (MCP: `jsonata_run_tests`); the directives and generated instruction files tell assistants to run existing test files after every change.
- Settings: `tests.live`, `tests.codeLens`.

## 1.7.3

- Fix: README image with brackets in its alt text did not render.

## 1.7.2

- The *Open Exerciser with Demo...* (beaker) button is shown again in the title bar of JSON editors, next to *Open JSONata Exerciser*. It is not shown on the result pane.

## 1.7.1

- Fix: accepting a function completion such as `$round` replaced the typed text with `(number)`. The snippet's leading `$` was read as a snippet variable; it is now escaped.
- Fix: completing a function name when a `(` already follows (for example `$ro($sum(x), 2)`) no longer inserts `(number)` again; only the name is inserted.

## 1.7.0

- **Filter value suggestions:** typing `orders[status='` (also `=`, `!=`, double quotes, numbers, booleans, nested fields like `customer.country`, and `and`/`or` chains) lists the distinct values of that field in the input JSON, most frequent first, scoped to the array you are filtering. Values that cannot be written safely in the quote you typed are skipped or quoted differently. Setting `intellisense.valueSuggestions`.

## 1.6.2

- The *Open JSONata Exerciser* title-bar button is no longer shown on the result pane, where it had no effect.

## 1.6.1

- Fix: opening the Exerciser or a demo right after a restart could collide with the automatic restore of the previous session. Opens are now queued, and the automatic restore never overrides something you opened.
- Fix: a failure while registering the scratch file systems (seen right after an update) no longer leaves all commands unregistered; a *Reload Window* prompt is shown instead.
- New: if the evaluator cannot start after an update, a *Reload Window* prompt appears.
- Docs: known issue about reloading the window after an update.

## 1.6.0

- **Result-to-expression navigation:** click a value in the result pane and the part of the expression that produced it is highlighted. *JSONata: Reveal Expression Part for Result Value* (`Ctrl+Alt+R`) steps through alternative candidates. Setting `navigate.live`.
- **Input-to-expression paths:** right-click a value or key in a JSON editor and choose *Insert JSONata Path into Expression* or *Copy JSONata Path of Value at Cursor*. Setting `navigate.arrayIndexes`.

## 1.5.2

- README rewritten: hero section with badges, feature overview, screenshots for every major feature, and a complete list of capabilities.

## 1.5.1

- Profiler button (gauge icon) in the title bar of `.jsonata` editors, next to Run Expression.

## 1.5.0

- **Performance profiler:** *JSONata: Profile Expression (find slow parts)* measures which parts of an expression take the most time. Heat map and inline hints in the editor, hover details, a clickable ranked report, suggestions for common problems (quadratic filters in loops, `$append` in `$reduce`, `**`, sorting/`$eval` in loops), and an option to simulate larger data (arrays ×10 / ×100 / ×1000).
- New AI tool `#jsonataProfile` (MCP: `jsonata_profile`).
- Fix: inspection no longer offers parts that cannot stand alone (the right side of `~>`, call targets, argument lists, group-by tails).

## 1.4.0

- **Step-through inspection:** see what any part of an expression evaluates to in its real context. Live inline hint and hover for the part under the cursor or the selection, per-item values, a step-by-step breakdown for paths, and "not reached" detection. Commands: Inspect Value at Cursor / Selection (`Ctrl+Alt+J`), Inspect Larger Expression (`Ctrl+Alt+Shift+J`), Toggle Live Value Inspection.
- New AI tool `#jsonataInspect` (MCP: `jsonata_inspect`) so Copilot and Claude can debug expressions part by part; the recommended workflow mentions it.

## 1.3.1

- Formatter: new setting `jsonataExerciser.format.objectLayout` (`preserve` default, `expanded`, `auto`). Objects you wrote on several lines are no longer collapsed onto one line.

## 1.3.0

- Five new, more complex demos (8-12): sales report (helper functions, grouping, ranking, tiers), joining two datasets (lookup, orphans, group by), recursive tree walk with `**`, event-log statistics (per-day stats, busiest hour, running total with `$reduce`, weekday formatting) and data cleansing (normalize, validate, de-duplicate). The error demo is now number 13.

## 1.2.6

- Fix: restarting VS Code with the Exerciser panes open showed "The editor could not be opened due to an unexpected error". The scratch input/expression and the result pane are now real (virtual) file systems that wake the extension up on restore, scratch files reopen with their last content, and the Exerciser resumes live evaluation automatically. The result pane is now `result.jsonc`.

## 1.2.5

- Faster, more visible start: the extension now activates as soon as a JSON / JSONC / JSONata editor is restored (not only after VS Code finished starting), a **JSONata** status bar entry shows when it is ready, opening the Exerciser shows a progress spinner, and the evaluator thread is started in the background.

## 1.2.4

- The scratch `expression.jsonata` / `input.json` panes live in memory only, so Ctrl+S appeared to do nothing. Ctrl+S / Save As on a scratch pane now opens a Save dialog, writes a real file and links the Exerciser to it (command **JSONata: Save Scratch Expression/Input to File...**).

## 1.2.3

- The JSON editor title-bar button uses a white variant of the button image (`images/jsonata-button-32-dark.png`) on dark themes.

## 1.2.2

- JSON and result editors: title-bar button **Open JSONata Exerciser** uses the JSONata button image (`images/jsonata-button-32.png`).
- `.jsonata` editors: separate **Run JSONata Expression** button with the play triangle.
- Removed the unused brace/play SVG icons.

## 1.2.1

- README restructured: screenshot and a "What it can do" overview at the top, commands and shortcuts table.

## 1.2.0

- Better hints for GitHub Copilot and Claude: new tools `#jsonataInputStructure` (compact outline of the JSON: keys, nesting, arrays, optional keys, example paths) and `#jsonataGuide` (cheat sheet, function list, workflow); `#jsonataExerciserState` now includes the input structure and workflow directives; `#jsonataEvaluate` accepts `inputFile` / `expressionFile` paths so large files never need to be pasted.
- `@jsonata` reads data and expression from the prompt itself: `#file:data.json`, `#file:expr.jsonata`, ```json and ```jsonata blocks override what is in the Exerciser; the model always gets the input structure and a JSONata cheat sheet.
- New command **Add Copilot / Claude Instructions to Workspace...** writes `.github/instructions/jsonata.instructions.md`, `.github/prompts/jsonata.prompt.md` (`/jsonata` in chat) and CLAUDE.md / AGENTS.md sections.
- MCP server: new `jsonata_describe_input` and `jsonata_guide`; `jsonata_evaluate` accepts `expression_file`.
- Title-bar button now uses a 32 px version of `images/jsonata256.png`.

## 1.1.3

- The title-bar button is now called **Open JSONata Exerciser** and uses a dedicated icon (light and dark variants).

## 1.1.2

- New **Run JSONata Expression** button (play icon) in the title bar of JSON, `.jsonata` and result editors. It links the file and restores any pane you closed, so the input, expression and result are always three clicks away from any of them.
- Opening the Exerciser again now always re-shows all three panes (previously a closed expression pane stayed closed).

## 1.1.1

- While the Exerciser is open, JSON files opened from the Explorer (or anywhere) are moved into the left pane as the input, and `.jsonata` files into the top-right pane, instead of opening in the focused group.

## 1.1.0

- Input and expression are now linked independently and can be any real file. A JSON file shown in the left group becomes the input, a `.jsonata` file shown in the second group becomes the expression (setting `jsonataExerciser.followEditors`).
- "Evaluate Now" / "Open Exerciser" on a JSON or `.jsonata` file uses that file instead of opening a scratch `input.json`; the window layout is no longer reset when it already exists.
- New "Open in JSONata Exerciser" entry in the Explorer, editor and editor-tab context menus for `.json`, `.jsonc` and `.jsonata` files.
- `.jsonata` files remember their input JSON ("Bind Input JSON to Expression File..." and automatic memory), optionally as an `/* input: ./file.json */` header comment that travels with the file.
- New command "Switch Back to Scratch Input/Expression".

## 1.0.1

- Add a screenshot preview to the README.

## 1.0.0

- Initial release: three-pane Exerciser with live evaluation, JSONata language support (syntax, validation, IntelliSense, signature help, hover), AST-verified formatter, demos, online help, Copilot language-model tools, `@jsonata` chat participant and a standalone MCP server for Claude.
