'use client';

/**
 * Auth Callback Page
 * Handles OAuth redirects from Supabase
 * This page is called by Supabase after successful OAuth authentication
 */

import { useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function AuthCallbackContent() {
    const router = useRouter();
    const searchParams = useSearchParams();

    useEffect(() => {
        // Extract the code and other parameters from the URL
        const code = searchParams.get('code');
        const error = searchParams.get('error');
        const errorDescription = searchParams.get('error_description');

        // If there's an error, redirect to login with error message
        if (error) {
            const errorMessage = errorDescription || error;
            router.replace(`/login?error=${encodeURIComponent(errorMessage)}`);
            return;
        }

        // If we have a code, redirect to home without the code parameter
        // Supabase client will automatically detect and exchange the code from the session
        // We don't need to pass it in the URL as Supabase handles it internally
        if (code) {
            // Redirect to home without query parameters to prevent refresh loops
            // The AuthContext will handle the session exchange automatically
            router.replace('/');
            return;
        }

        // Default redirect to home
        router.replace('/');
    }, [router, searchParams]);

    // Show loading state while redirecting
    return (
        <div className="container">
            <main>
                <div style={{ 
                    display: 'flex', 
                    justifyContent: 'center', 
                    alignItems: 'center', 
                    minHeight: '100vh',
                    flexDirection: 'column',
                    gap: '1rem'
                }}>
                    <div className="spinner"></div>
                    <p>Completing sign in...</p>
                </div>
            </main>
        </div>
    );
}

export default function AuthCallbackPage() {
    return (
        <Suspense fallback={
            <div className="container">
                <main>
                    <div style={{ 
                        display: 'flex', 
                        justifyContent: 'center', 
                        alignItems: 'center', 
                        minHeight: '100vh',
                        flexDirection: 'column',
                        gap: '1rem'
                    }}>
                        <div className="spinner"></div>
                        <p>Loading...</p>
                    </div>
                </main>
            </div>
        }>
            <AuthCallbackContent />
        </Suspense>
    );
}

