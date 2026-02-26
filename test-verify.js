import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const client = createClient(url, key);

async function run() {
    const { data } = await client
      .from('strike_selections')
      .select('zone_group_id, option_contract_id')
      .limit(5);

    console.log(JSON.stringify(data, null, 2));
}
run();
