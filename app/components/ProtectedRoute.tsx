'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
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
    const [hasCheckedAuth, setHasCheckedAuth] = useState(false);

    useEffect(() => {
        // Only check authentication after loading is complete
        if (!loading) {
            setHasCheckedAuth(true);

            // Use a small delay to ensure state is stable before redirecting
            if (!isAuthenticated) {
                const timer = setTimeout(() => {
                    // Use replace instead of push to avoid adding to history
                    router.replace(redirectTo);
                }, 100);

                return () => clearTimeout(timer);
            }
        }
    }, [isAuthenticated, loading, router, redirectTo]);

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
