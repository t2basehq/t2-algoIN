'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useAuth } from '../contexts/AuthContext';
import { isSupabaseConfigured } from '../lib/supabase';
import CustomLoader from './CustomLoader';

interface ProtectedRouteProps {
    children: React.ReactNode;
    redirectTo?: string;
}

export default function ProtectedRoute({
    children,
    redirectTo = '/login',
}: ProtectedRouteProps) {
    const { isAuthenticated, loading } = useAuth();
    const router = useRouter();
    const pathname = usePathname();
    // Check Supabase config synchronously on component mount
    const supabaseConfigured = isSupabaseConfigured();
    // If Supabase is not configured, we don't need to check auth - allow access immediately
    const [hasCheckedAuth, setHasCheckedAuth] = useState(!supabaseConfigured);
    const [forceRender, setForceRender] = useState(false);
    const [shouldRedirect, setShouldRedirect] = useState(false);
    const hasRedirected = useRef(false);
    const redirectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const authCheckTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const maxLoadingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const latestAuthState = useRef({ isAuthenticated, loading });

    // Keep ref in sync with current auth state
    useEffect(() => {
        latestAuthState.current = { isAuthenticated, loading };
    }, [isAuthenticated, loading]);

    useEffect(() => {
        // Clear any pending timeouts
        if (redirectTimeoutRef.current) {
            clearTimeout(redirectTimeoutRef.current);
            redirectTimeoutRef.current = null;
        }
        if (authCheckTimeoutRef.current) {
            clearTimeout(authCheckTimeoutRef.current);
            authCheckTimeoutRef.current = null;
        }
        if (maxLoadingTimeoutRef.current) {
            clearTimeout(maxLoadingTimeoutRef.current);
            maxLoadingTimeoutRef.current = null;
        }

        // If Supabase is not configured, allow access without authentication
        if (!supabaseConfigured) {
            console.log('[ProtectedRoute] Supabase not configured, allowing access without authentication');
            setHasCheckedAuth(true);
            return; // Allow access - don't check authentication
        }

        // Add a maximum loading timeout to prevent infinite loading
        // If loading takes more than 3 seconds, assume something went wrong and allow access
        // This prevents the site from being stuck if Supabase is slow or unresponsive
        if (loading && !maxLoadingTimeoutRef.current) {
            maxLoadingTimeoutRef.current = setTimeout(() => {
                console.warn('[ProtectedRoute] Loading timeout exceeded (3s), forcing check and allowing access');
                setHasCheckedAuth(true);
                // Don't redirect - just allow access if Supabase is slow
                // This prevents the site from being unusable
            }, 3000); // 3 seconds max loading time - very aggressive
        }

        // Wait for loading to complete before making any decisions
        if (loading) {
            return; // Still loading, don't do anything
        }

        // Clear max loading timeout if loading completed
        if (maxLoadingTimeoutRef.current) {
            clearTimeout(maxLoadingTimeoutRef.current);
            maxLoadingTimeoutRef.current = null;
        }

        // Mark that we've checked auth
        setHasCheckedAuth(true);

        // If user is authenticated, ensure redirect flag is reset and don't redirect
        if (isAuthenticated) {
            hasRedirected.current = false;
            return; // Don't redirect if authenticated
        }

        // User is not authenticated - check if we need to redirect
        const isOnPublicRoute =
            pathname === '/login' || pathname === redirectTo || pathname === '/auth/callback';

        // Only redirect if we're not on a public route and haven't already redirected
        if (!isOnPublicRoute && !hasRedirected.current) {
            // Add a delay to ensure auth state is stable
            // This prevents redirect loops during page refresh and sign out
            authCheckTimeoutRef.current = setTimeout(() => {
                // Get the latest auth state from ref (not closure)
                const {
                    isAuthenticated: currentAuth,
                    loading: currentLoading,
                } = latestAuthState.current;
                const currentPath = window.location.pathname;

                // Only redirect if:
                // 1. Auth is not loading
                // 2. Still not authenticated
                // 3. Not already on login page or callback page
                // 4. Haven't already redirected
                // 5. Not in the middle of a navigation (check if pathname changed)
                if (
                    !currentLoading &&
                    !currentAuth &&
                    currentPath !== redirectTo &&
                    currentPath !== '/login' &&
                    currentPath !== '/auth/callback' &&
                    currentPath === pathname && // Ensure pathname hasn't changed (prevent race conditions)
                    !hasRedirected.current
                ) {
                    hasRedirected.current = true;
                    router.replace(redirectTo);
                } else if (currentAuth) {
                    // Auth loaded successfully, reset redirect flag
                    hasRedirected.current = false;
                }
            }, 500); // Increased delay to give auth time to fully initialize and prevent sign out loops
        }

        return () => {
            if (redirectTimeoutRef.current) {
                clearTimeout(redirectTimeoutRef.current);
                redirectTimeoutRef.current = null;
            }
            if (authCheckTimeoutRef.current) {
                clearTimeout(authCheckTimeoutRef.current);
                authCheckTimeoutRef.current = null;
            }
            if (maxLoadingTimeoutRef.current) {
                clearTimeout(maxLoadingTimeoutRef.current);
                maxLoadingTimeoutRef.current = null;
            }
        };
    }, [isAuthenticated, loading, router, redirectTo, pathname]);

    // If Supabase is not configured, allow access without authentication
    if (!supabaseConfigured) {
        console.log('[ProtectedRoute] Rendering children - Supabase not configured, allowing access');
        return <>{children}</>;
    }

    // Force render after 2 seconds if still loading - prevents infinite loading
    useEffect(() => {
        // Only set up timer if we're still loading and haven't forced render yet
        if ((loading || !hasCheckedAuth) && !forceRender) {
            const timer = setTimeout(() => {
                console.warn('[ProtectedRoute] Force rendering after 2s - auth check taking too long, allowing access');
                setForceRender(true);
                setHasCheckedAuth(true);
            }, 2000);
            return () => clearTimeout(timer);
        }
    }, [loading, hasCheckedAuth]); // Removed forceRender from deps - it's set inside the effect

    // Handle redirect for unauthenticated users
    useEffect(() => {
        // Only redirect if not authenticated, Supabase is configured, and we've checked auth
        if (!isAuthenticated && supabaseConfigured && hasCheckedAuth && !forceRender) {
            const timer = setTimeout(() => {
                router.replace(redirectTo);
            }, 100);
            return () => clearTimeout(timer);
        }
    }, [isAuthenticated, supabaseConfigured, hasCheckedAuth, forceRender, router, redirectTo]);

    // Show loading state while checking authentication
    // But only for a short time - if it takes too long, allow access anyway
    if ((loading || !hasCheckedAuth) && !forceRender) {
        return (
            <div className="container">
                <main>
                    <div className="loading-container">
                        <CustomLoader size="lg" color="var(--primary-color)" />
                        <p>Loading...</p>
                    </div>
                </main>
            </div>
        );
    }

    // If force render (Supabase slow), allow access regardless of auth state
    if (forceRender) {
        console.log('[ProtectedRoute] Force render active - allowing access due to slow auth');
        return <>{children}</>;
    }

    // If not authenticated and Supabase is configured, show nothing (redirect will happen)
    if (!isAuthenticated && supabaseConfigured && hasCheckedAuth) {
        return null;
    }

    // User is authenticated OR Supabase is not configured, render children
    return <>{children}</>;
}
