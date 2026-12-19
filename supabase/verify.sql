-- ============================================================================
-- WekalaOS Database Verification Script (Read-Only)
-- Safe to run in Supabase SQL Editor against any environment (Development/Production)
-- Purpose: Inspect schema structure, constraints, RLS policies, functions, and storage
-- ============================================================================

-- 1. INSPECT TABLES AND COLUMNS
SELECT 
    table_schema,
    table_name,
    column_name,
    data_type,
    is_nullable,
    column_default
FROM information_schema.columns
WHERE table_schema IN ('public', 'wekala_private', 'storage')
ORDER BY table_schema, table_name, ordinal_position;

-- 2. INSPECT PRIMARY KEYS, FOREIGN KEYS, AND UNIQUE CONSTRAINTS
SELECT 
    tc.table_schema,
    tc.table_name,
    tc.constraint_name,
    tc.constraint_type,
    kcu.column_name,
    ccu.table_schema AS foreign_table_schema,
    ccu.table_name AS foreign_table_name,
    ccu.column_name AS foreign_column_name
FROM information_schema.table_constraints tc
JOIN information_schema.key_column_usage kcu 
    ON tc.constraint_name = kcu.constraint_name 
    AND tc.table_schema = kcu.table_schema
LEFT JOIN information_schema.constraint_column_usage ccu 
    ON ccu.constraint_name = tc.constraint_name 
    AND ccu.table_schema = tc.table_schema
WHERE tc.table_schema IN ('public', 'wekala_private', 'storage')
ORDER BY tc.table_schema, tc.table_name, tc.constraint_type;

-- 3. INSPECT INDEXES
SELECT 
    schemaname,
    tablename,
    indexname,
    indexdef
FROM pg_indexes
WHERE schemaname IN ('public', 'wekala_private', 'storage')
ORDER BY schemaname, tablename, indexname;

-- 4. INSPECT ROW LEVEL SECURITY (RLS) STATUS ON TABLES
SELECT 
    schemaname,
    tablename,
    rowsecurity AS rls_enabled
FROM pg_tables
WHERE schemaname IN ('public', 'wekala_private', 'storage')
ORDER BY schemaname, tablename;

-- 5. INSPECT RLS POLICIES
SELECT 
    schemaname,
    tablename,
    policyname,
    permissive,
    roles,
    cmd,
    qual,
    with_check
FROM pg_policies
WHERE schemaname IN ('public', 'wekala_private', 'storage')
ORDER BY schemaname, tablename, policyname;

-- 6. INSPECT FUNCTION DEFINITIONS (sell_item, is_wekala_staff, etc.)
SELECT 
    n.nspname AS schema_name,
    p.proname AS function_name,
    pg_get_functiondef(p.oid) AS function_definition
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname IN ('public', 'wekala_private')
  AND p.proname IN ('sell_item', 'is_wekala_staff');

-- 7. INSPECT STORAGE BUCKETS
SELECT 
    id,
    name,
    public,
    file_size_limit,
    allowed_mime_types,
    created_at
FROM storage.buckets;

-- 8. INSPECT GRANTS / PERMISSIONS ON TABLES AND FUNCTIONS
SELECT 
    table_schema,
    table_name,
    grantee,
    privilege_type
FROM information_schema.table_privileges
WHERE table_schema IN ('public', 'wekala_private', 'storage')
ORDER BY table_schema, table_name, grantee;
