'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { io } from 'socket.io-client';
import { useMarketData } from '../../hooks/useMarketData';
import { useKillSwitch } from '../../contexts/KillSwitchContext';
import Header from '../../components/Header';
import ConnectionBanner from '../../components/ConnectionBanner';
import '../detail.css';
import { INSTRUMENTS } from './data';
import AddZoneModal from './AddZoneModal';
import ViewZonesModal from './ViewZonesModal';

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
            const res = await fetch(`/api/v1/zones/${encodeURIComponent(trueSymbolId)}`, {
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

    useEffect(() => {
        if (trueSymbolId) {
            fetchZones();
        }
    }, [trueSymbolId]);

    // Setup SSE listener for live mock prices
    useEffect(() => {
        if (!trueSymbolId) return;

        const eventSource = new EventSource(`/api/v1/mock-price/stream/${encodeURIComponent(trueSymbolId)}`);
        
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
            
            setLiveLifecycle({
                stage: payload.stage,
                timestamp: payload.timestamp,
                direction: payload.direction,
                price: payload.price || payload.zone
            });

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

    const startMockScenario = async () => {
        if (!nearestVHigh) {
            setToastMsg('No V-HIGH zone configured to mock against.');
            setTimeout(() => setToastMsg(null), 3500);
            return;
        }

        setIsMocking(true);
        setLiveMockPrice(null);

        try {
            const targetP = nearestVHigh.v_zone_price;
            const scenario: number[] = [];
            
            // As per instructions: "if the v-high is 25600 , lets take some time to reach there, so add tick from 25571 , 25580.25590,25590, then lot of minor ticks atleast 10 of them to reach there"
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

            const res = await fetch('/api/v1/mock-price/start-test', {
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
                                                style={{ background: isMocking ? '#58a6ff' : '#1f6feb', opacity: !nearestVHigh ? 0.5 : 1 }}
                                                onClick={startMockScenario}
                                                disabled={isMocking || !nearestVHigh}
                                                title={!nearestVHigh ? "Requires V-HIGH Zone to Mock" : ""}
                                            >
                                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg> 
                                                {isMocking ? 'Mock Running...' : 'Start Mock'}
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

                            {/* Strategy Lifecycle */}
                            <section className="det-lifecycle-section">
                                <h2 className="det-section-title">
                                    <span className="det-section-icon">⬛</span>
                                    Strategy Lifecycle: <span className="det-lifecycle-type">
                                        {liveLifecycle?.direction || (nearestVHigh && !nearestVLow ? 'SHORT' : (nearestVLow && !nearestVHigh ? 'LONG' : (bofZone?.is_v_high ? 'SHORT' : (nearestVHigh ? 'SHORT' : 'LONG'))))}
                                    </span>
                                </h2>
                                <div className="det-lifecycle-row">
                                    {STAGES.map((stage, i) => {
                                        let activeIdx = -1;
                                        if (liveLifecycle) {
                                            switch (liveLifecycle.stage) {
                                                case 'ZONE_FORMED': activeIdx = 0; break;
                                                case 'PRICE_APPROACH': activeIdx = 1; break;
                                                case 'BREAKOUT_DETECTED': activeIdx = 2; break;
                                                case 'BOF_CONFIRMED': activeIdx = 3; break;
                                                case 'ORDER_PLACED': activeIdx = 4; break;
                                                case 'TP_HIT':
                                                case 'SL_HIT':
                                                case 'TRADE_CLOSED': activeIdx = 5; break;
                                                default: activeIdx = -1;
                                            }
                                        } else {
                                            if (bofZone?.status === 'BOF_TRIGGERED' || bofZone?.status === 'BOF_SIGNAL') activeIdx = 2; // Breakout
                                            else if (nearestVHigh || nearestVLow) activeIdx = 0; // Zone Formed
                                        }
                                        
                                        const isSignal = activeIdx >= 3 && stage.key === 'signal';
                                        
                                        // Update dynamic times from liveLifecycle if it matches exactly
                                        let displaySub = stage.sub;
                                        let dynamicLabel = stage.label;

                                        if (liveLifecycle && i === activeIdx) {
                                            const d = new Date(liveLifecycle.timestamp);
                                            displaySub = isNaN(d.getTime()) ? displaySub : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                                        }

                                        // Explicitly display the Zone number if Zone Formed is active
                                        if (stage.key === 'zone' && (i === activeIdx || i < activeIdx)) {
                                            const activeZonePrice = liveLifecycle?.price || (bofZone ? bofZone.v_zone_price : (nearestVHigh || nearestVLow)?.v_zone_price);
                                            if (activeZonePrice) {
                                                dynamicLabel = `Zone: ${activeZonePrice.toLocaleString('en-IN', { maximumFractionDigits: 1 })}`;
                                            }
                                        }

                                        return (
                                            <div key={stage.key} className="det-lc-step-wrap">
                                                <div className={`det-lc-step ${i < activeIdx ? 'lc-done' : (i === activeIdx || isSignal) ? 'lc-active' : 'lc-pending'} ${isSignal ? 'lc-signal' : ''}`}>
                                                    <div className={`det-lc-num ${i < activeIdx ? 'num-done' : (i === activeIdx || isSignal) ? 'num-active' : 'num-pending'}`}>
                                                        {stage.num}
                                                    </div>

                                                    {isSignal ? (
                                                        <div className="det-signal-box">
                                                            <div className="det-signal-title">
                                                                <span className="det-signal-dot" />
                                                                SIGNAL GENERATED
                                                            </div>
                                                            <div className="det-signal-prices">
                                                                <div className="det-sig-col">
                                                                    <div className="det-sig-label">ENTRY</div>
                                                                    <div className="det-sig-val">{inst.entryPrice}</div>
                                                                </div>
                                                                <div className="det-sig-col">
                                                                    <div className="det-sig-label">SL</div>
                                                                    <div className="det-sig-val sl">{inst.slPrice}</div>
                                                                </div>
                                                                <div className="det-sig-col">
                                                                    <div className="det-sig-label">TGT</div>
                                                                    <div className="det-sig-val tgt">{inst.tgtPrice}</div>
                                                                </div>
                                                            </div>
                                                            <button className="det-order-btn">Order placed in DHAN</button>
                                                        </div>
                                                    ) : (
                                                        <>
                                                            <div className="det-lc-icon">{stage.icon}</div>
                                                            <div className="det-lc-label">{dynamicLabel}</div>
                                                            <div className="det-lc-sub">{displaySub}</div>
                                                        </>
                                                    )}
                                                </div>
                                                {i < STAGES.length - 1 && (
                                                    <div className={`det-lc-connector ${i < activeIdx ? 'conn-done' : (i === activeIdx ? 'conn-active' : 'conn-pending')}`} />
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </section>

                            {/* Bottom 2-col: Trade Log + P&L */}
                            <div className="det-bottom-row">
                                {/* Trade Log */}
                                <section className="det-tradelog-section">
                                    <div className="det-tl-header">
                                        <h3 className="det-tl-title">Today&apos;s Trade Log</h3>
                                        <div className="det-tl-actions">
                                            <button className="det-tl-icon-btn" title="Filter">
                                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" /></svg>
                                            </button>
                                            <button className="det-tl-icon-btn" title="Export">
                                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
                                            </button>
                                        </div>
                                    </div>

                                    {inst.trades.length === 0 ? (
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
