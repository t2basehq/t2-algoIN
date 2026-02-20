'use client';

import Link from 'next/link';
import { useMarketData } from '../../hooks/useMarketData';
import { useKillSwitch } from '../../contexts/KillSwitchContext';
import Header from '../../components/Header';
import ConnectionBanner from '../../components/ConnectionBanner';
import '../detail.css';

// ─── Static instrument data (shared source of truth) ─────────────────────────
const INSTRUMENTS: Record<string, {
    id: string; abbr: string; name: string; exchange: string;
    price: string; change: string; changeType: 'up' | 'down' | 'neutral';
    status: string; statusType: string;
    vhZone: string; vlZone: string; vhPrice: string; vlPrice: string;
    position: number;
    currentPrice: number;
    distVH: string; distVL: string; clearedAt: string;
    entryPrice: number; slPrice: number; tgtPrice: number;
    lifecycle: 'signal' | 'order' | 'exit' | 'watching';
    trades: {
        time: string; signal: 'LONG' | 'SHORT' | 'PENDING';
        type: string; entry: string; exit: string;
        status: 'completed' | 'stopped' | 'pending';
        pnl: number;
    }[];
    realizedPnl: number; pnlPct: string; tradeCount: number; winRate: number;
    strategyParams: { qty: number; riskPerTrade: number; maxLossDay: number; trailingSL: string };
    alert?: string;
}> = {
    nifty50: {
        id: 'nifty50', abbr: 'NIF', name: 'NIFTY 50', exchange: 'NSE • INDEX',
        price: '19,456.85', change: '+0.8%', changeType: 'up',
        status: 'BOF Active', statusType: 'active',
        vhZone: '+0.2%', vlZone: '-0.5%', vhPrice: '19,500.00', vlPrice: '19,350.00', position: 85,
        currentPrice: 19456.85, distVH: '13.0 pts', distVL: '7.5 pts', clearedAt: '09:45 AM',
        entryPrice: 1142.5, slPrice: 1138.0, tgtPrice: 1151.0,
        lifecycle: 'signal',
        trades: [
            { time: '09:32:15', signal: 'LONG', type: 'Breakout', entry: '1,128.50', exit: '1,134.20', status: 'completed', pnl: 5700 },
            { time: '10:05:42', signal: 'SHORT', type: 'Reversal', entry: '1,136.00', exit: '1,137.50', status: 'stopped', pnl: -1500 },
            { time: '--:--:--', signal: 'PENDING', type: 'Breakout', entry: '--', exit: '--', status: 'pending', pnl: 0 },
        ],
        realizedPnl: 4200, pnlPct: '+0.85%', tradeCount: 2, winRate: 50,
        strategyParams: { qty: 1000, riskPerTrade: 2500, maxLossDay: -10000, trailingSL: '0.5%' },
        alert: 'Sector rotation detected. Pharma index showing weakness relative to Nifty 50.',
    },
    banknifty: {
        id: 'banknifty', abbr: 'BNF', name: 'BANKNIFTY', exchange: 'NSE • INDEX',
        price: '44,512.10', change: '-0.2%', changeType: 'down',
        status: 'Near Zone', statusType: 'near',
        vhZone: '+0.3%', vlZone: '-0.3%', vhPrice: '44,650.00', vlPrice: '44,380.00', position: 52,
        currentPrice: 44512.10, distVH: '22.0 pts', distVL: '18.5 pts', clearedAt: '10:02 AM',
        entryPrice: 44520.0, slPrice: 44380.0, tgtPrice: 44650.0,
        lifecycle: 'watching',
        trades: [
            { time: '09:15:00', signal: 'LONG', type: 'Breakout', entry: '44,200.00', exit: '44,400.00', status: 'completed', pnl: 4000 },
            { time: '--:--:--', signal: 'PENDING', type: 'Near Zone', entry: '--', exit: '--', status: 'pending', pnl: 0 },
        ],
        realizedPnl: 4000, pnlPct: '+0.45%', tradeCount: 1, winRate: 100,
        strategyParams: { qty: 500, riskPerTrade: 3000, maxLossDay: -15000, trailingSL: '0.3%' },
    },
    reliance: {
        id: 'reliance', abbr: 'REL', name: 'RELIANCE', exchange: 'NSE • EQ',
        price: '2,456.85', change: '+1.2%', changeType: 'up',
        status: 'BOF Active', statusType: 'active',
        vhZone: '+0.9%', vlZone: '-1.5%', vhPrice: '2,480.00', vlPrice: '2,420.00', position: 78,
        currentPrice: 2456.85, distVH: '5.0 pts', distVL: '9.0 pts', clearedAt: '09:30 AM',
        entryPrice: 2455.0, slPrice: 2440.0, tgtPrice: 2475.0,
        lifecycle: 'order',
        trades: [
            { time: '09:45:10', signal: 'LONG', type: 'Breakout', entry: '2,430.00', exit: '2,455.00', status: 'completed', pnl: 12500 },
            { time: '--:--:--', signal: 'PENDING', type: 'Fading', entry: '--', exit: '--', status: 'pending', pnl: 0 },
        ],
        realizedPnl: 12500, pnlPct: '+1.03%', tradeCount: 1, winRate: 100,
        strategyParams: { qty: 500, riskPerTrade: 7500, maxLossDay: -25000, trailingSL: '0.5%' },
    },
    infy: {
        id: 'infy', abbr: 'INF', name: 'INFY', exchange: 'NSE • EQ',
        price: '1,480.45', change: '0.0%', changeType: 'neutral',
        status: 'Idle', statusType: 'idle',
        vhZone: '+2.7%', vlZone: '-2.7%', vhPrice: '1,520.00', vlPrice: '1,440.00', position: 50,
        currentPrice: 1480.45, distVH: '39.55 pts', distVL: '40.45 pts', clearedAt: '--',
        entryPrice: 0, slPrice: 0, tgtPrice: 0,
        lifecycle: 'watching',
        trades: [],
        realizedPnl: 0, pnlPct: '0.00%', tradeCount: 0, winRate: 0,
        strategyParams: { qty: 750, riskPerTrade: 2000, maxLossDay: -8000, trailingSL: '0.4%' },
    },
    hdfcbank: {
        id: 'hdfcbank', abbr: 'HDF', name: 'HDFCBANK', exchange: 'NSE • EQ',
        price: '1,602.30', change: '+0.5%', changeType: 'up',
        status: 'Near Zone', statusType: 'near',
        vhZone: '+3.0%', vlZone: '-0.5%', vhPrice: '1,650.00', vlPrice: '1,595.00', position: 20,
        currentPrice: 1602.30, distVH: '47.70 pts', distVL: '7.30 pts', clearedAt: '09:55 AM',
        entryPrice: 1595.0, slPrice: 1585.0, tgtPrice: 1620.0,
        lifecycle: 'watching',
        trades: [
            { time: '10:10:05', signal: 'LONG', type: 'Near Zone', entry: '1,598.00', exit: '--', status: 'pending', pnl: 0 },
        ],
        realizedPnl: 0, pnlPct: '0.00%', tradeCount: 0, winRate: 0,
        strategyParams: { qty: 800, riskPerTrade: 4000, maxLossDay: -16000, trailingSL: '0.5%' },
        alert: 'Banking sector under pressure. FII selling observed in futures.',
    },
};

// ─── Lifecycle stages ─────────────────────────────────────────────────────────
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

export default function InstrumentDetailPage({ params }: { params: { id: string } }) {
    const { id } = params;
    const { connectionStatus } = useMarketData();
    const { isKilled } = useKillSwitch();

    const inst = INSTRUMENTS[id];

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
                            {/* Instrument header */}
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

                            {/* Strategy Lifecycle */}
                            <section className="det-lifecycle-section">
                                <h2 className="det-section-title">
                                    <span className="det-section-icon">⬛</span>
                                    Strategy Lifecycle: <span className="det-lifecycle-type">LONG</span>
                                </h2>
                                <div className="det-lifecycle-row">
                                    {STAGES.map((stage, i) => {
                                        const activeIdx = getActiveStage(inst.lifecycle);
                                        const isSignal = stage.key === 'signal' && inst.lifecycle === 'signal';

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
                                                            <div className="det-lc-label">{stage.label}</div>
                                                            {stage.sub && <div className="det-lc-sub">{stage.sub}</div>}
                                                        </>
                                                    )}
                                                </div>
                                                {i < STAGES.length - 1 && (
                                                    <div className={`det-lc-connector ${i < activeIdx ? 'conn-done' : 'conn-pending'}`} />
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
        </>
    );
}
