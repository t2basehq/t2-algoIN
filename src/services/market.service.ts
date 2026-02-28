/**
 * Market Service - Business logic for market operations
 */

import { Injectable, HttpException, HttpStatus } from '@nestjs/common';
import { config } from '../config/config.js';
import { SupabaseService } from './supabase.service.js';
import { logger } from '../utils/logger.js';
import {
    SearchInstrumentsRequestDto,
    InstrumentDataDto,
} from '../common/dto/instrument-search.dto.js';
import { dhanFetch } from '../utils/rate-limiter.js';
import { OptionContract } from '../common/types/database.types.js';

@Injectable()
export class MarketService {
  private marketConfig = config.market;
  private lastLoggedStatus: boolean | null = null;

  constructor(
    private readonly supabaseService: SupabaseService,
  ) {}

  /**
   * Get current market status
   */
  getMarketStatus() {
    const now = new Date();
    const istTime = this.getISTTime(now);
    const isOpen = this.isMarketOpen(istTime);
    const isPreMarket = this.isPreMarket(istTime);

    const status = {
      exchange: this.marketConfig.exchange,
      timezone: this.marketConfig.timezone,
      marketOpen: this.marketConfig.marketOpen,
      marketClose: this.marketConfig.marketClose,
      isOpen,
      isPreMarket,
      currentTime: istTime.toISOString(),
      istTime: istTime.toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
      }),
    };

    // Log to database if status changed (market opened/closed)
    if (this.lastLoggedStatus !== null && this.lastLoggedStatus !== isOpen) {
      this.logMarketStatusToDatabase(status);
    }
    this.lastLoggedStatus = isOpen;

    return status;
  }

  /**
   * Log market status to Supabase database
   */
  private async logMarketStatusToDatabase(status: ReturnType<typeof this.getMarketStatus>) {
    if (!this.supabaseService || !this.supabaseService.isDatabaseConnected()) {
      return;
    }

    try {
      await this.supabaseService.logMarketStatus({
        exchange: status.exchange,
        is_open: status.isOpen,
        current_time: status.currentTime,
        ist_time: status.istTime,
        market_open_time: status.marketOpen,
        market_close_time: status.marketClose,
      });

      // Also log as system event
      await this.supabaseService.logSystemEvent({
        event_type: status.isOpen ? 'market_open' : 'market_close',
        message: `Market ${status.isOpen ? 'opened' : 'closed'} at ${status.istTime}`,
        metadata: {
          exchange: status.exchange,
          ist_time: status.istTime,
        },
      });
    } catch (error) {
      // Silently fail - don't break the API if database logging fails
      console.error('Failed to log market status to database:', error);
    }
  }

  /**
   * Get IST time from UTC
   */
  getISTTime(date: Date = new Date()): Date {
    return new Date(
      date.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }),
    );
  }

  /**
   * Check if market is currently open
   * Market is only open Monday to Friday (weekdays) during market hours
   */
  isMarketOpen(date: Date): boolean {
    // Check if it's a weekday (Monday = 1, Friday = 5)
    const dayOfWeek = date.getDay();
    const isWeekday = dayOfWeek >= 1 && dayOfWeek <= 5;
    
    if (!isWeekday) {
      return false; // Market is closed on weekends
    }

    // Check if current time is within market hours
    const hours = date.getHours();
    const minutes = date.getMinutes();
    const time = hours * 60 + minutes;
    const openTime = this.parseTime(this.marketConfig.marketOpen);
    const closeTime = this.parseTime(this.marketConfig.marketClose);
    return time >= openTime && time < closeTime;
  }

  /**
   * Check if current time is within pre-market hours
   * Pre-market: 9:00 AM - 9:15 AM IST (Monday to Friday)
   */
  isPreMarket(date: Date): boolean {
    // Check if it's a weekday (Monday = 1, Friday = 5)
    const dayOfWeek = date.getDay();
    const isWeekday = dayOfWeek >= 1 && dayOfWeek <= 5;
    
    if (!isWeekday) {
      return false; // Pre-market only on weekdays
    }

    // Pre-market hours: 9:00 AM - 9:15 AM IST
    const hours = date.getHours();
    const minutes = date.getMinutes();
    const time = hours * 60 + minutes;
    const preMarketOpen = this.parseTime('09:00');
    const preMarketClose = this.parseTime('09:15');
    return time >= preMarketOpen && time < preMarketClose;
  }

  /**
   * Parse time string (HH:MM) to minutes
   */
  parseTime(timeStr: string): number {
    const [hours, minutes] = timeStr.split(':').map(Number);
    return hours * 60 + minutes;
  }

  /**
   * Get time until market open/close
   */
  getTimeUntilMarketChange() {
    const now = this.getISTTime();
    const isOpen = this.isMarketOpen(now);

    if (isOpen) {
      const closeTime = this.parseTime(this.marketConfig.marketClose);
      const currentTime = now.getHours() * 60 + now.getMinutes();
      const minutesUntilClose = closeTime - currentTime;
      return {
        action: 'close',
        minutes: minutesUntilClose,
      };
    } else {
      const openTime = this.parseTime(this.marketConfig.marketOpen);
      const currentTime = now.getHours() * 60 + now.getMinutes();
      let minutesUntilOpen = openTime - currentTime;

      // If market closed for the day, calculate for next day
      if (minutesUntilOpen < 0) {
        minutesUntilOpen = 24 * 60 + minutesUntilOpen;
      }

      return {
        action: 'open',
        minutes: minutesUntilOpen,
      };
    }
  }

  /**
   * Search and filter instruments from DhanHQ using user's profile token
   */
  async searchInstruments(
    userId: string,
    exchangeSegment: string,
    filters: SearchInstrumentsRequestDto,
  ): Promise<InstrumentDataDto[]> {
    if (!userId) {
      throw new HttpException(
        'User ID is required to fetch instruments.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    // Get user's profile to retrieve access token
    const profile = await this.supabaseService.getProfile(userId);

    if (!profile || !profile.dhan_access_token) {
      throw new HttpException(
        'DhanHQ access token not found. Please set your credentials in the profile settings.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const accessToken = profile.dhan_access_token;

    try {
      const apiUrl = `${config.dhan.baseUrl}/v2/instrument/${exchangeSegment}`;
      console.log(`Fetching instruments from DhanHQ for user ${userId}: ${apiUrl}`);
      

      const response = await dhanFetch(apiUrl, {
        method: 'GET',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
          'access-token': accessToken,
        },
      });

      if (!response.ok) {
        const errorText = await response.text();
        logger.error(
          `DhanHQ API error: ${response.status} - ${errorText}`,
        );
        throw new HttpException(
          `DhanHQ API error: ${response.status} - ${errorText}`,
          HttpStatus.BAD_GATEWAY,
        );
      }

      // Check content type before parsing
      const contentType = response.headers.get('content-type') || '';
      let responseData: any;

      if (contentType.includes('application/json')) {
        // Parse as JSON
        responseData = await response.json();
      } else if (contentType.includes('text/csv') || contentType.includes('text/plain')) {
        // Handle CSV response
        const csvText = await response.text();
        logger.warn('DhanHQ API returned CSV format, parsing...');
        responseData = this.parseCSVToJSON(csvText);
      } else {
        // Try to parse as JSON first, fallback to text
        try {
          const text = await response.text();
          // Check if it looks like JSON
          if (text.trim().startsWith('[') || text.trim().startsWith('{')) {
            responseData = JSON.parse(text);
          } else {
            // Assume CSV
            logger.warn('DhanHQ API returned non-JSON format, attempting CSV parse...');
            responseData = this.parseCSVToJSON(text);
          }
        } catch (parseError) {
          logger.error('Failed to parse response:', parseError);
          throw new HttpException(
            'Failed to parse DhanHQ API response',
            HttpStatus.BAD_GATEWAY,
          );
        }
      }

      // Handle both array and object responses from DhanHQ
      let instruments: InstrumentDataDto[] = [];
      if (Array.isArray(responseData)) {
        instruments = responseData as InstrumentDataDto[];
      } else if (
        responseData &&
        typeof responseData === 'object' &&
        'data' in responseData &&
        Array.isArray(responseData.data)
      ) {
        instruments = responseData.data as InstrumentDataDto[];
      } else if (
        responseData &&
        typeof responseData === 'object' &&
        'instruments' in responseData &&
        Array.isArray(responseData.instruments)
      ) {
        instruments = responseData.instruments as InstrumentDataDto[];
      } else {
        // If response is not an array, log warning and return empty
        logger.warn('DhanHQ API returned non-array response:', responseData);
        instruments = [];
      }

      // Apply filters
      let filteredInstruments = instruments;

      // Primary filter: instrument key (searches across multiple fields)
      if (filters.instrument) {
        const instrumentKeyLower = filters.instrument.toLowerCase();
        filteredInstruments = filteredInstruments.filter((inst) => {
          // Search across multiple fields: tradingSymbol, symbol, name, displayname, and other common fields
          const tradingSymbol = inst.tradingSymbol?.toLowerCase() || '';
          const symbol = inst.symbol?.toLowerCase() || '';
          const name = inst.name?.toLowerCase() || '';
          const displayName = (inst as any).displayname?.toLowerCase() || '';
          const instrumentName = (inst as any).instrumentname?.toLowerCase() || '';
          const instrumentType = (inst as any).instrumenttype?.toLowerCase() || '';
          
          return (
            tradingSymbol.includes(instrumentKeyLower) ||
            symbol.includes(instrumentKeyLower) ||
            name.includes(instrumentKeyLower) ||
            displayName.includes(instrumentKeyLower) ||
            instrumentName.includes(instrumentKeyLower) ||
            instrumentType.includes(instrumentKeyLower)
          );
        });
      }

      // Legacy symbol filter (for backward compatibility)
      if (filters.symbol) {
        const symbolLower = filters.symbol.toLowerCase();
        filteredInstruments = filteredInstruments.filter((inst) =>
          inst.symbol?.toLowerCase().includes(symbolLower),
        );
      }

      if (filters.name) {
        const nameLower = filters.name.toLowerCase();
        filteredInstruments = filteredInstruments.filter((inst) =>
          inst.name?.toLowerCase().includes(nameLower),
        );
      }

      if (filters.securityId) {
        filteredInstruments = filteredInstruments.filter(
          (inst) => inst.securityId === filters.securityId,
        );
      }

      if (filters.tradingSymbol) {
        const tradingSymbolLower = filters.tradingSymbol.toLowerCase();
        filteredInstruments = filteredInstruments.filter((inst) =>
          inst.tradingSymbol?.toLowerCase().includes(tradingSymbolLower),
        );
      }

      if (filters.symbolname) {
        const symbolnameLower = filters.symbolname.toLowerCase();
        filteredInstruments = filteredInstruments.filter((inst) => {
          // Exact match on symbolname field only (case-insensitive)
          const symbolname = (inst as any).symbolname?.toLowerCase() || '';
          return symbolname === symbolnameLower;
        });
      }

      if (filters.displayname) {
        const displaynameLower = filters.displayname.toLowerCase();
        filteredInstruments = filteredInstruments.filter((inst) => {
          // Case-insensitive partial match on displayname field
          const displayname = (inst as any).displayname?.toLowerCase() || '';
          return displayname.includes(displaynameLower);
        });
      }

      if (filters.underlyingsymbol) {
        const targetUnderlying = filters.underlyingsymbol.trim().toLowerCase();
        
        filteredInstruments = filteredInstruments.filter((inst) => {
          const udSymbol = (
              (inst as any).underlyingsymbol || 
              (inst as any).semunderlyingsymbol ||
              (inst as any).underlying ||
              (inst as any).semunderlyingtradingsymbol ||
              ''
          ).trim().toLowerCase();
          return udSymbol === targetUnderlying;
        });
      }

      // Always filter out instruments that have already expired
      const today = new Date();
      const year = today.getFullYear();
      const month = String(today.getMonth() + 1).padStart(2, '0');
      const day = String(today.getDate()).padStart(2, '0');
      const todayStr = `${year}-${month}-${day}`;

      filteredInstruments = filteredInstruments.filter((inst) => {
        const expiryDate = (inst as any).smexpirydate || (inst as any).semexpirydate;
        if (!expiryDate || expiryDate === 'NA') return true;
        return expiryDate >= todayStr;
      });

      logger.debug(
        `Found ${filteredInstruments.length} instruments matching filters (out of ${instruments.length} total)`,
      );

      return filteredInstruments;
    } catch (error: any) {
      if (error instanceof HttpException) {
        throw error;
      }

      logger.error(
        `Unexpected error fetching instruments: ${error.message}`,
        error,
      );
      throw new HttpException(
        `Failed to fetch instruments: ${error.message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * Parse CSV response to JSON array
   */
  private parseCSVToJSON(csvText: string): InstrumentDataDto[] {
    const lines = csvText.trim().split('\n');
    if (lines.length < 2) {
      return [];
    }

    // Parse header row
    const headers = lines[0].split(',').map((h) => h.trim());
    
    // Parse data rows
    const instruments: InstrumentDataDto[] = [];
    for (let i = 1; i < lines.length; i++) {
      const values = lines[i].split(',').map((v) => v.trim());
      if (values.length !== headers.length) {
        continue; // Skip malformed rows
      }

      const instrument: any = {};
      headers.forEach((header, index) => {
        // Convert header to camelCase and map to our DTO structure
        const key = header.toLowerCase().replace(/_/g, '');
        instrument[key] = values[index];
      });

      // Map common fields
      const mapped: InstrumentDataDto = {
        securityId: instrument.securityid || instrument.securitiesid || '',
        symbol: instrument.symbol || instrument.tradingsymbol || '',
        tradingSymbol: instrument.tradingsymbol || instrument.symbol || '',
        name: instrument.name || instrument.instrumentname || '',
        exchangeSegment: instrument.exchangesegment || instrument.exchange || '',
        ...instrument, // Include all other fields
      };

      instruments.push(mapped);
    }

    return instruments;
  }

  /**
   * Sync Option Contracts to database based on underlying symbol ID
   */
  async syncOptionContracts(
    userId: string,
    symbolId: string,
  ): Promise<{ success: boolean; count: number }> {
    if (!this.supabaseService.isDatabaseConnected()) {
      throw new HttpException(
        'Database connection not available',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }

    // 1. Fetch the Symbol by ID to get the 'symbol_name'
    const symbolData = await this.supabaseService.getClient()
      ?.from('symbols')
      .select('*')
      .eq('id', symbolId)
      .single()
      .then((res) => res.data);

    if (!symbolData) {
      throw new HttpException(
        'Symbol not found for the provided ID',
        HttpStatus.NOT_FOUND,
      );
    }

    const underlyingSymbolName = symbolData.symbol;
    const isIndices = symbolData.is_indices;

    // 2. We use the existing logic from searchInstruments but force the underlyingsymbol filter.
    // Exchange segment is typically NSE_FNO or BSE_FNO for options. Assuming NSE_FNO.
    const filters: SearchInstrumentsRequestDto = {
      underlyingsymbol: underlyingSymbolName,
    };

    const instruments = await this.searchInstruments(userId, 'NSE_FNO', filters);

    if (!instruments || instruments.length === 0) {
      return { success: true, count: 0 };
    }

    // 3. Keep only CEs and PEs and map to DB format
    // searchInstruments already filters out expired contracts
    const optionContracts: OptionContract[] = [];
    const expectedInstrument = isIndices ? 'OPTIDX' : 'OPTSTK';

    for (const inst of instruments as any[]) {
      // Filter out mismatches in the instrument type (OPTIDX vs OPTSTK)
      if ((inst.instrument as string)?.toUpperCase() !== expectedInstrument) {
        continue;
      }

      // Validate option type
      const optionType = inst.optiontype?.toUpperCase();
      if (optionType !== 'CE' && optionType !== 'PE') {
        continue;
      }

      // Convert strike price
      const strikePriceStr = inst.strikeprice;
      const strikePrice = strikePriceStr ? parseFloat(strikePriceStr) : null;
      if (strikePrice === null || isNaN(strikePrice)) {
        continue;
      }

      // Validate expiry
      const expiry = inst.smexpirydate;
      if (!expiry || expiry === 'NA') {
        continue;
      }

      // Read lot size
      const lotSizeStr = inst.lotsize;
      const lotSize = lotSizeStr ? parseInt(lotSizeStr, 10) : null;

      optionContracts.push({
        underlying_symbol_id: symbolId,
        strike_price: strikePrice,
        option_type: optionType as 'CE' | 'PE',
        expiry_date: expiry,
        security_id: inst.securityId,
        exchange_token: inst.symbol, // falling back to symbol if exchange_token isn't explicitly mapped
        lot_size: lotSize !== null && !isNaN(lotSize) ? lotSize : undefined,
        symbol_name: (inst as any).symbolname || '',
        display_name: (inst as any).displayname || '',
        instrument: (inst as any).instrument || '',
        underlying_symbol: (inst as any).underlyingsymbol || '',
        instrument_type: (inst as any).instrumenttype || '',
        expiry_flag: (inst as any).expiryflag || '',
        is_active: true,
      });
    }

    // 4. Save to Database
    if (optionContracts.length > 0) {
      const success = await this.supabaseService.saveOptionContracts(
        optionContracts,
      );
      if (!success) {
        throw new HttpException(
          'Failed to save option contracts to the database',
          HttpStatus.INTERNAL_SERVER_ERROR,
        );
      }
    }

    return { success: true, count: optionContracts.length };
  }

  /**
   * Get Option Contracts for UI
   */
  async getOptionContracts(
    symbolId: string,
    month: number,
    year: number,
    weekOfMonth?: number
  ): Promise<Omit<OptionContract, 'security_id'>[]> {
    if (!this.supabaseService.isDatabaseConnected()) {
      throw new HttpException(
        'Database connection not available',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }

    const contracts = await this.supabaseService.getOptionContracts(
      symbolId,
      month,
      year,
      weekOfMonth
    );

    return contracts;
  }
}
