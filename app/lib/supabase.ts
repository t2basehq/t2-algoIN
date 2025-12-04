/**
 * Supabase Client for Frontend
 * Creates a browser client for Supabase authentication and database operations
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Get Supabase credentials from environment variables
// Next.js requires NEXT_PUBLIC_ prefix for client-side environment variables
// These are embedded at build time, so they must be available when starting the dev server
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

// Debug logging (only in development)
if (process.env.NODE_ENV === 'development') {
    console.log('[Supabase Config]', {
        hasUrl: !!supabaseUrl,
        hasKey: !!supabaseAnonKey,
        urlLength: supabaseUrl.length,
        keyLength: supabaseAnonKey.length,
        urlPreview: supabaseUrl
            ? `${supabaseUrl.substring(0, 30)}...`
            : 'missing',
    });
}

// Validate environment variables
if (!supabaseUrl || !supabaseAnonKey) {
    const missingVars = [];
    if (!supabaseUrl) missingVars.push('NEXT_PUBLIC_SUPABASE_URL');
    if (!supabaseAnonKey) missingVars.push('NEXT_PUBLIC_SUPABASE_ANON_KEY');

    console.error(
        `❌ Supabase credentials not configured!\n` +
            `Missing environment variables: ${missingVars.join(', ')}\n` +
            `\n📝 To fix this:\n` +
            `1. Create a .env.local file in the project root (or add to existing .env)\n` +
            `2. Add these lines:\n` +
            `   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co\n` +
            `   NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key_here\n` +
            `3. Restart your development server (npm run dev)\n` +
            `\n⚠️  Note: Next.js embeds NEXT_PUBLIC_* variables at build/start time.\n` +
            `   You MUST restart the server after adding environment variables.\n` +
            `\nSee GOOGLE_AUTH_SETUP.md for setup instructions.`,
    );
}

// Create a single supabase client for interacting with your database
// Use placeholder values if env vars are missing to prevent runtime errors
// The app will show appropriate errors when trying to use auth features
export const supabase: SupabaseClient = createClient(
    supabaseUrl || 'https://placeholder.supabase.co',
    supabaseAnonKey || 'placeholder-key',
    {
        auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
        },
    },
);

// Export a helper to check if Supabase is properly configured
export const isSupabaseConfigured = (): boolean => {
    return !!(
        supabaseUrl &&
        supabaseAnonKey &&
        supabaseUrl !== 'https://placeholder.supabase.co' &&
        supabaseAnonKey !== 'placeholder-key'
    );
};
