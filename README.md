<div align="center">

# JSONata Exerciser for VS Code

**Your JSON. Your expression. Instant answers.**<br>
Write, test, debug and profile [JSONata](https://jsonata.org) without leaving VS Code.<br>
Local evaluation. No API calls. No telemetry.

**[Install from the Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=ro-rtm.jsonata-exerciser)**

[![Version](https://img.shields.io/visual-studio-marketplace/v/ro-rtm.jsonata-exerciser?label=marketplace)](https://marketplace.visualstudio.com/items?itemName=ro-rtm.jsonata-exerciser)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
![Runs locally](https://img.shields.io/badge/runs-100%25%20locally-blue)
![Official parser](https://img.shields.io/badge/engine-official%20jsonata%202.x-orange)

![JSONata Exerciser showing the input JSON, expression editor, and live result panes](images/jsonata-exerciser-screenshot.png)

</div>

Turn JSON into useful output with a three-pane playground inspired by [try.jsonata.org](https://try.jsonata.org/), backed by the **official JSONata engine**.

## Why you will like it

| | |
| --- | --- |
| **Live as you type** | See results instantly with your own JSON and expression files. |
| **See inside an expression** | Inspect values in context, per item and step by step. |
| **Refactor with confidence** | Saved test cases, live pass/fail results and CI help catch regressions. |
| **Find the slow parts** | A profiler, heat map and optimization suggestions reveal expensive expressions. |
| **Write less, guess less** | Data-aware IntelliSense and safe formatting help you work. |
| **AI that checks its work** | Copilot and Claude can write expressions, evaluate them locally and run your test cases. |
| **Safe and private** | The playground runs locally with the official JSONata engine. No API calls or telemetry; AI assistance is optional. |

## Install and get started

Requires **VS Code 1.101 or newer**. No account or service is needed for the playground.

1. [Install JSONata Exerciser](https://marketplace.visualstudio.com/items?itemName=ro-rtm.jsonata-exerciser), or run:
   ```sh
   code --install-extension ro-rtm.jsonata-exerciser
   ```
2. Open a `.json` or `.jsonc` file, right-click and choose **Open in JSONata Exerciser**.
3. Write an expression in the expression pane. The result updates as you type.

Starting from scratch? Run **JSONata: Open Exerciser** from the Command Palette.

**Jump to:** [Features](#features) · [AI assistance](#ai-assistance) · [Demos and result table](#demos-and-result-table) · [Commands](#commands-and-shortcuts) · [Settings](#settings) · [Troubleshooting](#troubleshooting-and-limitations)

## Features

### A playground that fits your project

Keep input, expression and result side by side. Syntax and runtime errors appear in the result, status bar and editor.

* Open JSON or `.jsonata` files directly from the Explorer; the panes follow your files.
* Link an expression to its input with **Bind Input JSON to Expression File...**. An optional `/* input: ./samples/order.json */` header keeps the link with the file in git.
* Scratch input and expressions survive a restart. Press `Ctrl+S` to save them as real files; your existing files are never auto-saved.
* Restore a closed pane with **Evaluate Now** (`Ctrl+Alt+Enter`) or the title-bar buttons.

### Inspect values, not just the final result

Move the cursor onto a part of the expression to see what it evaluates to **in its actual context**.

```
$sum(orders.items.(price * qty))
                    ^ cursor on "price"         ▸ ×3: 2, 4, 5
```

![Step-through inspection showing the value of a selected JSONata sub-expression](images/step-through-debugging.png)

* Inline hints and hovers show per-item values, path steps and parts that were never reached.
* **Inspect Value** (`Ctrl+Alt+J`) checks the selected part; **Inspect Larger Expression** (`Ctrl+Alt+Shift+J`) widens it.
* Click a result value to highlight the expression that produced it. Use `Ctrl+Alt+R` to cycle through alternative matches.
* Right-click an input field to insert or copy its JSONata path, including safely quoted field names.

### Keep transformations covered by tests

Save input and expected output beside the expression in `name.test.json`. Live results above the expression and in the Testing view help catch regressions before you ship.

![Four columns: input JSON, expression with test CodeLens, result, and the test file with an inline failure and an expected-versus-actual diff](images/jsonata-testing.png)

* The **checklist button** opens test cases beside the Exerciser. A working result becomes the first case; otherwise, a commented skeleton helps you start.
* **Add Current Input and Result as Test Case** saves a snapshot as an expectation.
* Failed cases show expected-versus-actual diffs. Test files support comments, file-based inputs, expected errors and numeric tolerance.

<details>
<summary>Test file example and CI runner</summary>

```jsonc
// orders.test.json, next to orders.jsonata
{
  "cases": [
    { "name": "two orders", "inputFile": "./orders.json", "expected": { "orderCount": 2, "revenue": 531.9 } },
    { "name": "no orders", "input": { "orders": [] }, "expectUndefined": true },
    { "name": "bad data", "input": { "price": 10, "label": "abc" }, "expectError": "T2002" }
  ]
}
```

Each case takes `input` or `inputFile` and one of `expected`, `expectUndefined` or `expectError` (`true` or an error code). Optional `tolerance` and `description` fields are supported.

For scratch expressions opened from a JSON file, the test file is named after the input and stays in memory until you save it. An unfinished case skeleton fails until you replace its expectation.

Run **JSONata: Copy CI Test Command** for the installed runner's exact path:

```sh
node "<path>/test-cli.js" <folder>
```

It discovers `*.test.json` files recursively and exits with code 1 on failures. Add `--json` for machine-readable output. The same local engine serves the editor, CI and AI test tools.

</details>

### Find the slow part

Click the **gauge icon** in a `.jsonata` editor to profile your expression, using current data or simulated larger arrays.

![JSONata profiler showing the editor heatmap, optimization suggestions, and time breakdown](images/jsonata-profiler.png)

* A heat map and ranked report show where evaluation time goes. Click a hot spot to jump to the expression.
* Suggestions flag common patterns such as repeated lookups, sorting in loops and `$append` inside `$reduce`.
* Scale arrays by **10 / 100 / 1000** to explore growth. Timings are estimates for comparison, not exact benchmarks.

### Write with data-aware editor support

| Feature | Details |
| --- | --- |
| IntelliSense | Function signatures, hover docs, variables, path-aware field names and filter values from your input JSON. |
| Validation | Syntax and runtime errors from the official engine, plus warnings for unknown functions. |
| Safe formatting | `Shift+Alt+F` formats with Prettier and the [Stedi plugin](https://github.com/Stedi/prettier-plugin-jsonata). Output is applied only if its AST is unchanged. |
| Snippets | Shortcuts for `map`, `filter`, `reduce`, grouping, functions and more. |
| Function help | `Shift+F1` opens documentation for the function at the cursor. Browser links open only on request. |

![Field-name completions for autoClosingPairs showing close, notIn and open from the input JSON](images/intelli-sense.png)

Typing `orders[id=` suggests values that actually occur in your data:

![Value suggestions O-1 to O-5 offered while typing a JSONata filter on id](images/value-suggestion.png)

## Demos and result table

Explore built-in examples with **Open Exerciser with Demo...**; export their inputs, expressions and test cases with **Export Demo with Test Cases to Folder...**.

For array-of-object results, the result pane's **table button** opens sorting, filtering, raw JSON and CSV copy/export.

![Sortable JSONata result table with raw JSON toggle, filtering and CSV export](images/display-table.png)

## AI assistance

Let your assistant write an expression, evaluate it locally, inspect unexpected values and run your test cases. **AI is optional**: all editor features work without it.

The JSONata tools run locally. If you use an AI assistant, data included in its conversation is subject to that assistant's privacy and service settings.

### GitHub Copilot

Requires GitHub Copilot Chat. Use agent mode with your preferred model, including Claude models available through Copilot.

Try: **"Use #jsonataExerciserState and write an expression that totals sales per customer. Evaluate it and run my tests."**

![Copilot Chat showing a JSONata expression and verified product-price output beside the input orders](images/copilot-support.png)

Run **JSONata: Add Copilot / Claude Instructions to Workspace...** for a reusable workflow:

| You write in chat | What happens |
| --- | --- |
| `/jsonata total per customer` | Runs the skill's write, evaluate and test workflow. |
| Pick the **JSONata** agent | Starts a specialist conversation with the tools preselected. |
| Use `#jsonataInputStructure` | Reads a compact outline of your JSON; tools also accept `inputFile` and `expressionFile` paths. |

The command creates Copilot instructions, `.github/skills/jsonata/SKILL.md`, `.github/agents/jsonata.agent.md`, and a `CLAUDE.md` section (optionally `AGENTS.md`). Review the generated files before committing them.

Tools include `#jsonataEvaluate`, `#jsonataValidate`, `#jsonataInspect`, `#jsonataProfile`, `#jsonataRunTests`, `#jsonataInputStructure`, `#jsonataGuide`, `#jsonataExerciserState` and `#jsonataExerciserUpdate`.

### Claude and other MCP clients

The bundled stdio MCP server works with Claude Code, Claude Desktop, Cursor and other MCP clients. **Node.js 20+** must be on `PATH`.

1. Run **JSONata: Copy MCP Server Config (Claude Code / Claude Desktop)** for snippets with the correct absolute path.
2. **Claude Code:** `claude mcp add jsonata -- node "<path>/mcp-server.js"`, or put the `mcpServers` JSON into a project `.mcp.json`.
3. **Claude Desktop / Cursor / others:** merge the JSON snippet into their MCP configuration.

Tools: `jsonata_evaluate`, `jsonata_inspect`, `jsonata_profile`, `jsonata_run_tests`, `jsonata_validate`, `jsonata_format`, `jsonata_function_help`, `jsonata_describe_input` and `jsonata_guide`.

Re-copy the config after extension updates: the installed folder includes the version. Alternatively, copy `mcp-server.js` and `worker.js` to a fixed folder. Enable `jsonataExerciser.ai.registerMcpServerInVsCode` only if you also want the server listed in VS Code.

**Always review AI-generated logic.** Local evaluation catches errors and shows actual output, but does not prove an expression meets your requirements.

## Commands and shortcuts

Type `JSONata` in the Command Palette (`Ctrl+Shift+P`).

<details>
<summary>All commands and keyboard shortcuts</summary>

| Command | Shortcut / where |
| --- | --- |
| Open Exerciser | Status bar, title-bar icon |
| Open Exerciser with Demo... | Title bar of `.jsonata` files |
| Open in JSONata Exerciser | Right-click `.json`, `.jsonc`, `.jsonata`, editor tabs |
| Open Exerciser with Existing Files... | |
| Bind Input JSON to Expression File... | Right-click a `.jsonata` file |
| Switch Back to Scratch Input/Expression | |
| Evaluate Now | `Ctrl+Alt+Enter` (`Cmd+Alt+Enter` on macOS) |
| Inspect Value at Cursor / Selection | `Ctrl+Alt+J`, editor context menu |
| Inspect Larger Expression | `Ctrl+Alt+Shift+J` |
| Toggle Live Value Inspection | |
| Insert JSONata Path into Expression | Right-click a value in a JSON editor |
| Copy JSONata Path of Value at Cursor | Right-click a value in a JSON editor |
| Reveal Expression Part for Result Value | `Ctrl+Alt+R` in the result pane, right-click, or just click a value |
| Open Test Cases (window to the right) | Checklist button in `.jsonata` editors |
| Run Test Cases of Expression | CodeLens above the expression, Command Palette |
| Add Current Input and Result as Test Case | CodeLens above the expression (when a test file exists) |
| Export Demo with Test Cases to Folder... | CodeLens above a demo expression |
| Copy CI Test Command | |
| Profile Expression (find slow parts) | Gauge icon in `.jsonata` editors, context menu |
| Clear Profile Highlights | |
| Format Expression | `Shift+Alt+F` |
| Copy Result | |
| Visualize Result as Table | Table button in the result pane title bar |
| Open Online Help... | Title bar of `.jsonata` files |
| Help for Function at Cursor | `Shift+F1` |
| Open try.jsonata.org (browser) | |
| Copy MCP Server Config | |
| Add Copilot / Claude Instructions to Workspace... | |

</details>

## Settings

Search for **JSONata Exerciser** in VS Code Settings.

<details>
<summary>Settings and defaults</summary>

| Setting | Default | Meaning |
| --- | --- | --- |
| `jsonataExerciser.followEditors` | `true` | Opened JSON / `.jsonata` files move into the input / expression pane |
| `jsonataExerciser.autoEvaluate` | `true` | Evaluate while typing |
| `jsonataExerciser.debounceMs` | `150` | Delay after the last keystroke |
| `jsonataExerciser.evaluationTimeoutMs` | `5000` | Abort long-running evaluations |
| `jsonataExerciser.inspect.live` | `true` | Inline value of the part under the cursor |
| `jsonataExerciser.inspect.maxLength` | `80` | Maximum length of the inline hint |
| `jsonataExerciser.tests.live` | `true` | Re-run the test cases whenever the Exerciser evaluates and show the summary above the expression |
| `jsonataExerciser.tests.codeLens` | `true` | Show the test summary and actions at the top of `.jsonata` files |
| `jsonataExerciser.navigate.live` | `true` | Clicking a result value highlights the part of the expression that produced it |
| `jsonataExerciser.navigate.arrayIndexes` | `omit` | Inserted/copied input paths: `omit` drops array indexes, `include` keeps them |
| `jsonataExerciser.profile.timeoutMs` | `120000` | Abort profiling after this many ms |
| `jsonataExerciser.format.printWidth` | `80` | Formatter line width |
| `jsonataExerciser.format.objectLayout` | `preserve` | `preserve` keeps multi-line objects if you broke after `{`, `expanded` breaks every key, `auto` collapses what fits |
| `jsonataExerciser.intellisense.fieldSuggestions` | `true` | Suggest field names from the input JSON |
| `jsonataExerciser.intellisense.valueSuggestions` | `true` | Suggest the values found in the input when typing a filter such as `orders[status='` |
| `jsonataExerciser.ai.registerMcpServerInVsCode` | `false` | Also register the MCP server in VS Code |

</details>

## Troubleshooting and limitations

* **After an extension update:** run **Developer: Reload Window**, then reopen the Exerciser if needed. An existing window can retain paths to the previous version.
* **Large input feels slow:** increase `jsonataExerciser.debounceMs`. Inputs are re-parsed on each evaluation.
* **A value has no expression match:** assembled results do not always have one source. Result navigation reports this rather than guessing.
* **Formatting is refused:** a known community formatter bug can drop predicates after object constructors. The AST check blocks such output instead of changing your expression.
* **Unknown custom functions:** host-provided JSONata bindings are not exposed, so their functions may show warnings.
* **Different production results:** this extension uses bundled JSONata 2.x. Another version or non-JavaScript runtime may behave differently.

Evaluation runs in a worker thread with a timeout; newer edits supersede running evaluations. Inspection and profiling instrument expressions using the official library, not a separate parser.

Found a problem or have an idea? [Open an issue](https://github.com/RoRtm/jsonata-exerciser/issues). See the [changelog](CHANGELOG.md) for release history and the [publishing guide](PUBLISHING.md) for local builds and packaging.

## License and acknowledgments

MIT, see [LICENSE](LICENSE). Bundled libraries (all MIT): `jsonata`, `prettier`, `@stedi/prettier-plugin-jsonata`, `@modelcontextprotocol/sdk` and `zod`.

JSONata is an independent open-source project; this extension is not affiliated with or endorsed by it.
