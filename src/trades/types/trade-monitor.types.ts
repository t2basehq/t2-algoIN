export interface ActiveTrade {
  tradeId: string;
  tradingSessionId: string;

  spotSecurityId: string;
  optionSecurityId: string;

  entryPremium: number;
  stopLossPremium: number;

  spotEntry: number;
  spotTarget: number;

  quantity: number;
  optionType: 'CE' | 'PE';
  transactionType: 'BUY' | 'SELL';
  dhanClientId: string;
}

export enum ExitReason {
  TARGET_HIT = 'TARGET_HIT',
  STOP_LOSS = 'STOP_LOSS',
  MANUAL_EXIT = 'MANUAL_EXIT',
  SESSION_CLOSED = 'SESSION_CLOSED'
}
