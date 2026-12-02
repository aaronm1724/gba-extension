// A deliberately lightweight guard against common mistakes: regular expressions over source with
// comments blanked out. It is not a parser and not comprehensive security analysis; obfuscated code
// can evade it. Harmless matches are fixed by changing the code or narrowing a rule.
import { readdirSync } from 'node:fs';
import { extname, join, relative } from 'node:path';

const REMOTE = String.raw`(?:https?:)?\/\/`;

const JS_RULES = [
  { id: 'eval', pattern: /\beval\s*\(/ },
  { id: 'new-function', pattern: /\bnew\s+Function\b/ },
  { id: 'string-timer', pattern: /\bset(?:Timeout|Interval)\s*\(\s*['"`]/ },
  { id: 'html-assignment', pattern: /\.(?:inner|outer)HTML\s*\+?=(?!=)/ },
  { id: 'insert-adjacent-html', pattern: /\binsertAdjacentHTML\b/ },
  { id: 'document-write', pattern: /\bdocument\.write(?:ln)?\s*\(/ },
  { id: 'remote-module', pattern: new RegExp(String.raw`\b(?:import|from|importScripts)\b\s*\(?\s*['"\`]${REMOTE}`) },
];

const HTML_RULES = [
  { id: 'inline-script', pattern: /<script\b(?![^>]*\bsrc\s*=)[^>]*>/i },
  { id: 'inline-handler', pattern: /<[a-z][^>]*\son[a-z]+\s*=/i },
  { id: 'javascript-url', pattern: /\bjavascript:/i },
  {
    id: 'remote-resource',
    pattern: new RegExp(
      String.raw`<(?:script|link|img|iframe|source|audio|video|embed|object)\b[^>]*\b(?:src|href)\s*=\s*['"]?${REMOTE}`,
      'i',
    ),
  },
];

const CSS_RULES = [
  { id: 'remote-css-import', pattern: new RegExp(String.raw`@import\s+(?:url\(\s*)?['"]?${REMOTE}`, 'i') },
  { id: 'remote-css-url', pattern: new RegExp(String.raw`url\(\s*['"]?${REMOTE}`, 'i') },
];

const RULES_BY_KIND = {
  js: JS_RULES,
  html: [...HTML_RULES, ...JS_RULES],
  css: CSS_RULES,
};

const KIND_BY_EXTENSION = { '.js': 'js', '.mjs': 'js', '.html': 'html', '.css': 'css' };

const EXCLUDED_DIRECTORIES = new Set(['.git', '.github', '.cursor', 'node_modules', 'tests', 'vendor', 'spikes', 'local', 'dist']);

const blank = (match) => match.replace(/[^\n]/g, ' ');

// Line comments are only recognized after whitespace or at line start, so "https://" survives.
function stripComments(source, kind) {
  let stripped = source.replace(/\/\*[\s\S]*?\*\//g, blank);
  if (kind === 'js') {
    stripped = stripped.replace(/(^|\s)\/\/[^\n]*/g, (match, lead) => lead + blank(match.slice(lead.length)));
  }
  if (kind === 'html') {
    stripped = stripped.replace(/<!--[\s\S]*?-->/g, blank);
  }
  return stripped;
}

export function sourceKindForPath(path) {
  return KIND_BY_EXTENSION[extname(path).toLowerCase()] ?? null;
}

export function findViolations(source, kind) {
  const rules = RULES_BY_KIND[kind];
  if (!rules) {
    throw new Error(`Unknown source kind: ${kind}`);
  }
  const lines = stripComments(source, kind).split('\n');
  const violations = [];
  lines.forEach((line, index) => {
    for (const rule of rules) {
      if (rule.pattern.test(line)) {
        violations.push({ rule: rule.id, line: index + 1 });
      }
    }
  });
  return violations;
}

export function listFirstPartySourceFiles(rootDirectory) {
  const files = [];
  const visit = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const fullPath = join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!EXCLUDED_DIRECTORIES.has(entry.name)) {
          visit(fullPath);
        }
      } else if (sourceKindForPath(entry.name)) {
        files.push(relative(rootDirectory, fullPath).split('\\').join('/'));
      }
    }
  };
  visit(rootDirectory);
  return files.sort();
}
