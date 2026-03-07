'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useKillSwitch } from '../contexts/KillSwitchContext';
import { useAuth } from '../contexts/AuthContext';
import { useWebSocket } from '../contexts/WebSocketContext';
import { extractAndDispatchNotification } from '../lib/api-utils';
import { waitForBackendReady } from '../utils/backendReady';
import { apiFetch } from '../lib/apiClient';


const API_BASE = '/api';
const UPDATE_INTERVAL = 30000; // Update orders every 30 seconds (fallback polling)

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

export function useOrdersDataGlobal() {
    const { isKilled } = useKillSwitch();
    const { user, session } = useAuth();
    const { socket, isConnected: isSocketConnected } = useWebSocket();
    const [ordersData, setOrdersData] = useState<OrdersData | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [isMounted, setIsMounted] = useState(false);
    const listenersSetupRef = useRef(false);

    // Set mounted flag only on client side to avoid hydration issues
    useEffect(() => {
        setIsMounted(true);
    }, []);

    const fetchOrders = useCallback(
        async (showLoading = true) => {
            // Early return if not in browser or not mounted
            if (typeof window === 'undefined' || !isMounted) {
                return null;
            }

            // Don't fetch if killswitch is active
            if (isKilled) {
                return null;
            }

            try {
                if (showLoading) {
                    setIsLoading(true);
                }
                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), 10000); // 10s timeout

                // Use the orders API endpoint
                const url = `${API_BASE}/v1/orders`;

                try {
                    const fetchOptions: RequestInit = {
                        signal: controller.signal,
                        headers: {
                            'Cache-Control': 'no-cache',
                            'Content-Type': 'application/json',
                        },
                        method: 'GET',
                    };

                    const response = await apiFetch(url, fetchOptions);
                    clearTimeout(timeoutId);

                    if (!response.ok) {
                        const errorText = await response.text();
                        let errorMessage = `HTTP ${response.status}`;
                        let errorData: any = null;
                        try {
                            errorData = JSON.parse(errorText);
                            errorMessage =
                                errorData.error?.message ||
                                errorData.message ||
                                errorData.error ||
                                errorMessage;
                            
                            // Check if error response contains a notification
                            extractAndDispatchNotification(errorData, 'orders-api');
                        } catch {
                            errorMessage = errorText || errorMessage;
                        }
                        throw new Error(errorMessage);
                    }

                    // Backend returns: { success: true, data: OrdersData, timestamp: string, notification?: any }
                    const responseData = (await response.json()) as {
                        success: boolean;
                        data: OrdersData;
                        timestamp: string;
                        notification?: any;
                    };

                    // Check for notification in successful response
                    extractAndDispatchNotification(responseData, 'orders-api');

                    if (!responseData.success || !responseData.data) {
                        throw new Error(
                            'Invalid response format: orders data missing',
                        );
                    }

                    // Filter to only BUY orders (backend already filters, but double-check on frontend)
                    const buyOrders = responseData.data.orders.filter(
                        (order) => order.transactionType === 'BUY',
                    );

                    setOrdersData({
                        ...responseData.data,
                        orders: buyOrders,
                        totalOrders: buyOrders.length,
                    });
                    setError(null);
                    setIsLoading(false);
                    return responseData.data;
                } catch (fetchError: any) {
                    clearTimeout(timeoutId);
                    throw fetchError;
                }
            } catch (error: any) {
                if (error.name !== 'AbortError') {
                    let errorMessage = error.message || 'Failed to fetch orders';
                    
                    // Provide more helpful error messages
                    if (error.message?.includes('Failed to fetch') || error.message?.includes('NetworkError')) {
                        errorMessage = 'Cannot connect to backend API. Please ensure the server is running on http://localhost:3000';
                    } else if (error.message?.includes('HTTP 404')) {
                        errorMessage = 'API endpoint not found. Please check if the backend server is running.';
                    } else if (error.message?.includes('HTTP 500')) {
                        errorMessage = 'Server error. Please check the backend logs.';
                    }
                    
                    console.error('[useOrdersDataGlobal] fetchOrders error:', errorMessage, error);
                    setError(errorMessage);
                    setIsLoading(false);
                }
                return null;
            }
        },
        [isMounted, isKilled],
    );

    // Set up WebSocket listeners using global socket
    useEffect(() => {
        if (!socket || !isMounted || isKilled || !user?.id) {
            return;
        }

        // If already connected and listeners are set up, don't reconnect
        if (isSocketConnected && listenersSetupRef.current) {
            // Start order polling if not already started
            socket.emit('start-order-polling', { userId: user.id });
            return;
        }

        // Set up listeners only once
        if (!listenersSetupRef.current) {
            console.log('[useOrdersDataGlobal] Setting up WebSocket listeners');

            // Start order polling when socket connects
            socket.on('connect', () => {
                console.log('[useOrdersDataGlobal] WebSocket connected, starting order polling');
                if (user?.id) {
                    socket.emit('start-order-polling', { userId: user.id });
                }
            });

            // Listen for new order events
            socket.on('new_order', (data: {
                type: string;
                orderId: string;
                order: Order;
                timestamp: string;
            }) => {
                console.log('[useOrdersDataGlobal] New order received:', data);
                
                // Update orders data
                setOrdersData((prev) => {
                    if (!prev) {
                        return {
                            totalOrders: 1,
                            orders: [data.order],
                        };
                    }

                    // Check if order already exists (shouldn't, but just in case)
                    const existingIndex = prev.orders.findIndex(
                        (o) => o.orderId === data.order.orderId,
                    );

                    if (existingIndex >= 0) {
                        // Update existing order
                        const updatedOrders = [...prev.orders];
                        updatedOrders[existingIndex] = data.order;
                        return {
                            ...prev,
                            orders: updatedOrders,
                        };
                    } else {
                        // Add new order at the beginning
                        return {
                            totalOrders: prev.totalOrders + 1,
                            orders: [data.order, ...prev.orders],
                        };
                    }
                });
            });

            // Listen for order update events
            socket.on('order_update', (data: {
                type: string;
                orderId: string;
                order: Order;
                previous?: Order;
                timestamp: string;
            }) => {
                console.log('[useOrdersDataGlobal] Order update received:', data);
                
                // Update orders data
                setOrdersData((prev) => {
                    if (!prev) {
                        return {
                            totalOrders: 1,
                            orders: [data.order],
                        };
                    }

                    const existingIndex = prev.orders.findIndex(
                        (o) => o.orderId === data.order.orderId,
                    );

                    if (existingIndex >= 0) {
                        // Update existing order
                        const updatedOrders = [...prev.orders];
                        updatedOrders[existingIndex] = data.order;
                        return {
                            ...prev,
                            orders: updatedOrders,
                        };
                    } else {
                        // Order not found, add it
                        return {
                            totalOrders: prev.totalOrders + 1,
                            orders: [data.order, ...prev.orders],
                        };
                    }
                });
            });

            listenersSetupRef.current = true;
        }

        // Start order polling if socket is already connected
        if (isSocketConnected && user?.id) {
            socket.emit('start-order-polling', { userId: user.id });
        }

        return () => {
            // Don't remove listeners - they're shared across components
            // Only stop polling for this user if component unmounts
            if (socket && user?.id) {
                socket.emit('stop-order-polling', { userId: user.id });
            }
        };
    }, [socket, isSocketConnected, isMounted, isKilled, user?.id]);

    useEffect(() => {
        // Only run on client side after mount
        if (!isMounted || typeof window === 'undefined') {
            return;
        }

        // If killswitch is active, stop all API calls
        if (isKilled) {
            return;
        }

        let interval: NodeJS.Timeout;
        let isActive = true;

        const startPolling = async () => {
            const isReady = await waitForBackendReady();
            if (!isActive || isKilled) return;

            if (isReady) {
                // Initial load from database
                fetchOrders(true).catch(() => {
                    // Silently handle errors - error state is already set in fetchOrders
                });

                // Set up fallback interval (less frequent since we have WebSocket)
                interval = setInterval(() => {
                    if (!isKilled) {
                        fetchOrders(false).catch(() => {
                            // Silently handle errors
                        });
                    }
                }, UPDATE_INTERVAL);
            }
        };

        startPolling();

        return () => {
            isActive = false;
            if (interval) clearInterval(interval);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isMounted, isKilled]);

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
        error,
        refetch: () => fetchOrders(true),
        formatCurrency,
        formatDate,
    };
}



