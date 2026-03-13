import { useState, useEffect } from 'react';
import { Socket } from 'socket.io-client';

export interface SessionRuntimeState {
    sessionId: string;
    state: string;
    tradingDate: string;
    mode: string;
    tradesTaken: number;
    currentTime: string;
    morningSession: {
        start: string;
        end: string;
        active: boolean;
    };
    afternoonSession: {
        start: string;
        end: string;
        active: boolean;
    };
    sessionClose: string;
    entryAllowed: boolean;
    exitAllowed: boolean;
    ignoreTimeRules?: boolean;
}

export function useSessionRuntime(socket: Socket | null, sessionId?: string) {
    const [runtimeState, setRuntimeState] = useState<SessionRuntimeState | null>(null);

    // If we want to initially fetch the state we could do that via an API call here.
    // However, the websocket will push the exact state on connection or any status change.
    
    useEffect(() => {
        if (!socket || !sessionId) return;

        const handleRuntimeUpdate = (payload: SessionRuntimeState) => {
            if (payload.sessionId === sessionId) {
                setRuntimeState(payload);
            }
        };

        socket.on('SESSION_RUNTIME_UPDATE', handleRuntimeUpdate);

        // Cleanup
        return () => {
            socket.off('SESSION_RUNTIME_UPDATE', handleRuntimeUpdate);
        };
    }, [socket, sessionId]);

    return runtimeState;
}
