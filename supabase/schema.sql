-- ============================================================================
-- ⚠️ OUTDATED SCHEMA WARNING ⚠️
-- This schema.sql is outdated and kept for reference only.
-- Do NOT execute this file directly against production databases, as newer
-- migrations, private schemas (wekala_private), and security policies exist.
-- Use the latest migration files or verify against Supabase using verify.sql.
-- ============================================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";


-- Sellers table
CREATE TABLE sellers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL
);

-- Items table
CREATE TABLE items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sku TEXT UNIQUE NOT NULL,
    seller_id UUID REFERENCES sellers(id),
    name TEXT,
    color TEXT,
    size TEXT,
    price NUMERIC,
    image_url TEXT,
    status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'sold')),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Function to atomically mark an item as sold
-- Returns true if the item was available and is now sold, false otherwise
CREATE OR REPLACE FUNCTION sell_item(p_sku TEXT) RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
BEGIN
    UPDATE items
    SET status = 'sold'
    WHERE sku = p_sku
      AND status = 'available';
    RETURN FOUND;
END;
$$;

-- Enable Row Level Security on both tables
ALTER TABLE sellers ENABLE ROW LEVEL SECURITY;
ALTER TABLE items ENABLE ROW LEVEL SECURITY;

-- Policies for sellers table
-- Anyone can SELECT sellers
CREATE POLICY "Anyone can view sellers"
ON sellers
FOR SELECT
USING (true);

-- Policies for items table
-- Anyone can SELECT available items
CREATE POLICY "Anyone can view available items"
ON items
FOR SELECT
USING (status = 'available');

-- Allow anonymous INSERT on items (temporary MVP policy - replace with auth later)
CREATE POLICY "Anon can insert items"
ON items
FOR INSERT
WITH CHECK (true);

-- Allow anonymous EXECUTE on sell_item function (temporary MVP policy - replace with auth later)
GRANT EXECUTE ON FUNCTION sell_item(TEXT) TO anon;

-- Sample sellers
INSERT INTO sellers (name, slug) VALUES
    ('Cairo Vintage', 'cairo-vintage'),
    ('Alexandria Threads', 'alexandria-threads')
ON CONFLICT (slug) DO NOTHING;

-- Comment on temporary MVP policies
COMMENT ON POLICY "Anon can insert items" ON items IS 'Temporary MVP policy - replace with auth later';
COMMENT ON POLICY "Anon can execute sell_item" ON items IS 'Temporary MVP policy - replace with auth later';