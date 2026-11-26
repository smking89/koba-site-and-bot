// Import first in any test that opens the database. A test must never write to the bot's real database
// (./data/kobabot.db): unless DATABASE_PATH already names a test database, use a fresh in-memory one.
const current = String(process.env.DATABASE_PATH ?? '').trim();
if (!current || /(^|\/)data\/kobabot\.db$/.test(current)) process.env.DATABASE_PATH = ':memory:';
