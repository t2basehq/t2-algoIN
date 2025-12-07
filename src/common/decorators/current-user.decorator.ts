/**
 * Current User Decorator
 * Extracts the authenticated user from the request object
 */

import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export const CurrentUser = createParamDecorator(
    (data: unknown, ctx: ExecutionContext) => {
        const request = ctx.switchToHttp().getRequest();
        return request.user;
    },
);

/**
 * Current User ID Decorator
 * Extracts the authenticated user ID from the request object
 * This ID comes from the Supabase JWT token (auth.users.id)
 * and should match the profile.id in the profiles table
 */
export const CurrentUserId = createParamDecorator(
    (data: unknown, ctx: ExecutionContext) => {
        const request = ctx.switchToHttp().getRequest();
        const userId = request.userId || request.user?.id;
        
        // Log for debugging if userId is missing
        if (!userId) {
            console.warn(
                '[CurrentUserId] No userId found in request. ' +
                'Available: request.userId =', request.userId,
                'request.user?.id =', request.user?.id,
            );
        }
        
        return userId;
    },
);



