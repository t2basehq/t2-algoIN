'use client';

import { useMarketData } from '../hooks/useMarketData';

export default function ConnectionBanner() {
    const { connectionStatus } = useMarketData();

    if (connectionStatus === 'connected') {
        return null;
    }

    return (
        <div className="connection-banner">
            <div className="connection-banner-content">
                <div className="connection-banner-icon">
                    {connectionStatus === 'disconnected' ? '⚠️' : '⏳'}
                </div>
                <div className="connection-banner-text">
                    <strong>
                        {connectionStatus === 'disconnected'
                            ? 'Backend API Disconnected'
                            : 'Connecting to Backend API...'}
                    </strong>
                    <p>
                        {connectionStatus === 'disconnected'
                            ? 'Cannot connect to the backend server. Please ensure the NestJS server is running on http://localhost:3000. Run "npm run dev:backend" or "npm run dev" to start the server.'
                            : 'Attempting to connect to the backend API server...'}
                    </p>
                </div>
            </div>
        </div>
    );
}


