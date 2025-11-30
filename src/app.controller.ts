/**
 * App Controller - Handles root routes and SPA fallback
 */

import { Controller, Get, Res, Req, NotFoundException } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiOkResponse,
  ApiExcludeEndpoint,
} from '@nestjs/swagger';
import { Response, Request } from 'express';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import { SimpleHealthResponseDto } from './common/dto/common.dto.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

@ApiTags('Health')
@Controller()
export class AppController {
  /**
   * GET /health
   * Health check endpoint (no rate limit)
   */
  @Get('health')
  @ApiOperation({
    summary: 'Simple health check',
    description: 'Returns a simple health status. This endpoint is not rate limited and can be used for load balancer health checks.',
  })
  @ApiOkResponse({
    description: 'System is healthy',
    type: SimpleHealthResponseDto,
  })
  getHealth(): SimpleHealthResponseDto {
    return { status: 'healthy' };
  }

  /**
   * Catch-all route for SPA fallback
   * This should be the last route registered
   */
  @Get('*')
  @ApiExcludeEndpoint()
  serveSPA(@Req() req: Request, @Res() res: Response) {
    // Don't serve HTML for API routes
    if (req.url.startsWith('/api')) {
      throw new NotFoundException(`Route ${req.url} not found`);
    }

    const publicPath = join(__dirname, '../public');
    const indexPath = join(publicPath, 'index.html');
    
    res.sendFile(indexPath, (err) => {
      if (err) {
        // If index.html doesn't exist, serve a simple message
        // This happens when frontend hasn't been built yet
        if ((err as any).code === 'ENOENT') {
          res.status(200).send(`
            <!DOCTYPE html>
            <html>
            <head>
                <title>Trade Automation - Backend Running</title>
                <style>
                    body { font-family: Arial; text-align: center; padding: 50px; }
                    .status { color: #10b981; font-size: 24px; }
                </style>
            </head>
            <body>
                <div class="status">✅ Backend API is running</div>
                <p>Run <code>npm run build:frontend</code> to build the frontend</p>
                <p>Or run <code>npm run dev</code> to start both frontend and backend</p>
                <p>API available at: <a href="/api/v1/system/health">/api/v1/system/health</a></p>
            </body>
            </html>
          `);
        } else {
          res.status(500).json({ error: 'Internal server error' });
        }
      }
    });
  }
}

