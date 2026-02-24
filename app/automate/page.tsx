'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useMarketData } from '../hooks/useMarketData';
import {
    useMarketDataForOrders,
    InstrumentConfig,
} from '../hooks/useMarketDataForOrders';
import { MarketData } from '../hooks/useDhanMarketData';
import { useKillSwitch } from '../contexts/KillSwitchContext';
import Header from '../components/Header';
import ConnectionBanner from '../components/ConnectionBanner';
import { ZoneData } from './[id]/ClientPage'; // Import interface
import useSWR from 'swr';
import './automate.css';

const fetcher = (url: string) => fetch(url).then(r => r.json());

// ─── Static mock data ────────────────────────────────────────────────────────

const BOF_TRIGGERS = { vLow: 32, vHigh: 18 };

const TOP_ZONE_BOF = [
    { name: 'RELIANCE', exchange: 'NSE • EQ', price: '2,456.85', change: null, status: 'V-LOW', statusType: 'low' },
    { name: 'HDFCBANK', exchange: 'NSE • EQ', price: '1,602.30', change: '+0.5%', status: null, statusType: 'up' },
    { name: 'ICICIBANK', exchange: 'NSE • EQ', price: '942.10', change: '-0.3%', status: null, statusType: 'down' },
    { name: 'TCS', exchange: 'NSE • EQ', price: '3,512.10', change: null, status: 'V-HIGH', statusType: 'high' },
    { name: 'INFY', exchange: 'NSE • EQ', price: '1,480.45', change: '0.0%', status: null, statusType: 'neutral' },
    { name: 'KOTAKBANK', exchange: 'NSE • EQ', price: '1,820.00', change: '+0.8%', status: null, statusType: 'up' },
    { name: 'SBIN', exchange: 'NSE • EQ', price: '575.40', change: '-1.1%', status: null, statusType: 'down' },
    { name: 'AXISBANK', exchange: 'NSE • EQ', price: '912.30', change: '+0.2%', status: null, statusType: 'up' },
    { name: 'BHARTIARTL', exchange: 'NSE • EQ', price: '865.00', change: null, status: 'V-LOW', statusType: 'low' },
    { name: 'WIPRO', exchange: 'NSE • EQ', price: '385.20', change: '-0.5%', status: null, statusType: 'down' },
];

// Active instrument interface for cards
interface ActiveInstrument {
    id: string;
    abbr: string;
    name: string;
    exchange: string;
    price: string;
    change: string;
    changeType: 'up' | 'down' | 'neutral';
    status: string;
    statusType: 'active' | 'near' | 'idle';
    vhZone: string;
    vlZone: string;
    vhPrice: string;
    vlPrice: string;
    position: number;
    action: string;
    /** For WebSocket subscribe and live LTP lookup */
    securityId?: number;
    exchangeSegment?: string;
}

// Database symbol interface (matches API /api/v1/market/symbols)
// API may return snake_case (Supabase) or camelCase (serializer)
interface SymbolResult {
    id: string;
    symbol: string;
    exchange: string;
    exchange_segment?: string | null;
    exchangeSegment?: string | null;
    security_id?: string | number | null;
    securityId?: string | number | null;
    automation_enabled: boolean;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatLtp(price: number): string {
    return price.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function getChangeFromMarketData(data: MarketData['data']): { change: string; changeType: 'up' | 'down' | 'neutral' } {
    const ltp = data?.lastTradedPrice;
    const prev = data?.dayClose ?? data?.dayOpen;
    if (ltp == null || prev == null || prev === 0) {
        return { change: '–', changeType: 'neutral' };
    }
    const pct = ((ltp - prev) / prev) * 100;
    const changeType: 'up' | 'down' | 'neutral' = pct > 0 ? 'up' : pct < 0 ? 'down' : 'neutral';
    const sign = pct > 0 ? '+' : '';
    return { change: `${sign}${pct.toFixed(2)}%`, changeType };
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function InstrumentCard({
    inst,
    marketData,
    isLive,
    isEngineActive,
    onRemove,
}: {
    inst: ActiveInstrument;
    marketData?: MarketData | null;
    isLive?: boolean;
    isEngineActive?: boolean;
    onRemove?: (id: string) => void;
}) {
    const symbolId = inst.name || inst.id.toUpperCase();
    const { data: activeZonesData } = useSWR(`/api/v1/zones/${encodeURIComponent(symbolId)}`, fetcher, {
        refreshInterval: isEngineActive ? 10000 : 0,
        revalidateOnFocus: true,
    });
    const zones: ZoneData[] = activeZonesData?.data || [];

    const abbrColors: Record<string, string> = {
        NIF: '#D4A017',
        BNF: '#D4A017',
        REL: '#4F46E5',
        INF: '#4F46E5',
        HDF: '#4F46E5',
    };

    const hasLivePrice = marketData?.data?.lastTradedPrice != null;
    const currentPrice = hasLivePrice ? marketData!.data.lastTradedPrice : parseFloat(inst.price.replace(/,/g, '') || '0');
    
    // Calculate single nearest V-HIGH and V-LOW zones
    const { nearestVHigh, nearestVLow } = useMemo(() => {
        if (!zones.length || !currentPrice || isNaN(currentPrice)) return { nearestVHigh: null, nearestVLow: null };
        
        let vHigh: ZoneData | null = null;
        let vLow: ZoneData | null = null;
        let minVHighDist = Infinity;
        let minVLowDist = Infinity;

        zones.forEach(zone => {
            if (zone.status === 'BROKEN') return;

            const dist = Math.abs(zone.v_zone_price - currentPrice);
            if (zone.is_v_high && dist < minVHighDist) {
                minVHighDist = dist;
                vHigh = zone;
            } else if (zone.is_v_low && dist < minVLowDist) {
                minVLowDist = dist;
                vLow = zone;
            }
        });

        return { nearestVHigh: vHigh, nearestVLow: vLow };
    }, [zones, currentPrice]);

    const displayPrice = hasLivePrice
        ? formatLtp(marketData!.data.lastTradedPrice)
        : (isLive ? '—' : inst.price);
    const displayChange = hasLivePrice
        ? getChangeFromMarketData(marketData!.data)
        : { change: inst.change, changeType: inst.changeType };

    // Format calculated zones or fallback to placeholders
    const vhPriceRaw = nearestVHigh?.v_zone_price;
    const vlPriceRaw = nearestVLow?.v_zone_price;
    
    const vhPriceStr = vhPriceRaw ? formatLtp(vhPriceRaw) : '—';
    const vlPriceStr = vlPriceRaw ? formatLtp(vlPriceRaw) : '—';

    // Calculate percentage distance for the track bar
    const vhPctNum = vhPriceRaw && currentPrice ? ((vhPriceRaw - currentPrice) / currentPrice) * 100 : 0;
    const vlPctNum = vlPriceRaw && currentPrice ? ((currentPrice - vlPriceRaw) / currentPrice) * 100 : 0;
    
    const vhZoneStr = vhPriceRaw ? `+${Math.abs(vhPctNum).toFixed(2)}%` : '—';
    const vlZoneStr = vlPriceRaw ? `-${Math.abs(vlPctNum).toFixed(2)}%` : '—';

    // Calculate the position of the slider (0 to 100%)
    let position = 50; // Default middle
    if (vhPriceRaw && vlPriceRaw && currentPrice) {
        const range = vhPriceRaw - vlPriceRaw;
        // Prevent div by zero if range is 0
        if (range > 0) {
            // How far is price from VL (as a percentage of the total VH-VL range)
            position = ((currentPrice - vlPriceRaw) / range) * 100;
            // Clamp between 0 and 100
            position = Math.max(0, Math.min(100, position));
        }
    } else if (vhPriceRaw && currentPrice) {
        // Only high zone exists - arbitrary scale where approaching high pushes dot to right
        position = Math.max(0, 100 - (Math.abs(vhPctNum) * 20)); 
    } else if (vlPriceRaw && currentPrice) {
        // Only low zone exists - approach low pushes dot left
        position = Math.min(100, (Math.abs(vlPctNum) * 20));
    }


    const queryParams = new URLSearchParams({
        name: inst.name,
        exchange: inst.exchange,
        price: displayPrice,
        status: inst.status,
        statusType: inst.statusType,
        change: displayChange.change,
        changeType: displayChange.changeType,
        vhZone: vhZoneStr,
        vlZone: vlZoneStr,
        vhPrice: vhPriceStr,
        vlPrice: vlPriceStr,
    }).toString();

    return (
        <Link href={`/automate/${inst.id}?${queryParams}`} className="auto-card" style={{ textDecoration: 'none', display: 'flex', flexDirection: 'column', gap: 14 }}>
            {onRemove && (
                <button 
                    className="auto-card-remove" 
                    onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onRemove(inst.id);
                    }}
                    title="Remove Instrument"
                >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                </button>
            )}
            <div className="auto-card-header">
                <div className="auto-card-title-row">
                    <div
                        className="auto-abbr-badge"
                        style={{ background: abbrColors[inst.abbr] || '#4F46E5' }}
                    >
                        {inst.abbr}
                    </div>
                    <div>
                        <div className="auto-card-name">{inst.name}</div>
                        <div className="auto-card-exchange">{inst.exchange}</div>
                    </div>
                </div>
                <span className={`auto-status-badge auto-status-${inst.statusType}`}>
                    {inst.status}
                </span>
            </div>

            <div className="auto-card-ltp-section">
                <div className="auto-card-ltp-label-row">
                    <span className="auto-card-ltp-label">LTP</span>
                    {isLive && (
                        <span
                            className={`auto-live-badge ${hasLivePrice ? 'auto-live-badge-on' : 'auto-live-badge-connecting'}`}
                            title={hasLivePrice ? 'Live' : 'Connecting…'}
                        >
                            <span className="auto-live-dot" aria-hidden />
                            {hasLivePrice ? 'Live' : 'Connecting…'}
                        </span>
                    )}
                </div>
                <div className="auto-card-price-row">
                    <span className={`auto-price ${hasLivePrice ? 'auto-price-live' : ''}`}>
                        {displayPrice}
                    </span>
                    <span className={`auto-change auto-change-${displayChange.changeType}`}>
                        {displayChange.changeType === 'up' ? '↑' : displayChange.changeType === 'down' ? '↓' : '–'}{' '}
                        {displayChange.change}
                    </span>
                </div>
            </div>

            {/* Zone bar */}
            <div className="auto-zone-bar-section">
                <div className="auto-zone-labels" style={{ opacity: nearestVHigh || nearestVLow ? 1 : 0.4 }}>
                    <span className="auto-zone-label zone-vh">VH ZONE <span className="zone-pct">{vhZoneStr}</span></span>
                    <span className="auto-zone-label zone-vl"><span className="zone-pct">{vlZoneStr}</span> VL Zone</span>
                </div>
                <div className="auto-zone-track" style={{ "--pos": nearestVHigh || nearestVLow ? position : 50 } as React.CSSProperties}>
                    <div
                        className={`auto-zone-indicator zone-indicator-${inst.statusType}`}
                        style={{ opacity: nearestVHigh || nearestVLow ? 1 : 0 }}
                    />
                </div>
                <div className="auto-zone-price-labels" style={{ opacity: nearestVHigh || nearestVLow ? 1 : 0.4 }}>
                    <span className="auto-vh-price">{vhPriceStr}<br /><span className="auto-zone-tag">VH</span></span>
                    <span className="auto-vl-price">{vlPriceStr}<br /><span className="auto-zone-tag">VL</span></span>
                </div>
            </div>

            <div className="auto-card-footer">
                <span className="auto-last-check">Last check: Just now</span>
                <span className="auto-action-link">{inst.action}</span>
            </div>
        </Link>
    );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AutomatePage() {
    const { connectionStatus } = useMarketData();
    const { isKilled } = useKillSwitch();
    const [activeEngine, setActiveEngine] = useState<'BOF' | 'EMA'>('BOF');
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState<SymbolResult[]>([]);
    const [isSearching, setIsSearching] = useState(false);
    const [showDropdown, setShowDropdown] = useState(false);
    const [activeInstruments, setActiveInstruments] = useState<ActiveInstrument[]>([]);
    const [isMounted, setIsMounted] = useState(false);
    const [isTogglingEngine, setIsTogglingEngine] = useState(false);

    // Fetch Global Engine Status
    const { data: engineStatusData, mutate: mutateEngineStatus } = useSWR(
        `/api/v1/automation/engine/${activeEngine.toLowerCase()}/status`,
        fetcher,
        { refreshInterval: 5000, revalidateOnFocus: true }
    );
    const isCurrentEngineActive = engineStatusData?.data?.isActive ?? false;

    const handleToggleEngine = async () => {
        setIsTogglingEngine(true);
        const targetState = !isCurrentEngineActive;
        
        // Optimistically update the UI instantly
        mutateEngineStatus(
            { ...engineStatusData, data: { ...engineStatusData?.data, isActive: targetState } },
            false
        );

        try {
            const action = isCurrentEngineActive ? 'stop' : 'start';
            const res = await fetch(`/api/v1/automation/engine/${activeEngine.toLowerCase()}/${action}`, { method: 'POST' });
            if (res.ok) {
                // Background re-verify
                mutateEngineStatus();
            } else {
                // Revert on failure
                mutateEngineStatus();
            }
        } catch (e) {
            mutateEngineStatus();
        } finally {
            setIsTogglingEngine(false);
        }
    };

    // Load active instruments from localStorage on mount
    useEffect(() => {
        const stored = localStorage.getItem('automate_activeInstruments');
        if (stored) {
            try {
                setActiveInstruments(JSON.parse(stored));
            } catch (e) {
                console.error("Failed to parse active instruments", e);
            }
        }
        setIsMounted(true);
    }, []);

    // Save active instruments to localStorage whenever they change
    useEffect(() => {
        if (isMounted) {
            localStorage.setItem('automate_activeInstruments', JSON.stringify(activeInstruments));
        }
    }, [activeInstruments, isMounted]);

    // Instrument configs for WebSocket market data (same as trade page)
    const instrumentsForMarketData = useMemo((): InstrumentConfig[] => {
        return activeInstruments
            .filter(
                (inst): inst is ActiveInstrument & { securityId: number; exchangeSegment: string } =>
                    inst.securityId != null &&
                    inst.securityId > 0 &&
                    !!inst.exchangeSegment,
            )
            .map((inst) => ({
                exchangeSegment: inst.exchangeSegment!,
                securityId: inst.securityId!,
            }));
    }, [activeInstruments]);

    const {
        marketDataMap,
        isConnected: isMarketDataConnected,
        subscribe: subscribeMarketData,
    } = useMarketDataForOrders({
        instruments: instrumentsForMarketData,
        autoConnect: true,
        autoSubscribe: true,
        requestCode: 15, // Ticker
    });

    useEffect(() => {
        if (isMarketDataConnected && instrumentsForMarketData.length > 0) {
            const timer = setTimeout(() => subscribeMarketData(), 100);
            return () => clearTimeout(timer);
        }
    }, [isMarketDataConnected, instrumentsForMarketData.length, subscribeMarketData]);

    // Removed old manual zone fetching; InstrumentCard now uses SWR to fetch and cache autonomously.

    // Debounce search effect
    useEffect(() => {
        const fetchSymbols = async () => {
            if (!searchQuery.trim() && !showDropdown) {
                setSearchResults([]);
                return;
            }
            
            setIsSearching(true);
            try {
                // Determine API base url based on environment
                const apiBaseUrl = typeof window !== 'undefined' && window.location.port === '3001'
                    ? 'http://localhost:3000'
                    : '';
                    
                const response = await fetch(`${apiBaseUrl}/api/v1/market/symbols?q=${encodeURIComponent(searchQuery)}`);
                if (response.ok) {
                    const resData = await response.json();
                    if (resData.success) {
                        setSearchResults(resData.data);
                    }
                }
            } catch (error) {
                console.error("Failed to search symbols:", error);
            } finally {
                setIsSearching(false);
            }
        };

        const timerId = setTimeout(() => {
            if (showDropdown) {
                fetchSymbols();
            }
        }, 300); // 300ms debounce

        return () => clearTimeout(timerId);
    }, [searchQuery, showDropdown]);

    const handleSelectInstrument = (symbol: SymbolResult) => {
        // Prevent duplicates
        if (activeInstruments.some((inst) => inst.id === symbol.id)) {
            setShowDropdown(false);
            setSearchQuery('');
            return;
        }

        // Generate an abbreviation (first 3 letters usually)
        const abbr = symbol.symbol.substring(0, 3).toUpperCase();

        // Normalize exchange segment for WebSocket (backend uses MCX_COM not MCX_COMM)
        const rawSegment = symbol.exchange_segment ?? symbol.exchangeSegment ?? '';
        const exchangeSegment =
            rawSegment === 'MCX_COMM' || rawSegment === 'MCX_COM'
                ? 'MCX_COM'
                : rawSegment || 'NSE_EQ';
        const rawSecurityId = symbol.security_id ?? symbol.securityId ?? (symbol as any).securityid;
        const securityId =
            rawSecurityId != null && rawSecurityId !== ''
                ? parseInt(String(rawSecurityId), 10)
                : undefined;
        const hasMarketData = !!(
            exchangeSegment &&
            securityId != null &&
            !isNaN(securityId) &&
            securityId > 0
        );

        const newActiveInst: ActiveInstrument = {
            id: symbol.id,
            abbr: abbr,
            name: symbol.symbol,
            exchange: `${symbol.exchange} • ${symbol.exchange_segment || 'EQ'}`,
            price: hasMarketData ? '…' : '…',
            change: '–',
            changeType: 'neutral',
            status: symbol.automation_enabled ? 'Active' : 'Idle',
            statusType: symbol.automation_enabled ? 'active' : 'idle',
            vhZone: '+1.0%',
            vlZone: '-1.0%',
            vhPrice: '…',
            vlPrice: '…',
            position: 50,
            action: 'Configure →',
            securityId: hasMarketData ? securityId : undefined,
            exchangeSegment: hasMarketData ? exchangeSegment : undefined,
        };

        setActiveInstruments((prev) => [newActiveInst, ...prev]);
        setShowDropdown(false);
        setSearchQuery('');
    };

    const handleRemoveInstrument = (id: string) => {
        setActiveInstruments((prev) => prev.filter((inst) => inst.id !== id));
    };

    return (
        <>
            <ConnectionBanner />
            <Header connectionStatus={connectionStatus} />
            <div className="automate-page-wrapper">
                <div className={`auto-root ${isKilled ? 'killswitch-active' : ''}`}>
                    {/* ── Left Sidebar ── */}
                    <aside className="auto-sidebar">
                        <div className="auto-sidebar-section">
                            <p className="auto-section-label">BOF TRIGGERS</p>
                            <div className="auto-trigger-cards">
                                <div className="auto-trigger-card trigger-low">
                                    <div className="auto-trigger-name">V – LOW</div>
                                    <div className="auto-trigger-count">{BOF_TRIGGERS.vLow}</div>
                                </div>
                                <div className="auto-trigger-card trigger-high">
                                    <div className="auto-trigger-name">V – HIGH</div>
                                    <div className="auto-trigger-count">{BOF_TRIGGERS.vHigh}</div>
                                </div>
                            </div>
                        </div>

                        <div className="auto-sidebar-section">
                            <div className="auto-top-zone-header">
                                <p className="auto-section-label">TOP ZONE BOF</p>
                                <button className="auto-filter-btn" title="Filter">
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
                                    </svg>
                                </button>
                            </div>
                            <div className="auto-zone-list">
                                {TOP_ZONE_BOF.map((item) => (
                                    <div className="auto-zone-item" key={item.name}>
                                        <div>
                                            <div className="auto-zone-name">{item.name}</div>
                                            <div className="auto-zone-exchange">{item.exchange}</div>
                                        </div>
                                        <div className="auto-zone-right">
                                            <div className="auto-zone-price">{item.price}</div>
                                            {item.status ? (
                                                <div className={`auto-zone-status status-${item.statusType}`}>
                                                    {item.status}
                                                </div>
                                            ) : (
                                                <div className={`auto-zone-change change-${item.statusType}`}>
                                                    {item.change}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </aside>

                    {/* ── Main Content ── */}
                    <main className="auto-main">
                        {/* Engine Tabs */}
                        <div className="auto-engine-tabs">
                            <button
                                className={`auto-engine-tab ${activeEngine === 'BOF' ? 'tab-active' : ''}`}
                                onClick={() => setActiveEngine('BOF')}
                            >
                                BOF Engine
                            </button>
                            <button
                                className={`auto-engine-tab ${activeEngine === 'EMA' ? 'tab-active' : ''}`}
                                onClick={() => setActiveEngine('EMA')}
                            >
                                EMA Engine
                            </button>
                        </div>

                        {/* Title Row */}
                        <div className="auto-title-row">
                            <div>
                                <div className="auto-title-group" style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                                    <h1 className="auto-title">{activeEngine} Engine</h1>
                                    <button 
                                        className="auto-master-switch"
                                        onClick={handleToggleEngine}
                                        disabled={isTogglingEngine}
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '8px',
                                            padding: '8px 16px',
                                            borderRadius: '24px',
                                            border: 'none',
                                            background: isCurrentEngineActive ? 'rgba(63, 185, 80, 0.15)' : 'rgba(248, 81, 73, 0.15)',
                                            color: isCurrentEngineActive ? '#3fb950' : '#f85149',
                                            cursor: isTogglingEngine ? 'wait' : 'pointer',
                                            fontWeight: 600,
                                            fontSize: '13px',
                                            transition: 'all 0.2s',
                                            opacity: isTogglingEngine ? 0.7 : 1
                                        }}
                                    >
                                        <div style={{
                                            width: 8, height: 8, borderRadius: '50%',
                                            background: isCurrentEngineActive ? '#3fb950' : '#f85149',
                                            boxShadow: isCurrentEngineActive ? '0 0 8px #3fb950' : 'none',
                                            animation: isCurrentEngineActive ? 'pulse 2s infinite' : 'none'
                                        }} />
                                        {isTogglingEngine ? 'Processing...' : (isCurrentEngineActive ? 'Running (Click to Stop)' : 'Stopped (Click to Start)')}
                                    </button>
                                </div>
                                <p className="auto-subtitle">
                                    {activeEngine === 'BOF'
                                        ? 'Automated Breakout & Fading Strategy Selector'
                                        : 'Exponential Moving Average Strategy Engine'}
                                </p>
                            </div>

                            {/* Search */}
                            <div className="auto-search-wrap" style={{ position: 'relative' }}>
                                <svg className="auto-search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <circle cx="11" cy="11" r="8" />
                                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                                </svg>
                                <input
                                    className="auto-search-input"
                                    type="text"
                                    placeholder="Search instrument (e.g. RELIANCE)..."
                                    value={searchQuery}
                                    onChange={(e) => {
                                        setSearchQuery(e.target.value);
                                        setShowDropdown(true);
                                    }}
                                    onFocus={() => setShowDropdown(true)}
                                    // Delay hiding dropdown so clicks register
                                    onBlur={() => setTimeout(() => setShowDropdown(false), 200)}
                                />
                                <kbd className="auto-search-kbd">⌘K</kbd>

                                {/* Search Dropdown */}
                                {showDropdown && (
                                    <div className="auto-search-dropdown" style={{
                                        position: 'absolute',
                                        top: '100%',
                                        left: 0,
                                        right: 0,
                                        marginTop: '8px',
                                        background: 'rgba(20, 20, 22, 0.95)',
                                        border: '1px solid rgba(255, 255, 255, 0.1)',
                                        borderRadius: '12px',
                                        padding: '8px',
                                        zIndex: 100,
                                        backdropFilter: 'blur(12px)',
                                        maxHeight: '300px',
                                        overflowY: 'auto',
                                        boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
                                    }}>
                                        {isSearching ? (
                                            <div style={{ padding: '12px', color: 'rgba(255,255,255,0.5)', textAlign: 'center', fontSize: '13px' }}>
                                                Searching...
                                            </div>
                                        ) : searchResults.length > 0 ? (
                                            searchResults.map(result => (
                                                <div 
                                                    key={result.id}
                                                    onClick={() => handleSelectInstrument(result)}
                                                    style={{
                                                        padding: '10px 12px',
                                                        borderRadius: '8px',
                                                        cursor: 'pointer',
                                                        display: 'flex',
                                                        justifyContent: 'space-between',
                                                        alignItems: 'center',
                                                        transition: 'background 0.2s',
                                                    }}
                                                    onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.05)'}
                                                    onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                                                >
                                                    <div>
                                                        <div style={{ fontWeight: 500, color: 'white' }}>{result.symbol}</div>
                                                        <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.5)', marginTop: '2px' }}>
                                                            {result.exchange} • {result.exchange_segment}
                                                        </div>
                                                    </div>
                                                    {result.automation_enabled && (
                                                        <span style={{ 
                                                            fontSize: '10px', 
                                                            padding: '2px 6px', 
                                                            borderRadius: '4px', 
                                                            background: 'rgba(79, 70, 229, 0.2)', 
                                                            color: '#818cf8' 
                                                        }}>
                                                            Automated
                                                        </span>
                                                    )}
                                                </div>
                                            ))
                                        ) : (
                                            <div style={{ padding: '12px', color: 'rgba(255,255,255,0.5)', textAlign: 'center', fontSize: '13px' }}>
                                                {searchQuery ? 'No instruments found' : 'Type to search instruments'}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Instrument Cards Grid */}
                        <div className="auto-grid">
                            {!isMounted ? null : activeInstruments.length === 0 ? (
                                <div className="auto-empty">
                                    <p>Search and select an instrument to add it to Automation.</p>
                                </div>
                            ) : (
                                activeInstruments.map((inst) => {
                                    const instrumentKey =
                                        inst.exchangeSegment && inst.securityId != null
                                            ? `${inst.exchangeSegment}:${inst.securityId}`
                                            : null;
                                    const marketData = instrumentKey
                                        ? marketDataMap.get(instrumentKey)
                                        : null;
                                    return (
                                        <InstrumentCard
                                            key={inst.id}
                                            inst={inst}
                                            marketData={marketData ?? undefined}
                                            isLive={!!instrumentKey}
                                            isEngineActive={isCurrentEngineActive}
                                            onRemove={handleRemoveInstrument}
                                        />
                                    );
                                })
                            )}
                        </div>
                    </main>
                </div>

                {/* Configure Algo FAB */}
                <button className="auto-fab">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="3" />
                        <path d="M19.07 4.93a10 10 0 0 1 0 14.14M4.93 4.93a10 10 0 0 0 0 14.14" />
                        <path d="M12 2v2M12 20v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M2 12h2M20 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
                    </svg>
                    Configure Algo
                </button>
            </div>
        </>
    );
}
