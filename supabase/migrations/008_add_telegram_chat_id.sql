-- Add telegram_chat_id column to profiles table
-- This column stores the Telegram chat ID for each user to receive notifications

-- Add telegram_chat_id column if it doesn't exist
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_name = 'profiles' 
        AND column_name = 'telegram_chat_id'
    ) THEN
        ALTER TABLE profiles 
        ADD COLUMN telegram_chat_id VARCHAR(100);
        
        RAISE NOTICE 'Column telegram_chat_id added to profiles table';
    ELSE
        RAISE NOTICE 'Column telegram_chat_id already exists in profiles table';
    END IF;
END $$;

-- Create index on telegram_chat_id for faster queries (optional)
CREATE INDEX IF NOT EXISTS idx_profiles_telegram_chat_id 
ON profiles(telegram_chat_id);

-- Add comment to column
COMMENT ON COLUMN profiles.telegram_chat_id IS 'Telegram chat ID for receiving bot notifications';

