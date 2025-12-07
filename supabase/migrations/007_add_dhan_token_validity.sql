-- Add dhan_token_validity column to profiles table
-- This column stores the token expiry date in format: "06/12/2025 13:09" (DD/MM/YYYY HH:mm)

-- Check if profiles table exists, if not create it
CREATE TABLE IF NOT EXISTS profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    dhan_access_token TEXT,
    dhan_client_id VARCHAR(50),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Add dhan_token_validity column if it doesn't exist
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_name = 'profiles' 
        AND column_name = 'dhan_token_validity'
    ) THEN
        ALTER TABLE profiles 
        ADD COLUMN dhan_token_validity VARCHAR(50);
        
        RAISE NOTICE 'Column dhan_token_validity added to profiles table';
    ELSE
        RAISE NOTICE 'Column dhan_token_validity already exists in profiles table';
    END IF;
END $$;

-- Create index on dhan_token_validity for faster queries (optional)
CREATE INDEX IF NOT EXISTS idx_profiles_dhan_token_validity 
ON profiles(dhan_token_validity);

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



