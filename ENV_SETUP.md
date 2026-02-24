# Environment Variables Setup Guide

## ⚠️ Important for Next.js

Next.js requires `NEXT_PUBLIC_*` environment variables to be available when the development server starts. These variables are embedded at build/start time.

## 📝 Setup Steps

### Step 1: Create `.env.local` file

Create a file named `.env.local` in the **project root** (same directory as `package.json`):

```bash
# In the project root directory
touch .env.local
```

### Step 2: Add Environment Variables

Open `.env.local` and add these variables:

```env
# Supabase Configuration (Frontend - Required for Google Auth)
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key_here

# Supabase Configuration (Backend)
SUPABASE_URL=https://your-project-id.supabase.co
SUPABASE_ANON_KEY=your_anon_key_here
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key_here

# DhanHQ API Configuration
DHANHQ_API_BASE_URL=https://api.dhan.co
DHANHQ_ACCESS_TOKEN=your_dhan_access_token_here
DHANHQ_CLIENT_ID=your_dhan_client_id_here

# Server Configuration
PORT=3000
NODE_ENV=development
FRONTEND_URL=http://localhost:3001

# Logging
LOG_LEVEL=info
```

### Step 3: Get Your Supabase Credentials

1. Go to your [Supabase Dashboard](https://app.supabase.com)
2. Select your project
3. Go to **Settings** → **API**
4. Copy:
   - **Project URL** → `NEXT_PUBLIC_SUPABASE_URL`
   - **anon/public key** → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - **service_role key** → `SUPABASE_SERVICE_ROLE_KEY` (backend only)

### Step 4: Restart Development Server

**CRITICAL:** You MUST restart your development server after adding environment variables:

```bash
# Stop the current server (Ctrl+C)
# Then restart:
npm run dev
```

Or if running separately:

```bash
# Stop both servers
# Then restart:
npm run dev:frontend  # For frontend only
npm run dev:backend   # For backend only
```

## 🔍 Troubleshooting

### Issue: Still seeing "supabaseUrl is required" error

**Solutions:**

1. **Check file location**: Make sure `.env.local` is in the project root (same folder as `package.json`)

2. **Check variable names**: They must start with `NEXT_PUBLIC_` for frontend:
   ```
   ✅ NEXT_PUBLIC_SUPABASE_URL
   ❌ SUPABASE_URL (won't work in frontend)
   ```

3. **Restart the server**: Next.js only reads env vars when the server starts:
   ```bash
   # Stop the server completely (Ctrl+C)
   # Wait a few seconds
   # Start again
   npm run dev
   ```

4. **Check for typos**: Make sure there are no spaces around the `=` sign:
   ```
   ✅ NEXT_PUBLIC_SUPABASE_URL=https://...
   ❌ NEXT_PUBLIC_SUPABASE_URL = https://... (spaces will break it)
   ```

5. **Check file format**: No quotes needed:
   ```
   ✅ NEXT_PUBLIC_SUPABASE_URL=https://project.supabase.co
   ❌ NEXT_PUBLIC_SUPABASE_URL="https://project.supabase.co"
   ```

6. **Verify values are loaded**: Check the browser console for debug logs:
   ```
   [Supabase Config] { hasUrl: true, hasKey: true, ... }
   ```

### Issue: Variables work in backend but not frontend

**Solution:** Frontend variables MUST have `NEXT_PUBLIC_` prefix:
- Backend: `SUPABASE_URL` ✅
- Frontend: `NEXT_PUBLIC_SUPABASE_URL` ✅

### Issue: Variables work in development but not production

**Solution:** For production builds, environment variables must be set in your hosting platform (Vercel, Netlify, etc.) or in your build environment.

## 📁 File Priority

Next.js loads environment variables in this order (first found wins):

1. `.env.local` (highest priority, should be used for local development)
2. `.env.development` (for development)
3. `.env.production` (for production)
4. `.env` (lowest priority)

**Recommendation:** Use `.env.local` for local development (it's gitignored by default).

## 🔒 Security Notes

- ✅ `.env.local` is already in `.gitignore` (safe to commit)
- ❌ Never commit actual credentials to git
- ✅ Use `.env.local.example` as a template (safe to commit)

## ✅ Verification

After setting up, you should see in the browser console (development mode):

```
[Supabase Config] {
  hasUrl: true,
  hasKey: true,
  urlLength: 45,
  keyLength: 200,
  urlPreview: "https://xxxxx.supabase.co..."
}
```

If you see `hasUrl: false` or `hasKey: false`, the environment variables are not being loaded correctly.

## 🆘 Still Having Issues?

1. Check the browser console for the debug logs
2. Verify the `.env.local` file is in the correct location
3. Make sure you restarted the server after adding variables
4. Check that variable names match exactly (case-sensitive)
5. Try using `.env` instead of `.env.local` as a test






