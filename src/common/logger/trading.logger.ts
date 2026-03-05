import { Logger as NestLogger, Injectable } from '@nestjs/common';

@Injectable()
export class TradingLogger extends NestLogger {
    constructor() {
        super('TradingEngine');
    }

    /**
     * Standard block for tracking the start of any discrete Pipeline Stage 
     */
    static logStepStart(step: string, data?: any) {
        if (data) {
           NestLogger.log(`[ENGINE START] ${step} | ${JSON.stringify(data)}`, 'TradingEngine');
        } else {
           NestLogger.log(`[ENGINE START] ${step}`, 'TradingEngine');
        }
    }

    /**
     * Standard block confirming successful completion of a Pipeline Stage
     */
    static logStepSuccess(step: string, data?: any) {
        if (data) {
           NestLogger.log(`[ENGINE SUCCESS] ${step} | ${JSON.stringify(data)}`, 'TradingEngine');
        } else {
           NestLogger.log(`[ENGINE SUCCESS] ${step}`, 'TradingEngine');
        }
    }

    /**
     * Standard block tracking a hard failure in a Pipeline Stage 
     */
    static logStepError(step: string, error: any, data?: any) {
        let meta = data ? `| ${JSON.stringify(data)} ` : '';
        NestLogger.error(`[ENGINE ERROR] ${step} ${meta}`, error?.stack || error, 'TradingEngine');
    }

    /**
     * Miscellaneous structured log (e.g. tracking Redis lock acquirement without starting a broad 'Stage')
     */
    static logInfo(message: string, data?: any) {
        if (data) {
           NestLogger.log(`[ENGINE] ${message} | ${JSON.stringify(data)}`, 'TradingEngine');
        } else {
           NestLogger.log(`[ENGINE] ${message}`, 'TradingEngine');
        }
    }
}
