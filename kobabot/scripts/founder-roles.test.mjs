// Founder role sync: gives the role to listed founders, takes it back from others, and leaves non-members alone.
// Run: node --experimental-sqlite --no-warnings --test scripts/founder-roles.test.mjs
import './test-isolated-db.mjs';
process.env.FOUNDER_ROLE_ID = '900000000000000009';
process.env.OFFICIAL_GUILD_ID = '800000000000000008';
process.env.BOT_API_SECRET = 'secret-for-test';
import test from 'node:test';
import assert from 'node:assert/strict';

const { syncFounderRoles } = await import('../src/services/site-plan-sync.js');
const ROLE = '900000000000000009';

function member(id, has) {
  const roles = new Set(has ? [ROLE] : []);
  return { id, roles: { cache: { has: (r) => roles.has(r) }, add: async (r) => roles.add(r), remove: async (r) => roles.delete(r) }, holds: () => roles.has(ROLE) };
}

test('founders get the role, refunded owners lose it', async () => {
  const keep = member('100000000000000001', true);
  const fresh = member('100000000000000002', false);
  const refunded = member('100000000000000003', true);
  const members = new Map([[keep.id, keep], [fresh.id, fresh], [refunded.id, refunded]]);
  const holders = () => new Map([...members].filter(([, m]) => m.holds()));
  const guild = { roles: { cache: new Map([[ROLE, { get members() { return holders(); } }]]) }, members: { fetch: async (id) => members.get(id) ?? null } };
  const client = { guilds: { cache: new Map([['800000000000000008', guild]]) } };
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push([url, options.headers.Authorization]);
    return { ok: true, json: async () => ({ ok: true, discordIds: [keep.id, fresh.id, '100000000000000099', 'not-an-id'] }) };
  };
  const result = await syncFounderRoles({ client, fetchImpl });
  assert.deepEqual(result, { ok: true, added: 1, removed: 1 });
  assert.equal(fresh.holds(), true);
  assert.equal(refunded.holds(), false);
  assert.equal(keep.holds(), true);
  assert.match(calls[0][0], /\/api\/internal\/founders$/);
  assert.equal(calls[0][1], 'Bearer secret-for-test');
});

test('a site error changes nothing', async () => {
  const guild = { roles: { cache: new Map([[ROLE, { members: new Map() }]]) }, members: { fetch: async () => null } };
  const client = { guilds: { cache: new Map([['800000000000000008', guild]]) } };
  assert.deepEqual(await syncFounderRoles({ client, fetchImpl: async () => ({ ok: false, status: 500 }) }), { ok: false, reason: 'site-500' });
});
