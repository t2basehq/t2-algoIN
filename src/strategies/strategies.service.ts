import { Injectable, InternalServerErrorException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { SupabaseService } from '../services/supabase.service.js';

@Injectable()
export class StrategiesService {
  constructor(private readonly supabase: SupabaseService) {}

  async getStrategies(userId: string) {
    const client = this.supabase.getClient();
    if (!client) throw new InternalServerErrorException('Supabase client not initialized');

    const { data: strategies, error: strategiesError } = await client
      .from('strategies')
      .select('*')
      .eq('is_visible', true)
      .eq('is_active', true);

    if (strategiesError) {
      throw new InternalServerErrorException(strategiesError.message);
    }

    const { data: instances, error: instancesError } = await client
      .from('strategy_instances')
      .select('*')
      .eq('user_id', userId);

    if (instancesError) {
      throw new InternalServerErrorException(instancesError.message);
    }

    // Map instances over strategies
    return strategies.map((strategy) => {
      const strategyInstances = instances.filter((inst) => inst.strategy_id === strategy.id);
      return {
        id: strategy.id,
        name: strategy.name,
        description: strategy.description,
        version: strategy.version,
        type: strategy.type,
        instances: strategyInstances.map(inst => ({
          id: inst.id,
          symbol_id: inst.symbol_id,
          status: inst.status,
          state: inst.state,
          mode: inst.mode,
          config: inst.config,
        })),
      };
    });
  }

  async getStrategyOverview() {
    const client = this.supabase.getAdminClient();
    if (!client) throw new InternalServerErrorException('Supabase client not initialized');

    const { data: strategies, error: stratError } = await client
      .from('strategies')
      .select('id, name')
      .eq('is_visible', true)
      .eq('is_active', true);

    if (stratError) {
      throw new InternalServerErrorException(stratError.message);
    }

    if (!strategies || strategies.length === 0) return [];

    const { data: instances, error: instError } = await client
      .from('strategy_instances')
      .select('id, strategy_id');
      
    if (instError) throw new InternalServerErrorException(instError.message);
    
    const instanceMap = new Map();
    instances?.forEach(inst => instanceMap.set(inst.id, inst.strategy_id));

    const { data: trades, error: tradesError } = await client
      .from('trades')
      .select('is_win, strategy_instance_id')
      .not('is_win', 'is', null);

    if (tradesError) throw new InternalServerErrorException(tradesError.message);

    const statsMap = new Map();
    strategies.forEach(s => statsMap.set(s.id, { id: s.id, name: s.name, totalTrades: 0, wins: 0 }));

    if (trades) {
        trades.forEach(t => {
            const stratId = instanceMap.get(t.strategy_instance_id);
            if (stratId && statsMap.has(stratId)) {
                const stat = statsMap.get(stratId);
                stat.totalTrades += 1;
                if (t.is_win) {
                    stat.wins += 1;
                }
            }
        });
    }

    return Array.from(statsMap.values()).map(stat => {
        const winRate = stat.totalTrades > 0 ? Math.round((stat.wins / stat.totalTrades) * 100) : 0;
        return {
            id: stat.id,
            name: stat.name,
            totalTrades: stat.totalTrades,
            winRate: winRate
        };
    });
  }



  async getUserStrategyInstances(userId: string) {
    const client = this.supabase.getClient();
    if (!client) throw new InternalServerErrorException('Supabase client not initialized');

    const { data: instances, error } = await client
      .from('strategy_instances')
      .select(`
        id,
        status,
        state,
        config,
        mode,
        started_at,
        symbol_id,
        strategy:strategy_id(id, name, type, version, description)
      `)
      .eq('user_id', userId)
      .order('status', { ascending: true }); // 'ACTIVE' comes before 'PAUSED' and 'INACTIVE'

    if (error) {
      throw new InternalServerErrorException(error.message);
    }

    if (!instances || instances.length === 0) return [];

    // Manually fetch symbols since foreign key might be missing in schema cache
    const symbolIds = [...new Set(instances.map(i => i.symbol_id).filter(Boolean))];
    let symbolMap = new Map();
    
    if (symbolIds.length > 0) {
      const { data: symbolsData } = await client
        .from('symbols')
        .select('id, symbol')
        .in('id', symbolIds);
        
      if (symbolsData) {
        symbolsData.forEach(sym => symbolMap.set(sym.id, sym.symbol));
      }
    }

    return instances.map(inst => ({
      id: inst.id,
      status: inst.status,
      state: inst.state,
      mode: inst.mode,
      config: inst.config,
      started_at: inst.started_at,
      strategy_id: (inst.strategy as any)?.id,
      strategy_name: (inst.strategy as any)?.name,
      strategy_type: (inst.strategy as any)?.type,
      strategy_version: (inst.strategy as any)?.version,
      strategy_description: (inst.strategy as any)?.description,
      symbol_id: inst.symbol_id,
      symbol_name: symbolMap.get(inst.symbol_id) || 'Unknown',
    }));
  }

  async activateStrategy(userId: string, strategyId: string, dto: import('./dto/activate-strategy.dto.js').ActivateStrategyDto) {
    const client = this.supabase.getClient();
    if (!client) throw new InternalServerErrorException('Supabase client not initialized');

    const { symbol_id: symbolId, lots_per_trade: lotsPerTrade, mode, session_times } = dto;

    // Validate session times ordering if provided
    if (session_times) {
      const toMinutes = (t: string) => {
        const [h, m] = t.split(':').map(Number);
        return h * 60 + m;
      };
      if (toMinutes(session_times.morning_start_time) >= toMinutes(session_times.morning_end_time)) {
        throw new InternalServerErrorException('morning_start_time must be before morning_end_time');
      }
      if (toMinutes(session_times.afternoon_start_time) >= toMinutes(session_times.afternoon_end_time)) {
        throw new InternalServerErrorException('afternoon_start_time must be before afternoon_end_time');
      }
      if (toMinutes(session_times.session_close_time) <= toMinutes(session_times.afternoon_end_time)) {
        throw new InternalServerErrorException('session_close_time must be after afternoon_end_time');
      }
    }

    // 1. Validate symbol exists
    const { data: symbolObj, error: symError } = await client
      .from('symbols')
      .select('id')
      .eq('id', symbolId)
      .single();

    if (symError || !symbolObj) {
      throw new InternalServerErrorException('Symbol not found');
    }

    // Build session time fields (use defaults if not provided)
    const sessionFields = session_times ? {
      morning_start_time: session_times.morning_start_time,
      morning_end_time: session_times.morning_end_time,
      afternoon_start_time: session_times.afternoon_start_time,
      afternoon_end_time: session_times.afternoon_end_time,
      session_close_time: session_times.session_close_time,
    } : {};

    // 2. Check if instance exists
    const { data: existingInstance, error: checkError } = await client
      .from('strategy_instances')
      .select('*')
      .eq('user_id', userId)
      .eq('strategy_id', strategyId)
      .eq('symbol_id', symbolId)
      .single();

    if (checkError && checkError.code !== 'PGRST116') {
      // PGRST116 is "No rows found"
      throw new InternalServerErrorException(checkError.message);
    }

    if (existingInstance) {
      // Validate no duplicate RUNNING/ACTIVE instance conflicts
      if (existingInstance.status === 'RUNNING' || existingInstance.status === 'ACTIVE') {
        throw new InternalServerErrorException('Strategy instance is already running or active for this symbol.');
      }
      
      // Update config and status
      const updatedConfig = { ...existingInstance.config, lots_per_trade: lotsPerTrade !== undefined ? Number(lotsPerTrade) : 1 };
      
      const { data, error } = await client
        .from('strategy_instances')
        .update({ 
          status: 'ACTIVE',
          state: 'DRAFT',
          started_at: new Date().toISOString(),
          config: updatedConfig,
          lots_per_trade: lotsPerTrade !== undefined ? Number(lotsPerTrade) : 1,
          mode: mode || existingInstance.mode || 'MOCK',
          ...sessionFields,
        })
        .eq('id', existingInstance.id)
        .select()
        .single();

      if (error) throw new InternalServerErrorException(error.message);
      return data;
    } else {
      // Create new instance
      const { data, error } = await client
        .from('strategy_instances')
        .insert({
          user_id: userId,
          strategy_id: strategyId,
          symbol_id: symbolId,
          status: 'ACTIVE',
          state: 'DRAFT',
          mode: mode || 'MOCK',
          config: { lots_per_trade: lotsPerTrade !== undefined ? Number(lotsPerTrade) : 1 },
          lots_per_trade: lotsPerTrade !== undefined ? Number(lotsPerTrade) : 1,
          started_at: new Date().toISOString(),
          ...sessionFields,
        })
        .select()
        .single();

      if (error) throw new InternalServerErrorException(error.message);
      return data;
    }
  }

  async pauseStrategy(instanceId: string) {
    const client = this.supabase.getClient();
    if (!client) throw new InternalServerErrorException('Supabase client not initialized');

    const { data, error } = await client
      .from('strategy_instances')
      .update({ status: 'PAUSED', stopped_at: new Date().toISOString() })
      .eq('id', instanceId)
      .select()
      .single();

    if (error) {
      throw new InternalServerErrorException(error.message);
    }
    return data;
  }

  async updateStrategyInstance(userId: string, instanceId: string, lotsPerTrade: number) {
    const client = this.supabase.getClient();
    if (!client) throw new InternalServerErrorException('Supabase client not initialized');

    // Fetch existing instance to check status
    const { data: existingInstance, error: fetchError } = await client
      .from('strategy_instances')
      .select('status, config')
      .eq('id', instanceId)
      .eq('user_id', userId)
      .single();

    if (fetchError || !existingInstance) {
      throw new InternalServerErrorException(fetchError?.message || 'Instance not found');
    }

    if (existingInstance.status === 'RUNNING' || existingInstance.status === 'ACTIVE') {
      throw new InternalServerErrorException('Lot size cannot be modified after session start');
    }

    // Usually state = 'DRAFT' allows update.
    const updatedConfig = { ...existingInstance.config, lots_per_trade: lotsPerTrade };
    
    const { data, error } = await client
      .from('strategy_instances')
      .update({ 
        config: updatedConfig,
        lots_per_trade: lotsPerTrade !== undefined ? Number(lotsPerTrade) : 1
      })
      .eq('id', instanceId)
      .eq('user_id', userId)
      .select()

    if (error) {
      throw new InternalServerErrorException(error.message);
    }
    
    // Return the updated instance or default to the config if PostgREST RLS blocks the return
    return data && data.length > 0 ? data[0] : { ...existingInstance, config: updatedConfig, id: instanceId };
  }

  // Fetch all globally allocated strategies linked to user instances
  async getAllocatedStrategies(userId: string) {
    const client = this.supabase.getServiceRoleClient();
    if (!client) throw new InternalServerErrorException('Supabase client not initialized');

    // 1. Fetch allocated strategies via strategy_symbols join
    const { data: allocations, error: allocError } = await client
      .from('strategy_symbols')
      .select(`
        *,
        strategy:strategy_id(name, type, version, is_active),
        symbol:symbol_id(symbol)
      `);

    if (allocError) {
      throw new InternalServerErrorException(allocError.message);
    }

    if (!allocations || allocations.length === 0) return [];

    // 2. Fetch user's active configuration strategy instances
    const { data: instances, error: instancesError } = await client
      .from('strategy_instances')
      .select('strategy_id, symbol_id, status, state, config, mode, id')
      .eq('user_id', userId);

    if (instancesError) {
      throw new InternalServerErrorException(instancesError.message);
    }

    const instanceLookup = new Map(
      (instances || []).map(inst => [`${inst.strategy_id}_${inst.symbol_id}`, inst])
    );

    // 3. Merge data
    return allocations.map(a => {
      const tsId = a.strategy_id;
      const syId = a.symbol_id;
      const userInstance = instanceLookup.get(`${tsId}_${syId}`);

      return {
        strategy_id: tsId,
        strategy_name: (a.strategy as any)?.name || 'Unknown',
        type: (a.strategy as any)?.type || 'AUTO',
        version: (a.strategy as any)?.version || 'v1',
        is_strategy_active: (a.strategy as any)?.is_active || false,
        symbol_id: syId,
        symbol_name: (a.symbol as any)?.symbol || 'Unknown',
        capital_allocated: a.capital_allocated || 0,
        // Status checks
        instance_id: userInstance?.id || null,
        status: userInstance?.status || 'INACTIVE', // INACTIVE, ACTIVE, PAUSED
        state: userInstance?.state || null,
        config: userInstance?.config || null,
        mode: userInstance?.mode || 'MOCK',       // MOCK, LIVE
      };
    });
  }

  // --- Admin Strategy-Symbol Allocation Methods ---

  async getSymbolsForStrategy(strategyId: string) {
    const client = this.supabase.getServiceRoleClient();
    if (!client) throw new InternalServerErrorException('Supabase client not initialized');

    // Make sure strategy exists
    const { data: strategy, error: stratError } = await client
      .from('strategies')
      .select('id, name')
      .eq('id', strategyId)
      .single();

    if (stratError || !strategy) {
      throw new InternalServerErrorException(stratError?.message || 'Strategy not found'); // Should be 404 handled in controller if needed, but throwing 500 covers the base here or custom NotFound
    }

    // Since joined queries natively might still face schema cache issues depending on how views were built,
    // let's fetch strategy_symbols, then fetch symbols natively like we did in sessions service.
    const { data: allocations, error: allocError } = await client
      .from('strategy_symbols')
      .select('symbol_id, capital_allocated')
      .eq('strategy_id', strategyId);

    if (allocError) throw new InternalServerErrorException(allocError.message);

    if (!allocations || allocations.length === 0) return [];

    const symbolIds = allocations.map(a => a.symbol_id);

    const { data: symbols, error: symbolsError } = await client
      .from('symbols')
      .select('id, symbol')
      .in('id', symbolIds);

    if (symbolsError) throw new InternalServerErrorException(symbolsError.message);

    const symbolMap = new Map((symbols || []).map(s => [s.id, s.symbol]));

    return allocations.map(a => ({
      strategy_id: strategy.id,
      strategy_name: strategy.name,
      symbol_id: a.symbol_id,
      symbol_name: symbolMap.get(a.symbol_id) || null,
      capital_allocated: a.capital_allocated
    }));
  }

  async addSymbolsToStrategy(strategyId: string, symbolIds: string[], capitalAllocated?: number) {
    const client = this.supabase.getServiceRoleClient();
    if (!client) throw new InternalServerErrorException('Supabase client not initialized');

    // Validate strategy exists
    const { data: strategy, error: stratError } = await client.from('strategies').select('id').eq('id', strategyId).single();
    if (stratError || !strategy) throw new Error('Strategy not found');

    // Validate symbols exist
    const { data: symbols, error: symError } = await client.from('symbols').select('id').in('id', symbolIds);
    if (symError || !symbols || symbols.length !== symbolIds.length) {
      throw new Error('One or more symbol IDs are invalid');
    }

    // Insert mappings in batch (ON CONFLICT DO NOTHING handled gracefully by Postgres if keys exist)
    const records = symbolIds.map(symbolId => ({
      strategy_id: strategyId,
      symbol_id: symbolId,
      capital_allocated: capitalAllocated !== undefined ? capitalAllocated : 0,
    }));

    const { error: insertError } = await client
      .from('strategy_symbols')
      .upsert(records, { onConflict: 'strategy_id,symbol_id' });

    if (insertError) throw new InternalServerErrorException(insertError.message);

    return this.getSymbolsForStrategy(strategyId);
  }

  async removeSymbolFromStrategy(strategyId: string, symbolId: string) {
    const client = this.supabase.getServiceRoleClient();
    if (!client) throw new InternalServerErrorException('Supabase client not initialized');

    const { error } = await client
      .from('strategy_symbols')
      .delete()
      .eq('strategy_id', strategyId)
      .eq('symbol_id', symbolId);

    if (error) throw new InternalServerErrorException(error.message);

    return { success: true };
  }

  async replaceSymbolsForStrategy(strategyId: string, symbolIds: string[], capitalAllocated?: number) {
    const client = this.supabase.getServiceRoleClient();
    if (!client) throw new InternalServerErrorException('Supabase client not initialized');

    // Validate strategy exists
    const { data: strategy, error: stratError } = await client.from('strategies').select('id').eq('id', strategyId).single();
    if (stratError || !strategy) throw new Error('Strategy not found');

    // Validate symbols exist if any provided
    if (symbolIds.length > 0) {
      const { data: symbols, error: symError } = await client.from('symbols').select('id').in('id', symbolIds);
      if (symError || !symbols || symbols.length !== symbolIds.length) {
        throw new Error('One or more symbol IDs are invalid');
      }
    }

    // "Transaction" via sequential promises
    // 1. Delete all existing mappings
    const { error: deleteError } = await client
      .from('strategy_symbols')
      .delete()
      .eq('strategy_id', strategyId);

    if (deleteError) throw new InternalServerErrorException(deleteError.message);

    // 2. Insert new mappings if any
    if (symbolIds.length > 0) {
      const records = symbolIds.map(symbolId => ({
        strategy_id: strategyId,
        symbol_id: symbolId,
        capital_allocated: capitalAllocated !== undefined ? capitalAllocated : 0,
      }));

      const { error: insertError } = await client
        .from('strategy_symbols')
        .insert(records);

      if (insertError) throw new InternalServerErrorException(insertError.message);
    }

    return this.getSymbolsForStrategy(strategyId);
  }

  // --- Strategy Instance: Sessions & Trades ---

  async getSessionsByStrategyInstance(instanceId: string, userId: string) {
    const client = this.supabase.getServiceRoleClient();
    if (!client) throw new InternalServerErrorException('Supabase client not initialized');

    // Ownership check
    const { data: instance, error: instanceError } = await client
      .from('strategy_instances')
      .select('id, user_id')
      .eq('id', instanceId)
      .single();

    if (instanceError || !instance) {
      throw new NotFoundException('Strategy instance not found');
    }

    if (instance.user_id !== userId) {
      throw new ForbiddenException('You do not have access to this strategy instance');
    }

    const { data: sessions, error } = await client
      .from('trading_sessions')
      .select('*')
      .eq('strategy_instance_id', instanceId)
      .order('trading_date', { ascending: false });

    if (error) {
      throw new InternalServerErrorException(error.message);
    }

    return { sessions: sessions || [] };
  }

  async getTradesByStrategyInstance(instanceId: string, userId: string) {
    const client = this.supabase.getServiceRoleClient();
    if (!client) throw new InternalServerErrorException('Supabase client not initialized');

    // Ownership check
    const { data: instance, error: instanceError } = await client
      .from('strategy_instances')
      .select('id, user_id')
      .eq('id', instanceId)
      .single();

    if (instanceError || !instance) {
      throw new NotFoundException('Strategy instance not found');
    }

    if (instance.user_id !== userId) {
      throw new ForbiddenException('You do not have access to this strategy instance');
    }

    const { data: trades, error } = await client
      .from('trades')
      .select('*')
      .eq('strategy_instance_id', instanceId)
      .order('created_at', { ascending: false });

    if (error) {
      throw new InternalServerErrorException(error.message);
    }

    return { trades: trades || [] };
  }
}
