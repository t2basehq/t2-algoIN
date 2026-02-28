'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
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
import { toast } from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';
import './automate.css';

const fetcher = (url: string) => fetch(url, { cache: 'no-store' }).then(r => r.json());
const authFetcher = ([url, token]: [string, string]) => 
    fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }).then(r => {
        if (!r.ok) throw new Error('Network error');
        return r.json();
    });

// ─── Static mock data ────────────────────────────────────────────────────────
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
    const { session } = useAuth();
    const { data: activeZonesData } = useSWR(
        session?.access_token ? [`/api/v1/zones/${encodeURIComponent(symbolId)}`, session.access_token] : null,
        authFetcher, 
        {
            refreshInterval: isEngineActive ? 10000 : 0,
            revalidateOnFocus: true,
        }
    );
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

    const { session } = useAuth();
    const router = useRouter();

    // Dynamic Strategies hook
    const { data: strategiesData, mutate: mutateStrategies } = useSWR(
        session?.access_token ? ['/api/v1/strategies', session.access_token] : null,
        authFetcher,
        { revalidateOnFocus: true }
    );
    // Poll sessions data periodically to get the latest active trade session statuses
    const { data: sessionsData, mutate: mutateSessions } = useSWR(
        session?.access_token ? ['/api/v1/sessions', session.access_token] : null,
        authFetcher,
        { refreshInterval: 5000 }
    );
    const strategies = strategiesData || [];

    // Dropdown state for sidebar
    const [selectedInstrument, setSelectedInstrument] = useState<SymbolResult | null>(null);
    const [isInstDropdownOpen, setIsInstDropdownOpen] = useState(false);

    // Fetch all symbols for sidebar
    const { data: allSymbolsResponse } = useSWR<{ success: boolean; data: SymbolResult[] }>(
        session?.access_token ? ['/api/v1/market/symbols', session.access_token] : null,
        authFetcher,
        { revalidateOnFocus: false }
    );

    const enabledSymbols = useMemo(() => {
        return allSymbolsResponse?.data?.filter(s => s.automation_enabled) || [];
    }, [allSymbolsResponse]);

    const { data: userInstancesData, mutate: mutateUserInstances } = useSWR<any>(
        session?.access_token ? ['/api/v1/strategies/instances', session.access_token] : null,
        authFetcher,
        { revalidateOnFocus: true }
    );
    const userStrategyInstances = Array.isArray(userInstancesData) ? userInstancesData : (userInstancesData?.data || []);

    const { data: allocatedStrategiesData } = useSWR<any[]>(
        session?.access_token ? ['/api/v1/strategies/allocated', session.access_token] : null,
        authFetcher,
        { revalidateOnFocus: true }
    );
    const allocatedStrategies = Array.isArray(allocatedStrategiesData) ? allocatedStrategiesData : [];

    const [selectedStrategyTab, setSelectedStrategyTab] = useState<any>(null);
    const [selectedTwinSymbolId, setSelectedTwinSymbolId] = useState<string | null>(null);

    // Default the selected tab to the first strategy instance if not set
    useEffect(() => {
        if (userStrategyInstances.length > 0 && (!selectedStrategyTab || !userStrategyInstances.find((s: any) => s.id === selectedStrategyTab.id))) {
            setSelectedStrategyTab(userStrategyInstances[0]);
            setSelectedTwinSymbolId(null);
        } else if (userStrategyInstances.length === 0) {
            setSelectedStrategyTab(null);
            setSelectedTwinSymbolId(null);
        }
    }, [userStrategyInstances, selectedStrategyTab]);

    // Reset twin selected symbol when tab changes
    useEffect(() => {
        setSelectedTwinSymbolId(null);
    }, [selectedStrategyTab?.id]);

    // Derive selectedInstrument implicitly from the active tab symbol_id
    const derivedSelectedInstrument = useMemo((): SymbolResult | null => {
        if (!selectedStrategyTab) return null;
        return {
            id: selectedStrategyTab.symbol_id,
            symbol: selectedStrategyTab.symbol_name,
            // Mock other necessary fields if required by existing UI handlers
            exchange: 'NSE', 
            automation_enabled: true
        } as SymbolResult;
    }, [selectedStrategyTab]);

    useEffect(() => {
        if (derivedSelectedInstrument) {
            setSelectedInstrument(derivedSelectedInstrument);
            
            // Automatically push to activeInstruments so the UI (InstrumentCard) renders for BOF
            const rawSegment = derivedSelectedInstrument.exchange_segment ?? derivedSelectedInstrument.exchangeSegment ?? '';
            const exchangeSegment = rawSegment === 'MCX_COMM' || rawSegment === 'MCX_COM' ? 'MCX_COM' : rawSegment || 'NSE_EQ';
            
            const rawSecurityId = derivedSelectedInstrument.security_id ?? derivedSelectedInstrument.securityId ?? (derivedSelectedInstrument as any).securityid;
            const securityId = rawSecurityId != null && rawSecurityId !== '' ? parseInt(String(rawSecurityId), 10) : undefined;
            const hasMarketData = !!(exchangeSegment && securityId != null && !isNaN(securityId) && securityId > 0);

            const activeInst: ActiveInstrument = {
                id: derivedSelectedInstrument.id,
                abbr: derivedSelectedInstrument.symbol.substring(0, 3).toUpperCase(),
                name: derivedSelectedInstrument.symbol,
                exchange: `${derivedSelectedInstrument.exchange} • ${derivedSelectedInstrument.exchange_segment || 'EQ'}`,
                price: hasMarketData ? '…' : '…',
                change: '–',
                changeType: 'neutral',
                status: derivedSelectedInstrument.automation_enabled ? 'Active' : 'Idle',
                statusType: derivedSelectedInstrument.automation_enabled ? 'active' : 'idle',
                vhZone: '+1.0%', // default mock value mapping
                vlZone: '-1.0%', // default mock value mapping
                vhPrice: '…',
                vlPrice: '…',
                position: 50,
                action: 'Configure →',
                securityId: hasMarketData ? securityId : undefined,
                exchangeSegment: hasMarketData ? exchangeSegment : undefined,
            };

            // Set this as the only active instrument to keep the UI clean
            setActiveInstruments([activeInst]);
        } else {
            setActiveInstruments([]);
        }
    }, [derivedSelectedInstrument]);

    const [isActivatingSession, setIsActivatingSession] = useState(false);
    const [isStartingSession, setIsStartingSession] = useState(false);
    const [isStoppingSession, setIsStoppingSession] = useState(false);

    const handleActivateTradeSession = async (strategyId: string) => {
        if (!selectedInstrument) return;
        setIsActivatingSession(true);
        try {
            const res = await fetch(`/api/v1/strategies/${strategyId}/activate`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${session?.access_token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ symbol_id: selectedInstrument.id })
            });

            if (res.ok) {
                toast.success('Strategy Added to Dashboard!');
                mutateStrategies(); // Refresh SWR data
            } else {
                const err = await res.json();
                toast.error(err.message || 'Failed to add strategy');
            }
        } catch (e) {
            toast.error('Error adding strategy');
        } finally {
            setIsActivatingSession(false);
        }
    };

    const handleStartTradeSession = async (strategyId: string) => {
        if (!selectedInstrument) return;
        setIsStartingSession(true);
        try {
            const res = await fetch(`/api/v1/sessions/start`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${session?.access_token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ strategy_id: strategyId, symbol_id: selectedInstrument.id })
            });

            if (res.ok) {
                toast.success('Trade session started!');
                mutateSessions(); // Refresh sessions data
                router.push(`/automate/twin-pair/${selectedStrategyTab?.strategy_id}/${selectedInstrument.id}`);
            } else {
                const err = await res.json();
                toast.error(err.message || 'Failed to start trade session');
            }
        } catch (e) {
            toast.error('Error starting trade session');
        } finally {
            setIsStartingSession(false);
        }
    };

    const handleStopTradeSession = async (sessionId: string) => {
        setIsStoppingSession(true);
        try {
            const res = await fetch(`/api/v1/sessions/stop/${sessionId}`, {
                method: 'PATCH',
                headers: {
                    Authorization: `Bearer ${session?.access_token}`,
                    'Content-Type': 'application/json'
                }
            });

            if (res.ok) {
                toast.success('Trade session stopped successfully!');
                mutateSessions(); // Refresh sessions data
            } else {
                const err = await res.json();
                toast.error(err.message || 'Failed to stop trade session');
            }
        } catch (e) {
            toast.error('Error stopping trade session');
        } finally {
            setIsStoppingSession(false);
        }
    };

    // Set default selected instrument to Nifty 50
    useEffect(() => {
        if (enabledSymbols.length > 0 && !selectedInstrument) {
            const nifty = enabledSymbols.find(s => 
                s.symbol.toUpperCase().replace(/[\s_]+/g, '').includes('NIFTY50') || 
                s.symbol.toUpperCase().includes('NIFTY')
            );
            setSelectedInstrument(nifty || enabledSymbols[0]);
        }
    }, [enabledSymbols, selectedInstrument]);

    // Set up WebSocket Live Data for the selected instrument (replaces the old overview mapping)
    const primaryInstruments = useMemo((): InstrumentConfig[] => {
        if (!selectedInstrument?.security_id || !selectedInstrument?.exchange_segment) return [];
        return [{
            exchangeSegment: selectedInstrument.exchange_segment,
            securityId: typeof selectedInstrument.security_id === 'string' 
                ? parseInt(selectedInstrument.security_id, 10) 
                : selectedInstrument.security_id,
        }];
    }, [selectedInstrument]);

    const {
        marketDataMap,
        isConnected: isMainLtpConnected,
        subscribe: subscribeMainLtp,
    } = useMarketDataForOrders({
        instruments: primaryInstruments,
        autoConnect: !!selectedInstrument,
        autoSubscribe: true,
        requestCode: 13,
    });

    const primaryMarketData = selectedInstrument?.exchange_segment && selectedInstrument?.security_id
        ? marketDataMap[`${selectedInstrument.exchange_segment}_${selectedInstrument.security_id}`] 
        : null;

    useEffect(() => {
        if (isMainLtpConnected && primaryInstruments.length > 0) {
            subscribeMainLtp();
        }
    }, [isMainLtpConnected, primaryInstruments.length, subscribeMainLtp]);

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
            const res = await fetch(`/api/v1/automation/engine/${activeEngine.toLowerCase()}/${action}`, { 
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${session?.access_token}`,
                    'Content-Type': 'application/json'
                }
            });
            if (res.ok) {
                // Background re-verify
                mutateEngineStatus();
            } else {
                // Revert on failure
                mutateEngineStatus();
                toast.error('Failed to toggle engine');
            }
        } catch (e) {
            mutateEngineStatus();
            toast.error('Error toggling engine');
        } finally {
            setIsTogglingEngine(false);
        }
    };

    // Render the Strategy Content
    const renderStrategyContent = () => {
        if (!selectedStrategyTab) {
            return (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#8b949e' }}>
                    No active strategies for this instrument. Please activate a strategy in settings.
                </div>
            );
        }

        // Render actual BOF logic
        const tabName = (selectedStrategyTab.name || '').toUpperCase();
        const strategyName = (selectedStrategyTab.strategy_name || '').toUpperCase();

        if (tabName.includes('BOF') || tabName.includes('BREAKOUT') || strategyName.includes('BOF') || strategyName.includes('BREAKOUT')) {
            return (
                <>
                    {/* ── Header Row (Title + Tabs) ── */}
                    <div className="auto-header-row">
                        <div className="auto-header-titles">
                            <h1 className="auto-title">BOF Engine Dashboard</h1>
                            <p className="auto-subtitle">Automated Breakout & Fading Strategy Overview</p>
                        </div>
                    </div>

                    {selectedStrategyTab.status !== 'ACTIVE' && (
                        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#8b949e', marginTop: '64px' }}>
                            <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom: '16px', opacity: 0.5 }}>
                                <circle cx="12" cy="12" r="10"></circle>
                                <line x1="12" y1="8" x2="12" y2="12"></line>
                                <line x1="12" y1="16" x2="12.01" y2="16"></line>
                            </svg>
                            <h2 style={{ fontSize: '20px', fontWeight: 600, color: 'white', marginBottom: '8px' }}>Strategy is Paused</h2>
                            <p style={{ maxWidth: '400px', textAlign: 'center', lineHeight: 1.5 }}>
                                This strategy instance is currently paused or inactive. Live market data, twin pairs, and engine parameters are hidden.
                            </p>
                            <p style={{ marginTop: '16px', fontSize: '14px' }}>
                                Head over to <strong style={{ color: 'white' }}>Profile → Active Strategies</strong> to reactivate it.
                            </p>
                        </div>
                    )}

                    {selectedStrategyTab.status === 'ACTIVE' && (
                        <>
                            {/* ── Controls Bar (Switch + Search) ── */}
                            <div className="auto-controls-bar">
                        <button 
                            className={`auto-master-switch ${isCurrentEngineActive ? 'switch-running' : 'switch-stopped'} ${isTogglingEngine ? 'switch-processing' : ''}`}
                            onClick={handleToggleEngine}
                            disabled={isTogglingEngine}
                        >
                            <div className={`switch-dot ${isCurrentEngineActive ? 'running' : 'stopped'}`} />
                            {isTogglingEngine ? 'Processing...' : (isCurrentEngineActive ? 'Running (Click to Stop)' : 'Stopped (Click to Start)')}
                        </button>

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
                                    ? gridMarketDataMap.get(instrumentKey)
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
                </>
            )}
            </>
        );
    }

        if (tabName.includes('TWIN') || strategyName.includes('TWIN') || selectedStrategyTab.id === 'e3c544bd-41b6-4584-838d-ada4bc6601b2') {
            const isStrategyConfigured = selectedStrategyTab.status === 'ACTIVE';

            // Filter allocated symbols for the base strategy
            const twinAllocations = allocatedStrategies.filter(a => a.strategy_id === selectedStrategyTab.strategy_id);

            // Mock Data mappings for UI
            const mockLotSizes: Record<string, string> = {
                'NIFTY 50': '50',
                'BANKNIFTY': '15',
                'FINNIFTY': '40'
            };
            
            return (
                <div style={{ padding: '24px', display: 'flex', gap: '24px', height: '100%', alignItems: 'flex-start' }}>
                    
                    {/* LEFT PANEL: Allocated Symbols */}
                    <div style={{ flex: '0 0 320px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#3b82f6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
                                <line x1="3" y1="9" x2="21" y2="9"/>
                                <line x1="9" y1="21" x2="9" y2="9"/>
                            </svg>
                            <h2 style={{ fontSize: '15px', fontWeight: 600, color: 'white', letterSpacing: '0.02em', margin: 0 }}>Allocated Symbols</h2>
                        </div>

                        {twinAllocations.length === 0 ? (
                            <div style={{ background: '#12141a', border: '1px solid #1e222b', borderRadius: '12px', padding: '24px', textAlign: 'center', color: '#8b949e', fontSize: '13px' }}>
                                No symbols allocated to this strategy. Configure in Profile.
                            </div>
                        ) : (
                            twinAllocations.map(alloc => (
                                <div key={alloc.symbol_id} style={{
                                    background: '#12141a',
                                    border: selectedTwinSymbolId === alloc.symbol_id ? '1px solid #3b82f6' : '1px solid #1e222b',
                                    borderRadius: '12px',
                                    padding: '16px',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '16px',
                                    transition: 'all 0.2s ease'
                                }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                        <div>
                                            <span style={{ fontSize: '10px', background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', padding: '2px 6px', borderRadius: '4px', fontWeight: 600, marginBottom: '6px', display: 'inline-block' }}>
                                                F&O
                                            </span>
                                            <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0, color: 'white' }}>{alloc.symbol_name}</h3>
                                        </div>
                                        <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: 'rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#6e7681" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                <polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/>
                                                <polyline points="16 7 22 7 22 13"/>
                                            </svg>
                                        </div>
                                    </div>
                                    
                                    <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '8px', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                                        <div>
                                            <div style={{ fontSize: '11px', color: '#8b949e', marginBottom: '2px' }}>Lot Size</div>
                                            <div style={{ fontSize: '13px', color: '#e5e7eb', fontWeight: 500 }}>{mockLotSizes[alloc.symbol_name] || '10'}</div>
                                        </div>
                                        <div style={{ textAlign: 'right' }}>
                                            <div style={{ fontSize: '11px', color: '#8b949e', marginBottom: '2px' }}>Margin Req.</div>
                                            <div style={{ fontSize: '13px', color: '#e5e7eb', fontWeight: 500 }}>₹{((alloc.capital_allocated || 150000)/100000).toFixed(1)}L</div>
                                        </div>
                                    </div>
                                    
                                    <button 
                                        onClick={(e) => {
                                            e.preventDefault();
                                            setSelectedTwinSymbolId(alloc.symbol_id);
                                            // Pre-select the instrument context so 'handleStartTradeSession' has it
                                            setSelectedInstrument({ id: alloc.symbol_id, symbol: alloc.symbol_name } as SymbolResult);
                                        }}
                                        style={{
                                            background: selectedTwinSymbolId === alloc.symbol_id ? '#3b82f6' : '#232c3e',
                                            color: 'white',
                                            border: 'none',
                                            padding: '10px 0',
                                            borderRadius: '8px',
                                            fontSize: '13px',
                                            fontWeight: 600,
                                            cursor: 'pointer',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            gap: '6px',
                                            transition: 'background 0.2s'
                                        }}
                                    >
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="none">
                                            <polygon points="5 3 19 12 5 21 5 3"/>
                                        </svg>
                                        Start Session
                                    </button>
                                </div>
                            ))
                        )}
                    </div>

                    {/* RIGHT PANEL: Live Session Panel */}
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '24px' }}>
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#3b82f6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
                                <line x1="9" y1="3" x2="9" y2="21"/>
                            </svg>
                            <h2 style={{ fontSize: '15px', fontWeight: 600, color: 'white', letterSpacing: '0.02em', margin: 0 }}>Live Session Panel</h2>
                        </div>

                        <div style={{ background: '#12141a', border: '1px solid #1e222b', borderRadius: '16px', padding: '32px', flex: 1, display: 'flex', flexDirection: 'column' }}>
                            
                            {!selectedTwinSymbolId || !isStrategyConfigured ? (
                                /* EMPTY STATE Placeholder */
                                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#8b949e' }}>
                                    <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: 'rgba(255,255,255,0.03)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '24px' }}>
                                        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#6e7681" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M10.5 4.5A7.5 7.5 0 0 0 3 12m10.5-7.5A7.5 7.5 0 0 1 21 12m-3 0a4.5 4.5 0 0 0-4.5-4.5m4.5 4.5A4.5 4.5 0 0 1 12 16.5m-3-4.5a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0ZM12 4.5V3m0 18v-1.5m7.5-7.5h1.5M3 12h1.5"/>
                                            <line x1="2" y1="2" x2="22" y2="22"/>
                                        </svg>
                                    </div>
                                    <h2 style={{ fontSize: '22px', fontWeight: 700, color: 'white', marginBottom: '12px' }}>No Active Session Today</h2>
                                    <p style={{ maxWidth: '420px', textAlign: 'center', lineHeight: 1.5, marginBottom: '32px', fontSize: '14px' }}>
                                        The trading engine is currently idle for {selectedTwinSymbolId ? 'this symbol' : 'the Breakout Master strategy'}. Initialize a session to begin real-time data processing and execute the strategy.
                                    </p>
                                    
                                    <div style={{ display: 'flex', gap: '16px' }}>
                                        <button 
                                            onClick={() => {
                                                if(selectedTwinSymbolId) handleStartTradeSession(selectedStrategyTab.strategy_id);
                                            }}
                                            style={{
                                                background: '#1d4ed8',
                                                color: 'white',
                                                border: 'none',
                                                padding: '12px 24px',
                                                borderRadius: '8px',
                                                fontSize: '14px',
                                                fontWeight: 600,
                                                cursor: selectedTwinSymbolId ? 'pointer' : 'not-allowed',
                                                opacity: selectedTwinSymbolId ? 1 : 0.5,
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: '8px',
                                                boxShadow: '0 4px 12px rgba(29, 78, 216, 0.3)'
                                            }}
                                        >
                                            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="none">
                                                <polygon points="5 3 19 12 5 21 5 3"/>
                                            </svg>
                                            Start Trading Session
                                        </button>
                                        
                                        <button style={{
                                            background: 'transparent',
                                            color: '#e5e7eb',
                                            border: '1px solid #30363d',
                                            padding: '12px 24px',
                                            borderRadius: '8px',
                                            fontSize: '14px',
                                            fontWeight: 500,
                                            cursor: 'pointer',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '8px'
                                        }}>
                                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                <circle cx="12" cy="12" r="10"/>
                                                <polyline points="12 6 12 12 16 14"/>
                                            </svg>
                                            View Logs
                                        </button>
                                    </div>
                                    
                                    <div style={{ marginTop: '24px', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#6e7681', background: 'rgba(255,255,255,0.02)', padding: '6px 12px', borderRadius: '16px' }}>
                                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <circle cx="12" cy="12" r="10"/>
                                            <line x1="12" y1="8" x2="12" y2="12"/>
                                            <line x1="12" y1="16" x2="12.01" y2="16"/>
                                        </svg>
                                        Last session closed yesterday at 15:30:00
                                    </div>
                                </div>
                            ) : (
                                /* SESSION ACTIVE STATE OVERVIEW */
                                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                                    <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: 'rgba(16, 185, 129, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '24px' }}>
                                        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <polyline points="20 6 9 17 4 12"></polyline>
                                        </svg>
                                    </div>
                                    <h2 style={{ fontSize: '22px', fontWeight: 700, color: 'white', marginBottom: '12px' }}>Trading Session is Active</h2>
                                    <p style={{ maxWidth: '420px', textAlign: 'center', lineHeight: 1.5, marginBottom: '32px', fontSize: '14px', color: '#8b949e' }}>
                                        The engine is currently calculating strike premiums and looking for breakout signals for {selectedTwinSymbolId}.
                                    </p>
                                    
                                    <button 
                                        onClick={() => router.push(`/automate/twin-pair/${selectedStrategyTab?.strategy_id}/${selectedTwinSymbolId}`)}
                                        style={{
                                            background: '#3b82f6',
                                            color: 'white',
                                            border: 'none',
                                            padding: '12px 24px',
                                            borderRadius: '8px',
                                            fontSize: '14px',
                                            fontWeight: 600,
                                            cursor: 'pointer',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '8px',
                                            boxShadow: '0 4px 12px rgba(59, 130, 246, 0.3)'
                                        }}
                                    >
                                        View Pipeline Details
                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <line x1="5" y1="12" x2="19" y2="12"></line>
                                            <polyline points="12 5 19 12 12 19"></polyline>
                                        </svg>
                                    </button>
                                </div>
                            )}

                        </div>
                    </div>
                    {/* Inject spin animation globally block if it doesn't exist */}
                    <style dangerouslySetInnerHTML={{__html: `
                        @keyframes spin { 100% { transform: rotate(360deg); } }
                    `}} />
                </div>
            );
        }

        // Catch-all empty state for active strategies we haven't built out full UI for yet

        return (
            <div className="auto-header-row">
                <div className="auto-header-titles">
                    <h1 className="auto-title">{selectedStrategyTab.name}</h1>
                    <p className="auto-subtitle">Coming Soon — The view for this active strategy is under construction.</p>
                </div>
            </div>
        );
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

    // Instrument configs for WebSocket market data (Grid)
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
        marketDataMap: gridMarketDataMap,
        isConnected: isGridMarketDataConnected,
        subscribe: subscribeGridMarketData,
    } = useMarketDataForOrders({
        instruments: instrumentsForMarketData,
        autoConnect: true,
        autoSubscribe: true,
        requestCode: 15, // Ticker
    });

    useEffect(() => {
        if (isGridMarketDataConnected && instrumentsForMarketData.length > 0) {
            const timer = setTimeout(() => subscribeGridMarketData(), 100);
            return () => clearTimeout(timer);
        }
    }, [isGridMarketDataConnected, instrumentsForMarketData.length, subscribeGridMarketData]);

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
                        {/* Hidden the Active Instrument Selector, left in DOM if needed later or removed completely */}

                        <div className="auto-sidebar-section">
                            <p className="auto-section-label" style={{ marginTop: '16px' }}>STRATEGIES</p>
                            <div className="auto-strategy-list">
                                {userStrategyInstances.length > 0 ? userStrategyInstances.map((instance: any, index: number) => {
                                    const isSelected = selectedStrategyTab?.id === instance.id;
                                    
                                    // Determine icon background based on index to mock different strategies
                                    let iconClass = 'icon-blue';
                                    let IconSvg = (
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>
                                        </svg>
                                    );
                                    if (index % 3 === 1) {
                                        iconClass = 'icon-purple';
                                        IconSvg = (
                                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline>
                                            </svg>
                                        );
                                    } else if (index % 3 === 2) {
                                        iconClass = 'icon-orange';
                                        IconSvg = (
                                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                <line x1="9" y1="3" x2="9" y2="21"></line>
                                                <rect x="7" y="8" width="4" height="8" rx="1"></rect>
                                                <line x1="15" y1="3" x2="15" y2="21"></line>
                                                <rect x="13" y="12" width="4" height="6" rx="1"></rect>
                                            </svg>
                                        );
                                    }

                                    const isActive = instance.status === 'ACTIVE';

                                    return (
                                        <button 
                                            key={instance.id} 
                                            className={`auto-strategy-item ${isSelected ? 'active' : ''}`}
                                            onClick={(e) => {
                                                e.preventDefault();
                                                setSelectedStrategyTab(instance);
                                            }}
                                            style={{ cursor: 'pointer', textAlign: 'left', background: isSelected ? 'rgba(255, 255, 255, 0.05)' : 'transparent', display: 'flex', alignItems: 'center', width: '100%', position: 'relative' }}
                                        >
                                            <div className="auto-strategy-item-content" style={{ display: 'flex', alignItems: 'center', width: '100%', gap: '12px' }}>
                                                <div className={`auto-strategy-icon ${iconClass}`}>
                                                    {IconSvg}
                                                </div>
                                                <div className="auto-strategy-info" style={{ flex: 1 }}>
                                                    <span className="auto-strategy-name">{instance.strategy_name}</span>
                                                    <span className="auto-strategy-desc">{instance.symbol_name}</span>
                                                </div>
                                                <div style={{
                                                    width: '8px',
                                                    height: '8px',
                                                    borderRadius: '50%',
                                                    background: isActive ? '#10b981' : '#f59e0b',
                                                    boxShadow: isActive ? '0 0 8px rgba(16, 185, 129, 0.6)' : 'none',
                                                    marginLeft: '12px',
                                                    flexShrink: 0
                                                }} title={isActive ? 'Active' : 'Paused'}></div>
                                            </div>
                                        </button>
                                    );
                                }) : (
                                    <div style={{ padding: '12px', fontSize: '13px', color: '#8b949e', textAlign: 'center' }}>
                                        No available strategies
                                    </div>
                                )}
                            </div>
                        </div>
                    </aside>

                    {/* ── Main Content ── */}
                    <main className="auto-main">
                        {renderStrategyContent()}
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
