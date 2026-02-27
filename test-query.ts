import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://ygovzonoatfzsyfwpdvd.supabase.co';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error('Missing Supabase credentials in environment variables.');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function testQuery(zoneGroupId: string) {
  console.log(`Testing query for zone_group_id: ${zoneGroupId}`);
  const { data, error } = await supabase
    .from('zones')
    .select(`
        id,
        zone_group_id,
        trading_session_id
    `)
    .eq('zone_group_id', zoneGroupId)
    .limit(1);
    
  console.log('--- Zones Table Query ---');
  console.log('Error:', error);
  console.log('Data:', data);

  if (data && data.length > 0 && data[0].trading_session_id) {
    const sessionId = data[0].trading_session_id;
    console.log(`\nTesting Session Query for session: ${sessionId}`);
    
    // First let's check what the session actually contains
    const { data: sDataRaw, error: sErrRaw } = await supabase
        .from('trading_sessions')
        .select('*')
        .eq('id', sessionId);
    console.log('Raw Session Data:', sDataRaw);

    // Let's check strategy instance directly 
    if (sDataRaw && sDataRaw.length > 0) {
        const strategyInstanceId = sDataRaw[0].strategy_instance_id;
        console.log(`\nLooking up strategy instance: ${strategyInstanceId}`);
        const { data: siData } = await supabase
            .from('strategy_instances')
            .select('*')
            .eq('id', strategyInstanceId);
        console.log('Strategy Instance:', siData);
        
        if (siData && siData.length > 0) {
            const userId = siData[0].user_id;
            console.log(`\nLooking up profile for user: ${userId}`);
            const { data: pData, error: pError } = await supabase
                .from('profiles')
                .select('id, dhan_access_token')
                .eq('id', userId);
            console.log('Profile Error:', pError);
            console.log('Profile:', pData);
        }
    }

    // Now let's try the chained relationship query
    console.log(`\nTesting Full Relationship Chain...`);
    const { data: sData, error: sErr } = await supabase
        .from('trading_sessions')
        .select(`
            id,
            strategy_instances (
                id,
                user_id,
                profiles (
                    id,
                    dhan_access_token
                )
            )
        `)
        .eq('id', sessionId);
    console.log('Chain Error:', sErr?.message || sErr);
    console.log('Chain Data:', JSON.stringify(sData, null, 2));

    // Wait, let's also try the exact query the server executes:
    console.log(`\nTesting Exact Server Query...`);
    const { data: serverData, error: serverError } = await supabase
        .from('zones')
        .select(`
            trading_session_id,
            trading_sessions (
                id,
                strategy_instances!inner (
                    user_id,
                    profiles!inner (
                        dhan_access_token
                    )
                )
            )
        `)
        .eq('zone_group_id', zoneGroupId)
        .limit(1);
    
    console.log('Server Query Error:', serverError?.message || serverError);
    console.log('Server Query Data:', JSON.stringify(serverData, null, 2));
  }
}

testQuery('3ce98073-bf56-44bb-8c44-eb0650472b26');
