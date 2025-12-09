-- Add is_sandbox column to profiles table
-- This column tracks whether the user is using sandbox mode (true) or live mode (false)
ALTER TABLE profiles
ADD COLUMN IF NOT EXISTS is_sandbox BOOLEAN DEFAULT true;

-- Create index on is_sandbox for better query performance
CREATE INDEX IF NOT EXISTS idx_profiles_is_sandbox ON profiles(is_sandbox);

-- Add comment for documentation
COMMENT ON COLUMN profiles.is_sandbox IS 'Indicates if user is using sandbox mode (true) or live mode (false). Defaults to true (sandbox mode).';

-- Update existing profiles to default to sandbox mode if not set
UPDATE profiles
SET is_sandbox = true
WHERE is_sandbox IS NULL;

