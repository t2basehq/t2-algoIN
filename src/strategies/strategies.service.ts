import { Injectable, InternalServerErrorException } from '@nestjs/common';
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
          mode: inst.mode,
        })),
      };
    });
  }

  async activateStrategy(userId: string, strategyId: string, symbolId: string) {
    const client = this.supabase.getClient();
    if (!client) throw new InternalServerErrorException('Supabase client not initialized');

    // Check if instance exists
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
      // Update status to ACTIVE
      const { data, error } = await client
        .from('strategy_instances')
        .update({ status: 'ACTIVE', started_at: new Date().toISOString() })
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
          mode: 'MOCK',
          config: {},
          started_at: new Date().toISOString(),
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
}
