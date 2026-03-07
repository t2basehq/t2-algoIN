'use client';

/**
 * Auth Callback Page
 * Handles OAuth redirects from Supabase
 * This page is called by Supabase after successful OAuth authentication
 */

import { useEffect, Suspense, useState, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import CustomLoader from '../../components/CustomLoader';

function AuthCallbackContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { isAuthenticated, loading: authLoading } = useAuth();
    const [isProcessing, setIsProcessing] = useState(true);
    const hasRedirected = useRef(false);
    const maxWaitTime = 10000; // 10 seconds max wait
    const startTime = useRef<number | null>(null);

    useEffect(() => {
        // Extract the code and other parameters from the URL
        const code = searchParams.get('code');
        const error = searchParams.get('error');
        const errorDescription = searchParams.get('error_description');

        // If there's an error, redirect to login with error message
        if (error) {
            const errorMessage = errorDescription || error;
            if (!hasRedirected.current) {
                hasRedirected.current = true;
                setIsProcessing(false);
                router.replace(`/login?error=${encodeURIComponent(errorMessage)}`);
            }
            return;
        }

        // If we have a code, wait for Supabase to exchange it and establish session
        if (code) {
            // Initialize start time when we begin processing
            if (startTime.current === null) {
                startTime.current = Date.now();
            }

            // Supabase client with detectSessionInUrl: true will automatically exchange the code
            // We need to wait for the session to be established before redirecting
            let timeoutId: NodeJS.Timeout | null = null;
            let isCancelled = false;

            const checkSession = async () => {
                if (isCancelled || hasRedirected.current) return;

                try {
                    // Wait for auth to finish loading and session to be established
                    if (!authLoading && isAuthenticated) {
                        // Session is established, redirect to home
                        if (!hasRedirected.current) {
                            hasRedirected.current = true;
                            setIsProcessing(false);
                            // Clean up URL parameters before redirecting
                            router.replace('/');
                        }
                        return;
                    }

                    // If still loading, check again after a short delay
                    if (authLoading) {
                        timeoutId = setTimeout(checkSession, 100);
                        return;
                    }

                    // If we've waited too long, try to get session directly
                    const elapsed = startTime.current ? Date.now() - startTime.current : 0;
                    if (elapsed > maxWaitTime) {
                        console.warn('[Auth Callback] Max wait time reached, checking session directly');
                        const { data: { session } } = await supabase.auth.getSession();
                        if (session && !hasRedirected.current) {
                            hasRedirected.current = true;
                            setIsProcessing(false);
                            router.replace('/');
                        } else if (!hasRedirected.current) {
                            // No session after waiting, redirect to login
                            hasRedirected.current = true;
                            setIsProcessing(false);
                            router.replace('/login?error=Session not established');
                        }
                        return;
                    }

                    // Continue checking
                    timeoutId = setTimeout(checkSession, 100);
                } catch (err) {
                    console.error('[Auth Callback] Error checking session:', err);
                    if (!hasRedirected.current) {
                        hasRedirected.current = true;
                        setIsProcessing(false);
                        router.replace('/login?error=Authentication failed');
                    }
                }
            };

            // Start checking for session
            checkSession();

            // Add a maximum timeout to prevent infinite waiting
            const maxTimeout = setTimeout(() => {
                if (!hasRedirected.current && !isCancelled) {
                    console.warn('[Auth Callback] Max timeout reached, redirecting to login');
                    isCancelled = true;
                    hasRedirected.current = true;
                    setIsProcessing(false);
                    router.replace('/login?error=Authentication timeout');
                }
            }, 30000); // 30 seconds absolute maximum

            return () => {
                isCancelled = true;
                clearTimeout(maxTimeout);
                if (timeoutId) {
                    clearTimeout(timeoutId);
                }
            };
        }

        // No code parameter - might already be processed or invalid
        // Wait a bit to see if auth state updates, then redirect
        const timeout = setTimeout(() => {
            if (!hasRedirected.current) {
                hasRedirected.current = true;
                setIsProcessing(false);
                // If authenticated, go to home, otherwise login
                if (isAuthenticated) {
                    router.replace('/');
                } else {
                    router.replace('/login');
                }
            }
        }, 2000);

        return () => clearTimeout(timeout);
    }, [router, searchParams, isAuthenticated, authLoading]);

    // Show loading state while processing authentication
    if (isProcessing || authLoading) {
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
                        <CustomLoader size="md" color="var(--primary-color)" />
                        <p>Completing sign in...</p>
                    </div>
                </main>
            </div>
        );
    }

    // If processing is done but still here, redirect
    return null;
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
                        <CustomLoader size="md" color="var(--primary-color)" />
                        <p>Loading...</p>
                    </div>
                </main>
            </div>
        }>
            <AuthCallbackContent />
        </Suspense>
    );
}

