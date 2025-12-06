import type { Metadata, Viewport } from 'next';
import './globals.css';
import { KillSwitchProvider } from './contexts/KillSwitchContext';
import { AuthProvider } from './contexts/AuthContext';
import NotificationBar from './components/NotificationBar';
import ConsoleErrorHandler from './components/ConsoleErrorHandler';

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
                        <ConsoleErrorHandler />
                        <NotificationBar />
                        {children}
                    </KillSwitchProvider>
                </AuthProvider>
            </body>
        </html>
    );
}
