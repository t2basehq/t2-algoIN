'use client';

import { useEffect, useCallback, useRef } from 'react';
import useSWR from 'swr';
import { useKillSwitch } from '../contexts/KillSwitchContext';
import { useAuth } from '../contexts/AuthContext';
import { extractAndDispatchNotification } from '../lib/api-utils';
import { Socket, io } from 'socket.io-client';
import { apiFetch } from '../lib/apiClient';


const API_BASE = '/api';

interface Order {
    orderId: string;
    orderStatus: string;
    orderType?: string;
    exchangeOrderId?: string;
    exchangeSegment?: string;
    productType?: string;
    securityId?: string;
    symbol: string;
    tradingsymbol?: string;
    tradingSymbol?: string;
    transactionType?: string;
    quantity: number;
    disclosedQuantity?: number;
    price?: number;
    triggerPrice?: number;
    validity?: string;
    variety?: string;
    exchange?: string;
    orderDateTime?: string;
    orderEntryTime?: string;
    orderModifyTime?: string;
    orderCancelTime?: string;
    filledQuantity?: number;
    pendingQuantity?: number;
    cancelledQuantity?: number;
    averagePrice?: number;
    message?: string;
    [key: string]: any;
}

interface OrdersData {
    totalOrders: number;
    orders: Order[];
}

export function useOrdersData() {
    const { isKilled } = useKillSwitch();
    const { user, session } = useAuth();
    const socketRef = useRef<Socket | null>(null);

    // SWR native fetcher function
    const fetcher = async (url: string) => {
        const response = await apiFetch(url, {
            headers: {
                'Authorization': `Bearer ${session?.access_token}`,
                'Content-Type': 'application/json',
            },
        });

        if (!response.ok) {
            const errorText = await response.text();
            let errorMessage = `HTTP ${response.status}`;
            
            try {
                const errorData = JSON.parse(errorText);
                errorMessage = errorData.error?.message || errorData.message || errorData.error || errorMessage;
                extractAndDispatchNotification(errorData, 'orders-api');
            } catch {
                errorMessage = errorText || errorMessage;
            }
            throw new Error(errorMessage);
        }

        const responseData = await response.json();
        extractAndDispatchNotification(responseData, 'orders-api');

        if (!responseData.success || !responseData.data) {
            throw new Error('Invalid response format: orders data missing');
        }

        // Filter to only BUY orders (backend already filters, but double-check on frontend)
        const buyOrders = responseData.data.orders.filter(
            (order: Order) => order.transactionType === 'BUY'
        );

        return {
            ...responseData.data,
            orders: buyOrders,
            totalOrders: buyOrders.length,
        } as OrdersData;
    };

    // The SWR hook manages all the polling, deduplication, and initial mount fetching
    const { data: ordersData, error, isLoading, mutate } = useSWR<OrdersData>(
        session?.access_token && !isKilled ? `${API_BASE}/v1/orders` : null,
        fetcher,
        {
            refreshInterval: 30000,          // Poll every 30 seconds as fallback
            revalidateOnFocus: true,         // Revalidate when user tabs back
            dedupingInterval: 5000,          // Dedupe duplicate hits within 5 seconds
            errorRetryCount: 3,              // Retry 3 times dynamically
        }
    );

    // Get WebSocket URL
    const getSocketUrl = useCallback(() => {
        if (typeof window !== 'undefined') {
            const protocol = window.location.protocol === 'https:' ? 'https:' : 'http:';
            const host = window.location.hostname;
            const port = process.env.NODE_ENV === 'production' ? '' : ':3000';
            return `${protocol}//${host}${port}`;
        }
        return 'http://localhost:3000';
    }, []);

    // Setup the Realtime WebSocket injection overriding the SWR cache dynamically
    useEffect(() => {
        if (typeof window === 'undefined' || isKilled || !user?.id) {
            if (socketRef.current) {
                socketRef.current.disconnect();
                socketRef.current = null;
            }
            return;
        }

        // Only establish a connection if one heavily doesn't exist
        if (socketRef.current?.connected) {
            return;
        }

        if (socketRef.current && !socketRef.current.connected) {
            socketRef.current.removeAllListeners();
            socketRef.current = null;
        }

        const url = getSocketUrl();
        const socketUrl = url.includes('3001') ? url.replace(':3001', ':3000') : url;

        const socket = io(`${socketUrl}/market`, {
            transports: ['websocket', 'polling'],
            reconnection: true,
            reconnectionDelay: 1000,
            reconnectionDelayMax: 5000,
        });

        socket.on('connect', () => {
            console.log('[useOrdersData] WebSocket connected');
            socket.emit('start-order-polling', { userId: user.id });
        });

        // Inject New Orders into SWR cache
        socket.on('new_order', (data: { type: string; orderId: string; order: Order; timestamp: string }) => {
            if (data.order.transactionType !== 'BUY') return; // ONLY SHOW BUYS!

            mutate((prev) => {
                if (!prev) return { totalOrders: 1, orders: [data.order] };
                
                const existingIndex = prev.orders.findIndex((o) => o.orderId === data.order.orderId);
                if (existingIndex >= 0) {
                    const updatedOrders = [...prev.orders];
                    updatedOrders[existingIndex] = data.order;
                    return { ...prev, orders: updatedOrders };
                } else {
                    return { totalOrders: prev.totalOrders + 1, orders: [data.order, ...prev.orders] };
                }
            }, false); // Pass `false` so it doesn't trigger a background API fetch revalidation immediately
        });

        // Inject Order Updates into SWR cache
        socket.on('order_update', (data: { type: string; orderId: string; order: Order; previous?: Order; timestamp: string }) => {
            if (data.order.transactionType !== 'BUY') return;

            mutate((prev) => {
                if (!prev) return { totalOrders: 1, orders: [data.order] };

                const existingIndex = prev.orders.findIndex((o) => o.orderId === data.order.orderId);
                if (existingIndex >= 0) {
                    const updatedOrders = [...prev.orders];
                    updatedOrders[existingIndex] = data.order;
                    return { ...prev, orders: updatedOrders };
                } else {
                    return { totalOrders: prev.totalOrders + 1, orders: [data.order, ...prev.orders] };
                }
            }, false);
        });

        socketRef.current = socket;

        return () => {
            if (socketRef.current) {
                if (user?.id) {
                    socketRef.current.emit('stop-order-polling', { userId: user.id });
                }
                socketRef.current.removeAllListeners();
                socketRef.current.disconnect();
                socketRef.current = null;
            }
        };
    }, [isKilled, user?.id, mutate, getSocketUrl]);

    const formatCurrency = (value: number): string => {
        return new Intl.NumberFormat('en-IN', {
            style: 'currency',
            currency: 'INR',
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        }).format(value);
    };

    const formatDate = (dateString?: string): string => {
        if (!dateString) return 'N/A';
        try {
            const date = new Date(dateString);
            return date.toLocaleDateString('en-IN', {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
            });
        } catch {
            return dateString;
        }
    };

    return {
        ordersData,
        isLoading,
        error: error ? error.message : null,
        refetch: () => mutate(),    // Force Revalidate
        formatCurrency,
        formatDate,
    };
}
