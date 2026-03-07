'use client';

import React from 'react';

export interface CustomLoaderProps {
    /**
     * Size of the loader
     * @default 'md'
     */
    size?: 'sm' | 'md' | 'lg';

    /**
     * Color of the loader bars. Defaults to the app's primary theme color.
     */
    color?: string;

    /**
     * Optional text to display below the loader.
     */
    text?: string;

    /**
     * Optional wrapper className
     */
    className?: string;
}

export default function CustomLoader({
    size = 'md',
    color = 'var(--primary-color, #3b82f6)',
    text,
    className = ''
}: CustomLoaderProps) {
    const sizeMap = {
        sm: { height: '16px', width: '3px', gap: '3px' },
        md: { height: '24px', width: '4px', gap: '4px' },
        lg: { height: '36px', width: '6px', gap: '6px' },
    };

    const { height, width, gap } = sizeMap[size];

    return (
        <div className={`custom-loader-wrapper ${className}`} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '12px' }}>
            <div className="dhan-loader-container" style={{ display: 'flex', alignItems: 'center', gap, height: sizeMap.lg.height }}>
                <div className="dhan-bar bar-1" style={{ width, backgroundColor: color }} />
                <div className="dhan-bar bar-2" style={{ width, backgroundColor: color }} />
                <div className="dhan-bar bar-3" style={{ width, backgroundColor: color }} />
                <div className="dhan-bar bar-4" style={{ width, backgroundColor: color }} />
            </div>

            {text && (
                <span style={{
                    color: 'var(--text-secondary, #cbd5e1)',
                    fontSize: size === 'sm' ? '0.75rem' : '0.875rem',
                    fontWeight: 500,
                    letterSpacing: '0.02em'
                }}>
                    {text}
                </span>
            )}

            <style>{`
                .dhan-loader-container {
                    position: relative;
                }
                .dhan-bar {
                    height: 100%;
                    border-radius: 4px;
                    animation: dhan-eq 1.2s ease-in-out infinite;
                    transform-origin: bottom;
                    box-shadow: 0 0 8px transparent;
                }
                /* Dhan-style staggered delay */
                .bar-1 { animation-delay: 0.0s; height: 60%; }
                .bar-2 { animation-delay: 0.2s; height: 100%; }
                .bar-3 { animation-delay: 0.4s; height: 80%; }
                .bar-4 { animation-delay: 0.6s; height: 60%; }
                
                @keyframes dhan-eq {
                    0%, 100% {
                        transform: scaleY(0.4);
                        opacity: 0.5;
                        box-shadow: 0 0 0px transparent;
                    }
                    50% {
                        transform: scaleY(1);
                        opacity: 1;
                        box-shadow: 0 0 10px var(--primary-color, rgba(59, 130, 246, 0.5));
                    }
                }
            `}</style>
        </div>
    );
}
