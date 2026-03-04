import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
dotenv.config();

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

async function run() {
    const { data: zones } = await supabase.from('zones').select('*').order('created_at', { ascending: false }).limit(6);
    console.log(JSON.stringify(zones, null, 2));
}

run();
