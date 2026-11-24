#!/usr/bin/env node
// Verifies the shared live-console feed taxonomy: nine clickable categories,
// the classifier, and that both consoles render the same filter row.
import { readFileSync } from "node:fs";

globalThis.window = { localStorage: { getItem: () => null, setItem: () => {} } };
const { FEED_TYPES, feedCategory, feedFilterMarkup, consoleLinesMarkup, lineVisible } = await import("../public/js/feed.js");

const failures = [];
const expect = (ok, message) => {
  if (!ok) failures.push(message);
};
const file = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

const EXPECTED = ["Chat", "Kill", "Event", "Join", "Leave", "Server", "Zone", "Save", "Other"];
const labels = FEED_TYPES.map((type) => type.label);
expect(JSON.stringify(labels) === JSON.stringify(EXPECTED), `feed types drifted: ${labels.join(", ")}`);

const cases = [
  ["VexedRaccoon: anyone got scrap?", "chat"],
  ["KOS_Kyle killed TinFoilTim with Assault Rifle", "kill"],
  ["[event] Airdrop inbound at Dome", "event"],
  ["VexedRaccoon joined the server", "join"],
  ["RustyNailz disconnected", "leave"],
  ["Server started on port 28016", "server"],
  ["ORP zone activated for Roof Camp", "zone"],
  ["Saving complete (18 players)", "save"],
  ["Something else entirely", "other"],
];
for (const [text, category] of cases) {
  const actual = feedCategory({ level: "info", text });
  expect(actual === category, `classifier: "${text}" → ${actual}, expected ${category}`);
}

const commandLine = { id: "c1", ts: Date.now(), level: "cmd", text: 'server.description "2x"' };
expect(feedCategory(commandLine) === "command", "server commands must classify as command");
expect(lineVisible(commandLine), "command lines must stay visible when filters are on");

const markup = feedFilterMarkup([
  { id: "a", ts: Date.now(), level: "info", text: "VexedRaccoon joined the server" },
  { id: "b", ts: Date.now(), level: "info", text: "Saving complete (18 players)" },
]);
for (const type of FEED_TYPES) expect(markup.includes(`data-feed-toggle="${type.id}"`), `filter chip missing for ${type.id}`);
expect(markup.includes("data-feed-reset"), "Show all reset chip missing");

const consoleMarkup = consoleLinesMarkup([commandLine]);
expect(consoleMarkup.includes('console-line--command'), "command lines need their own console style");
expect(consoleMarkup.includes("data-feed-empty"), "console needs an empty state for filtered-out feeds");

for (const view of ["overview", "server"]) {
  const source = file(`../public/js/views/${view}.js`);
  for (const name of ["feedFilterMarkup", "consoleLinesMarkup", "bindFeedFilters"]) {
    expect(source.includes(name), `${view}.js does not use ${name}`);
  }
}

const css = file("../public/styles.css");
for (const type of [...FEED_TYPES.map((t) => t.id), "command"]) {
  expect(css.includes(`feed-chip--${type}`) || css.includes(`console-line--${type}`), `styles.css is missing ${type} colours`);
}

if (failures.length) {
  console.error("Console feed check failed:\n");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(`Feed check passed: ${FEED_TYPES.length} categories, classifier cases and both consoles match.`);
