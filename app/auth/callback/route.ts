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
      new URL(`/login?error=${encodeURIComponent(errorMessage)}`, origin)
    );
  }

  // If we have a code, redirect to home (the client-side AuthContext will handle the session)
  // The code will be in the URL and Supabase client will automatically exchange it
  if (code) {
    // Redirect to home with the code in the URL
    // The AuthContext will detect the code and exchange it for a session
    return NextResponse.redirect(new URL(`/?code=${code}`, origin));
  }

  // Default redirect to home
  return NextResponse.redirect(new URL('/', origin));
}

