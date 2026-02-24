# Google Authentication Setup Guide

This guide will help you set up Google OAuth authentication for your Trade Automation application.

## 📋 Prerequisites

1. A Supabase account and project (already set up)
2. A Google Cloud Console account
3. Your Supabase project URL and anon key

## 🚀 Step 1: Configure Google OAuth in Google Cloud Console

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select an existing one
3. Navigate to **APIs & Services** → **Credentials**
4. Click **Create Credentials** → **OAuth client ID**
5. If prompted, configure the OAuth consent screen:
   - Choose **External** (unless you have a Google Workspace)
   - Fill in the required information:
     - App name: "Trade Automation"
     - User support email: Your email
     - Developer contact: Your email
   - Add scopes: `email`, `profile`, `openid`
   - Add test users (if in testing mode)
6. Create OAuth client ID:
   - Application type: **Web application**
   - Name: "Trade Automation Web"
   - Authorized JavaScript origins:
     - `http://localhost:3001` (for development)
     - `http://localhost:3000` (for production build)
     - Your production domain (e.g., `https://yourdomain.com`)
   - Authorized redirect URIs:
     - `https://YOUR_SUPABASE_PROJECT_ID.supabase.co/auth/v1/callback`
     - Replace `YOUR_SUPABASE_PROJECT_ID` with your actual Supabase project ID
7. Copy the **Client ID** and **Client Secret** (you'll need these for Supabase)

## 🔑 Step 2: Configure Google Provider in Supabase

1. Go to your Supabase project dashboard
2. Navigate to **Authentication** → **Providers**
3. Find **Google** in the list and click to configure
4. Enable the Google provider
5. Enter your Google OAuth credentials:
   - **Client ID**: Paste the Client ID from Google Cloud Console
   - **Client Secret**: Paste the Client Secret from Google Cloud Console
6. Click **Save**

## ⚙️ Step 3: Configure Environment Variables

Add these environment variables to your `.env` file in the project root:

```env
# Supabase Configuration (Frontend)
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key_here

# Supabase Configuration (Backend - if not already set)
SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
SUPABASE_ANON_KEY=your_anon_key_here
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key_here
```

**Important Notes:**
- `NEXT_PUBLIC_` prefix is required for Next.js to expose these variables to the browser
- Never commit `.env` file to git
- Get these values from Supabase Dashboard → Settings → API

## ✅ Step 4: Verify Setup

1. Start your development server:
   ```bash
   npm run dev
   ```

2. Navigate to `http://localhost:3001/login`

3. Click **"Continue with Google"**

4. You should be redirected to Google's sign-in page

5. After signing in, you'll be redirected back to your application

6. You should see your user avatar in the header

## 🔒 Step 5: Configure Redirect URLs (Important!)

Make sure your redirect URLs are properly configured:

### In Google Cloud Console:
- Add `https://YOUR_SUPABASE_PROJECT_ID.supabase.co/auth/v1/callback` to Authorized redirect URIs

### In Supabase Dashboard:
- Go to **Authentication** → **URL Configuration**
- Set **Site URL**: `http://localhost:3001` (for development)
- Add **Redirect URLs**:
  - `http://localhost:3001/**`
  - `http://localhost:3000/**` (for production build)
  - Your production domain URLs

## 🐛 Troubleshooting

### Issue: "redirect_uri_mismatch" error
**Solution:** Make sure the redirect URI in Google Cloud Console exactly matches:
`https://YOUR_SUPABASE_PROJECT_ID.supabase.co/auth/v1/callback`

### Issue: "OAuth client not found"
**Solution:** 
- Verify your Client ID and Client Secret are correct in Supabase
- Make sure Google provider is enabled in Supabase

### Issue: User not redirected after login
**Solution:**
- Check Supabase URL Configuration
- Verify redirect URLs are added in Supabase dashboard
- Check browser console for errors

### Issue: Environment variables not working
**Solution:**
- Make sure variables start with `NEXT_PUBLIC_` for frontend
- Restart your development server after adding environment variables
- Check that `.env` file is in the project root

## 📝 Next Steps

After setting up authentication:
1. Users can sign in with Google
2. User data is stored in Supabase `auth.users` table
3. You can now implement user-specific features (like storing DhanHQ tokens per user)

## 🔗 Useful Links

- [Supabase Auth Documentation](https://supabase.com/docs/guides/auth)
- [Google OAuth Setup](https://supabase.com/docs/guides/auth/social-login/auth-google)
- [Next.js Environment Variables](https://nextjs.org/docs/basic-features/environment-variables)






