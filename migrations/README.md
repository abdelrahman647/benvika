# WekalaOS Database Migrations & Reproduction Guide

## Overview
This directory contains production-ready database migrations and structure definitions for WekalaOS.

## Safety Notice
- **DO NOT** execute the legacy `supabase/schema.sql` on production databases.
- Always run `supabase/verify.sql` first to inspect the current state of tables, RLS policies, functions, and storage buckets before applying any changes.
- Ensure authentication providers and private schemas (`wekala_private`) such as `is_wekala_staff` and staff allowlists remain intact.

## Reproduction Steps
1. Open your Supabase project dashboard.
2. Navigate to the **SQL Editor**.
3. Run `supabase/verify.sql` to audit the live schema state.
4. Apply any pending migrations in numerical order.
