/**
 * API v1 Routes
 */

import express from 'express';
import marketRoutes from './market.js';
import systemRoutes from './system.js';

const router = express.Router();

// Mount route modules
router.use('/market', marketRoutes);
router.use('/system', systemRoutes);

export default router;

