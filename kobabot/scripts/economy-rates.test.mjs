// Owner-set earn rates: each server keeps its own playtime pay, interval, booster multiplier and death penalty.
// Run: node --experimental-sqlite --no-warnings --test scripts/economy-rates.test.mjs
import './test-isolated-db.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase } from '../src/db/index.js';
import { ensureGuild, getGuildSettings } from '../src/db/repositories/guilds.js';
import { economyRoute } from '../src/services/bridge-economy.js';
import { playtimeDue, playtimeIntervalMs } from '../src/services/playtime-service.js';

initDatabase();
ensureGuild({ id: '111', name: 'One' });
ensureGuild({ id: '222', name: 'Two' });
const route = (id, method, body = {}) => economyRoute({ guild: { id }, method, area: 'economy', itemId: 'rates', body });
const value = (view, path) => view.fields.find((field) => field.path === path).value;

test('new servers start from the defaults, including a playtime interval', async () => {
  const view = await route('111', 'GET');
  assert.equal(value(view, 'economy.playtimeIntervalMinutes'), 10);
  assert.equal(typeof value(view, 'economy.deathPenaltyPercent'), 'number');
  assert.equal(typeof value(view, 'misc.playtimeCoinsEnabled'), 'boolean');
});

test('each server saves its own rates', async () => {
  const saved = await route('111', 'PUT', { actor: 'Ada', values: { 'economy.playtimeReward': 40, 'economy.playtimeIntervalMinutes': 15, 'economy.boosterMultiplier': 3, 'economy.deathPenaltyPercent': 0, 'misc.playtimeCoinsEnabled': true } });
  assert.equal(saved.saved, 5);
  const one = getGuildSettings('111');
  assert.equal(one.economy.playtimeReward, 40);
  assert.equal(one.economy.playtimeIntervalMinutes, 15);
  assert.equal(one.economy.boosterMultiplier, 3);
  assert.equal(one.economy.deathPenaltyPercent, 0);
  const two = getGuildSettings('222');
  assert.equal(two.economy.playtimeIntervalMinutes, 10);
  assert.notEqual(two.economy.playtimeReward, 40);
});

test('one bad value saves nothing', async () => {
  await assert.rejects(route('111', 'PUT', { values: { 'economy.playtimeReward': 99, 'economy.deathPenaltyPercent': 150 } }), /Wallet lost on death/);
  assert.equal(getGuildSettings('111').economy.playtimeReward, 40);
  await assert.rejects(route('111', 'PUT', { values: { 'economy.walletCap': 5 } }), /Unknown setting/);
  await assert.rejects(route('111', 'PUT', { values: { 'economy.playtimeIntervalMinutes': 0 } }), /from 1 to 1440/);
  await assert.rejects(route('111', 'PUT', { values: { 'economy.playtimeReward': 2.5 } }), /whole number/);
});

test('playtime pays each server on its own clock', () => {
  assert.equal(playtimeIntervalMs(getGuildSettings('111')), 15 * 60_000);
  assert.equal(playtimeIntervalMs({ economy: { playtimeIntervalMinutes: 0 } }), 600_000);
  const last = new Map();
  const t0 = 1_000_000;
  assert.equal(playtimeDue(last, 'a', 15 * 60_000, t0), false, 'first look only starts the clock');
  assert.equal(playtimeDue(last, 'a', 15 * 60_000, t0 + 10 * 60_000), false);
  assert.equal(playtimeDue(last, 'a', 15 * 60_000, t0 + 15 * 60_000), true);
  assert.equal(playtimeDue(last, 'a', 15 * 60_000, t0 + 16 * 60_000), false);
  assert.equal(playtimeDue(last, 'b', 5 * 60_000, t0), false);
  assert.equal(playtimeDue(last, 'b', 5 * 60_000, t0 + 5 * 60_000 - 3_000), true, 'a few seconds early still counts');
});
