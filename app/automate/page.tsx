'use client';

import React, { useState, useEffect, useMemo, useRef, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMarketData } from '../hooks/useMarketData';
import {
    useMarketDataForOrders,
    InstrumentConfig,
} from '../hooks/useMarketDataForOrders';
import { MarketData } from '../hooks/useDhanMarketData';
import { useKillSwitch } from '../contexts/KillSwitchContext';
import Header from '../components/Header';
import ConnectionBanner from '../components/ConnectionBanner';
import ActiveTradeCard from '../components/ActiveTradeCard';
import TradeHistoryTimeline from '../components/TradeHistoryTimeline';
import { ZoneData } from './[id]/ClientPage'; // Import interface
import useSWR from 'swr';
import { toast } from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';
import { io, Socket } from 'socket.io-client';
import './automate.css';
import { apiFetch } from '../lib/apiClient';


const fetcher = (url: string) => apiFetch(url, { cache: 'no-store' }).then(r => r.json());
const authFetcher = ([url, token]: [string, string]) =>
    apiFetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }).then(r => {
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

function AutomatePageContent() {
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
    const searchParams = useSearchParams();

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

    // Fetch allowed symbols for the selected strategy
    const { data: strategySymbolsData } = useSWR(
        session?.access_token && selectedStrategyTab?.strategy_id
            ? [`/api/v1/admin/strategies/${selectedStrategyTab.strategy_id}/symbols`, session.access_token]
            : null,
        authFetcher,
        { revalidateOnFocus: false }
    );
    const strategySymbols = Array.isArray(strategySymbolsData) ? strategySymbolsData : (strategySymbolsData?.data || []);

    // Derive active session for Twin Pair Engine to fetch logs
    const sessionsList = Array.isArray(sessionsData) ? sessionsData : sessionsData?.data || [];
    const derivedTwinActiveSession = useMemo(() => {
        if (!selectedStrategyTab) return null;
        const isTwin = selectedStrategyTab.strategy_name?.toUpperCase().includes('TWIN') ||
            selectedStrategyTab.name?.toUpperCase().includes('TWIN') ||
            selectedStrategyTab.id === 'e3c544bd-41b6-4584-838d-ada4bc6601b2';

        if (!isTwin) return null;

        const strategyId = selectedStrategyTab.strategy_id;
        const symbolId = selectedTwinSymbolId || selectedStrategyTab.symbol_id;

        const activeFound = sessionsList.find((s: any) => {
            const rowSymbolId = typeof s.symbol_id === 'object' ? s.symbol_id?.id : s.symbol_id;
            const rowStrategyId = s.strategy_instance?.strategy_id || s.strategy_id;
            return rowSymbolId === symbolId && rowStrategyId === strategyId && (s.status === 'ACTIVE' || s.status === 'INITIAL');
        });

        console.log('[DEBUG Frontend SWR Mapping] strategyId:', strategyId, 'symbolId:', symbolId, 'activeFound:', activeFound?.id, 'list_length:', sessionsList.length);

        return activeFound;
    }, [selectedStrategyTab, selectedTwinSymbolId, sessionsList]);

    // Fetch active session's audit logs properly at top-level
    const { data: auditLogsData } = useSWR<{ success: boolean; data: any[] }>(
        derivedTwinActiveSession?.id && session?.access_token
            ? [`/api/v1/sessions/${derivedTwinActiveSession.id}/audit`, session.access_token]
            : null,
        authFetcher,
        { refreshInterval: 2000 } // Poll every 2s for live feel
    );
    const auditLogs = useMemo(() => auditLogsData?.data || [], [auditLogsData]);

    // Set default symbol when symbols list loads
    useEffect(() => {
        if (strategySymbols.length > 0 && !selectedTwinSymbolId) {
            const defaultSym = strategySymbols.find((s: any) => s.symbol_id === selectedStrategyTab?.symbol_id || s.id === selectedStrategyTab?.symbol_id) || strategySymbols[0];
            setSelectedTwinSymbolId(defaultSym.symbol_id || defaultSym.id);
        }
    }, [strategySymbols, selectedStrategyTab, selectedTwinSymbolId]);

    // Lot size edit states
    const [isEditingLots, setIsEditingLots] = useState(false);
    const [editLotSize, setEditLotSize] = useState<number>(1);
    const [isSavingLots, setIsSavingLots] = useState(false);

    // Custom instrument dropdown state
    const [isInstrumentDropdownOpen, setIsInstrumentDropdownOpen] = useState(false);

    // Default the selected tab to the first strategy instance if not set
    // Also keep the selected tab reference updated when the underlying data changes
    useEffect(() => {
        if (userStrategyInstances.length > 0) {
            const urlStrategyName = searchParams.get('strategy');
            
            if (!selectedStrategyTab) {
                // Determine if the URL passed a human readable strategy name (e.g. "Twin Pair" or "BOF")
                let initialTab = userStrategyInstances[0]; // fallback to first
                
                if (urlStrategyName) {
                    const matchedTab = userStrategyInstances.find((s: any) => 
                        s.strategy_name?.toUpperCase().includes(urlStrategyName.toUpperCase()) || 
                        s.strategy_id === urlStrategyName || 
                        s.id === urlStrategyName
                    );
                    if (matchedTab) {
                        initialTab = matchedTab;
                    }
                }
                
                setSelectedStrategyTab(initialTab);
                setSelectedTwinSymbolId(null);
            } else {
                // Update the existing reference to catch backend status changes
                const updatedTab = userStrategyInstances.find((s: any) => s.id === selectedStrategyTab.id);

                if (updatedTab && JSON.stringify(updatedTab) !== JSON.stringify(selectedStrategyTab)) {
                    setSelectedStrategyTab(updatedTab);
                } else if (!updatedTab) {
                    // It was removed/archived entirely
                    setSelectedStrategyTab(userStrategyInstances[0]);
                    setSelectedTwinSymbolId(null);
                }
            }
        } else if (userStrategyInstances.length === 0 && selectedStrategyTab) {
            setSelectedStrategyTab(null);
            setSelectedTwinSymbolId(null);
        }
    }, [userStrategyInstances, selectedStrategyTab, searchParams]);

    // Reset twin selected symbol and edit state when tab changes
    useEffect(() => {
        setSelectedTwinSymbolId(null);
        setIsEditingLots(false);
        if (selectedStrategyTab?.config?.lots_per_trade !== undefined) {
            setEditLotSize(selectedStrategyTab.config.lots_per_trade);
        } else {
            setEditLotSize(1);
        }
    }, [selectedStrategyTab]);

    const [automationSocket, setAutomationSocket] = useState<Socket | null>(null);

    // Initialize Automation Socket correctly
    useEffect(() => {
        if (!derivedTwinActiveSession) return;

        const protocol = window.location.protocol === 'https:' ? 'https:' : 'http:';
        const host = window.location.hostname;
        const port = window.location.port === '3001' ? ':3000' : (window.location.port ? `:${window.location.port}` : '');
        const socketUrl = `${protocol}//${host}${port}/automation`;

        const socketBaseUrl = socketUrl.includes('3001') ? socketUrl.replace(':3001', ':3000') : socketUrl;

        console.log("Connecting to specific automation engine WS:", socketBaseUrl);
        const socketInstance = io(socketBaseUrl, {
            transports: ['websocket', 'polling'],
            reconnection: true,
            reconnectionDelay: 1000,
            reconnectionDelayMax: 5000,
        });

        socketInstance.on('connect', () => {
            console.log("Automation WS connected, joining session room...", derivedTwinActiveSession.id);
            socketInstance.emit('subscribe_session', { session_id: derivedTwinActiveSession.id });
        });

        setAutomationSocket(socketInstance);

        return () => {
            socketInstance.disconnect();
        };
    }, [derivedTwinActiveSession?.id]);

    // Derive selectedInstrument implicitly from the active tab symbol_id
    const derivedSelectedInstrument = useMemo((): SymbolResult | null => {
        if (!selectedStrategyTab) return null;

        const isTwin = selectedStrategyTab.strategy_name?.toUpperCase().includes('TWIN') ||
            selectedStrategyTab.name?.toUpperCase().includes('TWIN') ||
            selectedStrategyTab.id === 'e3c544bd-41b6-4584-838d-ada4bc6601b2';

        const activeSymbolId = isTwin && selectedTwinSymbolId ? selectedTwinSymbolId : selectedStrategyTab.symbol_id;
        const matchingSym = isTwin && strategySymbols.find((s: any) => (s.symbol_id || s.id) === activeSymbolId);
        const symbolName = matchingSym ? (matchingSym.symbol_name || matchingSym.symbol?.symbol || matchingSym.symbol || selectedStrategyTab.symbol_name) : selectedStrategyTab.symbol_name;

        return {
            id: activeSymbolId,
            symbol: symbolName,
            // Mock other necessary fields if required by existing UI handlers
            exchange: 'NSE',
            automation_enabled: true
        } as SymbolResult;
    }, [selectedStrategyTab, selectedTwinSymbolId, strategySymbols]);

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
    const [sessionToStop, setSessionToStop] = useState<string | null>(null);

    const handleActivateTradeSession = async (strategyId: string) => {
        if (!selectedInstrument) return;
        setIsActivatingSession(true);
        try {
            const res = await apiFetch(`/api/v1/strategies/${strategyId}/activate`, {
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

    const handleStartTradeSession = async (strategyId: string, symbolIdOverride?: string) => {
        const symbolIdToUse = symbolIdOverride || selectedInstrument?.id;
        if (!symbolIdToUse) return;
        setIsStartingSession(true);
        try {
            const res = await apiFetch(`/api/v1/sessions/start`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${session?.access_token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ strategy_id: strategyId, symbol_id: symbolIdToUse })
            });

            if (res.ok) {
                toast.success('Trade session started!');
                mutateSessions(); // Refresh sessions data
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
            const res = await apiFetch(`/api/v1/sessions/stop/${sessionId}`, {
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
            setSessionToStop(null);
        }
    };

    const handleSaveLots = async () => {
        if (!selectedStrategyTab) return;
        setIsSavingLots(true);
        try {
            const res = await apiFetch(`/api/v1/strategies/instance/${selectedStrategyTab.instance_id}`, {
                method: 'PATCH',
                headers: {
                    Authorization: `Bearer ${session?.access_token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    config: { ...selectedStrategyTab.config, lots_per_trade: editLotSize }
                })
            });

            if (res.ok) {
                toast.success('Lot size updated!');
                setIsEditingLots(false);
                mutateUserInstances();
            } else {
                const err = await res.json();
                toast.error(err.message || 'Failed to update lot size');
            }
        } catch (e) {
            toast.error('Error updating lot size');
        } finally {
            setIsSavingLots(false);
        }
    };

    // ─── WebSocket State Hooks for TWIN Pair Active Session ───
    const [sessionLiveState, setSessionLiveState] = useState<string | null>(null);
    const [zoneLiveState, setZoneLiveState] = useState<{ high: number, low: number, width: number, trades: number } | null>(null);
    const [strikeLiveState, setStrikeLiveState] = useState<{ ce: number, pe: number } | null>(null);
    const [slLiveState, setSlLiveState] = useState<{ ce_sl: number, pe_sl: number } | null>(null);
    const [priceLiveState, setPriceLiveState] = useState<number | null>(null);

    // New UI State Management for Twin Pair Lifecycle UI
    const [uiMode, setUiMode] = useState<'PREPARATION' | 'TRADE_ACTIVE' | 'TRADE_CLOSED'>('PREPARATION');
    const [currentPrepStage, setCurrentPrepStage] = useState<string>('INITIALIZED');
    const [activeTrade, setActiveTrade] = useState<any | null>(null);
    const [closedTrades, setClosedTrades] = useState<any[]>([]);

    // Initial Status Fetcher mapped onto states
    useEffect(() => {
        const fetchInitialSessionState = async () => {
            if (!derivedTwinActiveSession) {
                setSessionLiveState(null);
                setZoneLiveState(null);
                setStrikeLiveState(null);
                setSlLiveState(null);
                setPriceLiveState(null);
                return;
            }

            try {
                const res = await fetch(`/api/v1/sessions/${derivedTwinActiveSession.id}/status`, {
                    headers: { 'Authorization': `Bearer ${session?.access_token}` }
                });

                if (res.ok) {
                    const data = await res.json();
                    if (data.session_state) setSessionLiveState(data.session_state);
                    if (data.zone) setZoneLiveState(data.zone);
                    if (data.strike_ce || data.strike_pe) {
                        setStrikeLiveState({
                            ce: data.strike_ce || 0,
                            pe: data.strike_pe || 0
                        });
                    }
                    if (data.sl_ce || data.sl_pe) {
                        setSlLiveState({
                            ce_sl: data.sl_ce || 0,
                            pe_sl: data.sl_pe || 0
                        });
                    }
                }
            } catch (err) {
                console.error("Failed to fetch initial session status", err);
            }
        };

        fetchInitialSessionState();
    }, [derivedTwinActiveSession?.id, session?.access_token]);

    // WebSocket Subscriber Hook
    useEffect(() => {
        if (!derivedTwinActiveSession || !automationSocket) return;

        const onSessionUpdate = (data: { state: string }) => setSessionLiveState(data.state);
        const onZoneUpdate = (data: any) => setZoneLiveState(data);
        const onStrikeUpdate = (data: { ce: number, pe: number }) => setStrikeLiveState(data);
        const onSlUpdate = (data: { ce_sl: number, pe_sl: number }) => setSlLiveState(data);
        const onPriceUpdate = (data: { price: number }) => setPriceLiveState(data.price);
        const onZoneTradeUpdate = (data: { trades: number }) => setZoneLiveState(prev => prev ? { ...prev, trades: data.trades } : null);

        // New lifecycle_update listener
        const onLifecycleUpdate = (data: any) => {
            console.log('Twin Pair Lifecycle Update:', data);
            const { type, payload } = data;

            if (type === 'SESSION_STATE' || type === 'ZONE_CREATED' || type === 'STRIKE_SELECTED' || type === 'PREMIUM_FETCHED' || type === 'SL_CALCULATED' || type === 'EXECUTION_PRECOMPUTED') {
                setUiMode('PREPARATION');
                setCurrentPrepStage(payload?.state || type);
            } else if (type === 'TRADE_CREATED') {
                setUiMode('TRADE_ACTIVE');
                setActiveTrade({
                    stage: 'ACTIVE',
                    direction: payload.direction || 'CE',
                    action: 'BUY',
                    entryTime: new Date().toLocaleTimeString(),
                    qty: payload.qty || 0,
                    pnl: 0
                });
            } else if (type === 'LTP_UPDATE' || type === 'ORDER_PLACED' || type === 'BOF_CONFIRMED') {
                setActiveTrade((prev: any) => prev ? {
                    ...prev,
                    stage: 'ACTIVE',
                    pnl: payload.pnl || prev.pnl,
                    entryPrice: payload.entry_price || prev.entryPrice,
                    currentPrice: payload.ltp || prev.currentPrice,
                    slHitPrice: payload.sl_price || prev.slHitPrice
                } : prev);
            } else if (type === 'TP_HIT' || type === 'SL_HIT' || type === 'TRADE_CLOSED') {
                setUiMode('TRADE_CLOSED');
                setActiveTrade((prev: any) => {
                    const updated = {
                        ...prev,
                        stage: type,
                        pnl: payload.pnl || prev?.pnl || 0,
                        exitTime: new Date().toLocaleTimeString()
                    };
                    setClosedTrades(history => [updated, ...history]);
                    return updated;
                });
            } else if (type === 'SEARCH_NEW_ZONE') {
                setUiMode('PREPARATION');
                setCurrentPrepStage('INITIALIZED');
                setActiveTrade(null);
            }
        };

        const onSessionLifecycleUpdate = (data: any) => {
            console.log('Explicit UI Lifecycle Sync Event:', data);
            const { lifecycle_state } = data;
            if (lifecycle_state === 'SEARCH_NEW_ZONE') {
                setUiMode('PREPARATION');
                setCurrentPrepStage('INITIALIZED');
            } else if (['SESSION_STARTED', 'INITIAL', 'INITIALIZED'].includes(lifecycle_state)) {
                setUiMode('PREPARATION');
                setCurrentPrepStage('INITIALIZED');
            } else if (lifecycle_state === 'ZONE_FOUND' || lifecycle_state === 'ZONE_CREATED') {
                setUiMode('PREPARATION');
                setCurrentPrepStage('ZONE_CREATED');
            } else if (lifecycle_state === 'STRIKE_SELECTED') {
                setUiMode('PREPARATION');
                setCurrentPrepStage('STRIKE_SELECTED');
            } else if (lifecycle_state === 'PREMIUM_FETCHED') {
                setUiMode('PREPARATION');
                setCurrentPrepStage('PREMIUM_FETCHED');
            } else if (lifecycle_state === 'SL_CALCULATED') {
                setUiMode('PREPARATION');
                setCurrentPrepStage('SL_CALCULATED');
            } else if (lifecycle_state === 'EXECUTION_PRECOMPUTED') {
                setUiMode('PREPARATION');
                setCurrentPrepStage('EXECUTION_PRECOMPUTED');
            } else if (lifecycle_state === 'BREAKOUT_DETECTED' || lifecycle_state === 'BREAKOUT_EVENT_PROCESSED' || lifecycle_state === 'TRADE_CREATED') {
                // When executing, the UI should light up the final stage
                setUiMode('PREPARATION');
                setCurrentPrepStage('WAITING_BREAKOUT');
            }
        };

        automationSocket.on('session_update', onSessionUpdate);
        automationSocket.on('zone_update', onZoneUpdate);
        automationSocket.on('strike_update', onStrikeUpdate);
        automationSocket.on('sl_update', onSlUpdate);
        automationSocket.on('price_update', onPriceUpdate);
        automationSocket.on('zone_trade_update', onZoneTradeUpdate);
        automationSocket.on('lifecycle_update', onLifecycleUpdate);
        automationSocket.on('session_lifecycle_update', onSessionLifecycleUpdate);

        return () => {
            automationSocket.off('session_update', onSessionUpdate);
            automationSocket.off('zone_update', onZoneUpdate);
            automationSocket.off('strike_update', onStrikeUpdate);
            automationSocket.off('sl_update', onSlUpdate);
            automationSocket.off('price_update', onPriceUpdate);
            automationSocket.off('zone_trade_update', onZoneTradeUpdate);
            automationSocket.off('lifecycle_update', onLifecycleUpdate);
            automationSocket.off('session_lifecycle_update', onSessionLifecycleUpdate);
        };
    }, [derivedTwinActiveSession?.id, automationSocket]);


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
            const res = await apiFetch(`/api/v1/automation/engine/${activeEngine.toLowerCase()}/${action}`, {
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
                                Head over to <Link href="/profile" style={{ color: '#58a6ff', textDecoration: 'none' }}>Profile → Active Strategies</Link> to reactivate it.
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
            const strategyId = selectedStrategyTab.strategy_id;
            const symbolId = selectedTwinSymbolId || selectedStrategyTab.symbol_id;

            // Sessions data might be an array or an object with a data property
            const sessionsList = Array.isArray(sessionsData) ? sessionsData : sessionsData?.data || [];

            const activeSession = derivedTwinActiveSession;
            const isSessionStopped = sessionsList.some((s: any) => {
                const rowStrategyId = s.strategy_instance?.strategy_id || s.strategy_id;
                return s.symbol_id === symbolId && rowStrategyId === strategyId && s.status === 'CLOSED';
            });

            const isActive = !!activeSession;
            const currentState = sessionLiveState || activeSession?.status || 'INITIAL';
            const isInitial = currentState === 'INITIAL';

            const currentStageIndex = [
                'INITIALIZED',
                'ZONE_CREATED',
                'STRIKE_SELECTED',
                'PREMIUM_FETCHED',
                'SL_CALCULATED',
                'EXECUTION_PRECOMPUTED',
                'WAITING_BREAKOUT'
            ].indexOf(currentPrepStage);

            const steps = [
                { label: 'INITIALIZED', status: currentStageIndex === 0 ? 'active' : 'completed' },
                { label: 'ZONE CREATED', status: currentStageIndex === 1 ? 'active' : (currentStageIndex > 1 ? 'completed' : 'pending') },
                { label: 'STRIKES PREPARED', status: currentStageIndex === 2 ? 'active' : (currentStageIndex > 2 ? 'completed' : 'pending') },
                { label: 'PREMIUM FETCHED', status: currentStageIndex === 3 ? 'active' : (currentStageIndex > 3 ? 'completed' : 'pending') },
                { label: 'SL COMPUTED', status: currentStageIndex === 4 ? 'active' : (currentStageIndex > 4 ? 'completed' : 'pending') },
                { label: 'EXECUTION READY', status: currentStageIndex === 5 ? 'active' : (currentStageIndex > 5 ? 'completed' : 'pending') },
                { label: 'BREAKOUT WAITING', status: currentStageIndex === 6 ? 'active' : (currentStageIndex > 6 ? 'completed' : 'pending') },
            ];

            return (
                <div style={{ padding: '16px 32px 32px 32px', display: 'flex', flexDirection: 'column', height: '100%' }}>

                    <div className="auto-header-row" style={{ marginBottom: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div className="auto-header-titles" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                <h1 className="auto-title" style={{ fontSize: '24px', fontWeight: 800, color: 'white', margin: 0, letterSpacing: '-0.02em' }}>Twin Pair Engine</h1>
                                <Link 
                                    href={`/statistics/${encodeURIComponent(selectedStrategyTab.strategy_name || selectedStrategyTab.name || 'Twin Pair')}`}
                                    style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        padding: '8px',
                                        background: 'rgba(255, 255, 255, 0.05)',
                                        border: '1px solid rgba(255, 255, 255, 0.1)',
                                        borderRadius: '6px',
                                        color: '#c9d1d9',
                                        textDecoration: 'none',
                                        transition: 'all 0.2s ease'
                                    }}
                                    onMouseEnter={(e) => {
                                        e.currentTarget.style.background = 'rgba(255, 255, 255, 0.1)';
                                        e.currentTarget.style.color = '#fff';
                                    }}
                                    onMouseLeave={(e) => {
                                        e.currentTarget.style.background = 'rgba(255, 255, 255, 0.05)';
                                        e.currentTarget.style.color = '#c9d1d9';
                                    }}
                                    title="Detailed Statistics"
                                >
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <line x1="18" y1="20" x2="18" y2="10"></line>
                                        <line x1="12" y1="20" x2="12" y2="4"></line>
                                        <line x1="6" y1="20" x2="6" y2="14"></line>
                                    </svg>
                                </Link>
                            </div>
                            <p className="auto-subtitle" style={{ fontSize: '14px', color: '#8b949e', margin: 0 }}>Real-time zone monitoring and automated strike premium computation.</p>
                        </div>
                        {selectedStrategyTab.status === 'ACTIVE' && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px', position: 'relative' }}>
                                    <span style={{ fontSize: '10px', fontWeight: 800, color: '#6e7681', letterSpacing: '0.06em' }}>INSTRUMENT</span>

                                    <div
                                        onClick={() => !isActive && setIsInstrumentDropdownOpen(!isInstrumentDropdownOpen)}
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '6px',
                                            background: isInstrumentDropdownOpen ? 'rgba(255, 255, 255, 0.05)' : 'transparent',
                                            border: '1px solid',
                                            borderColor: isInstrumentDropdownOpen ? 'rgba(255, 255, 255, 0.1)' : 'transparent',
                                            borderRadius: '6px',
                                            padding: '4px 8px',
                                            color: '#c9d1d9',
                                            fontSize: '13px',
                                            fontWeight: 600,
                                            fontFamily: 'monospace',
                                            cursor: isActive ? 'not-allowed' : 'pointer',
                                            opacity: isActive ? 0.6 : 1,
                                            transition: 'all 0.2s ease',
                                            userSelect: 'none'
                                        }}
                                    >
                                        <span>
                                            {strategySymbols.find((s: any) => (s.symbol_id || s.id) === selectedTwinSymbolId)?.symbol_name ||
                                                strategySymbols.find((s: any) => (s.symbol_id || s.id) === selectedTwinSymbolId)?.symbol?.symbol ||
                                                selectedStrategyTab.symbol_name}
                                        </span>
                                        <svg
                                            width="12"
                                            height="12"
                                            viewBox="0 0 24 24"
                                            fill="none"
                                            stroke="currentColor"
                                            strokeWidth="2"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            style={{
                                                transform: isInstrumentDropdownOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                                                transition: 'transform 0.2s ease',
                                                color: '#8b949e'
                                            }}
                                        >
                                            <polyline points="6 9 12 15 18 9"></polyline>
                                        </svg>
                                    </div>

                                    {isInstrumentDropdownOpen && !isActive && (
                                        <>
                                            {/* Invisible overlay to close dropdown when clicking outside */}
                                            <div
                                                style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 40 }}
                                                onClick={() => setIsInstrumentDropdownOpen(false)}
                                            />
                                            <div
                                                style={{
                                                    position: 'absolute',
                                                    top: '100%',
                                                    right: 0,
                                                    marginTop: '4px',
                                                    background: '#161b22',
                                                    border: '1px solid #30363d',
                                                    borderRadius: '8px',
                                                    padding: '4px',
                                                    minWidth: '140px',
                                                    boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
                                                    zIndex: 50,
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    gap: '2px'
                                                }}
                                            >
                                                {strategySymbols.map((sym: any) => {
                                                    const val = sym.symbol_id || sym.id;
                                                    const isSelected = val === selectedTwinSymbolId;
                                                    const label = sym.symbol_name || sym.symbol?.symbol || sym.symbol || 'Unknown Symbol';

                                                    return (
                                                        <div
                                                            key={val}
                                                            onClick={() => {
                                                                setSelectedTwinSymbolId(val);
                                                                setIsInstrumentDropdownOpen(false);
                                                            }}
                                                            onMouseEnter={(e) => e.currentTarget.style.background = '#21262d'}
                                                            onMouseLeave={(e) => e.currentTarget.style.background = isSelected ? 'rgba(56, 139, 253, 0.1)' : 'transparent'}
                                                            style={{
                                                                padding: '6px 10px',
                                                                borderRadius: '4px',
                                                                fontSize: '13px',
                                                                fontFamily: 'monospace',
                                                                fontWeight: isSelected ? 600 : 500,
                                                                color: isSelected ? '#58a6ff' : '#c9d1d9',
                                                                background: isSelected ? 'rgba(56, 139, 253, 0.1)' : 'transparent',
                                                                cursor: 'pointer',
                                                                display: 'flex',
                                                                alignItems: 'center',
                                                                justifyContent: 'space-between',
                                                                transition: 'background 0.1s'
                                                            }}
                                                        >
                                                            {label}
                                                            {isSelected && (
                                                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                                                                    <polyline points="20 6 9 17 4 12"></polyline>
                                                                </svg>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                                {strategySymbols.length === 0 && (
                                                    <div style={{ padding: '6px 10px', fontSize: '13px', fontFamily: 'monospace', color: '#8b949e', textAlign: 'center' }}>
                                                        {selectedStrategyTab.symbol_name}
                                                    </div>
                                                )}
                                            </div>
                                        </>
                                    )}
                                </div>

                                <div style={{ width: '1px', height: '24px', background: '#30363d' }}></div>

                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '2px' }}>
                                    <span style={{ fontSize: '10px', fontWeight: 800, color: '#6e7681', letterSpacing: '0.06em' }}>LOT SIZE</span>
                                    {isEditingLots && selectedStrategyTab.state === 'DRAFT' ? (
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                            <input
                                                type="number"
                                                min="1"
                                                value={editLotSize}
                                                onChange={(e) => setEditLotSize(parseInt(e.target.value) || 1)}
                                                style={{
                                                    width: '50px',
                                                    background: '#0d1117',
                                                    border: '1px solid #58a6ff',
                                                    borderRadius: '4px',
                                                    color: '#fff',
                                                    fontSize: '13px',
                                                    padding: '2px 6px',
                                                    outline: 'none',
                                                    textAlign: 'right'
                                                }}
                                                autoFocus
                                            />
                                            <button
                                                onClick={handleSaveLots}
                                                disabled={isSavingLots}
                                                style={{ background: 'transparent', border: 'none', color: '#10b981', cursor: isSavingLots ? 'not-allowed' : 'pointer', padding: '0' }}
                                                title="Save"
                                            >
                                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                                            </button>
                                            <button
                                                onClick={() => {
                                                    setIsEditingLots(false);
                                                    setEditLotSize(selectedStrategyTab.config?.lots_per_trade || 1);
                                                }}
                                                style={{ background: 'transparent', border: 'none', color: '#f87171', cursor: 'pointer', padding: '0' }}
                                                title="Cancel"
                                            >
                                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                                            </button>
                                        </div>
                                    ) : (
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                            <span style={{ fontSize: '13px', fontFamily: 'monospace', color: '#c9d1d9', fontWeight: 500 }}>
                                                {selectedStrategyTab.config?.lots_per_trade || 1}
                                            </span>
                                            {selectedStrategyTab.state === 'DRAFT' && !isActive ? (
                                                <button
                                                    onClick={() => setIsEditingLots(true)}
                                                    style={{ background: 'transparent', border: 'none', color: '#8b949e', cursor: 'pointer', padding: '0', display: 'flex' }}
                                                    title="Edit Lot Size"
                                                >
                                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                                                </button>
                                            ) : (
                                                <span title="Read-only when session is active or not in draft" style={{ color: '#6e7681', display: 'flex' }}>
                                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                                                </span>
                                            )}
                                        </div>
                                    )}
                                </div>

                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    {activeSession ? (
                                        <button
                                            onClick={() => setSessionToStop(activeSession.id)}
                                            disabled={isStoppingSession}
                                            style={{
                                                background: 'rgba(248, 113, 113, 0.1)',
                                                color: '#f87171',
                                                border: '1px solid rgba(248, 113, 113, 0.4)',
                                                padding: '6px 16px',
                                                borderRadius: '8px',
                                                fontSize: '13px',
                                                fontWeight: 600,
                                                cursor: isStoppingSession ? 'not-allowed' : 'pointer',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                transition: 'all 0.2s'
                                            }}
                                        >
                                            {isStoppingSession ? 'Stopping...' : 'End Session'}
                                        </button>
                                    ) : (
                                        <button
                                            onClick={() => handleStartTradeSession(strategyId, symbolId)}
                                            disabled={isStartingSession}
                                            style={{
                                                background: 'rgba(16, 185, 129, 0.1)',
                                                color: '#10b981',
                                                border: '1px solid rgba(16, 185, 129, 0.4)',
                                                padding: '6px 16px',
                                                borderRadius: '8px',
                                                fontSize: '13px',
                                                fontWeight: 600,
                                                cursor: isStartingSession ? 'not-allowed' : 'pointer',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                opacity: isStartingSession ? 0.7 : 1,
                                                transition: 'all 0.2s'
                                            }}
                                        >
                                            {isStartingSession ? 'Starting...' : 'Start Session'}
                                        </button>
                                    )}
                                </div>

                                {isActive ? (
                                    <div className="system-status-pill system-active">
                                        <span className="dot" />
                                        <span className="text">System Active</span>
                                    </div>
                                ) : (
                                    <div className="system-status-pill system-idle">
                                        <span className="dot" />
                                        <span className="text">System Idle</span>
                                    </div>
                                )}
                            </div>
                        )}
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
                                Head over to <Link href="/profile" style={{ color: '#58a6ff', textDecoration: 'none' }}>Profile → Active Strategies</Link> to reactivate it.
                            </p>
                        </div>
                    )}

                    {selectedStrategyTab.status === 'ACTIVE' && (
                        isActive ? (
                            <>
                                <div className="lifecycle-pipeline">
                                    <div className="pipeline-track-container">
                                        {/* Track Wrapper */}
                                        <div style={{ position: 'absolute', top: '16px', left: '60px', right: '60px', height: '4px' }}>
                                            {/* Background Line */}
                                            <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, background: '#1e222b', borderRadius: '2px' }}></div>

                                            {/* Active Fill Line */}
                                            <div style={{
                                                position: 'absolute',
                                                top: 0,
                                                left: 0,
                                                bottom: 0,
                                                background: 'linear-gradient(90deg, #10b981, #10b981)',
                                                borderRadius: '2px',
                                                transition: 'width 0.5s cubic-bezier(0.4, 0, 0.2, 1)',
                                                boxShadow: '0 0 10px rgba(16, 185, 129, 0.4)',
                                                width: `${Math.max(0, (steps.findIndex(s => s.status === 'active') === -1 ? (steps.every(s => s.status === 'completed') ? steps.length - 1 : steps.lastIndexOf(steps.slice().reverse().find(s => s.status === 'completed') as any)) : steps.findIndex(s => s.status === 'active')) / (steps.length - 1)) * 100}%`
                                            }}></div>
                                        </div>

                                        {/* Pipeline Nodes */}
                                        <div className="pipeline-nodes">
                                            {steps.map((step, index) => {
                                                const isCompleted = step.status === 'completed';
                                                const isActiveNode = step.status === 'active';
                                                const isPending = step.status === 'pending';

                                                let nodeClass = 'node-pending';
                                                if (isCompleted) nodeClass = 'node-completed';
                                                if (isActiveNode) nodeClass = 'node-active';

                                                return (
                                                    <div key={index} className="pipeline-step">
                                                        <div className={`pipeline-node ${nodeClass}`}>
                                                            {isCompleted && (
                                                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                                                                    <polyline points="20 6 9 17 4 12" />
                                                                </svg>
                                                            )}
                                                            {isActiveNode && (
                                                                <svg className="spin-animation" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ animation: 'spin 2s linear infinite' }}>
                                                                    <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.59-9.21l5.63-2.19" />
                                                                </svg>
                                                            )}
                                                            {isPending && (
                                                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#6e7681" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                                    <path d="M5 22h14M5 2h14l-7-8 7-8v-2H5v2l7 8-7 8v2z" />
                                                                </svg>
                                                            )}
                                                        </div>
                                                        <div className={`pipeline-label-text ${nodeClass}-text`}>
                                                            {step.label}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                </div>

                                {/* Active Trade Feature injected below exact old UI */}
                                {(uiMode === 'TRADE_ACTIVE' || uiMode === 'TRADE_CLOSED') && activeTrade && (
                                    <div style={{ marginTop: '24px' }}>
                                        <ActiveTradeCard trade={activeTrade} />
                                    </div>
                                )}

                                {/* Trade History Feature injected below active trade */}
                                <div style={{ marginTop: '24px' }}>
                                    <TradeHistoryTimeline trades={closedTrades} />
                                </div>

                                {/* --- NEW DASHBOARD COMPONENTS --- */}
                                <div className="dashboard-wrapper">

                                    <div className="dashboard-top-row">
                                        {/* Panel 1: Current Status */}
                                        <div className="status-panel">
                                            <div className="panel-header-flex">
                                                <div className="panel-title">CURRENT STATUS</div>
                                                <div className="panel-price-box">
                                                    <div className="price-label">Current Price</div>
                                                    <div className="price-value">{priceLiveState ? formatLtp(priceLiveState) : '---.--'}</div>
                                                </div>
                                            </div>

                                            <div className="scanning-pill" style={{
                                                color: currentState === 'BREAKOUT_DETECTED' ? '#10b981' : '#d2a819',
                                                border: `1px solid ${currentState === 'BREAKOUT_DETECTED' ? 'rgba(16, 185, 129, 0.3)' : 'rgba(210, 168, 25, 0.3)'}`,
                                                background: currentState === 'BREAKOUT_DETECTED' ? 'rgba(16, 185, 129, 0.05)' : 'rgba(210, 168, 25, 0.05)'
                                            }}>
                                                <span className="dot" style={{
                                                    background: currentState === 'BREAKOUT_DETECTED' ? '#10b981' : '#d2a819',
                                                    boxShadow: `0 0 4px ${currentState === 'BREAKOUT_DETECTED' ? '#10b981' : '#d2a819'}`
                                                }}></span>
                                                {currentState.replace(/_/g, ' ')}
                                            </div>

                                            <div className="zone-detected-card">
                                                <div className="card-header">
                                                    <div className="card-title">
                                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#58a6ff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2" /></svg>
                                                        {zoneLiveState ? 'Zone Detected' : 'Awaiting Zone'}
                                                    </div>
                                                </div>
                                                <div className="card-grid">
                                                    <div className="grid-item">
                                                        <div className="grid-label">Zone High</div>
                                                        <div className="grid-value">{zoneLiveState?.high ? formatLtp(zoneLiveState.high) : '---.--'}</div>
                                                    </div>
                                                    <div className="grid-item">
                                                        <div className="grid-label">Zone Low</div>
                                                        <div className="grid-value">{zoneLiveState?.low ? formatLtp(zoneLiveState.low) : '---.--'}</div>
                                                    </div>
                                                    <div className="grid-item">
                                                        <div className="grid-label">Zone Width</div>
                                                        <div className="grid-value">{zoneLiveState?.width ? `${zoneLiveState.width.toFixed(2)} pts` : '-- pts'}</div>
                                                    </div>
                                                    <div className="grid-item">
                                                        <div className="grid-label">Trades in Zone</div>
                                                        <div className="grid-value">{zoneLiveState?.trades || 0}/2</div>
                                                    </div>
                                                </div>
                                                <div className="card-divider"></div>

                                                <div className="card-section">
                                                    <div className="grid-label">Strike Selected</div>
                                                    <div className="grid-value">
                                                        {strikeLiveState?.ce ? `CE ${strikeLiveState.ce}` : 'CE ---'}
                                                        <span className="separator">|</span>
                                                        {strikeLiveState?.pe ? `PE ${strikeLiveState.pe}` : 'PE ---'}
                                                    </div>
                                                </div>

                                                <div className="card-divider"></div>

                                                <div className="card-section" style={{ marginBottom: '8px' }}>
                                                    <div className="grid-label">Calculated SL</div>
                                                    <div className="grid-value sl-value">
                                                        {slLiveState?.ce_sl ? `CE SL: ${formatLtp(slLiveState.ce_sl)}` : 'CE SL: ---.--'}
                                                        <span className="separator">|</span>
                                                        {slLiveState?.pe_sl ? `PE SL: ${formatLtp(slLiveState.pe_sl)}` : 'PE SL: ---.--'}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Panel 2: Execution Terminal */}
                                        <div className="terminal-panel">
                                            <div className="terminal-header">
                                                <div className="terminal-title">
                                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8b949e" strokeWidth="2"><polyline points="4 17 10 11 4 5" /><line x1="12" y1="19" x2="20" y2="19" /></svg>
                                                    EXECUTION TERMINAL
                                                </div>
                                                <div className="terminal-dots">
                                                    <span></span><span></span><span></span>
                                                </div>
                                            </div>
                                            <div className="terminal-body" style={{ display: 'flex', flexDirection: 'column-reverse' }}>
                                                {[...auditLogs].reverse().slice(0, 20).map((log: any, i: number) => {
                                                    const date = new Date(log.created_at);
                                                    const timeStr = date.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });

                                                    let lineClass = "term-line";
                                                    if (log.level === 'ERROR' || log.level === 'WARNING') lineClass += " warning";
                                                    else if (log.level === 'SUCCESS' || log.event_type.includes('DETECTED') || log.event_type.includes('INITIALIZED')) lineClass += " success";

                                                    return (
                                                        <div key={log.id || i} className={lineClass}>
                                                            <span>[{timeStr}]</span> {log.event_type}: {log.message}
                                                        </div>
                                                    );
                                                })}
                                                <div className="term-line success">Establishing secure connection to broker API... OK</div>
                                                <div className="term-line success">T2 Execution Environment v2.4.1</div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Panel 3: Session Event Feed */}
                                    <div className="event-feed-panel">
                                        <div className="feed-header">
                                            <div className="feed-title">
                                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8b949e" strokeWidth="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" /></svg>
                                                Session Event Feed
                                            </div>
                                        </div>

                                        <div className="feed-list">
                                            {auditLogs.length > 0 ? (
                                                auditLogs.map((log: any, i: number) => {
                                                    // Format timestamp
                                                    const date = new Date(log.created_at);
                                                    const timeStr = date.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });

                                                    // Determine CSS classes based on log level or event type
                                                    let itemClass = "feed-item";
                                                    let isWarning = log.level === 'WARNING' || log.level === 'ERROR' || log.event_type.includes('ERROR');
                                                    let isSuccess = log.level === 'SUCCESS' || log.event_type.includes('DETECTED') || log.event_type.includes('FOUND');

                                                    if (isWarning) itemClass += " warning";
                                                    else if (isSuccess) itemClass += " highlight-blue";

                                                    // Replace raw UUID with human readable symbol name if present
                                                    const displayMessage = selectedInstrument?.symbol && log.message.includes(selectedInstrument.id)
                                                        ? log.message.replace(selectedInstrument.id, selectedInstrument.symbol)
                                                        : log.message;

                                                    return (
                                                        <div key={log.id || i} className={itemClass}>
                                                            <div className="feed-time">{timeStr}</div>
                                                            <div className="feed-content">
                                                                <div className="feed-title-highlight">{displayMessage}</div>
                                                                <div className="feed-desc" style={{ fontSize: '11px', color: 'rgba(255,255,255,0.4)', marginTop: '2px' }}>{log.event_type.replace(/_/g, ' ')}</div>
                                                            </div>
                                                        </div>
                                                    );
                                                })
                                            ) : (
                                                <div className="feed-item">
                                                    <div className="feed-time">--:--:--</div>
                                                    <div className="feed-content">
                                                        <div className="feed-desc" style={{ color: '#8b949e' }}>No events recorded for this session yet. Start the session to begin monitoring.</div>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </>
                        ) : (
                            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#8b949e', marginTop: '64px' }}>
                                <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom: '16px', opacity: 0.5 }}>
                                    <circle cx="12" cy="12" r="10"></circle>
                                    <polyline points="12 6 12 12 16 14"></polyline>
                                </svg>
                                <h2 style={{ fontSize: '20px', fontWeight: 600, color: 'white', marginBottom: '8px' }}>No Active Session</h2>
                                <p style={{ maxWidth: '400px', textAlign: 'center', lineHeight: 1.5 }}>
                                    Click on "Start Session" to begin monitoring the twin pair and computing automated strike premium.
                                </p>
                            </div>
                        )
                    )}

                    <style dangerouslySetInnerHTML={{
                        __html: `
                        @keyframes spin { 100% { transform: rotate(360deg); } }
                        
                        .system-status-pill {
                            padding: 6px 16px;
                            border-radius: 20px;
                            font-size: 13px;
                            font-weight: 600;
                            display: flex;
                            align-items: center;
                            justify-content: center;
                            gap: 8px;
                        }
                        .system-status-pill.system-active {
                            background: rgba(16, 185, 129, 0.1);
                            color: #10b981;
                            border: 1px solid rgba(16, 185, 129, 0.2);
                        }
                        .system-status-pill.system-active .dot {
                            width: 6px;
                            height: 6px;
                            border-radius: 50%;
                            background: currentColor;
                            box-shadow: 0 0 6px currentColor;
                        }

                        .system-status-pill.system-idle {
                            background: rgba(255, 255, 255, 0.05);
                            color: #8b949e;
                            border: 1px solid rgba(255, 255, 255, 0.1);
                        }
                        .node-completed-text { color: #fff; }
                        .node-active-text { color: #60a5fa; text-shadow: 0 0 10px rgba(59,130,246,0.3); }
                        .node-pending-text { color: #6e7681; }

                        .dashboard-wrapper { margin-top: 24px; display: flex; flex-direction: column; gap: 16px; width: 100%; flex: 1; min-height: 0; }
                        .dashboard-top-row { display: flex; gap: 16px; width: 100%; flex-shrink: 0; }
                        .status-panel, .terminal-panel, .event-feed-panel { background: #0d1117; border: 1px solid #30363d; border-radius: 8px; padding: 16px; box-sizing: border-box; }
                        .status-panel { flex: 1.2; display: flex; flex-direction: column; gap: 16px; }
                        .terminal-panel { flex: 1; display: flex; flex-direction: column; padding: 0; overflow: hidden; }
                        
                        .panel-header-flex { display: flex; justify-content: space-between; align-items: flex-start; }
                        .panel-title { font-size: 11px; font-weight: 700; color: #8b949e; letter-spacing: 0.05em; text-transform: uppercase; }
                        .price-label { font-size: 11px; color: #8b949e; text-align: right; margin-bottom: 4px; }
                        .price-value { font-size: 24px; font-weight: 700; color: #fff; font-family: monospace; }
                        
                        .scanning-pill { align-self: flex-start; display: inline-flex; align-items: center; gap: 8px; padding: 4px 10px; border-radius: 20px; border: 1px solid rgba(210, 168, 25, 0.3); color: #d2a819; font-size: 12px; font-weight: 600; background: rgba(210, 168, 25, 0.05); }
                        .scanning-pill .dot { width: 6px; height: 6px; border-radius: 50%; background: #d2a819; box-shadow: 0 0 4px #d2a819; }
                        
                        .zone-detected-card { background: #161b22; border: 1px solid #30363d; border-radius: 6px; padding: 16px; margin-top: 8px; }
                        .card-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
                        .card-title { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; color: #58a6ff; }
                        .card-time { font-size: 11px; color: #8b949e; }
                        .card-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 16px; }
                        .grid-label { font-size: 11px; color: #8b949e; margin-bottom: 4px; }
                        .grid-value { font-size: 16px; font-weight: 600; color: #fff; font-family: monospace; }
                        .card-divider { height: 1px; background: rgba(255, 255, 255, 0.05); margin: 12px 0; }
                        .card-section { display: flex; flex-direction: column; gap: 4px; }
                        .separator { color: #30363d; margin: 0 8px; font-weight: 300; }
                        .sl-value { color: #f87171; }
                        
                        .terminal-header { display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; border-bottom: 1px solid #30363d; background: #0d1117; }
                        .terminal-title { display: flex; align-items: center; gap: 8px; font-size: 11px; font-weight: 700; color: #8b949e; letter-spacing: 0.05em; text-transform: uppercase; }
                        .terminal-dots { display: flex; gap: 4px; }
                        .terminal-dots span { width: 6px; height: 6px; border-radius: 50%; background: #30363d; }
                        .terminal-dots span:nth-child(1) { background: #161b22; } .terminal-dots span:nth-child(2) { background: #21262d; } .terminal-dots span:nth-child(3) { background: #30363d; }
                        
                        .terminal-body { padding: 16px; background: #05080f; flex: 1; font-family: monospace; font-size: 12px; line-height: 1.6; overflow-y: auto; }
                        .term-line { color: #8b949e; }
                        .term-line span { color: #58a6ff; }
                        .term-line.success { color: #10b981; }
                        .term-line.warning, .term-line .warning { color: #d2a819; }
                        
                        .event-feed-panel { flex: 1; display: flex; flex-direction: column; padding: 0; min-height: 0; }
                        .feed-header { display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; border-bottom: 1px solid #30363d; background: #0d1117; flex-shrink: 0; }
                        .feed-title { display: flex; align-items: center; gap: 8px; font-size: 11px; font-weight: 700; color: #8b949e; letter-spacing: 0.05em; text-transform: uppercase; }
                        .feed-tabs { display: flex; gap: 16px; }
                        .feed-tab { font-size: 12px; color: #8b949e; cursor: pointer; font-weight: 500; } .feed-tab.active { color: #fff; }
                        .feed-list { display: flex; flex-direction: column; background: #0d1117; flex: 1; overflow-y: auto; }
                        .feed-item { display: flex; padding: 12px 16px; gap: 24px; border-bottom: 1px solid #161b22; }
                        .feed-item:last-child { border-bottom: none; }
                        .feed-item.warning { background: rgba(210, 168, 25, 0.05); border-left: 2px solid #d2a819; }
                        .feed-item.highlight-blue { background: rgba(88, 166, 255, 0.05); border-left: 2px solid #58a6ff; }
                        .feed-time { font-family: monospace; font-size: 12px; color: #6e7681; min-width: 65px; margin-top: 2px; }
                        .feed-content { flex: 1; }
                        .feed-title-highlight { font-size: 13px; font-weight: 600; margin-bottom: 4px; }
                        .feed-item.warning .feed-title-highlight { color: #d2a819; }
                        .feed-item.highlight-blue .feed-title-highlight { color: #58a6ff; }
                        .feed-desc { font-size: 13px; color: #c9d1d9; line-height: 1.5; }

                        .auto-fab { background: #6366f1 !important; color: white !important; border: none !important; box-shadow: 0 4px 12px rgba(99, 102, 241, 0.4) !important; border-radius: 20px !important; font-weight: 600 !important; cursor: pointer; }
                        .auto-fab:hover { background: #4f46e5 !important; }
                        
                        @media (max-width: 1024px) {
                            .dashboard-top-row { flex-direction: column; }
                        }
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

                const response = await apiFetch(`${apiBaseUrl}/api/v1/market/symbols?q=${encodeURIComponent(searchQuery)}`);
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
            price: hasMarketData ? '...' : '...',
            change: '–',
            changeType: 'neutral',
            status: symbol.automation_enabled ? 'Active' : 'Idle',
            statusType: symbol.automation_enabled ? 'active' : 'idle',
            vhZone: '+1.0%',
            vlZone: '-1.0%',
            vhPrice: '...',
            vlPrice: '...',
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
                            <p className="auto-section-label" style={{ marginTop: '16px' }}>STRATEGIES ACTIVE</p>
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
                    </svg>
                    Configure Algo
                </button>

                {sessionToStop && (
                    <div className="modal-overlay" style={{
                        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
                        backgroundColor: 'rgba(0, 0, 0, 0.75)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        zIndex: 9999, backdropFilter: 'blur(4px)'
                    }}>
                        <div className="modal-content" style={{
                            background: 'var(--bg-card)',
                            border: '1px solid var(--border-color)',
                            borderRadius: '12px',
                            padding: '2rem',
                            maxWidth: '400px',
                            width: '100%',
                            boxShadow: '0 20px 40px rgba(0,0,0,0.5)'
                        }}>
                            <h3 style={{ marginTop: 0, marginBottom: '1rem', color: 'var(--text-primary)' }}>End Session Confirmation</h3>
                            <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem', lineHeight: '1.5' }}>
                                Are you sure you want to end this active trading session? Any open positions may require manual intervention.
                            </p>
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
                                <button
                                    onClick={() => setSessionToStop(null)}
                                    disabled={isStoppingSession}
                                    style={{
                                        padding: '8px 16px', borderRadius: '6px', border: '1px solid var(--border-color)',
                                        background: 'transparent', color: 'var(--text-primary)', cursor: 'pointer'
                                    }}
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={() => handleStopTradeSession(sessionToStop)}
                                    disabled={isStoppingSession}
                                    style={{
                                        padding: '8px 16px', borderRadius: '6px', border: 'none',
                                        background: 'var(--danger-color)', color: '#fff', cursor: 'pointer',
                                        fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px'
                                    }}
                                >
                                    {isStoppingSession ? 'Stopping...' : 'Confirm End Session'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </>
    );
}

export default function AutomatePage() {
    return (
        <Suspense fallback={<div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>Loading Automation Engine...</div>}>
            <AutomatePageContent />
        </Suspense>
    );
}
