-- Completes the KOBA rebrand for installations created before it. Only stock
-- values are touched so an operator's white-label branding is preserved.
UPDATE bot_branding
SET brand_name = 'KOBAbot',
    updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE id = 1
  AND brand_name IN ('AstroBot', 'Astro');

UPDATE bot_branding
SET wordmark_url = replace(wordmark_url, '/brand/astro-wordmark-white.svg', '/brand/koba-wordmark-white.png'),
    updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE id = 1
  AND wordmark_url LIKE '%/brand/astro-wordmark-white.svg%';

UPDATE bot_branding
SET favicon_url = replace(favicon_url, '/astro-icon.png', '/koba-icon.png'),
    updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE id = 1
  AND favicon_url LIKE '%/astro-icon.png%';
