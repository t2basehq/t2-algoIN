import { Injectable, Logger, InternalServerErrorException } from '@nestjs/common';
import { SupabaseService } from '../services/supabase.service.js';
import { CreateBulkZonesDto, CreateZoneDto } from './dto/zones.dto.js';

@Injectable()
export class ZonesService {
    private readonly logger = new Logger(ZonesService.name);

    constructor(private readonly supabaseService: SupabaseService) {}

    /**
     * Bulk insert multiple zones into the v_zones table
     * @param createBulkZonesDto The DTO containing an array of zones
     */
    async createBulk(createBulkZonesDto: CreateBulkZonesDto) {
        this.logger.log(`Attempting to bulk insert ${createBulkZonesDto.zones.length} zones.`);

        try {
            const client = this.supabaseService.getClient();

            // Insert records
            const { data, error } = await client
                .from('v_zones')
                .insert(createBulkZonesDto.zones)
                .select();

            if (error) {
                this.logger.error(`Failed to bulk insert zones: ${error.message} - ${error.details}`);
                throw new InternalServerErrorException('Failed to save zones to database');
            }

            this.logger.log(`Successfully inserted ${data.length} zones.`);
            return {
                success: true,
                message: `Successfully inserted ${data.length} zones.`,
                data
            };

        } catch (error) {
            const err = error as Error;
            this.logger.error(`Error in bulk zone insertion: ${err.message}`);
            throw new InternalServerErrorException('An error occurred while saving zones');
        }
    }

    /**
     * Get all active zones for a specific symbol
     * @param symbolId The symbol identifier
     */
    async getZonesBySymbol(symbolId: string) {
        try {
            const client = this.supabaseService.getClient();
            // Decode URI component to handle names with spaces (e.g. 'NIFTY%2050' → 'NIFTY 50')
            const decodedSymbolId = decodeURIComponent(symbolId);
            this.logger.debug(`Fetching zones for symbol: '${decodedSymbolId}'`);

            const { data, error } = await client
                .from('v_zones')
                .select('*')
                .eq('symbol_id', decodedSymbolId)
                .order('v_zone_price', { ascending: false });

            if (error) {
                this.logger.error(`Failed to fetch zones for ${symbolId}: ${error.message}`);
                throw new InternalServerErrorException('Failed to fetch zones');
            }

            return {
                success: true,
                data: data || []
            };
        } catch (error) {
            const err = error as Error;
            this.logger.error(`Error fetching zones for ${symbolId}: ${err.message}`);
            throw new InternalServerErrorException('An error occurred while fetching zones');
        }
    }

    /**
     * Delete a specific active zone by ID
     * @param id The UUID of the zone
     */
    async deleteZone(id: string) {
        try {
            const client = this.supabaseService.getClient();

            const { data, error } = await client
                .from('v_zones')
                .delete()
                .eq('id', id)
                .select();

            if (error) {
                this.logger.error(`Failed to delete zone ${id}: ${error.message}`);
                throw new InternalServerErrorException('Failed to delete zone');
            }

            if (!data || data.length === 0) {
                throw new InternalServerErrorException('Zone not found');
            }

            return {
                success: true,
                message: 'Zone deleted successfully'
            };
        } catch (error) {
            const err = error as Error;
            this.logger.error(`Error deleting zone ${id}: ${err.message}`);
            throw new InternalServerErrorException(err.message || 'An error occurred while deleting the zone');
        }
    }
}
