'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useWebSocket } from '../contexts/WebSocketContext';

interface TradeToastItem {
    id: string;
    type: string;
    title: string;
    message: string;
    level: string;
    timestamp: number;
    exiting?: boolean;
}

const TOAST_DURATION = 6000;
const MAX_TOASTS = 4;

/** Map notification type → icon + accent color */
function getToastMeta(type: string, level: string) {
    const map: Record<string, { icon: string; accent: string }> = {
        SESSION_STARTED:    { icon: '🚀', accent: '#58a6ff' },
        SESSION_STOPPED:    { icon: '📉', accent: '#8b949e' },
        ZONE_CREATED:       { icon: '📊', accent: '#d2a8ff' },
        ZONE_CONSUMED:      { icon: '👻', accent: '#8b949e' },
        ZONE_READY:         { icon: '📌', accent: '#79c0ff' },
        BREAKOUT_DETECTED:  { icon: '⚡', accent: '#f0883e' },
        TRADE_CREATED:      { icon: '🚀', accent: '#3fb950' },
        TRADE_EXECUTED:     { icon: '⚡', accent: '#3fb950' },
        TRADE_RESULT:       { icon: '📋', accent: '#58a6ff' },
        TARGET_HIT:         { icon: '🎯', accent: '#3fb950' },
        STOP_LOSS_HIT:      { icon: '🛑', accent: '#f85149' },
        TIME_EXIT:          { icon: '⏳', accent: '#f0883e' },
        CRITICAL_ERROR:     { icon: '🚨', accent: '#f85149' },
        ORDER_FILLED:       { icon: '✅', accent: '#3fb950' },
    };

    if (map[type]) return map[type];

    // Fallback by level
    if (level === 'ERROR') return { icon: '❌', accent: '#f85149' };
    if (level === 'WARN')  return { icon: '⚠️', accent: '#f0883e' };
    if (level === 'SUCCESS') return { icon: '✅', accent: '#3fb950' };
    return { icon: '🔔', accent: '#58a6ff' };
}

function getTitle(type: string, data: any): string {
    const titles: Record<string, string> = {
        SESSION_STARTED: 'Session Started',
        SESSION_STOPPED: 'Session Completed',
        ZONE_CREATED: 'New Zone',
        ZONE_CONSUMED: 'Zone Consumed',
        ZONE_READY: 'Zone Ready',
        BREAKOUT_DETECTED: 'Breakout Detected',
        TRADE_CREATED: 'Trade Created',
        TRADE_EXECUTED: 'Trade Executed',
        TRADE_RESULT: data?.reason === 'TARGET_HIT' ? 'Target Hit 🎯' : data?.reason === 'STOP_LOSS' ? 'Stop Loss ❌' : 'Trade Closed',
        TARGET_HIT: 'Target Hit',
        STOP_LOSS_HIT: 'Stop Loss Hit',
        TIME_EXIT: 'Time Based Exit',
        CRITICAL_ERROR: 'Critical Error',
        ORDER_FILLED: 'Order Filled',
    };
    return titles[type] || type.replace(/_/g, ' ');
}

function getMessage(type: string, data: any): string {
    if (data?.symbol) {
        if (type === 'TRADE_RESULT' || type === 'TARGET_HIT' || type === 'STOP_LOSS_HIT') {
            return `${data.symbol} — PnL: ₹${data.pnl ?? 0}`;
        }
        if (type === 'BREAKOUT_DETECTED') {
            return `${data.symbol} (${data.side || ''}) @ ₹${data.spot_price ?? data.price ?? ''}`;
        }
        if (type === 'ZONE_READY') {
            return `${data.symbol} | CE ${data.ce_strike} PE ${data.pe_strike}`;
        }
        return data.symbol;
    }
    return data?.message || '';
}

export default function TradeToastContainer() {
    const { socket } = useWebSocket();
    const [toasts, setToasts] = useState<TradeToastItem[]>([]);

    const removeToast = useCallback((id: string) => {
        setToasts(prev => prev.map(t => t.id === id ? { ...t, exiting: true } : t));
        setTimeout(() => {
            setToasts(prev => prev.filter(t => t.id !== id));
        }, 300);
    }, []);

    useEffect(() => {
        if (!socket) return;

        const handler = (data: any) => {
            const type = data?.type || data?.event_type || 'CUSTOM';
            const level = data?.level || 'INFO';
            const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

            const item: TradeToastItem = {
                id,
                type,
                title: getTitle(type, data),
                message: getMessage(type, data),
                level,
                timestamp: Date.now(),
            };

            setToasts(prev => {
                const next = [item, ...prev];
                return next.slice(0, MAX_TOASTS);
            });

            // Auto-dismiss
            setTimeout(() => removeToast(id), TOAST_DURATION);
        };

        socket.on('sys_notification', handler);
        return () => { socket.off('sys_notification', handler); };
    }, [socket, removeToast]);

    if (toasts.length === 0) return null;

    return (
        <div style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            zIndex: 99999,
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            pointerEvents: 'none',
            maxWidth: '380px',
            width: '100%',
        }}>
            {toasts.map((t) => {
                const meta = getToastMeta(t.type, t.level);
                return (
                    <div
                        key={t.id}
                        style={{
                            pointerEvents: 'auto',
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: '12px',
                            padding: '14px 16px',
                            background: 'rgba(13, 17, 23, 0.95)',
                            backdropFilter: 'blur(16px)',
                            border: `1px solid ${meta.accent}30`,
                            borderLeft: `3px solid ${meta.accent}`,
                            borderRadius: '10px',
                            boxShadow: `0 8px 32px rgba(0,0,0,0.4), 0 0 10px ${meta.accent}15`,
                            fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif',
                            animation: t.exiting
                                ? 'tradeToastOut 0.3s ease-in forwards'
                                : 'tradeToastIn 0.35s ease-out',
                            cursor: 'pointer',
                            transition: 'opacity 0.2s',
                        }}
                        onClick={() => removeToast(t.id)}
                    >
                        <span style={{ fontSize: '18px', lineHeight: '1', flexShrink: 0, marginTop: '1px' }}>{meta.icon}</span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{
                                fontSize: '12px',
                                fontWeight: 700,
                                color: meta.accent,
                                letterSpacing: '0.03em',
                                marginBottom: '3px',
                            }}>
                                {t.title}
                            </div>
                            {t.message && (
                                <div style={{
                                    fontSize: '12px',
                                    color: '#c9d1d9',
                                    fontWeight: 400,
                                    lineHeight: '1.4',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                }}>
                                    {t.message}
                                </div>
                            )}
                        </div>
                        <span style={{
                            fontSize: '10px',
                            color: '#484f58',
                            whiteSpace: 'nowrap',
                            marginTop: '2px',
                        }}>
                            {new Date(t.timestamp).toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </span>
                    </div>
                );
            })}

            <style>{`
                @keyframes tradeToastIn {
                    from {
                        opacity: 0;
                        transform: translateX(60px) scale(0.95);
                    }
                    to {
                        opacity: 1;
                        transform: translateX(0) scale(1);
                    }
                }
                @keyframes tradeToastOut {
                    from {
                        opacity: 1;
                        transform: translateX(0) scale(1);
                    }
                    to {
                        opacity: 0;
                        transform: translateX(60px) scale(0.95);
                    }
                }
            `}</style>
        </div>
    );
}
