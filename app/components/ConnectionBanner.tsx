'use client';

import { useState, useEffect, useRef } from 'react';
import { useMarketData } from '../hooks/useMarketData';

const DISCONNECTED_DELAY = 2000; // Show banner only if disconnected for 2+ seconds
const CONNECTED_DELAY = 500; // Hide banner quickly when connected (500ms delay for smooth transition)

export default function ConnectionBanner() {
    const { connectionStatus } = useMarketData();
    const [showBanner, setShowBanner] = useState(false);
    const timeoutRef = useRef<NodeJS.Timeout | null>(null);
    const previousStatusRef = useRef(connectionStatus);
    const hasEverConnectedRef = useRef(false); // Track if we've ever been connected

    useEffect(() => {
        // Clear any existing timeout
        if (timeoutRef.current) {
            clearTimeout(timeoutRef.current);
            timeoutRef.current = null;
        }

        // Track if we've ever been connected (to avoid showing banner on initial load)
        if (connectionStatus === 'connected') {
            hasEverConnectedRef.current = true;
        }

        // If status changed from previous
        if (connectionStatus !== previousStatusRef.current) {
            previousStatusRef.current = connectionStatus;

            if (connectionStatus === 'connected') {
                // Hide banner quickly when connected (smooth experience)
                timeoutRef.current = setTimeout(() => {
                    setShowBanner(false);
                }, CONNECTED_DELAY);
            } else if (connectionStatus === 'disconnected') {
                // Only show banner if:
                // 1. We've been connected before (not initial load)
                // 2. Disconnected for a sustained period (prevent flickering)
                if (hasEverConnectedRef.current) {
                    timeoutRef.current = setTimeout(() => {
                        // Double-check status is still disconnected before showing
                        if (previousStatusRef.current === 'disconnected') {
                            setShowBanner(true);
                        }
                    }, DISCONNECTED_DELAY);
                }
                // If we've never been connected, don't show banner (initial load)
            }
            // 'connecting' status - don't show banner (only show when actually disconnected)
        }

        return () => {
            if (timeoutRef.current) {
                clearTimeout(timeoutRef.current);
            }
        };
    }, [connectionStatus]);

    // Don't show banner if not disconnected or never connected before
    if (!showBanner || connectionStatus === 'connected' || connectionStatus === 'connecting') {
        return null;
    }

    return (
        <div className="connection-banner" style={{
            opacity: showBanner ? 1 : 0,
            transition: 'opacity 0.3s ease-in-out',
        }}>
            <div className="connection-banner-content">
                <div className="connection-banner-icon">
                    ⚠️
                </div>
                <div className="connection-banner-text">
                    <strong>Backend API Disconnected</strong>
                    <p>
                        Cannot connect to the backend server. Please ensure the NestJS server is running on http://localhost:3000. Run "npm run dev:backend" or "npm run dev" to start the server.
                    </p>
                </div>
            </div>
        </div>
    );
}


