import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const client = createClient(url, key);

async function run() {
    const { data } = await client
      .from('zones')
      .select('*')
      .eq('zone_group_id', '437dc63e-9ec3-498a-ab4b-98068d12303e');

    console.log(JSON.stringify(data, null, 2));
}
run();
