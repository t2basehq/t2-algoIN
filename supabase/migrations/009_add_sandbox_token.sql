-- Add sandbox_token column to profiles table
-- This column stores the sandbox access token separately from the live token
-- When DHANHQ_IS_LIVE_MODE is false, tokens are saved to sandbox_token instead of dhan_access_token

-- Check if profiles table exists, if not create it
CREATE TABLE IF NOT EXISTS profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    dhan_access_token TEXT,
    dhan_client_id VARCHAR(50),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Add sandbox_token column if it doesn't exist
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

-- Create index on sandbox_token for faster queries (optional)
CREATE INDEX IF NOT EXISTS idx_profiles_sandbox_token 
ON profiles(sandbox_token) 
WHERE sandbox_token IS NOT NULL;

-- Enable Row Level Security (RLS) if not already enabled
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

-- Create RLS policy if it doesn't exist
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 
        FROM pg_policies 
        WHERE tablename = 'profiles' 
        AND policyname = 'Users can view and edit their own profile'
    ) THEN
        CREATE POLICY "Users can view and edit their own profile"
        ON profiles
        FOR ALL
        USING (auth.uid() = id)
        WITH CHECK (auth.uid() = id);
        
        RAISE NOTICE 'RLS policy created for profiles table';
    ELSE
        RAISE NOTICE 'RLS policy already exists for profiles table';
    END IF;
END $$;

