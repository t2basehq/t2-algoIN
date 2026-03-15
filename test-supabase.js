// test-supabase.ts
import { NestFactory } from '@nestjs/core';
import { AppModule } from './src/app.module'; // Adjust path to your AppModule
import { SupabaseService } from './src/services/supabase.service.js';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const supabaseService = app.get(SupabaseService);

  console.log('--- Starting Supabase Admin Client Sanity Check ---');

  try {
    // 1. Get the Admin Client
    const adminClient = supabaseService.getAdminClient();

    // 2. Attempt to fetch zones (This should bypass RLS)
    const { data, error } = await adminClient
      .from('zones')
      .select('*')
      .limit(1);

    if (error) {
      console.error('❌ Connection Failed:', error.message);
    } else {
      console.log('✅ Connection Successful!');
      console.log('Data Preview:', data);
      
      if (data && data.length > 0) {
        console.log('Successfully bypassed RLS and fetched data without a User JWT.');
      } else {
        console.log('Connection worked, but the zones table appears to be empty.');
      }
    }
  } catch (err) {
    console.error('💥 Unexpected Error:', err);
  } finally {
    await app.close();
  }
}

bootstrap();