import dotenv from 'dotenv';
dotenv.config();
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(url, key);

async function test() {
    const { data, error } = await supabase.from('dhan_auth').insert({
        access_token: "test_token_123",
        expiry_time: new Date().toISOString()
    }).select();
    
    console.log("Error:", error);
    console.log("Data:", data);
}
test();
