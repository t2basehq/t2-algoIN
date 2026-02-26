import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

const client = createClient(url, key);

async function run() {
    const { data, error } = await client
      .from('strike_selections')
      .select(`
        option_contract_id,
        option_contracts (
            security_id,
            exchange_segment,
            instrument
        )
      `)
      .eq('zone_group_id', '437dc63e-9ec3-498a-ab4b-98068d12303e');

    console.log("Error:", error);
    console.log("Data:", JSON.stringify(data, null, 2));
}

run();
