export class SessionStatusDto {
    session_state: string;
    zone?: {
        high: number;
        low: number;
        width: number;
        trade_count: number;
    };
    strikes?: {
        ce: number;
        pe: number;
    };
    sl?: {
        ce: number;
        pe: number;
    };
}
