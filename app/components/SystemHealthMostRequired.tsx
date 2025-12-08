'use client';

import React from 'react';
import SystemHealthRow, { StatusType, Vital } from './SystemHealthRow';

interface MostRequiredItem {
    icon: string;
    title: string;
    status: StatusType;
    updatedAt: Date | null;
    vitals: Vital[];
    rawData?: any;
}

interface SystemHealthMostRequiredProps {
    items: MostRequiredItem[];
}

export default function SystemHealthMostRequired({
    items,
}: SystemHealthMostRequiredProps) {
    if (items.length === 0) {
        return null;
    }

    return (
        <div className="mb-6">
            <div className="mb-3">
                <h2
                    className="text-base font-bold"
                    style={{ color: '#E5E7EB' }}
                >
                    Most Required
                </h2>
                <p
                    className="text-sm font-medium mt-1"
                    style={{ color: '#94A3B8' }}
                >
                    Services requiring attention
                </p>
            </div>
            <div className="space-y-2">
                {items.map((item, index) => (
                    <div key={index} className="max-w-full">
                        <SystemHealthRow
                            icon={item.icon}
                            title={item.title}
                            status={item.status}
                            updatedAt={item.updatedAt}
                            vitals={item.vitals}
                            rawData={item.rawData}
                        />
                    </div>
                ))}
            </div>
        </div>
    );
}

