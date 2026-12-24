-- Optional 3D view on a product.
--
-- Shape: { "enabled": boolean, "photos": { front, back, left, top, bottom, right? } }
-- where each photo is a public product-images URL (see lib/item-view/sides.ts).
-- NULL means the brand never added one. Turning the view off keeps the photos,
-- so it can be turned back on without uploading them again.
--
-- Additive only and idempotent. Row access is unchanged: the existing products
-- policies cover the new column.

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS view_3d JSONB;
