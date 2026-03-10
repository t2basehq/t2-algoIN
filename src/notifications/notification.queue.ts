import { Queue } from 'bullmq';
import { redisConnection } from '../redis/redis.config.js';

export const notificationQueue = new Queue('notifications', {
    connection: redisConnection as any,
});
