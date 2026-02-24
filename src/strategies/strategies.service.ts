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
}
