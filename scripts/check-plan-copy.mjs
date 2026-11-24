#!/usr/bin/env node
/**
 * Fails when public/landing.html drifts from the KOBAbot plan catalog.
 * Run this in CI whenever plans.js or the landing page changes.
 */
import { readFileSync } from "node:fs";
import { PLAN_CATALOG, TRIAL_DAYS, EXTRA_SERVER_PRICING, ANNUAL_FREE_MONTHS } from "../kobabot/src/config/plans.js";

const landing = readFileSync(new URL("../public/landing.html", import.meta.url), "utf8");
const failures = [];

const expect = (needle, label) => {
  if (!landing.includes(needle)) failures.push(`${label}: missing ${JSON.stringify(needle)}`);
};

const plan = (id) => PLAN_CATALOG[id];
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const dollars = (n) => (Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`);

for (const id of ["basic", "pro", "max"]) {
  const entry = plan(id);
  expect(dollars(entry.prices.monthly), `${entry.label} monthly price`);
  if (id === "basic") {
    expect("$0", "Basic free price");
  } else {
    expect(`or ${dollars(entry.prices.yearly)}/year`, `${entry.label} yearly price`);
  }
  expect(plural(entry.limits.discordServers, "Discord server"), `${entry.label} Discord seats`);
  expect(plural(entry.limits.rconServers, "game server"), `${entry.label} game seats`);
  expect(`${entry.limits.activeGiveaways} active giveaway${entry.limits.activeGiveaways === 1 ? "" : "s"}`, `${entry.label} giveaways`);
  expect(`${entry.limits.scheduledTasks} scheduled task${entry.limits.scheduledTasks === 1 ? "" : "s"}`, `${entry.label} tasks`);
  expect(`${entry.limits.analyticsDays} days`, `${entry.label} analytics days`);
}

const basic = plan("basic");
const pro = plan("pro");
const max = plan("max");
expect(`${basic.limits.savedTemplates} saved template`, "Basic saved templates");
expect(`${pro.limits.hostedGiveawayPages} branded giveaway page`, "Pro hosted pages");
expect(`${pro.limits.hostedEntrants / 1000}k entrants`, "Pro entrant cap");
expect(`${pro.limits.analyticsDays} days analytics + CSV`, "Pro CSV analytics");
expect("every template", "Pro templates");
expect(`${max.limits.hostedGiveawayPages} hosted giveaway pages`, "Max hosted pages");
expect(`${max.limits.hostedEntrants / 1000}k entrants each`, "Max entrant cap");
expect(`Full white-label · ${max.limits.analyticsDays} days`, "Max white-label analytics");
expect("every template plus custom builder", "Max custom templates");
expect(`one ${TRIAL_DAYS}-day trial per owner`, "Trial length");
expect(`Extra Discord or game servers are ${EXTRA_SERVER_PRICING.label} each`, "Extra-server price");
expect(`Yearly billing includes ${ANNUAL_FREE_MONTHS} months free`, "Yearly billing note");

expect('href="/app/?register=1&amp;role=business"', "Basic CTA");
expect('href="/app/?register=1&amp;role=business&amp;plan=pro"', "Pro CTA");
expect('href="/app/?register=1&amp;role=business&amp;plan=max"', "Max CTA");

if (failures.length) {
  console.error("Landing plan copy is out of sync with kobabot/src/config/plans.js:\n");
  for (const failure of failures) console.error(`- ${failure}`);
  console.error("\nUpdate public/landing.html or the plan catalog, then rerun npm run plan:check.");
  process.exit(1);
}

console.log("Plan copy check passed: landing prices, limits, trial and CTAs match plans.js.");
