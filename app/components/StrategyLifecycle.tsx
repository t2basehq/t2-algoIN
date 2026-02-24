'use client';
import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';

export interface StrategyLifecycleProps {
    activeStep: number;
    direction?: string;
    zonePrice?: number | null;
    stageTimes?: Record<number, string>; // Maps index (0-5) to timestamp string
    signal?: {
        entry: number;
        sl: number;
        tgt: number;
    } | null;
    watchedZone?: string;
}

const BASE_STAGES = [
    { key: 'zone', num: 1, label: 'Zone Formed', sub: 'Monitoring Market', icon: '⬛' },
    { key: 'approach', num: 2, label: 'Price Approach', sub: 'Vol > 120% Avg', icon: '📈' },
    { key: 'breakout', num: 3, label: 'Breakout', sub: 'Confirmed', icon: '⚡' },
    { key: 'signal', num: 4, label: 'Signal Generated', icon: '📡' },
    { key: 'order', num: 5, label: 'Order Placed', sub: 'Executing...', icon: '🛒' },
    { key: 'exit', num: 6, label: 'Exit', sub: 'Pending', icon: '🏁' }
];

export default function StrategyLifecycle({ activeStep, direction = 'LONG', zonePrice, watchedZone, stageTimes = {}, signal }: StrategyLifecycleProps) {
    // Determine the theme glow based on direction (LONG = Green, SHORT = Red)
    // The mockup uses neon #00ffc8 effectively for LONG, but explicitly requests GREEN dots and #10b981 for TAKE TRADE.
    // Let's use #10b981 for LONG and #ef4444 for SHORT.
    const isShort = direction === 'SHORT';
    const themeColor = isShort ? '#ef4444' : '#10b981';
    
    // Per requirements: Border solid rgba(0,255,200,0.5), Glow 0 0 20px rgba(0,255,200,0.3).  
    // We dynamically adjust based on SHORT if needed, else match exact rgb(0, 255, 200).
    const borderGlow = isShort ? 'rgba(239, 68, 68, 0.5)' : 'rgba(0, 255, 200, 0.5)';
    const shadowGlow1 = isShort ? 'rgba(239, 68, 68, 0.3)' : 'rgba(0, 255, 200, 0.3)';
    const shadowGlow2 = isShort ? 'rgba(239, 68, 68, 0.15)' : 'rgba(0, 255, 200, 0.15)';

    // Fallback safe index if none active
    const safeActiveIdx = activeStep >= 0 ? activeStep : -1;

    // Dynamic step heading logic
    const getHeadingText = (step: number, dir: string, price: number | null | undefined, zoneType: string | undefined) => {
        let zoneStr = price ? ` (${price.toLocaleString('en-IN', { maximumFractionDigits: 1 })})` : '';
        if (zoneType && price) {
            zoneStr = ` (${zoneType} @ ${price.toLocaleString('en-IN', { maximumFractionDigits: 1 })})`;
        } else if (zoneType) {
            zoneStr = ` (${zoneType})`;
        }
        
        switch (step) {
            case 0: return `Waiting for Price to Approach Zone${zoneStr}`;
            case 1: return `Price Approaching - Waiting for Breakout${zoneStr}`;
            case 2: return `Breakout Detected - Waiting for Signal${zoneStr}`;
            case 3: return `Signal Generated - Direction: ${dir}${zoneStr}`;
            case 4: return `Order Placed in ${dir} Direction${zoneStr}`;
            case 5: return `Trade Executing / Exit Pending${zoneStr}`;
            default: return `Monitoring Market${zoneStr}`;
        }
    };

    return (
        <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '20px', padding: '10px 0', overflow: 'hidden' }}>
            {/* Header matches styling requested outside the flex container */}
            <h2 style={{ fontSize: '17px', fontWeight: 700, color: '#e6edf3', margin: '0', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '16px' }}>⬛</span> 
                Strategy Lifecycle: <span style={{ color: themeColor, marginLeft: '4px' }}>{getHeadingText(safeActiveIdx, direction, zonePrice, watchedZone)}</span>
            </h2>

            {/* Horizontal Flex Container */}
            <div style={{ 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'flex-start', /* Avoid hiding first card under absolute sidebars */
                gap: '0', /* Controlled by explicit connectors instead of just raw gap */
                width: '100%',
                overflowX: 'auto',
                padding: '24px 24px 24px 40px', /* Extra left padding to clear sidebar overlapping */
                minHeight: '260px' /* buffer for scale animations */
            }}>
                {BASE_STAGES.map((stage, idx) => {
                    const isActive = idx === safeActiveIdx;
                    
                    // Display formatting
                    let displaySub = stageTimes[idx] || stage.sub;
                    let displayLabel = stage.label;
                    if (stage.key === 'zone' && zonePrice) {
                        displayLabel = `Zone: ${zonePrice.toLocaleString('en-IN', { maximumFractionDigits: 1 })}`;
                    }

                    return (
                        <React.Fragment key={stage.key}>
                            <motion.div
                                layout
                                initial={false}
                            animate={{
                                width: isActive ? 280 : 160,
                                height: isActive ? 180 : 130,
                                opacity: isActive ? 1 : 0.4,
                                scale: isActive ? 1.05 : 0.95,
                                backgroundColor: isActive ? '#111827' : '#0f172a',
                                borderRadius: isActive ? 20 : 16,
                                borderColor: isActive ? borderGlow : 'transparent',
                                boxShadow: isActive 
                                    ? `0 0 20px ${shadowGlow1}, 0 0 40px ${shadowGlow2}`
                                    : 'none'
                            }}
                            transition={{ duration: 0.4, ease: "easeInOut" }}
                            style={{
                                position: 'relative',
                                display: 'flex',
                                flexDirection: 'column',
                                justifyContent: 'center',
                                alignItems: 'center',
                                borderStyle: 'solid',
                                borderWidth: isActive ? '1px' : '0px',
                                flexShrink: 0
                            }}
                        >
                            {/* Top Step Number Inner Layout */}
                            <motion.div layout style={{
                                position: 'absolute',
                                top: -12,
                                width: 24,
                                height: 24,
                                borderRadius: '50%',
                                backgroundColor: isActive || idx <= safeActiveIdx ? themeColor : '#1f2937',
                                color: (isActive || idx <= safeActiveIdx) ? '#000' : '#d1d5db',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: '11px',
                                fontWeight: 700,
                                zIndex: 10
                            }}>
                                {stage.num}
                            </motion.div>

                            <AnimatePresence mode="popLayout" initial={false}>
                                {isActive && stage.key === 'signal' ? (
                                    /* 
                                     * ACTIVE CARD FULL DESIGN (Signal Generated Spec)
                                     */
                                    <motion.div
                                        key="content-signal"
                                        initial={{ opacity: 0, scale: 0.9 }}
                                        animate={{ opacity: 1, scale: 1 }}
                                        exit={{ opacity: 0, scale: 0.9 }}
                                        transition={{ duration: 0.3 }}
                                        style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', padding: '24px' }}
                                    >
                                        {/* Top Section */}
                                        <div style={{ display: 'flex', alignItems: 'center', alignSelf: 'center', gap: '8px', marginBottom: 'auto' }}>
                                            <div style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: '#10b981' }} />
                                            <span style={{ fontSize: '13px', color: themeColor, fontWeight: 600, letterSpacing: '0.08em' }}>
                                                SIGNAL GENERATED
                                            </span>
                                        </div>

                                        {/* Middle Section (3 stats in row) */}
                                        <div style={{ display: 'flex', justifyContent: 'center', gap: '24px', margin: '20px 0' }}>
                                            <div style={{ textAlign: 'center' }}>
                                                <div style={{ fontSize: '12px', color: '#9ca3af', marginBottom: '4px' }}>ENTRY</div>
                                                <div style={{ fontSize: '18px', fontWeight: 600, color: '#fff' }}>{signal?.entry || '---'}</div>
                                            </div>
                                            <div style={{ textAlign: 'center' }}>
                                                <div style={{ fontSize: '12px', color: '#9ca3af', marginBottom: '4px' }}>SL</div>
                                                <div style={{ fontSize: '18px', fontWeight: 600, color: '#ef4444' }}>{signal?.sl || '---'}</div>
                                            </div>
                                            <div style={{ textAlign: 'center' }}>
                                                <div style={{ fontSize: '12px', color: '#9ca3af', marginBottom: '4px' }}>TGT</div>
                                                <div style={{ fontSize: '18px', fontWeight: 600, color: '#10b981' }}>{signal?.tgt || '---'}</div>
                                            </div>
                                        </div>

                                        {/* Bottom Section (Two buttons) */}
                                        <div style={{ display: 'flex', gap: '12px', marginTop: 'auto' }}>
                                            <button style={{ flex: 1, height: '40px', borderRadius: '8px', backgroundColor: '#10b981', color: '#fff', fontSize: '12px', fontWeight: 600, border: 'none', cursor: 'pointer' }}>
                                                TAKE TRADE
                                            </button>
                                            <button style={{ flex: 1, height: '40px', borderRadius: '8px', backgroundColor: '#1f2937', color: '#d1d5db', fontSize: '12px', fontWeight: 600, border: 'none', cursor: 'pointer' }}>
                                                SKIP
                                            </button>
                                        </div>
                                    </motion.div>
                                ) : (
                                    /* 
                                     * GENERIC/INACTIVE CARD LAYOUT
                                     */
                                    <motion.div
                                        key="content-basic"
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        exit={{ opacity: 0 }}
                                        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%', padding: '16px', gap: '8px', textAlign: 'center' }}
                                    >
                                        <div style={{ fontSize: isActive ? '32px' : '24px', letterSpacing: '0.05em', transition: 'all 0.4s ease', color: isActive || idx <= safeActiveIdx ? themeColor : '#e6edf3' }}>
                                            {stage.icon}
                                        </div>
                                        <div style={{ fontSize: isActive ? '18px' : '14px', fontWeight: 600, color: isActive || idx <= safeActiveIdx ? themeColor : '#e6edf3' }}>
                                            {displayLabel}
                                        </div>
                                        <div style={{ fontSize: isActive ? '12px' : '11px', color: '#6e7681' }}>
                                            {displaySub}
                                        </div>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </motion.div>

                        {/* Visual Connector Arrow Between Cards */}
                        {idx < BASE_STAGES.length - 1 && (
                            <div style={{
                                flex: 1, /* Stretch to completely touch the next card */
                                height: '3px',
                                minWidth: '16px',
                                backgroundColor: idx <= safeActiveIdx ? themeColor : '#30363d',
                                opacity: idx > safeActiveIdx ? 0.3 : 1, // Full opacity for active step's outgoing arrow
                                position: 'relative',
                                boxShadow: idx === safeActiveIdx ? `0 0 8px ${shadowGlow1}` : 'none',
                                flexShrink: 0
                            }}>
                                {(idx === safeActiveIdx || idx < safeActiveIdx) && (
                                    <div style={{
                                        position: 'absolute',
                                        right: '-1px', // Precisely touch the left border of the next card
                                        top: '-3px', // Center arrow 4px height vertically on 3px bar
                                        width: 0,
                                        height: 0,
                                        borderTop: '4px solid transparent',
                                        borderBottom: '4px solid transparent',
                                        borderLeft: `6px solid ${themeColor}`
                                    }} />
                                )}
                            </div>
                        )}
                    </React.Fragment>
                );
            })}
            </div>
        </div>
    );
}
