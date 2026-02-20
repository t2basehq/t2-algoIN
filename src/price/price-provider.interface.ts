export type Tick = {
    symbolId: string;
    price: number;
    timestamp: number;
};

export interface IPriceProvider {
    start(symbolId: string): void;
    stop(): void;
    onTick(callback: (tick: Tick) => void): void;
}
