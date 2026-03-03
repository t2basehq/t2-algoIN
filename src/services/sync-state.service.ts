import { Injectable, Logger } from '@nestjs/common';

export interface InstrumentSyncState {
  running: boolean;
  startedAt: Date | null;
  completedAt: Date | null;
  processedSymbols: number;
  totalSymbols: number;
  currentSymbol: string | null;
  triggeredBy: 'CRON' | 'MANUAL' | null;
  durationMs: number | null;
}

@Injectable()
export class SyncStateService {
    private readonly logger = new Logger(SyncStateService.name);

    private state: InstrumentSyncState = {
        running: false,
        startedAt: null,
        completedAt: null,
        processedSymbols: 0,
        totalSymbols: 0,
        currentSymbol: null,
        triggeredBy: null,
        durationMs: null
    };

    getState(): InstrumentSyncState {
        // Return a copy to prevent external mutation
        return { ...this.state };
    }

    startSync(triggeredBy: 'CRON' | 'MANUAL', totalSymbols: number) {
        if (this.state.running) {
            this.logger.warn('Attempted to start sync while already running');
            return false;
        }

        this.state = {
            running: true,
            startedAt: new Date(),
            completedAt: null,
            processedSymbols: 0,
            totalSymbols,
            currentSymbol: null,
            triggeredBy,
            durationMs: null
        };
        
        return true;
    }

    updateProgress(currentSymbol: string, processedSymbols: number) {
        if (!this.state.running) return;
        this.state.currentSymbol = currentSymbol;
        this.state.processedSymbols = processedSymbols;
    }

    finishSync() {
        if (!this.state.running) return;
        
        const now = new Date();
        const start = this.state.startedAt ? this.state.startedAt.getTime() : now.getTime();
        
        this.state.running = false;
        this.state.completedAt = now;
        this.state.durationMs = now.getTime() - start;
    }

    failSync() {
        if (!this.state.running) return;

        const now = new Date();
        const start = this.state.startedAt ? this.state.startedAt.getTime() : now.getTime();

        this.state.running = false;
        this.state.completedAt = now;
        this.state.durationMs = now.getTime() - start;
    }
}
