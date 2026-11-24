#!/usr/bin/env node
// Static validation for public/.htaccess when Apache is not installed on the host.
// This catches malformed blocks, missing rewrite flags and cache-policy regressions.
import { readFileSync } from "node:fs";

const file = new URL("../public/.htaccess", import.meta.url);
const source = readFileSync(file, "utf8");
const errors = [];

const blocks = [...source.matchAll(/<IfModule\s+([^\s>]+)>([\s\S]*?)<\/IfModule>/g)];
if (!blocks.length) errors.push("no IfModule blocks found");
const directives = source
  .replace(/<IfModule\s+[^>]+>/g, "")
  .replace(/<\/IfModule>/g, "")
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith("#"));

if (/<\/?IfModule/.test(directives.join("\n"))) errors.push("unbalanced IfModule block");

const rules = directives.filter((line) => line.startsWith("RewriteRule "));
for (const rule of rules) {
  if (!/\[[^\]]+\]\s*$/.test(rule)) errors.push(`RewriteRule is missing flags: ${rule}`);
}
const rewriteText = rules.join("\n");
for (const expected of [
  [/^RewriteRule \^me\/\?\$ \/app\/#\/player \[R=301,L,NE\]$/m, "legacy /me redirect"],
  [/^RewriteRule \^store\/\?\$ \/app\/#\/store \[R=301,L,NE\]$/m, "legacy /store redirect"],
  [/^RewriteRule \^servers\/\?\$ \/app\/#\/server \[R=301,L,NE\]$/m, "legacy /servers redirect"],
]) {
  if (!expected[0].test(rewriteText)) errors.push(`missing ${expected[1]}`);
}
if (!/REQUEST_FILENAME.*\.html -f$/m.test(source)) errors.push("missing extensionless HTML lookup");

if (!/RewriteEngine On/.test(source)) errors.push("RewriteEngine On is missing");
if (!/Cache-Control "no-cache, no-store, must-revalidate"/.test(source)) errors.push("HTML no-store policy is missing");
if (!/Cache-Control "public, max-age=31536000, immutable" env=KOBA_HASHED_ASSET/.test(source)) {
  errors.push("hashed asset immutable policy is missing");
}
if (!/Cache-Control "no-cache, must-revalidate" env=!KOBA_HASHED_ASSET/.test(source)) {
  errors.push("unversioned CSS/JS revalidation policy is missing");
}

if (errors.length) {
  console.error("Apache rule check failed:");
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(`Apache rule check passed: ${blocks.length} guarded blocks, ${rules.length} RewriteRules, cache policy intact.`);
console.log("Note: Apache/httpd is not installed here, so this validates the rule file statically.");
