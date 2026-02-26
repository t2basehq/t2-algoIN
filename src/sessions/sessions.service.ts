import { Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { SupabaseService } from '../services/supabase.service.js';

@Injectable()
export class SessionsService {
    constructor(private readonly supabase: SupabaseService) { }

    async startSession(userId: string, strategyId: string, symbolId: string) {
        const client = this.supabase.getServiceRoleClient();
        if (!client) throw new InternalServerErrorException('Supabase client not initialized');

        // 1. Fetch strategy instance to get opening balance (capital)
        const { data: instance, error: instanceError } = await client
            .from('strategy_instances')
            .select('id, capital')
            .eq('user_id', userId)
            .eq('strategy_id', strategyId)
            .eq('symbol_id', symbolId)
            .single();

        if (instanceError) {
            if (instanceError.code === 'PGRST116') {
                throw new NotFoundException('Strategy instance not found for this user and symbol');
            }
            throw new InternalServerErrorException(instanceError.message);
        }

        // 2. Create new trading session
        const { data: session, error: sessionError } = await client
            .from('trading_sessions')
            .insert({
                user_id: userId,
                strategy_instance_id: instance.id,
                symbol_id: symbolId,
                status: 'ACTIVE',
                opening_balance: instance.capital || 0,
                started_at: new Date().toISOString(),
            })
            .select()
            .single();

        if (sessionError) {
            throw new InternalServerErrorException(sessionError.message);
        }

        return session;
    }

    async stopSession(sessionId: string) {
        const client = this.supabase.getServiceRoleClient();
        if (!client) throw new InternalServerErrorException('Supabase client not initialized');

        const { data, error } = await client
            .from('trading_sessions')
            .update({
                status: 'CLOSED',
                ended_at: new Date().toISOString(),
                closing_balance: null, // As requested, set to null for now
            })
            .eq('id', sessionId)
            .select()
            .single();

        if (error) {
            if (error.code === 'PGRST116') {
                throw new NotFoundException('Trading session not found');
            }
            throw new InternalServerErrorException(error.message);
        }

        return data;
    }
}
