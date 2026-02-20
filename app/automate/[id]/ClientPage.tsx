'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMarketData } from '../../hooks/useMarketData';
import { useKillSwitch } from '../../contexts/KillSwitchContext';
import Header from '../../components/Header';
import ConnectionBanner from '../../components/ConnectionBanner';
import '../detail.css';
import { INSTRUMENTS } from './data';
import AddZoneModal from './AddZoneModal';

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
                                        <button className="det-az-add-btn" onClick={() => setIsAddZoneOpen(true)}>
                                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg> 
                                            Add Zone
                                        </button>
                                    </div>
                                    <div className="det-az-updated">
                                        Updated: 10:42:15 AM
                                    </div>
                                </div>
                                
                                <div className="det-az-cards">
                                    {/* Card 1: Red */}
                                    <div className="det-az-card az-card-red">
                                        <div className="det-az-card-header">
                                            <span className="det-az-card-title">BOF TRIGGERED ZONE</span>
                                            <span className="det-az-badge badge-red">PROXIMITY</span>
                                        </div>
                                        <div className="det-az-card-body">
                                            <div className="det-az-val">1,155.50</div>
                                            <div className="det-az-card-footer">
                                                <div className="det-az-dist">Dist: 13.0 pts</div>
                                                <div className="det-az-limit-wrap">
                                                    <svg width="24" height="16" viewBox="0 0 24 16" fill="none">
                                                        <line x1="0" y1="8" x2="20" y2="8" stroke="#f85149" strokeOpacity="0.4" strokeWidth="2" />
                                                        <line x1="20" y1="2" x2="20" y2="14" stroke="#f85149" strokeWidth="2" />
                                                    </svg>
                                                    <span className="det-az-limit-text">VH Limit</span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Card 2: Green */}
                                    <div className="det-az-card az-card-green">
                                        <div className="det-az-card-header">
                                            <span className="det-az-card-title">V - LOW (ZONE)</span>
                                            <span className="det-az-badge badge-green">PROXIMITY</span>
                                        </div>
                                        <div className="det-az-card-body">
                                            <div className="det-az-val">1,135.00</div>
                                            <div className="det-az-card-footer">
                                                <div className="det-az-dist">Dist: 7.5 pts</div>
                                                <div className="det-az-limit-wrap">
                                                    <svg width="24" height="16" viewBox="0 0 24 16" fill="none">
                                                        <path d="M12 2L12 10M12 10L9 7M12 10L15 7" stroke="#3fb950" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                                                        <line x1="4" y1="14" x2="20" y2="14" stroke="#3fb950" strokeOpacity="0.4" strokeWidth="2" />
                                                    </svg>
                                                    <span className="det-az-limit-text">VL Limit</span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Card 3: Grey */}
                                    <div className="det-az-card az-card-grey">
                                        <div className="det-az-card-header">
                                            <span className="det-az-card-title">BOF TRIGGERED ZONE</span>
                                            <span className="det-az-badge badge-grey">BROKEN</span>
                                        </div>
                                        <div className="det-az-card-body">
                                            <div className="det-az-val text-strike">1,128.00</div>
                                            <div className="det-az-card-footer">
                                                <div className="det-az-cleared">Cleared at 09:45 AM</div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Card 4: Range (Purple) */}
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
            {inst && (
                <AddZoneModal 
                    isOpen={isAddZoneOpen} 
                    onClose={() => setIsAddZoneOpen(false)} 
                    instrumentName={inst.name || id.toUpperCase()} 
                />
            )}
        </>
    );
}
