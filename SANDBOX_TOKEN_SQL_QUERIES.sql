-- ============================================
-- SANDBOX TOKEN SQL QUERIES
-- ============================================
-- These queries can be run in Supabase SQL Editor
-- to check and manage sandbox tokens in the profiles table
-- ============================================

-- 1. Check if sandbox_token column exists
SELECT 
    column_name, 
    data_type, 
    is_nullable
FROM information_schema.columns 
WHERE table_name = 'profiles' 
AND column_name = 'sandbox_token';

-- 2. View all profiles with token information (shows which users have tokens)
SELECT 
    id,
    CASE 
        WHEN dhan_access_token IS NOT NULL THEN 'Yes' 
        ELSE 'No' 
    END as has_live_token,
    CASE 
        WHEN sandbox_token IS NOT NULL THEN 'Yes' 
        ELSE 'No' 
    END as has_sandbox_token,
    dhan_client_id,
    dhan_token_validity,
    created_at,
    updated_at
FROM profiles
ORDER BY updated_at DESC;

-- 3. Count users with live vs sandbox tokens
SELECT 
    COUNT(*) FILTER (WHERE dhan_access_token IS NOT NULL) as users_with_live_token,
    COUNT(*) FILTER (WHERE sandbox_token IS NOT NULL) as users_with_sandbox_token,
    COUNT(*) FILTER (WHERE dhan_access_token IS NOT NULL AND sandbox_token IS NOT NULL) as users_with_both,
    COUNT(*) as total_profiles
FROM profiles;

-- 4. View specific user's token status (replace USER_ID with actual UUID)
-- SELECT 
--     id,
--     CASE 
--         WHEN dhan_access_token IS NOT NULL THEN 'Yes' 
--         ELSE 'No' 
--     END as has_live_token,
--     CASE 
--         WHEN sandbox_token IS NOT NULL THEN 'Yes' 
--         ELSE 'No' 
--     END as has_sandbox_token,
--     LENGTH(dhan_access_token) as live_token_length,
--     LENGTH(sandbox_token) as sandbox_token_length,
--     dhan_client_id,
--     dhan_token_validity,
--     created_at,
--     updated_at
-- FROM profiles
-- WHERE id = 'USER_ID_HERE';

-- 5. Find users who have sandbox_token but no live token
SELECT 
    id,
    dhan_client_id,
    dhan_token_validity,
    created_at,
    updated_at
FROM profiles
WHERE sandbox_token IS NOT NULL 
AND dhan_access_token IS NULL;

-- 6. Find users who have live token but no sandbox token
SELECT 
    id,
    dhan_client_id,
    dhan_token_validity,
    created_at,
    updated_at
FROM profiles
WHERE dhan_access_token IS NOT NULL 
AND sandbox_token IS NULL;

-- 7. Clear sandbox_token for a specific user (USE WITH CAUTION)
-- UPDATE profiles
-- SET sandbox_token = NULL,
--     updated_at = NOW()
-- WHERE id = 'USER_ID_HERE';

-- 8. Clear all sandbox tokens (USE WITH EXTREME CAUTION - TESTING ONLY)
-- UPDATE profiles
-- SET sandbox_token = NULL,
--     updated_at = NOW()
-- WHERE sandbox_token IS NOT NULL;

-- 9. Copy live token to sandbox_token for a specific user (for migration/testing)
-- WARNING: This copies the encrypted token. Only use if you want to use the same token for both.
-- UPDATE profiles
-- SET sandbox_token = dhan_access_token,
--     updated_at = NOW()
-- WHERE id = 'USER_ID_HERE'
-- AND dhan_access_token IS NOT NULL
-- AND sandbox_token IS NULL;

-- 10. Check token encryption status (tokens should be encrypted, showing as long strings)
SELECT 
    id,
    CASE 
        WHEN dhan_access_token IS NOT NULL 
        THEN LENGTH(dhan_access_token) 
        ELSE 0 
    END as live_token_length,
    CASE 
        WHEN sandbox_token IS NOT NULL 
        THEN LENGTH(sandbox_token) 
        ELSE 0 
    END as sandbox_token_length,
    -- Encrypted tokens are typically 100+ characters
    CASE 
        WHEN dhan_access_token IS NOT NULL AND LENGTH(dhan_access_token) > 50 
        THEN 'Likely Encrypted' 
        WHEN dhan_access_token IS NOT NULL 
        THEN 'Check - May be unencrypted' 
        ELSE 'No Token' 
    END as live_token_status,
    CASE 
        WHEN sandbox_token IS NOT NULL AND LENGTH(sandbox_token) > 50 
        THEN 'Likely Encrypted' 
        WHEN sandbox_token IS NOT NULL 
        THEN 'Check - May be unencrypted' 
        ELSE 'No Token' 
    END as sandbox_token_status
FROM profiles
ORDER BY updated_at DESC;

-- 11. Migration query: Add sandbox_token column if it doesn't exist
-- (This is the same as the migration file, but can be run manually)
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_name = 'profiles' 
        AND column_name = 'sandbox_token'
    ) THEN
        ALTER TABLE profiles 
        ADD COLUMN sandbox_token TEXT;
        
        RAISE NOTICE 'Column sandbox_token added to profiles table';
    ELSE
        RAISE NOTICE 'Column sandbox_token already exists in profiles table';
    END IF;
END $$;

-- 12. Create index on sandbox_token (for performance)
CREATE INDEX IF NOT EXISTS idx_profiles_sandbox_token 
ON profiles(sandbox_token) 
WHERE sandbox_token IS NOT NULL;

-- ============================================
-- NOTES:
-- ============================================
-- 1. Tokens are encrypted before storage, so you'll see encrypted strings, not plain tokens
-- 2. When DHANHQ_IS_LIVE_MODE = false, tokens are saved to sandbox_token
-- 3. When DHANHQ_IS_LIVE_MODE = true, tokens are saved to dhan_access_token
-- 4. The application automatically selects the correct token based on the mode
-- 5. Always backup your database before running UPDATE or DELETE queries
-- ============================================

