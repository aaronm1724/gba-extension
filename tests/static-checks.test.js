import { test } from 'node:test';
import assert from 'node:assert/strict';

import { findViolations } from './support/static-checks.js';

const ruleIds = (source, kind) => findViolations(source, kind).map((violation) => violation.rule);

const violatingFixtures = [
  ['js', 'eval', 'const result = eval(userInput);'],
  ['js', 'new-function', 'const run = new Function("return 1");'],
  ['js', 'string-timer', 'setTimeout("tick()", 10);'],
  ['js', 'string-timer', "setInterval('tick()', 10);"],
  ['js', 'html-assignment', 'element.innerHTML = title;'],
  ['js', 'html-assignment', 'element.outerHTML += title;'],
  ['js', 'insert-adjacent-html', "element.insertAdjacentHTML('beforeend', title);"],
  ['js', 'document-write', 'document.write(title);'],
  ['js', 'remote-module', "import { x } from 'https://cdn.example.com/x.js';"],
  ['js', 'remote-module', "const mod = await import('//cdn.example.com/x.js');"],
  ['js', 'remote-module', "importScripts('https://cdn.example.com/x.js');"],
  ['html', 'inline-script', '<script>alert(1)</script>'],
  ['html', 'inline-handler', '<button onclick="run()">Run</button>'],
  ['html', 'javascript-url', '<a href="javascript:run()">Run</a>'],
  ['html', 'remote-resource', '<script type="module" src="https://cdn.example.com/x.js"></script>'],
  ['html', 'remote-resource', '<link rel="stylesheet" href="//cdn.example.com/x.css">'],
  ['css', 'remote-css-import', "@import 'https://cdn.example.com/x.css';"],
  ['css', 'remote-css-url', 'body { background: url(https://cdn.example.com/x.png); }'],
];

for (const [kind, rule, source] of violatingFixtures) {
  test(`${rule} is detected in ${kind}: ${source}`, () => {
    assert.ok(ruleIds(source, kind).includes(rule), `expected ${rule} in ${JSON.stringify(ruleIds(source, kind))}`);
  });
}

const allowedFixtures = [
  ['js', 'a line comment', '// Never call eval( or new Function here.'],
  ['js', 'a block comment', '/* element.innerHTML = x; document.write(x); */'],
  ['js', 'a trailing comment', 'const x = 1; // setTimeout("tick()")'],
  ['js', 'textContent rendering', 'element.textContent = title;'],
  ['js', 'an innerHTML comparison', 'if (element.innerHTML === "") {}'],
  ['js', 'a function-based timer', 'setTimeout(() => flush(), 100);'],
  ['js', 'a relative module import', "import { x } from '../shared/dashboard-protocol.js';"],
  ['js', 'an identifier containing eval', 'const retrieval = medieval(1);'],
  ['js', 'a URL in a string', "const docs = 'https://developer.chrome.com';"],
  ['html', 'an external module script', '<script type="module" src="dashboard/main.js"></script>'],
  ['html', 'an HTML comment', '<!-- <script>alert(1)</script> -->'],
  ['html', 'a documentation link', '<a href="https://github.com/aaronm1724/gba-extension">Source</a>'],
  ['css', 'a CSS comment', '/* @import url(https://cdn.example.com/x.css); */'],
  ['css', 'a local CSS url', 'body { background: url("../icons/icon-16.png"); }'],
];

for (const [kind, description, source] of allowedFixtures) {
  test(`${description} is not flagged in ${kind}`, () => {
    assert.deepEqual(findViolations(source, kind), []);
  });
}

test('violations report the line they occur on', () => {
  const source = ['const a = 1;', '/* comment', 'spanning lines */', 'eval(a);'].join('\n');
  assert.deepEqual(findViolations(source, 'js'), [{ rule: 'eval', line: 4 }]);
});
