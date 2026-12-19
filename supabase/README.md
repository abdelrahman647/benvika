# Supabase Setup Guide

## 1. Run the Schema

1. Go to your Supabase project dashboard
2. Navigate to **SQL Editor**
3. Create a new query
4. Copy and paste the contents of `schema.sql`
5. Click **Run**

## 2. Create Storage Bucket for Item Images

### Option A: Via Dashboard
1. Go to **Storage** in the Supabase dashboard
2. Click **Create a new bucket**
3. Name: `item-images`
4. Check **Public bucket**
5. Click **Create bucket**

### Option B: Via SQL (run in SQL Editor)
```sql
-- Create the bucket
INSERT INTO storage.buckets (id, name, public)
VALUES ('item-images', 'item-images', true)
ON CONFLICT (id) DO NOTHING;
```

## 3. Set Up Storage Policies

Run the following SQL in the **SQL Editor** to allow public read and anonymous upload:

```sql
-- Allow public read access to item-images bucket
CREATE POLICY "Public read access for item images"
ON storage.objects
FOR SELECT
USING (bucket_id = 'item-images');

-- Allow anonymous upload to item-images bucket
CREATE POLICY "Anon can upload item images"
ON storage.objects
FOR INSERT
WITH CHECK (bucket_id = 'item-images' AND auth.role() = 'anon');

-- Allow anonymous update (for overwrite scenarios)
CREATE POLICY "Anon can update item images"
ON storage.objects
FOR UPDATE
USING (bucket_id = 'item-images' AND auth.role() = 'anon');

-- Allow anonymous delete
CREATE POLICY "Anon can delete item images"
ON storage.objects
FOR DELETE
USING (bucket_id = 'item-images' AND auth.role() = 'anon');
```

**Note:** These are temporary MVP policies. Replace with proper authenticated policies when adding user authentication.

## 4. Configure Environment Variables

1. Copy `.env.local.example` to `.env.local`
2. Fill in your Supabase project URL and anon key:
   - `NEXT_PUBLIC_SUPABASE_URL` - Your project URL (e.g., `https://xxxx.supabase.co`)
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` - Your anon/public API key

## 5. Verify Setup

1. Run `npm run dev`
2. Visit `http://localhost:3000`
3. You should see the homepage with sample sellers and items