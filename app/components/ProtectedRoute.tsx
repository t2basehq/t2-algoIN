'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useAuth } from '../contexts/AuthContext';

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
    const [hasCheckedAuth, setHasCheckedAuth] = useState(false);
    const hasRedirected = useRef(false);
    const redirectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const authCheckTimeoutRef = useRef<NodeJS.Timeout | null>(null);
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

        // Wait for loading to complete before making any decisions
        if (loading) {
            return; // Still loading, don't do anything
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
            pathname === '/login' || pathname === redirectTo;

        // Only redirect if we're not on a public route and haven't already redirected
        if (!isOnPublicRoute && !hasRedirected.current) {
            // Add a delay to ensure auth state is stable
            // This prevents redirect loops during page refresh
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
                // 3. Not already on login page
                // 4. Haven't already redirected
                if (
                    !currentLoading &&
                    !currentAuth &&
                    currentPath !== redirectTo &&
                    currentPath !== '/login' &&
                    !hasRedirected.current
                ) {
                    hasRedirected.current = true;
                    router.replace(redirectTo);
                } else if (currentAuth) {
                    // Auth loaded successfully, reset redirect flag
                    hasRedirected.current = false;
                }
            }, 300); // Delay to give auth time to fully initialize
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
        };
    }, [isAuthenticated, loading, router, redirectTo, pathname]);

    // Show loading state while checking authentication
    if (loading || !hasCheckedAuth) {
        return (
            <div className="container">
                <main>
                    <div className="loading-container">
                        <div className="spinner"></div>
                        <p>Loading...</p>
                    </div>
                </main>
            </div>
        );
    }

    // If not authenticated and we've checked, return null (redirect will happen)
    if (!isAuthenticated) {
        return null;
    }

    // User is authenticated, render children
    return <>{children}</>;
}
