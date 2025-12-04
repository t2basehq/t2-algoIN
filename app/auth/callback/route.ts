/**
 * Auth Callback Route
 * Handles OAuth redirects from Supabase
 * This route is called by Supabase after successful OAuth authentication
 */

import { NextRequest, NextResponse } from 'next/server';

export async function GET(request: NextRequest) {
    const requestUrl = new URL(request.url);
    const origin = requestUrl.origin;

    // Extract the code and other parameters from the URL
    const code = requestUrl.searchParams.get('code');
    const error = requestUrl.searchParams.get('error');
    const errorDescription = requestUrl.searchParams.get('error_description');

    // If there's an error, redirect to login with error message
    if (error) {
        const errorMessage = errorDescription || error;
        return NextResponse.redirect(
            new URL(`/login?error=${encodeURIComponent(errorMessage)}`, origin),
        );
    }

    // If we have a code, redirect to home without the code parameter
    // Supabase client will automatically detect and exchange the code from the session
    // We don't need to pass it in the URL as Supabase handles it internally
    if (code) {
        // Redirect to home without query parameters to prevent refresh loops
        // The AuthContext will handle the session exchange automatically
        return NextResponse.redirect(new URL('/', origin));
    }

    // Default redirect to home
    return NextResponse.redirect(new URL('/', origin));
}
