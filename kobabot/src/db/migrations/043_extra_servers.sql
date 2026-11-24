-- Extra servers bought on koba.games (a subscription with a quantity). The site tells the bot through the plan sync.
ALTER TABLE guilds ADD COLUMN extra_servers INTEGER NOT NULL DEFAULT 0;
