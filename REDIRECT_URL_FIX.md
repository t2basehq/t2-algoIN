# Fix Redirect URL Issue - Redirecting to Wrong Project

## 🔍 Problem

After successful Google login, you're being redirected to `https://chart-backtest-hub.vercel.app` instead of `http://localhost:3001`.

## 🎯 Root Cause

Both projects are using the **same Supabase database**, and Supabase is using the **Site URL** configured in the dashboard as the default redirect destination.

## ✅ Solution: Update Supabase Configuration

### Step 1: Go to Supabase Dashboard

1. Open [Supabase Dashboard](https://app.supabase.com)
2. Select your project (the one shared by both applications)
3. Navigate to **Authentication** → **URL Configuration**

### Step 2: Update Site URL (For Development)

**Option A: Set to Localhost (Recommended for Development)**

1. Set **Site URL** to: `http://localhost:3001`
2. This will be the default redirect for OAuth

**Option B: Keep Production URL, Use Redirect URLs**

1. Keep **Site URL** as your production URL (e.g., `https://chart-backtest-hub.vercel.app`)
2. Add multiple redirect URLs (see Step 3)

### Step 3: Add Redirect URLs

In the **Redirect URLs** section, add ALL the URLs where you want to allow redirects:

```
http://localhost:3001
http://localhost:3001/**
http://localhost:3000
http://localhost:3000/**
https://chart-backtest-hub.vercel.app
https://chart-backtest-hub.vercel.app/**
https://your-other-production-domain.com
https://your-other-production-domain.com/**
```

**Important Notes:**
- Add `/**` versions to allow redirects to any path on that domain
- Each URL should be on a separate line
- Click **Save** after adding all URLs

### Step 4: Verify Configuration

Your Supabase URL Configuration should look like this:

```
Site URL: http://localhost:3001

Redirect URLs:
http://localhost:3001
http://localhost:3001/**
http://localhost:3000
http://localhost:3000/**
https://chart-backtest-hub.vercel.app
https://chart-backtest-hub.vercel.app/**
```

## 🔄 Alternative: Use Environment-Based Configuration

If you want different redirects for development vs production, you can:

1. **Development**: Set Site URL to `http://localhost:3001`
2. **Production**: Use environment variables or update Site URL before deploying

## 📝 How It Works

### OAuth Flow:

1. User clicks "Sign in with Google" on `localhost:3001`
2. App calls `supabase.auth.signInWithOAuth()` with `redirectTo: http://localhost:3001`
3. User is redirected to Google for authentication
4. Google redirects to Supabase: `https://YOUR_PROJECT.supabase.co/auth/v1/callback`
5. Supabase processes the OAuth callback
6. **Supabase checks Redirect URLs** - if `http://localhost:3001` is in the list, it redirects there
7. If not in Redirect URLs, Supabase uses the **Site URL** as fallback
8. User lands on the configured redirect URL

### Why You're Seeing the Other Project:

- The **Site URL** is set to `https://chart-backtest-hub.vercel.app`
- `http://localhost:3001` is **not** in the Redirect URLs list
- Supabase falls back to Site URL → redirects to the other project

## 🎯 Quick Fix (Immediate)

**For immediate testing, set Site URL to localhost:**

1. Supabase Dashboard → Authentication → URL Configuration
2. Change **Site URL** to: `http://localhost:3001`
3. Click **Save**
4. Try logging in again

**Note:** This will affect your other project too. For a permanent solution, use Redirect URLs (Step 3 above).

## 🏗️ Best Practice Setup

### For Multiple Projects Using Same Database:

1. **Site URL**: Set to your primary production URL
   ```
   https://chart-backtest-hub.vercel.app
   ```

2. **Redirect URLs**: Add ALL project URLs
   ```
   http://localhost:3001
   http://localhost:3001/**
   http://localhost:3000
   http://localhost:3000/**
   https://chart-backtest-hub.vercel.app
   https://chart-backtest-hub.vercel.app/**
   https://your-trade-automation-domain.com
   https://your-trade-automation-domain.com/**
   ```

3. **In Code**: Always specify `redirectTo` explicitly
   ```typescript
   redirectTo: `${window.location.origin}`
   ```

This way:
- Each project can redirect to its own domain
- Development works on localhost
- Production works on each project's domain
- Supabase validates against the Redirect URLs list

## 🐛 Troubleshooting

### Still redirecting to wrong URL?

1. **Clear browser cache** - OAuth redirects might be cached
2. **Check Supabase logs** - Go to Authentication → Logs to see redirect attempts
3. **Verify Redirect URLs** - Make sure `http://localhost:3001` is EXACTLY in the list (no trailing slash unless you added `/**`)
4. **Check code** - Ensure `redirectTo` in code matches your localhost URL

### Testing Redirect URLs

After adding URLs, test by:
1. Opening `http://localhost:3001/login`
2. Clicking "Sign in with Google"
3. Completing Google authentication
4. You should be redirected back to `http://localhost:3001` (not the other project)

## 📚 Related Documentation

- [Supabase Auth Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)
- [Supabase URL Configuration](https://supabase.com/docs/guides/auth/url-configuration)






