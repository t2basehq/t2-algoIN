/**
 * Custom Throttler Guard - Skips rate limiting for localhost in development
 */

import { Injectable, ExecutionContext } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

@Injectable()
export class CustomThrottlerGuard extends ThrottlerGuard {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    
    // Skip rate limiting for localhost in development
    if (process.env.NODE_ENV === 'development') {
      const ip = request.ip || request.connection?.remoteAddress;
      const isLocalhost = 
        ip === '127.0.0.1' || 
        ip === '::1' || 
        ip === '::ffff:127.0.0.1' ||
        request.headers.host?.includes('localhost');
      
      if (isLocalhost) {
        return true;
      }
    }
    
    return super.canActivate(context);
  }
}

