import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

// We can run arbitrary raw SQL by just using pg directly instead of supabase-js if we have the connection string.
// Let's check environment for direct db url.
console.log(process.env.DATABASE_URL ? 'DATABASE_URL found' : 'No DATABASE_URL found');
