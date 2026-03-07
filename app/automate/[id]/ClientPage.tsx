'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { io } from 'socket.io-client';
import { useMarketData } from '../../hooks/useMarketData';
import { useKillSwitch } from '../../contexts/KillSwitchContext';
import Header from '../../components/Header';
import ConnectionBanner from '../../components/ConnectionBanner';
import StrategyLifecycle from '../../components/StrategyLifecycle';
import '../detail.css';
import { INSTRUMENTS } from './data';
import AddZoneModal from './AddZoneModal';
import ViewZonesModal from './ViewZonesModal';
import { apiFetch } from '../../lib/apiClient';


export interface ZoneData {
    id: string;
    symbol_id: string;
    zone_timeframe: string;
    status: string;
    v_zone_price: number;
    is_v_high: boolean;
    is_v_low: boolean;
    touch_count: number;
    created_at: string;
}

const STAGES = [
    { key: 'zone', label: 'Zone Formed', sub: '10:15 AM', icon: '⬛', num: 1 },
    { key: 'approach', label: 'Price Approach', sub: 'Vol > 120% Avg', icon: '📈', num: 2 },
    { key: 'breakout', label: 'Breakout', sub: 'Confirmed', icon: '⚡', num: 3 },
    { key: 'signal', label: 'Signal Generated', sub: '', icon: '📡', num: 4 },
    { key: 'order', label: 'Order Placed', sub: 'Waiting...', icon: '🛒', num: 5 },
    { key: 'exit', label: 'Exit', sub: 'Pending', icon: '🏁', num: 6 },
];

function getActiveStage(lifecycle: string) {
    if (lifecycle === 'watching') return 2;
    if (lifecycle === 'signal') return 3;
    if (lifecycle === 'order') return 4;
    if (lifecycle === 'exit') return 5;
    return 2;
}

function StatusBadge({ type, label }: { type: string; label: string }) {
    return <span className={`det-status-badge det-status-${type}`}>{label}</span>;
}

export default function ClientPage({
    params,
}: {
    params: { id: string };
}) {
    const { id } = params;
    const searchParams = useSearchParams();
    const { connectionStatus } = useMarketData();
    const { isKilled } = useKillSwitch();
    const [isAddZoneOpen, setIsAddZoneOpen] = useState(false);
    const [toastMsg, setToastMsg] = useState<string | null>(null);
    const [zones, setZones] = useState<ZoneData[]>([]);
    const [isLoadingZones, setIsLoadingZones] = useState(true);
    const [isViewZonesOpen, setIsViewZonesOpen] = useState(false);
    const [viewZonesType, setViewZonesType] = useState<'V-HIGH' | 'V-LOW' | null>(null);
    const [isMocking, setIsMocking] = useState(false);
    const [liveMockPrice, setLiveMockPrice] = useState<number | null>(null);
    const [liveLifecycle, setLiveLifecycle] = useState<{
        stage: string;
        timestamp: string;
        direction?: string;
        price?: number;
    } | null>(null);

    // Strategy Logs State
    const [activeLogTab, setActiveLogTab] = useState<'TRADE_LOG' | 'LIFECYCLE'>('TRADE_LOG');
    const [strategyLogs, setStrategyLogs] = useState<any[]>([]);
    const [isLoadingLogs, setIsLoadingLogs] = useState(false);

    // Try to get from static list first, otherwise construct from search params
    let inst = INSTRUMENTS[id];

    if (!inst && searchParams.get('name')) {
        inst = {
            id: id,
            abbr: searchParams.get('name')?.substring(0, 3).toUpperCase() || '...',
            name: searchParams.get('name') || '',
            exchange: searchParams.get('exchange') || 'NSE • EQ',
            price: searchParams.get('price') || '...',
            change: searchParams.get('change') || '-',
            changeType: (searchParams.get('changeType') as 'up' | 'down' | 'neutral') || 'neutral',
            status: searchParams.get('status') || 'Active',
            statusType: searchParams.get('statusType') || 'active',
            vhZone: searchParams.get('vhZone') || '+1.0%',
            vlZone: searchParams.get('vlZone') || '-1.0%',
            vhPrice: searchParams.get('vhPrice') || '...',
            vlPrice: searchParams.get('vlPrice') || '...',
            position: 50,
            currentPrice: parseFloat(searchParams.get('price')?.replace(/,/g, '') || '0'),
            distVH: '...',
            distVL: '...',
            clearedAt: '--',
            entryPrice: 0,
            slPrice: 0,
            tgtPrice: 0,
            lifecycle: 'watching',
            trades: [],
            realizedPnl: 0,
            pnlPct: '0.00%',
            tradeCount: 0,
            winRate: 0,
            strategyParams: { qty: 100, riskPerTrade: 1000, maxLossDay: -5000, trailingSL: '0.5%' },
        };
    }

    const trueSymbolId = inst?.id || id;
    const instrumentDisplayName = inst?.name || id.toUpperCase();

    const fetchZones = async () => {
        try {
            setIsLoadingZones(true);
            const res = await apiFetch(`/api/v1/zones/${encodeURIComponent(trueSymbolId)}`, {
                cache: 'no-store', // Bypass Next.js cache
                headers: {
                    'Cache-Control': 'no-cache, no-store, must-revalidate',
                    'Pragma': 'no-cache',
                    'Expires': '0'
                }
            });
            if (res.ok) {
                const data = await res.json();
                setZones(data.data || []);
            }
        } catch (error) {
            console.error('Failed to fetch zones:', error);
        } finally {
            setIsLoadingZones(false);
        }
    };

    const fetchStrategyLogs = async () => {
        try {
            setIsLoadingLogs(true);
            const res = await apiFetch(`/api/v1/zones/${encodeURIComponent(trueSymbolId)}/strategies`, {
                cache: 'no-store',
                headers: {
                    'Cache-Control': 'no-cache, no-store, must-revalidate'
                }
            });
            if (res.ok) {
                const data = await res.json();
                setStrategyLogs(data.data || []);
            }
        } catch (error) {
            console.error('Failed to fetch strategy logs:', error);
        } finally {
            setIsLoadingLogs(false);
        }
    };

    useEffect(() => {
        if (trueSymbolId) {
            fetchZones();
            fetchStrategyLogs(); // Load historical events
        }
    }, [trueSymbolId]);

    // Setup SSE listener for live mock prices
    useEffect(() => {
        if (!trueSymbolId) return;
        const backendUrl = process.env.NODE_ENV === 'production' ? 'https://api.yourdomain.com' : 'http://localhost:3000';
        const eventSource = new EventSource(`${backendUrl}/api/v1/mock-price/stream/${encodeURIComponent(trueSymbolId)}`);
        
        eventSource.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                
                if (data.type === 'price.tick' && data.price) {
                    setLiveMockPrice(data.price);
                    setIsMocking(true);
                } else if (data.type === 'breakout.detected') {
                    // Instructed format: [BREAKOUT DETECTED] e8c6e7ff... | 25000
                    setToastMsg(`[BREAKOUT DETECTED] ${trueSymbolId} | ${data.price}`);
                    setTimeout(() => setToastMsg(null), 8000); // Give user enough time to read it
                    
                    setIsMocking(false);
                    setLiveMockPrice(null);
                }
            } catch (err) {
                console.error('Error parsing SSE data:', err);
            }
        };

        eventSource.onerror = (error) => {
            // Close connection on error to avoid infinite connection attempts if server is down
            console.error('SSE Error:', error);
            eventSource.close();
            setIsMocking(false);
        };

        return () => {
            eventSource.close();
        };
    }, [trueSymbolId]);

    // Setup Automation Lifecycle WebSocket
    useEffect(() => {
        if (!trueSymbolId) return;

        // Connect to Automation Lifecycle Websocket (Port 3000 for backend)
        const backendUrl = process.env.NODE_ENV === 'development' ? 'http://localhost:3000' : window.location.origin;
        const socket = io(backendUrl + '/automation', {
            path: '/socket.io',
            transports: ['websocket', 'polling']
        });

        socket.on('connect', () => {
            console.log(`[Lifecycle WS] Connected to automation namespace. ID: ${socket.id}`);
            socket.emit('subscribe_symbol', { symbol_id: trueSymbolId }, (res: any) => {
                console.log(`[Lifecycle WS] Subscribe response for ${trueSymbolId}:`, res);
            });
        });

        socket.on('lifecycle_update', (payload) => {
            console.log(`[Lifecycle WS] Received real-time update 🔥:`, payload);
            setToastMsg(`[LIFECYCLE] ${payload.stage} updated on ${payload.symbol_id}`);
            setTimeout(() => setToastMsg(null), 5000);
            setLiveLifecycle(prev => ({
                stage: payload.stage,
                timestamp: payload.timestamp,
                direction: payload.direction || prev?.direction,
                price: payload.price || payload.zone || prev?.price
            }));
            // Auto-refresh timeline table on new event
            fetchStrategyLogs();

            // Re-fetch zones to organically refresh the UI
            fetchZones();
        });

        socket.on('disconnect', () => {
            console.log(`[Lifecycle WS] Disconnected.`);
        });

        return () => {
            socket.disconnect();
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [trueSymbolId]);

    // Calculate single nearest V-HIGH and V-LOW zones, and check for BOF
    const { nearestVHigh, nearestVLow, bofZone } = React.useMemo(() => {
        if (!zones.length || !inst?.currentPrice) return { nearestVHigh: null, nearestVLow: null, bofZone: null };
        
        let vHigh: ZoneData | null = null;
        let vLow: ZoneData | null = null;
        let bof: ZoneData | null = null;
        let minVHighDist = Infinity;
        let minVLowDist = Infinity;

        zones.forEach(zone => {
            if (zone.status === 'BOF_TRIGGERED' || zone.status === 'BOF_SIGNAL') {
                if (!bof) bof = zone; // Just grab the first active BOF zone
            }

            if (zone.status === 'BROKEN') return;

            const dist = Math.abs(zone.v_zone_price - inst.currentPrice!);
            if (zone.is_v_high && dist < minVHighDist) {
                minVHighDist = dist;
                vHigh = zone;
            } else if (zone.is_v_low && dist < minVLowDist) {
                minVLowDist = dist;
                vLow = zone;
            }
        });

        return { nearestVHigh: vHigh, nearestVLow: vLow, bofZone: bof };
    }, [zones, inst]);

    const startMockScenario = async (targetType: 'V-HIGH' | 'V-LOW') => {
        const targetZone = targetType === 'V-HIGH' ? nearestVHigh : nearestVLow;
        if (!targetZone) {
            setToastMsg(`No ${targetType} zone configured to mock against.`);
            setTimeout(() => setToastMsg(null), 3500);
            return;
        }

        try {
            const backendUrl = process.env.NODE_ENV === 'production' ? 'https://api.yourdomain.com' : 'http://localhost:3000';
            
            // 1. Reset the DB Strategy Tracking States so the Mock starts completely fresh
            setToastMsg(`Resetting mock strategy trackers for ${targetType}...`);
            await apiFetch(`${backendUrl}/api/v1/mock-price/reset-test`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ symbol_id: trueSymbolId })
            });

            setIsMocking(true);
            setLiveMockPrice(null);
            
            const targetP = targetZone.v_zone_price;
            const scenario: number[] = [];
            
            if (targetType === 'V-HIGH') {
                // Moving UP into V-HIGH Resistance
                scenario.push(targetP - 29);
                scenario.push(targetP - 20);
                scenario.push(targetP - 10);
                scenario.push(targetP - 10);
                // 10 minor ticks to approach zone securely
                for(let i=1; i<=10; i++) {
                    scenario.push(targetP - 10 + i);
                }
                // Add post breakout ticks to confirm it is processed
                scenario.push(targetP + 1);
                scenario.push(targetP + 2);
                scenario.push(targetP + 3);
                scenario.push(targetP + 4);
            } else {
                // Moving DOWN into V-LOW Support
                scenario.push(targetP + 29);
                scenario.push(targetP + 20);
                scenario.push(targetP + 10);
                scenario.push(targetP + 10);
                // 10 minor ticks to approach zone securely
                for(let i=1; i<=10; i++) {
                    scenario.push(targetP + 10 - i);
                }
                // Add post breakdown ticks to confirm it is processed
                scenario.push(targetP - 1);
                scenario.push(targetP - 2);
                scenario.push(targetP - 3);
                scenario.push(targetP - 4);
            }

            const res = await apiFetch(`${backendUrl}/api/v1/mock-price/start-test`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    symbol_id: trueSymbolId,
                    scenario: scenario,
                    intervalMs: 1000
                })
            });

            if (res.ok) {
                setToastMsg('Mock scenario started!');
                // Auto reset isMocking after scenario length exactly
                setTimeout(() => {
                    setIsMocking(false);
                    setLiveMockPrice(null);
                }, scenario.length * 1000 + 1000); // intervalMs is 1000 + 1s buffer
            } else {
                setToastMsg('Failed to start mock scenario');
                setIsMocking(false);
            }
            setTimeout(() => setToastMsg(null), 3500);
        } catch (error) {
            console.error('Error starting mock:', error);
            setIsMocking(false);
        }
    };

    const renderTargetZoneCard = (zone: ZoneData | null, type: 'V-HIGH' | 'V-LOW') => {
        if (!zone) {
            return (
                <div className="det-az-card az-card-grey" style={{ opacity: 0.6, borderStyle: 'dashed', cursor: 'pointer' }} onClick={() => { setViewZonesType(type); setIsViewZonesOpen(true); }}>
                    <div className="det-az-card-header">
                        <span className="det-az-card-title">{type} ZONE</span>
                        <span className="det-az-badge badge-grey">UNCONFIGURED</span>
                    </div>
                    <div className="det-az-card-body">
                        <div className="det-az-val" style={{ color: '#8b949e' }}>--</div>
                        <div className="det-az-card-footer">
                            <div className="det-az-dist">No Active Zone</div>
                        </div>
                    </div>
                </div>
            );
        }

        const dist = inst?.currentPrice ? Math.abs(inst.currentPrice - zone.v_zone_price).toFixed(1) : '...';
        const cardClass = type === 'V-HIGH' ? 'az-card-red' : 'az-card-green';
        const strokeColor = type === 'V-HIGH' ? '#f85149' : '#3fb950';
        const limitText = type === 'V-HIGH' ? 'VH Limit' : 'VL Limit';
        const badgeClass = type === 'V-HIGH' ? 'badge-red' : 'badge-green';

        return (
            <div key={zone.id} className={`det-az-card ${cardClass}`} style={{ cursor: 'pointer' }} onClick={() => { setViewZonesType(type); setIsViewZonesOpen(true); }}>
                <div className="det-az-card-header">
                    <span className="det-az-card-title">{type === 'V-HIGH' ? 'V - HIGH' : 'V - LOW'} ({zone.zone_timeframe})</span>
                    <span className={`det-az-badge ${badgeClass}`}>PROXIMITY</span>
                </div>
                <div className="det-az-card-body">
                    <div className="det-az-val">
                        {zone.v_zone_price.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </div>
                    <div className="det-az-card-footer">
                        <div className="det-az-dist">Dist: {dist} pts</div>
                        <div className="det-az-limit-wrap">
                            <div className="det-az-limit-art">
                                {type === 'V-HIGH' ? (
                                    <div style={{ width: 2, height: 12, borderRadius: 1, background: `linear-gradient(to bottom, ${strokeColor}, transparent)` }}></div>
                                ) : (
                                    <svg width="18" height="12" viewBox="0 0 18 12" fill="none">
                                        <path d="M9 1L9 8M9 8L6 5M9 8L12 5" stroke={strokeColor} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                                        <line x1="2" y1="11" x2="16" y2="11" stroke={strokeColor} strokeOpacity="0.3" strokeWidth="1.5" strokeLinecap="round" />
                                    </svg>
                                )}
                            </div>
                            <span className="det-az-limit-text">{limitText}</span>
                        </div>
                    </div>
                </div>
            </div>
        );
    };

    const renderBofZoneCard = (zone: ZoneData | null) => {
        if (!zone) {
            return (
                <div className="det-az-card az-card-grey" style={{ opacity: 0.6, borderStyle: 'dashed', cursor: 'default' }}>
                    <div className="det-az-card-header">
                        <span className="det-az-card-title">BOF STATUS</span>
                        <span className="det-az-badge badge-grey">IDLE</span>
                    </div>
                    <div className="det-az-card-body">
                        <div className="det-az-val" style={{ color: '#8b949e', fontSize: 16, marginTop: '5px' }}>No Active BOF</div>
                        <div className="det-az-card-footer">
                            <div className="det-az-dist">Market is stable</div>
                        </div>
                    </div>
                </div>
            );
        }

        const isTriggered = zone.status === 'BOF_TRIGGERED';
        const badgeClass = isTriggered ? (zone.is_v_high ? 'badge-red' : 'badge-green') : 'badge-grey';
        const cardClass = isTriggered ? (zone.is_v_high ? 'az-card-red' : 'az-card-green') : 'az-card-grey';
        const dist = inst?.currentPrice ? Math.abs(inst.currentPrice - zone.v_zone_price).toFixed(1) : '...';
        const strokeColor = zone.is_v_high ? '#f85149' : '#3fb950';

        return (
            <div key={zone.id} className={`det-az-card ${cardClass}`} style={{ cursor: 'pointer' }} onClick={() => { setViewZonesType(zone.is_v_high ? 'V-HIGH' : 'V-LOW'); setIsViewZonesOpen(true); }}>
                <div className="det-az-card-header">
                    <span className="det-az-card-title">BOF TRIGGERED ZONE</span>
                    <span className={`det-az-badge ${badgeClass}`}>{isTriggered ? 'PROXIMITY' : 'BROKEN'}</span>
                </div>
                <div className="det-az-card-body">
                    <div className={`det-az-val ${!isTriggered ? 'text-strike' : ''}`}>
                        {zone.v_zone_price.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </div>
                    <div className="det-az-card-footer">
                        <div className="det-az-dist">{isTriggered ? `Dist: ${dist} pts` : `Cleared Zone`}</div>
                        {isTriggered && (
                            <div className="det-az-limit-wrap">
                                <div className="det-az-limit-art">
                                    {zone.is_v_high ? (
                                        <div style={{ width: 2, height: 12, borderRadius: 1, background: `linear-gradient(to bottom, ${strokeColor}, transparent)` }}></div>
                                    ) : (
                                        <svg width="18" height="12" viewBox="0 0 18 12" fill="none">
                                            <path d="M9 1L9 8M9 8L6 5M9 8L12 5" stroke={strokeColor} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                                            <line x1="2" y1="11" x2="16" y2="11" stroke={strokeColor} strokeOpacity="0.3" strokeWidth="1.5" strokeLinecap="round" />
                                        </svg>
                                    )}
                                </div>
                                <span className="det-az-limit-text">{zone.is_v_high ? 'VH Limit' : 'VL Limit'}</span>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        );
    };

    return (
        <>
            <ConnectionBanner />
            <Header connectionStatus={connectionStatus} />
            <div className="det-wrapper">
                {/* ── Back nav ── */}
                <div className="det-back-bar">
                    <Link href="/automate" className="det-back-btn">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="15 18 9 12 15 6" />
                        </svg>
                        Back to Automate
                    </Link>
                    <div className="det-back-crumb">
                        <span>Automate</span>
                        <span className="det-crumb-sep">/</span>
                        <span className="det-crumb-active">{inst?.name ?? id.toUpperCase()}</span>
                    </div>
                </div>

                {!inst ? (
                    <div className="det-not-found">
                        <p>Instrument <strong>{id}</strong> not found.</p>
                        <Link href="/automate" className="det-back-btn" style={{ marginTop: 12 }}>← Go back</Link>
                    </div>
                ) : (
                    <div className={`det-root ${isKilled ? 'killswitch-active' : ''}`}>

                        {/* ── Left Sidebar (mini) ── */}
                        <aside className="det-sidebar">
                            <div className="det-inst-header">
                                <div className="det-abbr" style={{ background: ['NIF', 'BNF'].includes(inst.abbr) ? '#D4A017' : '#4F46E5' }}>
                                    {inst.abbr}
                                </div>
                                <div>
                                    <div className="det-inst-name">{inst.name}</div>
                                    <div className="det-inst-exchange">{inst.exchange}</div>
                                </div>
                                <StatusBadge type={inst.statusType} label={inst.status} />
                            </div>

                            {/* Zone boxes */}
                            <div className="det-zone-boxes">
                                <div className="det-zone-box zone-box-vh">
                                    <div className="det-zone-box-label">VH ZONE</div>
                                    <div className="det-zone-box-price">{inst.vhPrice}</div>
                                    <div className="det-zone-box-dist">Dist: {inst.distVH} <span className="det-zone-box-pct">{inst.vhZone}</span></div>
                                    <div className="det-zone-box-sub">VH Limit</div>
                                </div>
                                <div className="det-zone-box zone-box-vl">
                                    <div className="det-zone-box-label">VL ZONE</div>
                                    <div className="det-zone-box-price">{inst.vlPrice}</div>
                                    <div className="det-zone-box-dist">Dist: {inst.distVL} <span className="det-zone-box-pct">{inst.vlZone}</span></div>
                                    <div className="det-zone-box-sub">VL Limit</div>
                                </div>
                                <div className="det-zone-box zone-box-cleared">
                                    <div className="det-zone-box-label">CLEARED</div>
                                    <div className="det-zone-box-price" style={{ fontSize: 15 }}>{inst.clearedAt}</div>
                                    <div className="det-zone-box-sub">Cleared at {inst.clearedAt}</div>
                                </div>
                                <div className="det-zone-box zone-box-range">
                                    <div className="det-zone-box-label">RANGE</div>
                                    <div className="det-zone-box-price" style={{ fontSize: 13 }}>L: {inst.vlPrice}</div>
                                    <div className="det-zone-box-dist">H: {inst.vhPrice}</div>
                                </div>
                            </div>

                            {/* Current price */}
                            <div className="det-current-price-card">
                                <div className="det-current-label">Live Price</div>
                                <div className={`det-current-price det-price-${inst.changeType}`}>{inst.price}</div>
                                <div className={`det-current-change det-change-${inst.changeType}`}>
                                    {inst.changeType === 'up' ? '↑' : inst.changeType === 'down' ? '↓' : '–'} {inst.change}
                                </div>
                            </div>

                            {/* Zone bar */}
                            <div className="det-zone-bar-wrap">
                                <div className="det-zb-labels">
                                    <span className="det-zb-vh">VH <span>{inst.vhZone}</span></span>
                                    <span className="det-zb-vl">VL <span>{inst.vlZone}</span></span>
                                </div>
                                <div className="det-zb-track">
                                    <div className="det-zb-fill" style={{ width: `${inst.position}%` }} />
                                    <div className="det-zb-dot" style={{ left: `${inst.position}%` }} />
                                </div>
                                <div className="det-zb-prices">
                                    <span className="det-vhp">{inst.vhPrice}</span>
                                    <span className="det-vlp">{inst.vlPrice}</span>
                                </div>
                            </div>
                        </aside>

                        {/* ── Main Content ── */}
                        <main className="det-main">

                            {/* Active Zones */}
                            <section className="det-active-zones-section">
                                <div className="det-az-header">
                                    <div className="det-az-title-wrap">
                                        <div className="det-az-icon">
                                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#2dd4bf" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>
                                        </div>
                                        <h2 className="det-az-title">Active Zones</h2>
                                        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                                            {liveMockPrice && (
                                                <div style={{ padding: '6px 12px', background: 'rgba(248,81,73,0.15)', color: '#f85149', borderRadius: '6px', fontSize: '13px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                    <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#f85149', boxShadow: '0 0 6px #f85149', animation: 'pulse 2s infinite' }}></div>
                                                    LIVE MOCK: ₹{liveMockPrice.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                                </div>
                                            )}
                                            <button 
                                                className="det-az-add-btn" 
                                                style={{ background: isMocking ? '#58a6ff' : '#f85149', opacity: !nearestVHigh ? 0.5 : 1 }}
                                                onClick={() => startMockScenario('V-HIGH')}
                                                disabled={isMocking || !nearestVHigh}
                                                title={!nearestVHigh ? "Requires V-HIGH Zone to Mock" : ""}
                                            >
                                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg> 
                                                {isMocking ? 'Mock Volatility...' : 'Mock Breakout (VH)'}
                                            </button>
                                            <button 
                                                className="det-az-add-btn" 
                                                style={{ background: isMocking ? '#58a6ff' : '#3fb950', opacity: !nearestVLow ? 0.5 : 1 }}
                                                onClick={() => startMockScenario('V-LOW')}
                                                disabled={isMocking || !nearestVLow}
                                                title={!nearestVLow ? "Requires V-LOW Zone to Mock" : ""}
                                            >
                                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg> 
                                                {isMocking ? 'Mock Volatility...' : 'Mock Breakdown (VL)'}
                                            </button>
                                            <button className="det-az-add-btn" onClick={() => setIsAddZoneOpen(true)}>
                                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg> 
                                                Add Zone
                                            </button>
                                        </div>
                                    </div>
                                    <div className="det-az-updated">
                                        Updated: 10:42:15 AM
                                    </div>
                                </div>
                                
                                <div className="det-az-cards">
                                    {isLoadingZones ? (
                                        <div style={{ padding: '20px', color: '#6e7681' }}>Loading active zones for {instrumentDisplayName}...</div>
                                    ) : (
                                        <>
                                            {renderTargetZoneCard(nearestVHigh, 'V-HIGH')}
                                            {renderTargetZoneCard(nearestVLow, 'V-LOW')}
                                            {renderBofZoneCard(bofZone)}
                                        </>
                                    )}
                                    <div className="det-az-card az-card-purple">
                                        <div className="det-az-card-header" style={{ justifyContent: 'center', marginBottom: '8px' }}>
                                            <span className="det-az-card-title">TODAY&apos;S RANGE</span>
                                        </div>
                                        <div className="det-az-card-body" style={{ display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'center' }}>
                                            <div className="det-az-range-track">
                                                <div className="det-az-range-fill" style={{ width: '40%', left: '25%' }}></div>
                                                <div className="det-az-range-thumb" style={{ left: '65%' }}></div>
                                            </div>
                                            <div className="det-az-range-labels">
                                                <span>L: 1130.2</span>
                                                <span>H: 1162.8</span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </section>

                            {/* Animated Framer-Motion Strategy Lifecycle */}
                            <StrategyLifecycle 
                                activeStep={
                                    (() => {
                                        let activeIdx = -1;
                                        if (liveLifecycle) {
                                            switch (liveLifecycle.stage) {
                                                case 'ZONE_FORMED': activeIdx = 0; break;
                                                case 'PRICE_APPROACHING': activeIdx = 1; break;
                                                case 'BREAKOUT_DETECTED': activeIdx = 2; break;
                                                case 'BOF_CONFIRMED': activeIdx = 3; break;
                                                case 'ORDER_PLACED': activeIdx = 4; break;
                                                case 'TP_HIT':
                                                case 'SL_HIT':
                                                case 'TRADE_CLOSED': activeIdx = 5; break;
                                                default: activeIdx = -1;
                                            }
                                        } else {
                                            if (bofZone?.status === 'BOF_TRIGGERED' || bofZone?.status === 'BOF_SIGNAL') activeIdx = 2;
                                            else if (nearestVHigh || nearestVLow) activeIdx = 0;
                                        }
                                        return activeIdx;
                                    })()
                                }
                                direction={liveLifecycle?.direction || (nearestVHigh && !nearestVLow ? 'SHORT' : (nearestVLow && !nearestVHigh ? 'LONG' : (bofZone?.is_v_high ? 'SHORT' : (nearestVHigh ? 'SHORT' : 'LONG'))))}
                                zonePrice={liveLifecycle?.price || (bofZone ? bofZone.v_zone_price : (nearestVHigh || nearestVLow)?.v_zone_price)}
                                watchedZone={
                                    bofZone ? (bofZone.is_v_high ? 'V-HIGH BOF' : 'V-LOW BOF') : 
                                    (nearestVHigh && nearestVLow ? 'V-HIGH / V-LOW' : 
                                    (nearestVHigh ? 'V-HIGH' : 
                                    (nearestVLow ? 'V-LOW' : undefined)))
                                }
                                stageTimes={
                                    liveLifecycle ? {
                                        [( () => {
                                            switch (liveLifecycle.stage) {
                                                case 'ZONE_FORMED': return 0;
                                                case 'PRICE_APPROACHING': return 1;
                                                case 'BREAKOUT_DETECTED': return 2;
                                                case 'BOF_CONFIRMED': return 3;
                                                case 'ORDER_PLACED': return 4;
                                                case 'TP_HIT':
                                                case 'SL_HIT':
                                                case 'TRADE_CLOSED': return 5;
                                                default: return -1;
                                            }
                                        })()]: isNaN(new Date(liveLifecycle.timestamp).getTime()) ? '' : new Date(liveLifecycle.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                                    } : {}
                                }
                                signal={{
                                    entry: inst.entryPrice,
                                    sl: inst.slPrice,
                                    tgt: inst.tgtPrice
                                }}
                            />
                            {/* Logs & Tracking Panels */}
                            <div className="det-bottom-row">
                                <section className="det-tradelog-section">
                                    <div className="det-tl-header">
                                        <div className="det-log-tabs" style={{ display: 'flex', gap: '20px', alignItems: 'center', borderBottom: '1px solid #30363d', width: '100%', marginBottom: '16px' }}>
                                            <h3 
                                                className="det-tl-title" 
                                                style={{ cursor: 'pointer', paddingBottom: '8px', borderBottom: activeLogTab === 'LIFECYCLE' ? '2px solid #2dd4bf' : '2px solid transparent', color: activeLogTab === 'LIFECYCLE' ? '#c9d1d9' : '#8b949e', transition: 'all 0.2s', margin: 0 }}
                                                onClick={() => setActiveLogTab('LIFECYCLE')}
                                            >
                                                Strategy Lifecycle Logs
                                            </h3>
                                            <h3 
                                                className="det-tl-title" 
                                                style={{ cursor: 'pointer', paddingBottom: '8px', borderBottom: activeLogTab === 'TRADE_LOG' ? '2px solid #2dd4bf' : '2px solid transparent', color: activeLogTab === 'TRADE_LOG' ? '#c9d1d9' : '#8b949e', transition: 'all 0.2s', margin: 0 }}
                                                onClick={() => setActiveLogTab('TRADE_LOG')}
                                            >
                                                Today&apos;s Trade Log
                                            </h3>
                                        </div>
                                    </div>

                                    {activeLogTab === 'LIFECYCLE' ? (
                                        isLoadingLogs ? (
                                            <div className="det-tl-empty">Loading strategy events...</div>
                                        ) : !strategyLogs || strategyLogs.length === 0 ? (
                                            <div className="det-tl-empty">No lifecycle events recorded for this symbol yet.</div>
                                        ) : (
                                            <div className="det-sl-container" style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxHeight: '400px', overflowY: 'auto', paddingRight: '8px' }}>
                                                {strategyLogs.map((strategy) => (
                                                    <div key={strategy.id} className="det-sl-group" style={{ background: '#161b22', border: '1px solid #30363d', borderRadius: '8px', overflow: 'hidden' }}>
                                                        <div className="det-sl-group-header" style={{ padding: '10px 16px', background: '#0d1117', borderBottom: '1px solid #30363d', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                            <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                                                                <span className={`det-az-badge ${strategy.zone_type === 'HIGH' ? 'badge-red' : 'badge-green'}`} style={{ fontSize: '11px', padding: '2px 6px' }}>
                                                                    {strategy.zone_type === 'HIGH' ? 'V-HIGH ZONE' : 'V-LOW ZONE'}
                                                                </span>
                                                                <span style={{ fontSize: '14px', fontWeight: 600, color: '#c9d1d9' }}>₹{Number(strategy.zone_price).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                                                            </div>
                                                            <span className="tl-status-icon tl-wait" style={{ fontSize: '12px' }}>{new Date(strategy.created_at).toLocaleTimeString()}</span>
                                                        </div>
                                                        <table className="det-tl-table" style={{ margin: 0, border: 'none' }}>
                                                            <thead style={{ background: 'transparent' }}>
                                                                <tr>
                                                                    <th style={{ paddingLeft: '16px', width: '25%' }}>TIME</th>
                                                                    <th style={{ width: '40%' }}>LIFECYCLE STAGE</th>
                                                                    <th style={{ paddingRight: '16px', width: '35%', textAlign: 'right' }}>STAGE PRICE</th>
                                                                </tr>
                                                            </thead>
                                                            <tbody>
                                                                {(!strategy.strategy_events || strategy.strategy_events.length === 0) ? (
                                                                    <tr>
                                                                        <td colSpan={3} style={{ textAlign: 'center', padding: '16px', color: '#8b949e', fontStyle: 'italic' }}>Waiting for events...</td>
                                                                    </tr>
                                                                ) : (
                                                                    strategy.strategy_events.map((evt: any) => (
                                                                        <tr key={evt.id} style={{ borderBottom: '1px solid rgba(48,54,61,0.5)' }}>
                                                                            <td className="tl-time" style={{ paddingLeft: '16px' }}>{new Date(evt.created_at).toLocaleTimeString([], { hour12: true, hour: 'numeric', minute: '2-digit', second: '2-digit' })}</td>
                                                                            <td>
                                                                                <span style={{ 
                                                                                    color: evt.stage === 'PRICE_APPROACHING' ? '#d2a8ff' : 
                                                                                           evt.stage === 'BREAKOUT_DETECTED' ? '#79c0ff' : 
                                                                                           evt.stage === 'ZONE_FORMED' ? '#c9d1d9' : '#3fb950',
                                                                                    fontWeight: 600,
                                                                                    fontSize: '13px'
                                                                                }}>
                                                                                    {evt.stage.replace('_', ' ')}
                                                                                </span>
                                                                            </td>
                                                                            <td className="tl-entry" style={{ paddingRight: '16px', textAlign: 'right', fontFamily: 'monospace' }}>
                                                                                ₹{evt.meta?.price ? Number(evt.meta.price).toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '-'}
                                                                            </td>
                                                                        </tr>
                                                                    ))
                                                                )}
                                                            </tbody>
                                                        </table>
                                                    </div>
                                                ))}
                                            </div>
                                        )
                                    ) : (
                                        inst.trades.length === 0 ? (
                                            <div className="det-tl-empty">No trades today.</div>
                                        ) : (
                                            <table className="det-tl-table">
                                                <thead>
                                                    <tr>
                                                        <th>TIME</th>
                                                        <th>SIGNAL</th>
                                                        <th>TYPE</th>
                                                        <th>ENTRY</th>
                                                        <th>EXIT</th>
                                                        <th>STATUS</th>
                                                        <th>P&amp;L</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {inst.trades.map((t, i) => (
                                                        <tr key={i} className={`tl-row-${t.status}`}>
                                                            <td className="tl-time">{t.time}</td>
                                                            <td>
                                                                <span className={`tl-signal-badge tl-signal-${t.signal.toLowerCase()}`}>
                                                                    {t.signal}
                                                                </span>
                                                            </td>
                                                            <td className="tl-type">{t.type}</td>
                                                            <td className="tl-entry">{t.entry}</td>
                                                            <td className="tl-exit">{t.exit}</td>
                                                            <td>
                                                                {t.status === 'completed' && <span className="tl-status-icon tl-ok">✓</span>}
                                                                {t.status === 'stopped' && <span className="tl-status-icon tl-err">✗</span>}
                                                                {t.status === 'pending' && <span className="tl-status-icon tl-wait">⏳</span>}
                                                            </td>
                                                            <td className={`tl-pnl ${t.pnl > 0 ? 'pnl-positive' : t.pnl < 0 ? 'pnl-negative' : 'pnl-zero'}`}>
                                                                {t.pnl === 0 ? '0.00' : (t.pnl > 0 ? '+' : '') + t.pnl.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        )
                                    )}
                                </section>

                                {/* Right sidebar: P&L + Params */}
                                <aside className="det-pnl-sidebar">
                                    {/* Realized P&L */}
                                    <div className="det-pnl-card">
                                        <div className="det-pnl-label">REALIZED P&amp;L</div>
                                        <div className={`det-pnl-value ${inst.realizedPnl >= 0 ? 'pnl-positive' : 'pnl-negative'}`}>
                                            ₹{inst.realizedPnl.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                            <span className="det-pnl-pct">{inst.pnlPct}</span>
                                        </div>
                                        <div className="det-pnl-meta">
                                            <div>
                                                <div className="det-pnl-meta-label">Trades</div>
                                                <div className="det-pnl-meta-val">{inst.tradeCount}</div>
                                            </div>
                                            <div>
                                                <div className="det-pnl-meta-label">Win Rate</div>
                                                <div className="det-pnl-meta-val">{inst.winRate}%</div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Strategy Params */}
                                    <div className="det-params-card">
                                        <div className="det-params-header">
                                            <span className="det-params-title">Strategy Params</span>
                                            <button className="det-edit-btn">EDIT</button>
                                        </div>
                                        <div className="det-params-list">
                                            <div className="det-param-row">
                                                <span className="det-param-label">Quantity</span>
                                                <span className="det-param-val">{inst.strategyParams.qty} Qty</span>
                                            </div>
                                            <div className="det-param-row">
                                                <span className="det-param-label">Risk per Trade</span>
                                                <span className="det-param-val">₹{inst.strategyParams.riskPerTrade.toLocaleString('en-IN')}</span>
                                            </div>
                                            <div className="det-param-row">
                                                <span className="det-param-label">Max Loss / Day</span>
                                                <span className="det-param-val pnl-negative">₹{Math.abs(inst.strategyParams.maxLossDay).toLocaleString('en-IN')}</span>
                                            </div>
                                            <div className="det-param-row">
                                                <span className="det-param-label">Trailing SL</span>
                                                <span className="det-param-val pnl-positive">Enabled ({inst.strategyParams.trailingSL})</span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Alert */}
                                    {inst.alert && (
                                        <div className="det-alert-card">
                                            <div className="det-alert-icon">⚠</div>
                                            <div className="det-alert-text">{inst.alert}</div>
                                        </div>
                                    )}
                                </aside>
                            </div>
                        </main>
                    </div>
                )}
            </div>
            {inst && (
                <AddZoneModal 
                    isOpen={isAddZoneOpen} 
                    onClose={(msg) => {
                        setIsAddZoneOpen(false);
                        if (msg) {
                            setToastMsg(msg);
                            setTimeout(() => setToastMsg(null), 3500);
                            fetchZones(); // Refresh zones after new ones are added
                        }
                    }} 
                    instrumentName={instrumentDisplayName}
                    symbolId={trueSymbolId}
                />
            )}
            
            {inst && (
                <ViewZonesModal
                    isOpen={isViewZonesOpen}
                    onClose={() => setIsViewZonesOpen(false)}
                    onDeleteSuccess={(msg, deletedZoneId) => {
                        if (msg) {
                            setToastMsg(msg);
                            setTimeout(() => setToastMsg(null), 3500);
                            
                            // Optimistically remove the zone from the local state immediately
                            if (deletedZoneId) {
                                setZones(prev => prev.filter(z => z.id !== deletedZoneId));
                            }
                            
                            fetchZones(); // Refresh from server in the background
                        }
                    }}
                    instrumentName={inst.name || id.toUpperCase()}
                    type={viewZonesType}
                    zones={zones}
                    currentPrice={inst.currentPrice}
                />
            )}

            {/* Minimal Success Toast */}
            {toastMsg && (
                <div className="det-toast">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                    {toastMsg}
                </div>
            )}
        </>
    );
}
