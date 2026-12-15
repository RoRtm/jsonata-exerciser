import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import * as path from 'node:path';
import { Evaluator } from '../src/core/evaluator';
import { analyze, errorToRange, sameAst } from '../src/core/analyze';
import { formatJsonata, FormatError } from '../src/core/format';
import { fieldSuggestions, callContextAt, valueCompletion } from '../src/core/intel';
import { DEMOS, demoInputText } from '../src/core/demos';
import { FUNCTIONS, paramLabels } from '../src/core/functions';
import { appendCaseText, testFileWithResult, testFileSkeleton, parseTestFile, runCases, runCase, summarize, diffValues, caseFromResult, appendCase, testPathFor, expressionPathFor, stripComments } from '../src/core/testing';
import { testsForDemo } from '../src/core/demotests';
import { findTestFiles, runTestFile } from '../src/core/testfiles';
import * as os from 'node:os';
import * as fsp from 'node:fs/promises';
import { jsonNodeAt, toJsonataPath, matchResult, probeAllParts } from '../src/core/navigate';
import { resultTableFromJson, resultTableToCsv } from '../src/core/resulttable';

const workerPath = path.join(__dirname, '..', 'dist', 'worker.js');
const ev = new Evaluator({ workerPath });
after(() => ev.dispose());

describe('evaluator (official jsonata in a worker)', () => {
  test('evaluates a simple expression', async () => {
    const r = await ev.evaluate({ expression: '$sum(a.b)', input: '{"a":[{"b":1},{"b":2}]}' });
    assert.equal(r.status, 'ok');
    assert.equal((r as any).text, '3');
  });

  test('undefined result is reported as empty', async () => {
    const r = await ev.evaluate({ expression: 'nothing', input: '{}' });
    assert.equal(r.status, 'empty');
  });

  test('syntax error carries code and position', async () => {
    const r = await ev.evaluate({ expression: '$sum(', input: '{}' });
    assert.equal(r.status, 'error');
    assert.equal((r as any).phase, 'parse');
    assert.ok((r as any).error.code);
  });

  test('runtime error is flagged as eval phase', async () => {
    const r = await ev.evaluate({ expression: 'a + "x"', input: '{"a":1}' });
    assert.equal(r.status, 'error');
    assert.equal((r as any).phase, 'eval');
    assert.equal((r as any).error.code, 'T2002'); // right side of + is not a number
  });

  test('invalid input JSON is reported separately', async () => {
    const r = await ev.evaluate({ expression: 'a', input: '{oops' });
    assert.equal(r.status, 'error');
    assert.equal((r as any).phase, 'input');
  });

  test('runaway recursion is aborted by the timeout and the evaluator recovers', async () => {
    const r = await ev.evaluate({
      expression: '($f := function($x){ $f($x) }; $f(1))',
      input: '{}',
      timeoutMs: 800
    });
    assert.ok(r.status === 'timeout' || r.status === 'error', `got ${r.status}`);
    const again = await ev.evaluate({ expression: '1+1' });
    assert.equal(again.status, 'ok');
  });

  test('supersede cancels the previous request', async () => {
    const live = new Evaluator({ workerPath, supersede: true });
    const first = live.evaluate({ expression: '($f := function($x){ $f($x) }; $f(1))', timeoutMs: 5000 });
    const second = await live.evaluate({ expression: '2*3' });
    assert.equal(second.status, 'ok');
    assert.equal((await first).status, 'cancelled');
    live.dispose();
  });
});

describe('demos', () => {
  for (const d of DEMOS) {
    test(`demo "${d.label}" ${d.expectError ? 'fails as intended' : 'evaluates cleanly'}`, async () => {
      const r = await ev.evaluate({ expression: d.expression, input: demoInputText(d) });
      if (d.expectError) assert.equal(r.status, 'error');
      else {
        assert.equal(r.status, 'ok', JSON.stringify(r));
        assert.ok((r as any).text.length > 0);
      }
    });
  }
});

describe('analyze', () => {
  test('valid expression has no issues', () => {
    assert.deepEqual(analyze('$sum(a.b)').issues, []);
  });
  test('syntax error is located', () => {
    const { issues } = analyze('a.b +');
    assert.equal(issues.length, 1);
    assert.equal(issues[0].severity, 'error');
  });
  test('unknown function warns, user-defined does not', () => {
    assert.equal(analyze('$nope(1)').issues[0].severity, 'warning');
    assert.deepEqual(analyze('($f := function($x){$x}; $f(1))').issues, []);
    assert.deepEqual(analyze('$map([1],function($v){$v})').issues, []);
  });
  test('errorToRange never leaves the document', () => {
    const r = errorToRange({ position: 999 }, 'abc');
    assert.ok(r.start >= 0 && r.end <= 3 && r.end > r.start);
  });
});

describe('formatter', () => {
  test('formats and preserves semantics', async () => {
    const src = '$map(xs,function($v,$i){$v+$i})  ~>   $sum()';
    const out = await formatJsonata(src);
    assert.ok(sameAst(src, out));
    assert.notEqual(out, src);
  });
  test('refuses to emit output that changes the AST', async () => {
    // Known printer limitation: predicate after an object constructor is dropped.
    const src = 'Account.Order.Product.{"name":ProductName}[total>10]';
    await assert.rejects(() => formatJsonata(src), FormatError);
  });
  test('syntax errors are rejected with a message', async () => {
    await assert.rejects(() => formatJsonata('a +'), FormatError);
  });
  test('all demo expressions survive formatting or are refused safely', async () => {
    for (const d of DEMOS) {
      try {
        const out = await formatJsonata(d.expression);
        assert.ok(sameAst(d.expression, out), d.label);
      } catch (e) {
        assert.ok(e instanceof FormatError, d.label);
      }
    }
  });
});

describe('intellisense helpers', () => {
  const doc = { Account: { Order: [{ Product: [{ Name: 'x', Price: 1 }], id: 'o1' }] }, other: 1 };
  test('suggests children after a dotted path', () => {
    const names = fieldSuggestions(doc, 'Account.Order.').map((f) => f.name).sort();
    assert.deepEqual(names, ['Product', 'id']);
  });
  test('resolves relative paths anywhere in the document', () => {
    const names = fieldSuggestions(doc, 'Product.').map((f) => f.name).sort();
    assert.deepEqual(names, ['Name', 'Price']);
  });
  test('falls back to all keys without a path', () => {
    assert.ok(fieldSuggestions(doc, 'x + ').length >= 5);
  });
  test('signature help context', () => {
    assert.deepEqual(callContextAt('$substring(a, '), { name: 'substring', argIndex: 1 });
    assert.deepEqual(callContextAt('$map(xs, function($v) { $v + '), { name: 'map', argIndex: 1 });
    assert.equal(callContextAt('$sum(a) + '), undefined);
    assert.equal(callContextAt('$join("a,'), undefined); // inside a string
  });
  test('every function has a valid parameter range list', () => {
    for (const f of FUNCTIONS) {
      for (const [a, b] of paramLabels(f)) {
        assert.ok(a >= 0 && b > a && b <= f.signature.length, f.signature);
      }
    }
  });
});

import { parseInputComment, withInputComment } from '../src/core/bindings';
describe('input bindings', () => {
  test('parses the header comment', () => {
    assert.equal(parseInputComment('/* input: ./data/order.json */\na.b'), './data/order.json');
    assert.equal(parseInputComment('/* INPUT : "C:/x/y.json" */ a'), 'C:/x/y.json');
    assert.equal(parseInputComment('a.b /* just a comment */'), undefined);
  });
  test('writes and replaces the header comment', () => {
    const once = withInputComment('a.b', './x.json');
    assert.equal(once, '/* input: ./x.json */\na.b');
    assert.equal(withInputComment(once, './y.json'), '/* input: ./y.json */\na.b');
    assert.ok(sameAst('a.b', once)); // comment does not change the expression
  });
});

import { describeStructure } from '../src/core/schema';
import { CHEATSHEET } from '../src/core/cheatsheet';
describe('structure summary for AI prompts', () => {
  const data = {
    customer: { name: 'A' },
    orders: [
      { id: 'x', items: [{ price: 1, qty: 2 }], note: 'n' },
      { id: 'y', items: [{ price: 3 }] }
    ]
  };
  const out = describeStructure(data);
  test('shows nesting, arrays, optional keys and sample paths', () => {
    assert.match(out, /orders: array<object> \[2 items\]/);
    assert.match(out, /items: array<object>/);
    assert.match(out, /qty\?: number/); // missing in one element
    assert.match(out, /note\?: string/);
    assert.match(out, /Example leaf paths: .*orders\.items\.price/);
  });
  test('handles scalars, empty arrays and odd keys', () => {
    assert.match(describeStructure(5), /\$: number/);
    assert.match(describeStructure({ a: [] }), /a: array<empty> \[0 items\]/);
    assert.match(describeStructure({ 'first name': 1 }), /`first name`: number/);
  });
  test('is much smaller than large data', () => {
    const big = { rows: Array.from({ length: 5000 }, (_, i) => ({ id: i, name: 'n' + i })) };
    assert.ok(describeStructure(big).length < 1200);
  });
  test('cheat sheet examples are valid JSONata', async () => {
    const samples = ['orders[-1].id', 'items^(>price)', 'items{category: $sum(price)}', 'a.b[]', '$not(1=2)'];
    for (const s of samples) assert.deepEqual(analyze(s).issues, [], s);
    assert.ok(CHEATSHEET.length > 500);
  });
});

describe('formatter object layout', () => {
  const src = `(
  $factorial := function($x) { $x <= 1 ? 1 : $x * $factorial($x - 1) };
  {
    "n": n,
     "factorial": $factorial(n),
    "fibonacci": $map([0..n], $fib)
  }
)`;
  const small = '{ "a": 1 }';
  test('auto collapses objects that fit (plugin default)', async () => {
    const out = await formatJsonata(src, { objectLayout: 'auto' });
    assert.match(out, /\{ "n": n, "factorial": \$factorial\(n\), "fibonacci": \$map\(\[0\.\.n\], \$fib\) \}/);
  });
  test('preserve keeps a multi-line object multi-line, but collapses single-line ones', async () => {
    const out = await formatJsonata(src, { objectLayout: 'preserve' });
    assert.match(out, /\{\n\s+"n": n,\n\s+"factorial": \$factorial\(n\),\n\s+"fibonacci": \$map\(\[0\.\.n\], \$fib\)\n\s+\}/);
    assert.ok(sameAst(src, out));
    assert.equal(await formatJsonata(small, { objectLayout: 'preserve' }), small);
  });
  test('expanded always breaks every key onto its own line', async () => {
    const out = await formatJsonata(small, { objectLayout: 'expanded' });
    assert.equal(out, '{\n  "a": 1\n}');
    assert.ok(sameAst(small, out));
  });
  test('group-by objects follow the same rules', async () => {
    const g = 'items{\n  k: $sum(v)\n}';
    const out = await formatJsonata(g, { objectLayout: 'preserve' });
    assert.match(out, /\{\n\s+k: \$sum\(v\)\n\}/);
    assert.equal(await formatJsonata('items{ k: $sum(v) }', { objectLayout: 'preserve' }), 'items{ k: $sum(v) }');
  });
});

import { candidateSpans, pathPrefixes, wrapSpan, isValidSpan } from '../src/core/probe';
describe('step-through probes', () => {
  const expr = '$sum(orders.items.(price * qty))';
  const data = JSON.stringify({ orders: [{ items: [{ price: 2, qty: 3 }, { price: 4, qty: 1 }] }, { items: [{ price: 5, qty: 2 }] }] });
  const at = (needle: string, delta = 1) => expr.indexOf(needle) + delta;
  const texts = (offset: number) => candidateSpans(expr, offset).map((s) => expr.slice(s.start, s.end));

  test('candidates grow from the token to the whole expression', () => {
    const t = texts(at('price'));
    assert.equal(t[0], 'price');
    assert.ok(t.includes('price * qty'));
    assert.ok(t.includes('orders.items.(price * qty)'));
    assert.equal(t[t.length - 1], expr);
    for (let i = 1; i < t.length; i++) assert.ok(t[i].length >= t[i - 1].length);
  });
  test('call and path chains around a name are found', () => {
    assert.ok(texts(at('orders')).includes('orders.items'));
    assert.ok(texts(at('$sum', 2)).includes(expr));
  });
  test('wrapped expression is still valid and only valid spans are offered', () => {
    for (const s of candidateSpans(expr, at('qty'))) assert.ok(isValidSpan(expr, s));
    assert.equal(wrapSpan('a.b', { start: 2, end: 3 }), 'a.$__probe(b)');
  });
  test('values are captured in context, once per evaluation', async () => {
    const span = candidateSpans(expr, at('price'))[0];
    const r: any = await ev.evaluate({ expression: expr, input: data, probes: [span] });
    assert.equal(r.status, 'probe');
    assert.equal(r.results[0].calls, 3);
    assert.deepEqual(r.results[0].values.map((v: string) => JSON.parse(v)), [2, 4, 5]);
  });
  test('a part that is never reached reports zero calls', async () => {
    const e = 'missing ? price : 0';
    const s = candidateSpans(e, e.indexOf('price') + 1)[0];
    const r: any = await ev.evaluate({ expression: e, input: '{"price":1}', probes: [s] });
    assert.equal(r.results[0].calls, 0);
  });
  test('probing does not change what the surrounding expression computes', async () => {
    const e = 'a.b + 1';
    const s = candidateSpans(e, 2)[0];
    const r: any = await ev.evaluate({ expression: e, input: '{"a":{"b":41}}', probes: [s] });
    assert.equal(r.results[0].values[0], '41');
    assert.equal(r.results[0].error, undefined);
  });
  test('path prefixes give one probe per step', () => {
    const p = pathPrefixes('orders.items.price');
    assert.deepEqual(p.map((x) => x.label), ['orders', 'orders.items', 'orders.items.price']);
    assert.deepEqual(pathPrefixes('a[0].b'), []);
  });
});

describe('probes on the demo expressions', () => {
  test('every demo: spans at many cursor positions are valid and probing never crashes', async () => {
    let probed = 0;
    for (const d of DEMOS) {
      const text = d.expression;
      for (let off = 0; off <= text.length; off += 13) {
        const spans = candidateSpans(text, off);
        for (const s of spans) assert.ok(isValidSpan(text, s), `${d.id}@${off}`);
        if (spans[0]) {
          const r: any = await ev.evaluate({ expression: text, input: demoInputText(d), probes: [spans[0]] });
          assert.equal(r.status, 'probe', `${d.id}@${off}: ${JSON.stringify(r).slice(0, 200)}`);
          assert.equal(r.results[0].parseError, undefined, `${d.id}@${off}`);
          probed++;
        }
      }
    }
    assert.ok(probed > 50);
  });
});

import { inspectPart } from '../src/core/inspectpart';
describe('inspectPart (AI tool)', () => {
  const data = JSON.stringify({ orders: [{ items: [{ price: 2, qty: 3 }] }, { items: [{ price: 5, qty: 2 }] }] });
  test('reports per-item values and a step breakdown', async () => {
    const r = await inspectPart(ev, { expression: '$sum(orders.items.(price * qty))', part: 'orders.items', input: data });
    assert.equal(r.isError, false);
    assert.match(r.text, /evaluated once/);
    assert.match(r.text, /Step by step/);
  });
  test('says when a part is not reached and rejects non-expressions', async () => {
    const miss = await inspectPart(ev, { expression: 'nothing.x + 1', part: 'x', input: '{}' });
    assert.match(miss.text, /not reached/);
    const bad = await inspectPart(ev, { expression: 'a.b', part: '.b', input: '{}' });
    assert.equal(bad.isError, true);
  });
});

import { profileExpression, hotSpots, adviceFor, scaleArrays, formatProfileReport, timeTree } from '../src/core/profile';
describe('profiler', () => {
  const customers = Array.from({ length: 500 }, (_, i) => ({ id: 'C' + i, name: 'N' + i }));
  const orders = Array.from({ length: 500 }, (_, i) => ({ id: 'O' + i, customerId: 'C' + ((i * 7) % 500), total: i % 100 }));
  const slow = `{
  "joined": orders.{ "id": id, "name": $$.customers[id = $$.orders[0].customerId].name },
  "sum": $sum(orders.total)
}`;
  test('finds the quadratic lookup as the hot spot and suggests an index', async () => {
    const r = await profileExpression(slow, { customers, orders });
    assert.equal(r.error, undefined);
    const filter = r.spans.find((sp) => slow.slice(sp.start, sp.end).startsWith('$$.customers[id = '));
    assert.ok(filter, 'the filter part is measured');
    assert.equal(filter!.calls, 500);
    assert.ok(filter!.inclusiveMs / r.totalMs > 0.6, `share ${filter!.inclusiveMs / r.totalMs}`);
    const row = timeTree(slow, r).find((x) => x.text.includes('customers[id = '));
    assert.ok(row && row.share > 0.6);
    assert.equal(adviceFor(slow, r).filter((a) => a.includes('filters inside a loop')).length, 1);
    assert.ok(adviceFor(slow, r).some((a) => a.includes('$lookup')));
    assert.match(formatProfileReport(slow, r), /Where the time goes/);
  });
  test('inclusive time >= own time and calls are counted per evaluation', async () => {
    const r = await profileExpression('$sum(a.(b * 2))', { a: Array.from({ length: 50 }, (_, i) => ({ b: i })) });
    for (const s of r.spans) assert.ok((s.selfMs ?? 0) <= s.inclusiveMs + 1e-9);
    assert.ok(r.spans.some((s) => s.calls === 50));
  });
  test('every demo can be profiled with the full set of parts', async () => {
    for (const d of DEMOS.filter((x) => !x.expectError)) {
      const r = await profileExpression(d.expression, JSON.parse(demoInputText(d)));
      assert.equal(r.error, undefined, d.id);
      assert.ok(r.spans.length > 0 && !r.truncated, `${d.id}: parts=${r.spans.length}`);
    }
  });
  test('an expression that fails is reported, not thrown', async () => {
    const r = await profileExpression('a + "x"', { a: 1 });
    assert.ok(r.error);
  });
  test('scaleArrays repeats items and leaves other values alone', () => {
    assert.deepEqual(scaleArrays({ a: [1, 2], b: 'x', c: { d: [{ k: 1 }] } }, 3), {
      a: [1, 2, 1, 2, 1, 2],
      b: 'x',
      c: { d: [{ k: 1 }, { k: 1 }, { k: 1 }] }
    });
    assert.deepEqual(scaleArrays([1], 1), [1]);
  });
});


describe('navigation between data and expression', () => {
  const json = '{\n  "orders": [\n    { "id": "a", "items": [ { "price": 2.5 }, { "price": 4 } ] },\n    { "id": "b", "my key": 1 }\n  ]\n}';

  test('input path at cursor drops array indexes and quotes odd names', () => {
    const at = (needle: string, delta = 0) => jsonNodeAt(json, json.indexOf(needle) + delta)!;
    assert.equal(toJsonataPath(at('4').path), 'orders.items.price');
    assert.equal(toJsonataPath(at('4').path, true), 'orders[0].items[1].price');
    assert.equal(toJsonataPath(at('"my key"', 2).path), 'orders.`my key`');
    assert.equal(toJsonataPath(jsonNodeAt(json, 0)!.path), '$');
  });

  test('cursor on a key selects that member', () => {
    const n = jsonNodeAt(json, json.indexOf('"items"') + 2)!;
    assert.deepEqual(n.path, ['orders', 0, 'items']);
  });

  test('keyed array node can be extracted for table visualization', () => {
    const nested = '{ "x": [ { "Year": 2011, "Month": 12 } ] }';
    const n = jsonNodeAt(nested, nested.indexOf('"x"') + 2)!;
    assert.deepEqual(n.path, ['x']);
    assert.equal(nested.slice(n.start, n.end), '[ { "Year": 2011, "Month": 12 } ]');
  });

  test('result value maps back to the part that produced it', async () => {
    const expression = '{ "total": $sum(orders.items.price), "ids": orders.id }';
    const input = json;
    const set = (await probeAllParts(ev, { expression, input }))!;
    assert.ok(set);
    const total = matchResult(expression, set.probes, 6.5, { key: 'total' });
    assert.equal(expression.slice(total[0].start, total[0].end), '$sum(orders.items.price)');
    const id = matchResult(expression, set.probes, 'b', { key: 'ids' });
    assert.equal(expression.slice(id[0].start, id[0].end), 'orders.id');
    assert.equal(id[0].exact, false); // one item of the array
    const root = matchResult(expression, set.probes, { total: 6.5, ids: ['a', 'b'] }, { atRoot: true });
    assert.equal(expression.slice(root[0].start, root[0].end), expression);
  });
});


describe('filter value suggestions', () => {
  const data = {
    orders: [
      { id: 'A1', status: "o'pen", qty: 2, paid: true, customer: { country: 'CH' } },
      { id: 'B2', status: 'closed', qty: 5, paid: false, customer: { country: 'DE' } },
      { id: 'C3', status: 'closed', qty: 2, paid: true, customer: { country: 'CH' } }
    ],
    other: [{ id: 'Z9' }]
  };

  test('lists the values of the field inside the container, most frequent first', () => {
    const r = valueCompletion(data, "orders[status='")!;
    assert.equal(r.quote, "'");
    assert.deepEqual(r.values.map((v) => v.label), ['closed']); // the value with an apostrophe cannot be written in single quotes
    const ids = valueCompletion(data, 'orders[id=')!;
    assert.deepEqual(ids.values.map((v) => v.insert), ["'A1'", "'B2'", "'C3'"]); // scoped to orders, not "other"
  });

  test('partial text, double quotes, numbers and nested fields', () => {
    assert.equal(valueCompletion(data, 'orders[id="B')!.partialLength, 1);
    const q = valueCompletion(data, 'orders[qty=')!;
    assert.deepEqual(q.values.map((v) => v.insert), ['2', '5']);
    assert.equal(valueCompletion(data, "orders[customer.country!='")!.values[0].label, 'CH');
    assert.deepEqual(valueCompletion(data, "orders[paid=")!.values.map((v) => v.insert).sort(), ['false', 'true']);
    const mixed = valueCompletion(data, "orders[qty=2 and status='")!;
    assert.equal(mixed.field, 'status');
  });

  test('values with quotes are escaped or quoted safely when no quote was typed', () => {
    const r = valueCompletion(data, 'orders[status=')!;
    assert.ok(r.values.some((v) => v.insert === '"o\'pen"'));
  });

  test('not inside a predicate or comparison: no suggestions', () => {
    assert.equal(valueCompletion(data, "x := 'a"), undefined);
    assert.equal(valueCompletion(data, "orders.id = '"), undefined);
  });
});


describe('test cases', () => {
  test('every demo passes its own bundled test cases', async () => {
    for (const d of DEMOS) {
      const cases = testsForDemo(d);
      assert.ok(cases.length >= 2, `${d.id} has demo data plus at least one edge case`);
      const out = await runCases(ev, d.expression, cases);
      for (const o of out) assert.equal(o.status, 'pass', `${d.id} / ${o.name}: ${o.message}`);
    }
  });

  test('a changed expression makes demo tests fail with a readable diff', async () => {
    const d = DEMOS.find((x) => x.id === 'paths')!;
    const out = await runCases(ev, d.expression.replace('$count(orders)', '$count(orders) + 1'), testsForDemo(d));
    assert.equal(out[0].status, 'fail');
    assert.match(out[0].message!, /orderCount: expected 2, got 3/);
    assert.ok(out[0].expectedText && out[0].actualText);
  });

  test('expectUndefined, expectError and tolerance', async () => {
    const run = (c: any, expr: string, input: unknown) => runCase(ev, expr, { name: 'x', input, ...c });
    assert.equal((await run({ expectUndefined: true }, 'a', {})).status, 'pass');
    assert.equal((await run({ expectUndefined: true }, 'a', { a: 1 })).status, 'fail');
    assert.equal((await run({ expectError: 'T2002' }, 'a + "x"', { a: 1 })).status, 'pass');
    assert.equal((await run({ expectError: 'T2001' }, 'a + "x"', { a: 1 })).status, 'fail');
    assert.equal((await run({ expectError: true }, 'a', { a: 1 })).status, 'fail');
    assert.equal((await run({ expected: 0.3, tolerance: 1e-9 }, 'a + b', { a: 0.1, b: 0.2 })).status, 'pass');
    assert.equal((await run({ expected: 0.3 }, 'a + b', { a: 0.1, b: 0.2 })).status, 'fail'); // floating point
    assert.equal((await run({ expected: 1 }, '$sum(', {})).status, 'error'); // syntax error in the expression
  });

  test('parsing: comments, bare arrays and problems', () => {
    const ok = parseTestFile('// header\n{ "cases": [ { "name": "a", /* c */ "expected": 1 } ] }');
    assert.equal(ok.cases.length, 1);
    assert.equal(ok.problems.length, 0);
    assert.equal(parseTestFile('[ { "expected": 1 } ]').cases[0].name, 'Case 1');
    assert.match(parseTestFile('{ "cases": [ { "name": "no outcome" } ] }').problems[0], /no "expected"/);
    assert.match(parseTestFile('nonsense').problems[0], /Not valid JSON/);
    assert.equal(stripComments('{"u":"http://x//y"} // c'), '{"u":"http://x//y"} ');
  });

  test('diffValues points at the differing paths', () => {
    assert.deepEqual(diffValues({ a: [1, 2], b: 'x' }, { a: [1, 3], b: 'x' }), ['a[1]: expected 2, got 3']);
    assert.ok(diffValues({ a: 1 }, { a: 1, z: 2 })[0].includes('z: unexpected key'));
  });

  test('cases can be created from the Exerciser result and appended safely', () => {
    const c = caseFromResult({ name: 'n', input: { a: 1 }, result: { status: 'ok', text: '{"x":1}' } });
    assert.deepEqual(c, { name: 'n', input: { a: 1 }, expected: { x: 1 } });
    assert.equal(caseFromResult({ name: 'e', result: { status: 'empty' } }).expectUndefined, true);
    assert.equal(caseFromResult({ name: 'e', inputFile: './i.json', result: { status: 'error', code: 'T2002' } }).expectError, 'T2002');
    const t1 = appendCase(undefined, c);
    const t2 = appendCase(t1, { name: 'second', expected: 2 });
    assert.equal(parseTestFile(t2).cases.length, 2);
    assert.throws(() => appendCase('// comment\n{"cases":[]}', c), /comments/);
    assert.equal(testPathFor('/a/b/orders.jsonata'), '/a/b/orders.test.json');
    assert.equal(expressionPathFor('/a/b/orders.test.json'), '/a/b/orders.jsonata');
  });

  test('test files on disk: inputFile, folder discovery and the summary', async () => {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'jsonata-tests-'));
    try {
      await fsp.writeFile(path.join(dir, 'sum.jsonata'), '$sum(items.price)');
      await fsp.writeFile(path.join(dir, 'sum.input.json'), '{"items":[{"price":1},{"price":2}]}');
      await fsp.writeFile(
        path.join(dir, 'sum.test.json'),
        JSON.stringify({ cases: [{ name: 'from file', inputFile: './sum.input.json', expected: 3 }, { name: 'inline', input: { items: [{ price: 5 }] }, expected: 5 }, { name: 'wrong', input: { items: [] }, expected: 1 }] })
      );
      await fsp.mkdir(path.join(dir, 'node_modules'));
      await fsp.writeFile(path.join(dir, 'node_modules', 'x.test.json'), '{}');
      const found = await findTestFiles(dir);
      assert.equal(found.length, 1);
      const r = await runTestFile(ev, found[0]);
      assert.deepEqual(summarize(r.outcomes), { total: 3, passed: 2, failed: 1, errored: 0 });
      const missing = await runTestFile(ev, path.join(dir, 'ghost.test.json'));
      assert.ok(missing.error);
    } finally {
      await fsp.rm(dir, { recursive: true, force: true });
    }
  });
});


describe('generated test files', () => {
  test('a working transformation becomes the first case in valid JSON', async () => {
    const c = caseFromResult({ name: 'current input', input: { a: 1 }, result: { status: 'ok', text: '2' } });
    const text = testFileWithResult({ ...c, expected: 2 });
    assert.deepEqual(JSON.parse(text), { cases: [c] });
    const parsed = parseTestFile(text);
    assert.equal(parsed.problems.length, 0);
    const out = await runCases(ev, 'a + 1', parsed.cases);
    assert.equal(out[0].status, 'pass');
  });

  test('an empty or failing transformation gets a valid JSON placeholder', async () => {
    const input = { orders: [{ id: 'A', total: 5 }, { id: 'B', total: 7 }] };
    const text = testFileSkeleton({ reason: 'the expression returns nothing for the current input', input });
    const raw = JSON.parse(text);
    assert.match(raw.cases[0].description, /Replace the null expectation/);
    const parsed = parseTestFile(text);
    assert.equal(parsed.cases.length, 1);
    assert.deepEqual(parsed.cases[0].input, input);
    const out = await runCases(ev, 'nothing', parsed.cases);
    assert.equal(out[0].status, 'fail'); // placeholder null vs. no result: to be filled in
    const file = testFileSkeleton({ reason: 'r', inputFile: './in.json', input });
    assert.equal(JSON.parse(file).cases[0].inputFile, './in.json');
    assert.equal(parseTestFile(file).cases[0].inputFile, './in.json');
    assert.equal(parseTestFile(file).cases[0].input, undefined);
    assert.equal(JSON.parse(testFileSkeleton({ reason: 'r', input: null })).cases[0].input, null);
  });

  test('appending a case keeps comments and formatting', () => {
    const base = testFileWithResult({ name: 'one', input: { a: 1 }, expected: 2 });
    const next = appendCaseText(base, { name: 'two', input: { a: 2 }, expected: 3 });
    assert.equal(JSON.parse(next).cases.length, 2);
    assert.equal(parseTestFile(next).cases.length, 2);
    const empty = appendCaseText('// c\n{ "cases": [] }', { name: 'n', expected: 1 });
    assert.equal(parseTestFile(empty).cases.length, 1);
    assert.ok(empty.startsWith('// c'));
    const bare = appendCaseText('[ { "name": "a", "expected": 1 } ]', { name: 'b', expected: 2 });
    assert.equal(parseTestFile(bare).cases.length, 2);
    const trailing = appendCaseText('{ "cases": [ { "name": "a", "expected": 1 } // last\n ] }', { name: 'b', expected: 2 });
    assert.equal(parseTestFile(trailing).cases.length, 2);
    assert.throws(() => appendCaseText('{ "nothing": 1 }', { name: 'x', expected: 1 }), /no "cases"/);
  });
});


describe('package.json contributions', () => {
  test('result visualizer is available from the result editor title bar', async () => {
    const pkg = JSON.parse(await fsp.readFile(path.join(__dirname, '..', 'package.json'), 'utf8'));
    assert.ok(pkg.contributes.commands.some((command: { command: string }) => command.command === 'jsonataExerciser.visualizeResult'));
    assert.ok(pkg.contributes.commands.some((command: { command: string }) => command.command === 'jsonataExerciser.openValueInTable'));
    const visualizerMenus = pkg.contributes.menus['editor/title'].filter(
      (item: { command: string }) => item.command === 'jsonataExerciser.visualizeResult'
    );
    assert.ok(visualizerMenus.some((item: { when: string }) => item.when.includes('jsonata-result')));
    assert.ok(visualizerMenus.some((item: { when: string }) => item.when.includes('resourceLangId == json')));
    assert.ok(visualizerMenus.some((item: { when: string }) => item.when.includes('resourceLangId == jsonc')));
    const valueMenu = pkg.contributes.menus['editor/context'].find(
      (item: { command: string }) => item.command === 'jsonataExerciser.openValueInTable'
    );
    assert.equal(valueMenu?.when, '(resourceLangId == json || resourceLangId == jsonc) && editorTextFocus');
  });

  test('when-clauses only use operators VS Code understands', async () => {
    const pkg = JSON.parse(await fsp.readFile(path.join(__dirname, '..', 'package.json'), 'utf8'));
    const whens: string[] = [];
    for (const list of Object.values(pkg.contributes.menus) as any[][]) for (const m of list) if (m.when) whens.push(m.when);
    for (const k of pkg.contributes.keybindings) if (k.when) whens.push(k.when);
    assert.ok(whens.length > 10);
    for (const w of whens) {
      assert.ok(!/!~/.test(w), `"!~" is not a when-clause operator: ${w}`); // negate a regex with a lookahead instead
      assert.ok(!/(^|[^=!<>])=([^=~]|$)/.test(w.replace(/\/.*?\//g, '')), `use == instead of = in: ${w}`);
    }
  });
});

describe('result table', () => {
  test('unions columns in first-seen order and preserves nested values', () => {
    const table = resultTableFromJson('[{"name":"Ada","score":9},{"score":10,"details":{"active":true}}]');
    assert.deepEqual(table, {
      columns: ['name', 'score', 'details'],
      rows: [['Ada', 9, ''], ['', 10, { active: true }]]
    });
  });

  test('rejects results that are not arrays of objects', () => {
    assert.equal(resultTableFromJson('{"name":"Ada"}'), undefined);
    assert.equal(resultTableFromJson('[{"name":"Ada"},null]'), undefined);
    assert.deepEqual(resultTableFromJson('[]'), { columns: [], rows: [] });
  });

  test('accepts arrays of objects in JSONC files', () => {
    assert.deepEqual(
      resultTableFromJson('// first row\n[{ "name": "Ada" /* active */ }, { "name": "Grace" }]'),
      {
        columns: ['name'],
        rows: [['Ada'], ['Grace']]
      }
    );
  });

  test('exports escaped CSV and guards spreadsheet formulas', () => {
    const table = resultTableFromJson('[{"name":"Ada, \\"A\\"","formula":"=1+1","nested":{"x":2}}]')!;
    assert.equal(
      resultTableToCsv(table),
      '"name","formula","nested"\r\n"Ada, ""A""","\'=1+1","{""x"":2}"'
    );
  });
});
