'use client';

import { useEffect, useState, Suspense } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import CustomLoader from './CustomLoader';

function PageLoaderInner() {
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const [isLoading, setIsLoading] = useState(false);

    useEffect(() => {
        // Trigger a fake loader on route change immediately
        setIsLoading(true);

        const timer = setTimeout(() => {
            setIsLoading(false);
        }, 500); // 500ms delay for visual feedback

        return () => clearTimeout(timer);
    }, [pathname, searchParams]); // Re-run effect when pathname or searchParams change

    if (!isLoading) return null;

    return (
        <div style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(10, 14, 39, 0.7)', // Match the app's dark theme backdrop
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999, // Ensure it's on top of everything
            transition: 'opacity 0.3s ease-in-out',
        }}>
            <CustomLoader size="lg" text="Loading..." color="var(--primary-color)" />
        </div>
    );
}

export default function PageLoader() {
    return (
        <Suspense fallback={null}>
            <PageLoaderInner />
        </Suspense>
    );
}
