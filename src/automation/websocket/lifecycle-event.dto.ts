export class LifecycleEventDto {
    strategyId: string;
    symbol_id: string;
    stage: string;
    direction?: string;
    price?: number;
    zone?: number;
    timestamp: string;
    metadata?: any;
}
