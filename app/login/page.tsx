'use client';

import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useRouter, usePathname } from 'next/navigation';
import { isSupabaseConfigured } from '../lib/supabase';

export default function LoginPage() {
    const {
        signInWithGoogle,
        isAuthenticated,
        loading: authLoading,
    } = useAuth();
    const router = useRouter();
    const pathname = usePathname();
    const [isSigningIn, setIsSigningIn] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const hasRedirected = useRef(false);

    // Redirect if already authenticated - but only once and if not already on home
    useEffect(() => {
        if (
            !authLoading &&
            isAuthenticated &&
            pathname === '/login' &&
            !hasRedirected.current
        ) {
            hasRedirected.current = true;
            // Use replace to avoid adding to history stack
            router.replace('/');
        } else if (!isAuthenticated) {
            // Reset redirect flag when not authenticated
            hasRedirected.current = false;
        }
    }, [isAuthenticated, authLoading, router, pathname]);

    const handleGoogleSignIn = async () => {
        try {
            setIsSigningIn(true);
            setError(null);
            await signInWithGoogle();
            // The redirect will happen automatically via OAuth flow
        } catch (err: any) {
            console.error('Sign in error:', err);
            setError(
                err.message ||
                    'Failed to sign in with Google. Please try again.',
            );
            setIsSigningIn(false);
        }
    };

    if (authLoading) {
        return (
            <div className="container">
                <main>
                    <div className="login-container">
                        <div className="login-card">
                            <div className="login-loading">
                                <div className="spinner"></div>
                                <p>Loading...</p>
                            </div>
                        </div>
                    </div>
                </main>
            </div>
        );
    }

    if (isAuthenticated) {
        return null; // Will redirect
    }

    // Show configuration error if Supabase is not set up
    if (!isSupabaseConfigured()) {
        return (
            <>
                <Header connectionStatus={connectionStatus} />
                <div className="container">
                    <main>
                        <div className="login-container">
                            <div className="login-card">
                                <div className="login-header">
                                    <div className="logo-circle-large">
                                        <span className="logo-text">T2</span>
                                    </div>
                                    <h1>Configuration Required</h1>
                                    <p className="login-subtitle">
                                        Supabase is not configured
                                    </p>
                                </div>
                                <div className="login-error">
                                    <svg
                                        width="20"
                                        height="20"
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="2"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    >
                                        <circle cx="12" cy="12" r="10"></circle>
                                        <line
                                            x1="12"
                                            y1="8"
                                            x2="12"
                                            y2="12"
                                        ></line>
                                        <line
                                            x1="12"
                                            y1="16"
                                            x2="12.01"
                                            y2="16"
                                        ></line>
                                    </svg>
                                    <div>
                                        <p
                                            style={{
                                                marginBottom: '0.5rem',
                                                fontWeight: '600',
                                            }}
                                        >
                                            Missing environment variables:
                                        </p>
                                        <ul
                                            style={{
                                                marginLeft: '1.5rem',
                                                marginTop: '0.5rem',
                                            }}
                                        >
                                            <li>NEXT_PUBLIC_SUPABASE_URL</li>
                                            <li>
                                                NEXT_PUBLIC_SUPABASE_ANON_KEY
                                            </li>
                                        </ul>
                                        <p
                                            style={{
                                                marginTop: '1rem',
                                                fontSize: '0.9rem',
                                            }}
                                        >
                                            Please add these to your{' '}
                                            <code>.env</code> file and restart
                                            the server. See{' '}
                                            <code>GOOGLE_AUTH_SETUP.md</code>{' '}
                                            for instructions.
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </main>
                </div>
            </>
        );
    }

    return (
        <div className="container">
            <main>
                <div className="login-container">
                    <div className="login-card">
                        <div className="login-header">
                            <div className="logo-circle-large">
                                <span className="logo-text">T2</span>
                            </div>
                            <h1>Welcome to Trade Automation</h1>
                            <p className="login-subtitle">
                                Sign in to access your trading dashboard
                            </p>
                        </div>

                        {error && (
                            <div className="login-error">
                                <svg
                                    width="20"
                                    height="20"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                >
                                    <circle cx="12" cy="12" r="10"></circle>
                                    <line x1="12" y1="8" x2="12" y2="12"></line>
                                    <line
                                        x1="12"
                                        y1="16"
                                        x2="12.01"
                                        y2="16"
                                    ></line>
                                </svg>
                                <span>{error}</span>
                            </div>
                        )}

                        <button
                            className="google-sign-in-button"
                            onClick={handleGoogleSignIn}
                            disabled={isSigningIn}
                        >
                            {isSigningIn ? (
                                <>
                                    <div className="button-spinner"></div>
                                    <span>Signing in...</span>
                                </>
                            ) : (
                                <>
                                    <svg
                                        width="20"
                                        height="20"
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        xmlns="http://www.w3.org/2000/svg"
                                    >
                                        <path
                                            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                                            fill="#4285F4"
                                        />
                                        <path
                                            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                                            fill="#34A853"
                                        />
                                        <path
                                            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                                            fill="#FBBC05"
                                        />
                                        <path
                                            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                                            fill="#EA4335"
                                        />
                                    </svg>
                                    <span>Continue with Google</span>
                                </>
                            )}
                        </button>

                        <div className="login-footer">
                            <p>
                                By signing in, you agree to our Terms of Service
                                and Privacy Policy
                            </p>
                        </div>
                    </div>
                </div>
            </main>
        </div>
    );
}
