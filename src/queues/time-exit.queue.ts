import { Queue } from "bullmq";
import { redisConnection } from "../redis/redis.config.js";

export const timeExitQueue = new Queue("trade-time-exit", {
  connection: redisConnection as any
});
