'use client';
import React from 'react';
import { motion } from 'framer-motion';

export interface PreparationTimelineProps {
  currentStage: string;
}

const PREP_STAGES = [
  { key: 'INITIALIZED', label: 'INITIALIZED' },
  { key: 'ZONE_CREATED', label: 'ZONE CREATED' },
  { key: 'STRIKES_PREPARED', label: 'STRIKES PREPARED' },
  { key: 'PREMIUM_FETCHED', label: 'PREMIUM FETCHED' },
  { key: 'SL_COMPUTED', label: 'SL COMPUTED' },
  { key: 'EXECUTION_PRECOMPUTED', label: 'EXECUTION PRECOMPUTED' },
  { key: 'BREAKOUT_WAITING', label: 'BREAKOUT WAITING' }
];

export default function PreparationTimeline({ currentStage }: PreparationTimelineProps) {
  // Find index of current stage to light up past stages
  const activeIdx = PREP_STAGES.findIndex(s => s.key === currentStage);
  
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '20px', background: '#0d1117', borderRadius: '12px', border: '1px solid #30363d' }}>
      <h3 style={{ color: '#c9d1d9', fontSize: '14px', margin: 0, fontWeight: 600 }}>Strategy Preparation Pipeline</h3>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', position: 'relative' }}>
        {/* Background line */}
        <div style={{ position: 'absolute', top: '14px', left: '10px', right: '10px', height: '2px', background: '#30363d', zIndex: 0 }} />
        
        {/* Active Line */}
        {activeIdx > 0 && (
           <motion.div 
             initial={{ width: 0 }}
             animate={{ width: `${(activeIdx / (PREP_STAGES.length - 1)) * 100}%` }}
             style={{ position: 'absolute', top: '14px', left: '10px', height: '2px', background: '#2dd4bf', zIndex: 1 }}
           />
        )}

        {PREP_STAGES.map((stage, idx) => {
          const isCompleted = idx <= activeIdx;
          const isActive = idx === activeIdx;

          return (
            <div key={stage.key} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', zIndex: 2, gap: '8px', width: '100px' }}>
              <motion.div
                 animate={{
                   scale: isActive ? 1.2 : 1,
                   backgroundColor: isCompleted ? '#2dd4bf' : '#161b22',
                   borderColor: isCompleted ? '#2dd4bf' : '#30363d',
                 }}
                 style={{ 
                   width: '30px', 
                   height: '30px', 
                   borderRadius: '50%', 
                   border: '2px solid',
                   display: 'flex',
                   alignItems: 'center',
                   justifyContent: 'center',
                   color: isCompleted ? '#000' : '#8b949e',
                   fontSize: '12px',
                   fontWeight: 700
                 }}
              >
                {isCompleted ? '✓' : idx + 1}
              </motion.div>
              <span style={{ fontSize: '11px', color: isCompleted ? '#c9d1d9' : '#8b949e', textAlign: 'center', fontWeight: isActive ? 600 : 400 }}>
                {stage.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
