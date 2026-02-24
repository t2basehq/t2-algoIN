# Supabase Database Setup Guide

This guide will help you set up and integrate Supabase database with your Trade Automation application.

## 📋 Prerequisites

1. A Supabase account (sign up at https://supabase.com)
2. A Supabase project created

## 🚀 Step 1: Create Supabase Project

1. Go to [https://supabase.com](https://supabase.com)
2. Sign up or log in
3. Click "New Project"
4. Fill in:
   - **Name**: Your project name (e.g., "trade-automation")
   - **Database Password**: Choose a strong password (save it!)
   - **Region**: Choose closest to your users
   - **Pricing Plan**: Free tier is sufficient for development

## 🔑 Step 2: Get API Credentials

1. In your Supabase project dashboard, go to **Settings** → **API**
2. Copy the following values:
   - **Project URL** (e.g., `https://xxxxx.supabase.co`)
   - **anon/public key** (starts with `eyJ...`)
   - **service_role key** (starts with `eyJ...`) - Keep this secret!

## 🗄️ Step 3: Run Database Migration

1. In your Supabase project dashboard, go to **SQL Editor**
2. Click **New Query**
3. Copy the contents of `supabase/migrations/001_initial_schema.sql`
4. Paste it into the SQL Editor
5. Click **Run** (or press Cmd/Ctrl + Enter)
6. Verify tables were created by going to **Table Editor**

You should see these tables:
- `market_status_history`
- `trading_logs`
- `system_events`
- `user_settings`

## ⚙️ Step 4: Configure Environment Variables

Create a `.env` file in the project root (or update existing one):

```env
# Supabase Configuration
SUPABASE_URL=https://your-project-id.supabase.co
SUPABASE_ANON_KEY=your-anon-key-here
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key-here
```

**Important**: 
- Never commit `.env` file to git
- The `SUPABASE_SERVICE_ROLE_KEY` should be kept secret
- For production, use environment variables in your hosting platform

## ✅ Step 5: Verify Integration

1. Start your application:
   ```bash
   npm run dev
   ```

2. Check the console logs - you should see:
   ```
   [SupabaseService] Supabase client initialized
   [SupabaseService] Supabase connection established
   ```

3. Make API calls to market endpoints - the service will automatically log market status changes to the database.

## 📊 Database Tables

### `market_status_history`
Stores historical market status data (open/close events).

**Columns:**
- `id` (UUID) - Primary key
- `exchange` (VARCHAR) - Exchange name (e.g., "NSE")
- `is_open` (BOOLEAN) - Market open status
- `current_time` (TIMESTAMPTZ) - Current time
- `ist_time` (VARCHAR) - IST formatted time
- `market_open_time` (VARCHAR) - Market open time
- `market_close_time` (VARCHAR) - Market close time
- `created_at` (TIMESTAMPTZ) - Record creation time

### `trading_logs`
Stores trading activity and transactions.

**Columns:**
- `id` (UUID) - Primary key
- `symbol` (VARCHAR) - Stock symbol
- `action` (VARCHAR) - Action type (buy, sell, hold, etc.)
- `quantity` (DECIMAL) - Quantity
- `price` (DECIMAL) - Price
- `status` (VARCHAR) - Status (pending, executed, failed, etc.)
- `notes` (TEXT) - Additional notes
- `created_at` (TIMESTAMPTZ) - Record creation time

### `system_events`
Stores system events and logs.

**Columns:**
- `id` (UUID) - Primary key
- `event_type` (VARCHAR) - Event type (market_open, market_close, error, etc.)
- `message` (TEXT) - Event message
- `metadata` (JSONB) - Additional metadata
- `created_at` (TIMESTAMPTZ) - Record creation time

### `user_settings`
Stores user preferences and settings.

**Columns:**
- `id` (UUID) - Primary key
- `user_id` (VARCHAR) - User identifier
- `setting_key` (VARCHAR) - Setting key
- `setting_value` (TEXT) - Setting value
- `created_at` (TIMESTAMPTZ) - Record creation time
- `updated_at` (TIMESTAMPTZ) - Last update time

## 🔒 Security Notes

1. **Row Level Security (RLS)**: Currently enabled but allows all operations. For production:
   - Implement proper authentication
   - Create RLS policies based on user roles
   - Restrict access to sensitive tables

2. **API Keys**:
   - Use `anon` key for client-side operations (if needed)
   - Use `service_role` key only on server-side (never expose to client)
   - Rotate keys if compromised

3. **Database Access**:
   - Use connection pooling for production
   - Enable SSL/TLS connections
   - Monitor database usage and set up alerts

## 🧪 Testing

Test the integration by:

1. **Check Market Status Logging**:
   ```bash
   curl http://localhost:3000/api/v1/market/status
   ```
   Then check `market_status_history` table in Supabase dashboard.

2. **View Logs via API** (if endpoints are added):
   ```bash
   curl http://localhost:3000/api/v1/database/market-history
   ```

## 📚 Additional Resources

- [Supabase Documentation](https://supabase.com/docs)
- [Supabase JavaScript Client](https://supabase.com/docs/reference/javascript/introduction)
- [Row Level Security Guide](https://supabase.com/docs/guides/auth/row-level-security)

## 🐛 Troubleshooting

### Connection Issues
- Verify `SUPABASE_URL` and `SUPABASE_ANON_KEY` are correct
- Check if your IP is blocked (check Supabase dashboard)
- Verify network connectivity

### Table Not Found Errors
- Ensure migration was run successfully
- Check table names match exactly (case-sensitive)
- Verify RLS policies allow operations

### Performance Issues
- Add indexes for frequently queried columns
- Use connection pooling
- Monitor query performance in Supabase dashboard

