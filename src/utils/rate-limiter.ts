/**
 * A Promise-based Rate Limiter that queues and controls the execution frequency of asynchronous tasks.
 * Primarily used to prevent HTTP 429 Too Many Requests errors from strict external APIs like DhanHQ.
 */
export class RateLimiter {
    private queue: Array<() => Promise<void>> = [];
    private isProcessing = false;
    private readonly minDelayMs: number;
    private lastExecutionTime = 0;

    /**
     * @param requestsPerSecond The maximum number of requests allowed per second.
     */
    constructor(requestsPerSecond: number) {
        // Calculate the absolute minimum delay between any two requests
        this.minDelayMs = 1000 / requestsPerSecond;
    }

    /**
     * Enqueues a task and returns a promise that resolves when the task completes.
     * @param task The asynchronous task to execute (e.g. an API fetch)
     * @returns A promise resolving to the task's result
     */
    public async enqueue<T>(task: () => Promise<T>): Promise<T> {
        return new Promise<T>((resolve, reject) => {
            const wrappedTask = async () => {
                try {
                    const result = await task();
                    resolve(result);
                } catch (error) {
                    reject(error);
                }
            };

            this.queue.push(wrappedTask);
            this.processQueue();
        });
    }

    private async processQueue() {
        // If already processing, let the current loop handle the newly pushed item
        if (this.isProcessing) {
            return;
        }

        this.isProcessing = true;

        while (this.queue.length > 0) {
            const now = Date.now();
            const timeSinceLastExecution = now - this.lastExecutionTime;

            // If we are executing too fast, wait for the remainder of the min delay
            if (timeSinceLastExecution < this.minDelayMs) {
                const waitTime = this.minDelayMs - timeSinceLastExecution;
                await new Promise((resolve) => setTimeout(resolve, waitTime));
            }

            // Dequeue and execute the next task
            const nextTask = this.queue.shift();
            if (nextTask) {
                this.lastExecutionTime = Date.now();
                
                // We do not await `nextTask()` directly here because we want
                // the promise to resolve back to the caller immediately upon finish,
                // without blocking the overarching queue processor from moving on 
                // to the next item's `setTimeOut` wait.
                // However, for strict API rate limits, we MUST await the network layer 
                // to ensure we don't open 50 concurrent sockets. 
                // Dhan limits by concurrent requests + rate.
                await nextTask().catch((err) => {
                    // Errors are handled inside the wrappedTask and propagated to the caller's Promise.
                    // We catch here just to prevent the while-loop from crashing.
                    console.error('[RateLimiter] Task execution error:', err);
                });
            }
        }

        this.isProcessing = false;
    }
}

/**
 * Global singleton instance for DhanHQ API.
 * DhanHQ officially limits to 10 requests per second.
 * We set our internal limit to 8 to leave a 20% safety margin.
 */
export const dhanRateLimiter = new RateLimiter(8);

/**
 * A drop-in replacement for the native `fetch` API that automatically 
 * routes the request through the global Dhan Rate Limiter queue.
 * 
 * Simply replace `await fetch(...)` with `await dhanFetch(...)`.
 */
export async function dhanFetch(...args: Parameters<typeof fetch>): Promise<Response> {
    return dhanRateLimiter.enqueue(() => fetch(...args));
}
