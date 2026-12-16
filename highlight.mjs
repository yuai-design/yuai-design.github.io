import { readFileSync } from "node:fs";
import { Parser, Language, Query } from "web-tree-sitter";

const WASM_MAP = {
  rust: "tree-sitter-rust.wasm",
  rs: "tree-sitter-rust.wasm",
  typescript: "tree-sitter-typescript.wasm",
  ts: "tree-sitter-typescript.wasm",
  mts: "tree-sitter-typescript.wasm",
  js: "tree-sitter-typescript.wasm",
  mjs: "tree-sitter-typescript.wasm",
  swift: "tree-sitter-swift.wasm",
  crystal: "tree-sitter-ruby.wasm",
  cr: "tree-sitter-ruby.wasm",
  kotlin: "tree-sitter-kotlin.wasm",
  kt: "tree-sitter-kotlin.wasm",
  go: "tree-sitter-go.wasm",
  python: "tree-sitter-python.wasm",
  py: "tree-sitter-python.wasm",
  csharp: "tree-sitter-c_sharp.wasm",
  cs: "tree-sitter-c_sharp.wasm",
  bash: "tree-sitter-bash.wasm",
  shell: "tree-sitter-bash.wasm",
  sh: "tree-sitter-bash.wasm",
  json: "tree-sitter-json.wasm",
  toml: "tree-sitter-toml.wasm",
};

const QUERY_MAP = {
  rust: "rust",
  rs: "rust",
  typescript: "typescript",
  ts: "typescript",
  mts: "typescript",
  js: "typescript",
  mjs: "typescript",
  swift: "swift",
  crystal: "crystal",
  cr: "crystal",
  kotlin: "kotlin",
  kt: "kotlin",
  go: "go",
  python: "python",
  py: "python",
  csharp: "csharp",
  cs: "csharp",
  bash: "bash",
  shell: "bash",
  sh: "bash",
  json: "json",
  toml: "toml",
};

function normalizeCapture(name) {
  const base = name.split(".")[0];
  switch (base) {
    case "keyword":
    case "include":
    case "conditional":
    case "repeat":
    case "exception":
      return "kw";
    case "type":
    case "constructor":
    case "constant":
    case "boolean":
      return "ty";
    case "function":
    case "method":
      return "fn";
    case "string":
    case "escape":
      return "str";
    case "number":
    case "float":
      return "num";
    case "comment":
      return "comment";
    case "tag":
      return "tag";
    case "property":
    case "field":
    case "attribute":
      return "prop";
    default:
      return "plain";
  }
}

let initialized = false;
const cache = new Map();

export async function highlightCode(code, lang) {
  const key = (lang || "").toLowerCase();
  const wasmFile = WASM_MAP[key];
  const queryDir = QUERY_MAP[key];
  if (!wasmFile || !queryDir) {
    return [{ kind: "plain", text: code }];
  }

  if (!initialized) {
    await Parser.init();
    initialized = true;
  }

  let entry = cache.get(queryDir);
  if (!entry) {
    const language = await Language.load(`node_modules/tree-sitter-wasms/out/${wasmFile}`);
    const scm = readFileSync(`queries/${queryDir}/highlights.scm`, "utf8");
    const query = new Query(language, scm);
    const parser = new Parser();
    parser.setLanguage(language);
    entry = { parser, query };
    cache.set(queryDir, entry);
  }

  const tree = entry.parser.parse(code);
  const captures = entry.query.captures(tree.rootNode);

  // Paint character-level styles using byte offsets (later/more-specific captures win)
  const buf = Buffer.from(code, "utf8");
  const kinds = new Array(buf.length).fill("plain");
  // Sort by span length descending so narrower/more specific AST captures override broader ones
  captures.sort(
    (a, b) =>
      (b.node.endIndex - b.node.startIndex) - (a.node.endIndex - a.node.startIndex),
  );
  for (const cap of captures) {
    const k = normalizeCapture(cap.name);
    if (k === "plain") continue;
    const start = Math.max(0, cap.node.startIndex);
    const end = Math.min(buf.length, cap.node.endIndex);
    for (let i = start; i < end; i++) {
      kinds[i] = k;
    }
  }

  // Coalesce contiguous runs into `{ kind, text }` spans
  const spans = [];
  let i = 0;
  while (i < buf.length) {
    const k = kinds[i];
    let j = i + 1;
    while (j < buf.length && kinds[j] === k) j++;
    spans.push({ kind: k, text: buf.subarray(i, j).toString("utf8") });
    i = j;
  }
  tree.delete();
  return spans.length > 0 ? spans : [{ kind: "plain", text: code }];
}
