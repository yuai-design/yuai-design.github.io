#!/usr/bin/env node
import { readFileSync } from "node:fs";
const spec = JSON.parse(readFileSync(0, "utf8"));
if (spec.spec_version !== 2) throw Error("Expected Contract Spec v2");
const names = spec.sources.flatMap(source =>
  [...source.queries, ...source.streams, ...source.commands]
    .map(op => source.name + "." + op.name)
);
console.log("export const operations = " + JSON.stringify(names) + ";");
