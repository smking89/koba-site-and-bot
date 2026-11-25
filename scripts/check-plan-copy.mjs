#!/usr/bin/env node
/**
 * Fails when public/landing.html drifts from the KOBAbot plan catalog.
 * Run this in CI whenever plans.js or the landing page changes.
 */
import { readFileSync } from "node:fs";
import { PLAN_CATALOG, PLAN_COMPARISON, TRIAL_DAYS, EXTRA_SERVER_PRICING, ANNUAL_FREE_MONTHS } from "../kobabot/src/config/plans.js";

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
  if (id !== "basic") {
    // Both paid plans advertise and offer the two-month, one-server trial.
    expect(`plan=${id}">Start 2-month trial`, `${entry.label} trial CTA`);
    expect('plan-badge--red">2-month trial', `${entry.label} trial badge`);
  }
  expect(`${entry.limits.scheduledTasks} scheduled task${entry.limits.scheduledTasks === 1 ? "" : "s"}`, `${entry.label} tasks`);
  expect(`${entry.limits.analyticsDays} days`, `${entry.label} analytics days`);
}

// The comparison table is hand-written HTML, so every row is pinned to PLAN_COMPARISON.
const html = (value) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
for (const row of PLAN_COMPARISON) {
  expect(
    `<tr><th>${html(row.label)}</th><td>${html(row.values[0])}</td><td>${html(row.values[1])}</td><td>${html(row.values[2])}</td></tr>`,
    `Comparison row "${row.label}"`,
  );
}

expect('href="/app/#/owner">Add a game server · $4.99/mo</a>', "Add-on CTA points at the dashboard");
expect('href="/app/#/owner">Add yearly · $49.90/yr</a>', "Annual add-on CTA points at the dashboard");
expect('id="quote-form"', "Bulk quote form is on the page");
expect("Running a large network (10+ game servers)?", "Bulk-network strip");
expect("custom bulk rate", "Bulk-network offer");

const basic = plan("basic");
const pro = plan("pro");
const max = plan("max");
expect(`${basic.limits.savedTemplates} saved template`, "Basic saved templates");
expect(`${pro.limits.hostedGiveawayPages} branded giveaway page`, "Pro hosted pages");
expect(`${pro.limits.hostedEntrants / 1000}k entrants`, "Pro entrant cap");
expect(`${pro.limits.analyticsDays} days analytics + CSV`, "Pro CSV analytics");
expect("all templates", "Pro templates");
expect(`${max.limits.hostedGiveawayPages} hosted giveaway pages`, "Max hosted pages");
expect(`${max.limits.hostedEntrants / 1000}k entrants each`, "Max entrant cap");
expect(`${max.limits.analyticsDays} days analytics · cross-server view`, "Max analytics and cross-server view");
expect("custom template builder", "Max custom templates");
expect(`${dollars(plan("pro").prices.monthly)}</strong><span>/ month per server`, "Pro price is labelled per server");
expect(`${dollars(plan("max").prices.monthly)}</strong><span>/ month · covers ${plural(plan("max").limits.discordServers, "server")}`, "Max price states its included servers");
expect("Each price covers the servers listed on its card", "Per-card server coverage note");

// White-label is an installation-wide superadmin tool (/white-label), not a plan feature. Never sell it.
if (/white-?label/i.test(landing)) failures.push("landing page must not advertise white-label: it is installation-wide, not a plan entitlement");
// Branding is limited to hosted giveaway pages; never imply a custom Discord bot name or avatar.
if (/custom (?:discord )?(?:bot|app) (?:name|avatar|branding)/i.test(landing)) {
  failures.push("landing page must not promise custom Discord bot branding");
}
if (!landing.includes("Powered by KOBA badge")) failures.push("Basic branding must read as a KOBA badge");
if (!landing.includes("Custom giveaway page branding")) failures.push("Pro branding must be scoped to the giveaway page");
expect(`one ${TRIAL_DAYS}-day trial per owner`, "Trial length");
expect(`${dollars(EXTRA_SERVER_PRICING.monthly)}/mo or ${dollars(EXTRA_SERVER_PRICING.yearly)}/yr each`, "Extra-server card line");
expect("Need more game servers?", "Extra game-server add-on block");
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
