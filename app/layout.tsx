import type { Metadata, Viewport } from 'next';
import './globals.css';
import { KillSwitchProvider } from './contexts/KillSwitchContext';
import { AuthProvider } from './contexts/AuthContext';
import { WebSocketProvider } from './contexts/WebSocketContext';
import { Toaster } from 'react-hot-toast';
import PageLoader from './components/PageLoader';
import TradeToastContainer from './components/TradeToast';

export const metadata: Metadata = {
    title: 'Trade Automation - Indian Stock Market',
    description: 'Indian Stock Market Automation Dashboard',
};

export const viewport: Viewport = {
    themeColor: '#2563eb',
};

export default function RootLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <html lang="en">
            <body suppressHydrationWarning>
                <AuthProvider>
                    <KillSwitchProvider>
                        <WebSocketProvider>
                            <Toaster
                                position="top-center"
                                toastOptions={{
                                    duration: 4000,
                                    style: {
                                        background: '#333',
                                        color: '#fff',
                                    },
                                    success: {
                                        duration: 3000,
                                        iconTheme: {
                                            primary: '#4ade80',
                                            secondary: '#fff',
                                        },
                                    },
                                    error: {
                                        duration: 5000,
                                        iconTheme: {
                                            primary: '#ef4444',
                                            secondary: '#fff',
                                        },
                                    },
                                }}
                            />
                            <TradeToastContainer />
                            <PageLoader />
                            {children}
                        </WebSocketProvider>
                    </KillSwitchProvider>
                </AuthProvider>
            </body>
        </html>
    );
}
