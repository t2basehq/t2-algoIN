'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMarketData } from '../hooks/useMarketData';
import { useKillSwitch } from '../contexts/KillSwitchContext';
import Header from '../components/Header';
import ConnectionBanner from '../components/ConnectionBanner';
import './automate.css';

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

const BOF_INSTRUMENTS = [
    {
        id: 'nifty50',
        abbr: 'NIF',
        name: 'NIFTY 50',
        exchange: 'NSE • INDEX',
        price: '19,456.85',
        change: '+0.8%',
        changeType: 'up',
        status: 'BOF Active',
        statusType: 'active',
        vhZone: '+0.2%',
        vlZone: '-0.5%',
        vhPrice: '19,500.00',
        vlPrice: '19,350.00',
        position: 85, // % along the VL→VH bar (near VH = higher)
        action: 'View Chart →',
    },
    {
        id: 'banknifty',
        abbr: 'BNF',
        name: 'BANKNIFTY',
        exchange: 'NSE • INDEX',
        price: '44,512.10',
        change: '-0.2%',
        changeType: 'down',
        status: 'Near Zone',
        statusType: 'near',
        vhZone: '+0.3%',
        vlZone: '-0.3%',
        vhPrice: '44,650.00',
        vlPrice: '44,380.00',
        position: 52,
        action: 'View Chart →',
    },
    {
        id: 'reliance',
        abbr: 'REL',
        name: 'RELIANCE',
        exchange: 'NSE • EQ',
        price: '2,456.85',
        change: '+1.2%',
        changeType: 'up',
        status: 'BOF Active',
        statusType: 'active',
        vhZone: '+0.9%',
        vlZone: '-1.5%',
        vhPrice: '2,480.00',
        vlPrice: '2,420.00',
        position: 78,
        action: 'View Chart →',
    },
    {
        id: 'infy',
        abbr: 'INF',
        name: 'INFY',
        exchange: 'NSE • EQ',
        price: '1,480.45',
        change: '0.0%',
        changeType: 'neutral',
        status: 'Idle',
        statusType: 'idle',
        vhZone: '+2.7%',
        vlZone: '-2.7%',
        vhPrice: '1,520.00',
        vlPrice: '1,440.00',
        position: 50,
        action: 'Details →',
    },
    {
        id: 'hdfcbank',
        abbr: 'HDF',
        name: 'HDFCBANK',
        exchange: 'NSE • EQ',
        price: '1,602.30',
        change: '+0.5%',
        changeType: 'up',
        status: 'Near Zone',
        statusType: 'near',
        vhZone: '+3.0%',
        vlZone: '-0.5%',
        vhPrice: '1,650.00',
        vlPrice: '1,595.00',
        position: 20,
        action: 'View Chart →',
    },
];

// ─── Sub-components ──────────────────────────────────────────────────────────

function InstrumentCard({ inst }: { inst: typeof BOF_INSTRUMENTS[0] }) {
    const abbrColors: Record<string, string> = {
        NIF: '#D4A017',
        BNF: '#D4A017',
        REL: '#4F46E5',
        INF: '#4F46E5',
        HDF: '#4F46E5',
    };

    return (
        <Link href={`/automate/${inst.id}`} className="auto-card" style={{ textDecoration: 'none', display: 'flex', flexDirection: 'column', gap: 14 }}>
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

            <div className="auto-card-price-row">
                <span className="auto-price">{inst.price}</span>
                <span className={`auto-change auto-change-${inst.changeType}`}>
                    {inst.changeType === 'up' ? '↑' : inst.changeType === 'down' ? '↓' : '–'}{' '}
                    {inst.change}
                </span>
            </div>

            {/* Zone bar */}
            <div className="auto-zone-bar-section">
                <div className="auto-zone-labels">
                    <span className="auto-zone-label zone-vh">VH ZONE <span className="zone-pct">{inst.vhZone}</span></span>
                    <span className="auto-zone-label zone-vl"><span className="zone-pct">{inst.vlZone}</span> VL Zone</span>
                </div>
                <div className="auto-zone-track">
                    <div
                        className={`auto-zone-indicator zone-indicator-${inst.statusType}`}
                        style={{ left: `${inst.position}%` }}
                    />
                </div>
                <div className="auto-zone-price-labels">
                    <span className="auto-vh-price">{inst.vhPrice}<br /><span className="auto-zone-tag">VH</span></span>
                    <span className="auto-vl-price">{inst.vlPrice}<br /><span className="auto-zone-tag">VL</span></span>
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

    const filteredInstruments = BOF_INSTRUMENTS.filter((inst) =>
        inst.name.toLowerCase().includes(searchQuery.toLowerCase())
    );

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
                                <div className="auto-title-group">
                                    <h1 className="auto-title">{activeEngine} Engine</h1>
                                    <span className="auto-active-badge">
                                        <span className="auto-active-dot" />
                                        Active
                                    </span>
                                </div>
                                <p className="auto-subtitle">
                                    {activeEngine === 'BOF'
                                        ? 'Automated Breakout & Fading Strategy Selector'
                                        : 'Exponential Moving Average Strategy Engine'}
                                </p>
                            </div>

                            {/* Search */}
                            <div className="auto-search-wrap">
                                <svg className="auto-search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <circle cx="11" cy="11" r="8" />
                                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                                </svg>
                                <input
                                    className="auto-search-input"
                                    type="text"
                                    placeholder="Search instrument (e.g. RELIANCE)..."
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                />
                                <kbd className="auto-search-kbd">⌘K</kbd>
                            </div>
                        </div>

                        {/* Instrument Cards Grid */}
                        <div className="auto-grid">
                            {filteredInstruments.length === 0 ? (
                                <div className="auto-empty">
                                    <p>No instruments match &ldquo;{searchQuery}&rdquo;</p>
                                </div>
                            ) : (
                                filteredInstruments.map((inst) => (
                                    <InstrumentCard key={inst.id} inst={inst} />
                                ))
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
