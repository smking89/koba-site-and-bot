-- Each connected server now says which game it is. Every server that already exists is a Rust Console server.
ALTER TABLE servers ADD COLUMN game TEXT NOT NULL DEFAULT 'rust-console';
