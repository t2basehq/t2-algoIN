'use client';

import React, {
    createContext,
    useContext,
    useEffect,
    useRef,
    useState,
    useCallback,
    ReactNode,
} from 'react';
import { io, Socket } from 'socket.io-client';
import toast from 'react-hot-toast';
import { useKillSwitch } from './KillSwitchContext';
import { useAuth } from './AuthContext';

interface WebSocketContextType {
    socket: Socket | null;
    isConnected: boolean;
    connectionStatus: {
        connected: boolean;
        error?: string;
    };
    connect: () => void;
    disconnect: () => void;
    reconnect: () => void;
}

const WebSocketContext = createContext<WebSocketContextType | undefined>(
    undefined,
);

/**
 * Get WebSocket URL helper
 */
const getSocketUrl = (): string => {
    if (typeof window !== 'undefined') {
        const protocol =
            window.location.protocol === 'https:' ? 'https:' : 'http:';
        const host = window.location.hostname;
        const port = process.env.NODE_ENV === 'production' ? '' : ':3000';
        return `${protocol}//${host}${port}`;
    }
    return 'http://localhost:3000';
};

export function WebSocketProvider({ children }: { children: ReactNode }) {
    const { isKilled } = useKillSwitch();
    const { user } = useAuth();
    const socketRef = useRef<Socket | null>(null);
    const [isConnected, setIsConnected] = useState(false);
    const [connectionStatus, setConnectionStatus] = useState<{
        connected: boolean;
        error?: string;
    }>({
        connected: false,
    });
    const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);

    /**
     * Connect to WebSocket server
     */
    const connect = useCallback(() => {
        // Don't connect if killswitch is active
        if (isKilled) {
            return;
        }

        // If already connected, don't reconnect
        if (socketRef.current?.connected) {
            return;
        }

        // If socket exists but not connected, clean it up first
        if (socketRef.current && !socketRef.current.connected) {
            socketRef.current.removeAllListeners();
            socketRef.current.disconnect();
            socketRef.current = null;
        }

        const url = getSocketUrl();
        const socketUrl = url.includes('3001')
            ? url.replace(':3001', ':3000')
            : url;
        const namespace = '/market';

        console.log('[WebSocketContext] Connecting to:', `${socketUrl}${namespace}`);

        const socket = io(`${socketUrl}${namespace}`, {
            transports: ['websocket', 'polling'],
            reconnection: true,
            reconnectionDelay: 1000,
            reconnectionDelayMax: 5000,
            reconnectionAttempts: 5,
        });

        socket.on('connect', () => {
            console.log('[WebSocketContext] ✅ Connected');
            setIsConnected(true);
            setConnectionStatus({ connected: true });

            // Start order polling if user is available
            if (user?.id) {
                socket.emit('start-order-polling', { userId: user.id });
            }
        });

        socket.on('disconnect', (reason) => {
            console.log('[WebSocketContext] ❌ Disconnected:', reason);
            setIsConnected(false);
            setConnectionStatus({ connected: false });
        });

        socket.on('connect_error', (error: any) => {
            console.warn('[WebSocketContext] Connection error:', error);
            const errorMessage =
                error?.message ||
                (typeof error === 'string' ? error : String(error)) ||
                'Connection error occurred';
            setIsConnected(false);
            setConnectionStatus({
                connected: false,
                error: errorMessage,
            });
        });

        socket.on('error', (error: any) => {
            console.warn('[WebSocketContext] Socket error:', error);
            let errorMessage = 'Connection error occurred';
            if (error) {
                if (typeof error === 'string') {
                    errorMessage = error;
                } else if (error?.message) {
                    errorMessage = error.message;
                }
            }
            setConnectionStatus({
                connected: socket.connected,
                error: errorMessage,
            });
        });

        socket.on('connection-status', (status: any) => {
            setConnectionStatus(status);
            setIsConnected(status.connected || false);
        });

        socket.on('tp1-hit', (data: any) => {
            toast.success(data.message, {
                duration: 15000,
                id: `tp1-${data.orderId}`,
            });
        });

        socket.on('tp2-hit', (data: any) => {
            toast.success(data.message, {
                duration: 15000,
                id: `tp2-${data.orderId}`,
            });
        });

        socketRef.current = socket;
    }, [isKilled, user?.id]);

    /**
     * Disconnect from WebSocket server
     */
    const disconnect = useCallback(() => {
        if (socketRef.current) {
            console.log('[WebSocketContext] Disconnecting...');
            
            // Stop order polling if user is available
            if (user?.id) {
                socketRef.current.emit('stop-order-polling', { userId: user.id });
            }

            socketRef.current.removeAllListeners();
            socketRef.current.disconnect();
            socketRef.current = null;
            setIsConnected(false);
            setConnectionStatus({ connected: false });

            // Clear any pending reconnect timeout
            if (reconnectTimeoutRef.current) {
                clearTimeout(reconnectTimeoutRef.current);
                reconnectTimeoutRef.current = null;
            }
        }
    }, [user?.id]);

    /**
     * Reconnect to WebSocket server
     */
    const reconnect = useCallback(() => {
        disconnect();
        reconnectTimeoutRef.current = setTimeout(() => {
            connect();
        }, 1000);
    }, [connect, disconnect]);

    // Auto-connect on mount and when user becomes available
    useEffect(() => {
        if (typeof window === 'undefined') {
            return;
        }

        if (isKilled) {
            disconnect();
            return;
        }

        // Connect when user is available
        if (user?.id) {
            connect();
        }

        return () => {
            // Don't disconnect on unmount - keep connection alive across page navigations
            // Only disconnect if killswitch is active
            if (isKilled) {
                disconnect();
            }
        };
    }, [isKilled, user?.id, connect, disconnect]);

    // Handle killswitch changes
    useEffect(() => {
        if (isKilled) {
            disconnect();
        } else if (user?.id) {
            connect();
        }
    }, [isKilled, user?.id, connect, disconnect]);

    const value: WebSocketContextType = {
        socket: socketRef.current,
        isConnected,
        connectionStatus,
        connect,
        disconnect,
        reconnect,
    };

    return (
        <WebSocketContext.Provider value={value}>
            {children}
        </WebSocketContext.Provider>
    );
}

/**
 * Hook to use WebSocket context
 */
export function useWebSocket() {
    const context = useContext(WebSocketContext);
    if (context === undefined) {
        throw new Error('useWebSocket must be used within a WebSocketProvider');
    }
    return context;
}



