# How to Get Supabase API Keys

## Step-by-Step Guide

### Step 1: Log in to Supabase
1. Go to [https://supabase.com](https://supabase.com)
2. Sign in or create an account

### Step 2: Create or Select a Project
1. If you don't have a project yet:
   - Click **"New Project"**
   - Fill in:
     - **Name**: e.g., "trade-automation"
     - **Database Password**: Choose a strong password (save it!)
     - **Region**: Choose closest to you
     - **Pricing Plan**: Free tier is fine for development
   - Click **"Create new project"**
   - Wait 2-3 minutes for setup

2. If you already have a project:
   - Click on your project from the dashboard

### Step 3: Navigate to API Settings
1. In your project dashboard, look at the left sidebar
2. Click on **"Settings"** (gear icon at the bottom)
3. Click on **"API"** in the settings menu

### Step 4: Find Your Keys

You'll see a section called **"Project API keys"** with several keys:

#### 🔑 **SUPABASE_ANON_KEY** (Line 16)
- Look for the key labeled **"anon"** or **"public"**
- It's the one that starts with `eyJ...`
- This is safe to use in client-side code
- **Copy this entire key** (it's long, make sure you get it all)

#### 🔐 **SUPABASE_SERVICE_ROLE_KEY** (Line 17)
- Look for the key labeled **"service_role"**
- It also starts with `eyJ...` but is different from the anon key
- ⚠️ **IMPORTANT**: This key has admin access - **NEVER expose it to the client**
- Only use it server-side (which is what we're doing)
- **Copy this entire key**

### Step 5: Also Get Your Project URL

While you're on the API settings page:
- Look for **"Project URL"** at the top
- It looks like: `https://xxxxxxxxxxxxx.supabase.co`
- Copy this for `SUPABASE_URL` in your `.env` file

## Visual Guide

```
Supabase Dashboard
├── Your Project
│   ├── Settings (gear icon) ← Click here
│   │   ├── API ← Click here
│   │   │   ├── Project URL ← Copy this
│   │   │   └── Project API keys
│   │   │       ├── anon / public ← SUPABASE_ANON_KEY
│   │   │       └── service_role ← SUPABASE_SERVICE_ROLE_KEY
```

## Example .env File

After getting your keys, your `.env` file should look like:

```env
# Server Configuration
PORT=3000
NODE_ENV=development
FRONTEND_URL=http://localhost:3000

# Logging
LOG_LEVEL=info

# Supabase Configuration
SUPABASE_URL=https://abcdefghijklmnop.supabase.co
SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFiY2RlZmdoaWprbG1ub3AiLCJyb2xlIjoiYW5vbiIsImlhdCI6MTYzODk2NzI5MCwiZXhwIjoxOTU0NTQzMjkwfQ.example
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFiY2RlZmdoaWprbG1ub3AiLCJyb2xlIjoic2VydmljZV9yb2xlIiwiaWF0IjoxNjM4OTY3MjkwLCJleHAiOjE5NTQ1NDMyOTB9.example
```

## ⚠️ Security Notes

1. **Never commit `.env` to git** - It's already in `.gitignore`
2. **Never share your service_role key** - It has full database access
3. **The anon key is safe** - It respects Row Level Security (RLS) policies
4. **For production**, use environment variables in your hosting platform

## 🔍 Can't Find the Keys?

If you don't see the API keys:
1. Make sure you're in the correct project
2. Check that you're in **Settings → API** (not General or other sections)
3. If you just created the project, wait a minute for it to fully initialize
4. Try refreshing the page

## 📸 Quick Reference

The keys section looks like this in Supabase:

```
Project API keys
┌─────────────────────────────────────────────────────────┐
│ anon / public                                           │
│ eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...                │
│ [Copy]                                                  │
├─────────────────────────────────────────────────────────┤
│ service_role                                            │
│ eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...                │
│ [Copy]                                                  │
└─────────────────────────────────────────────────────────┘
```

Click the **"Copy"** button next to each key to copy it to your clipboard.

