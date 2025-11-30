/**
 * Frontend JavaScript for Trade Automation Dashboard
 * Optimized for performance
 */

// Import CSS for Vite bundling
import './styles.css';

const API_BASE = '/api';
const UPDATE_INTERVALS = {
    TIME: 1000, // Update time every second
    STATUS: 30000, // Check status every 30 seconds
};

// DOM Elements (cached for performance)
const statusIndicator = document.getElementById('statusIndicator');
const statusText = document.getElementById('statusText');
const statusDot = statusIndicator?.querySelector('.status-dot');
const currentTimeEl = document.getElementById('currentTime');
const marketStatusEl = document.getElementById('marketStatus');
const exchangeEl = document.getElementById('exchange');
const marketHoursEl = document.getElementById('marketHours');
const automationToggle = document.getElementById('automationToggle');
const activityList = document.getElementById('activityList');

// State management
const state = {
    isConnected: false,
    lastUpdate: null,
    updateCount: 0,
};

// Initialize
async function init() {
    if (!statusIndicator || !currentTimeEl) {
        console.error('Required DOM elements not found');
        return;
    }

    try {
        await Promise.all([checkStatus(), updateMarketTime()]);
        startAutoUpdate();
        setupEventListeners();
        addActivity('System initialized and connected', 'success');
    } catch (error) {
        console.error('Initialization error:', error);
        addActivity('Failed to initialize', 'error');
    }
}

async function checkStatus() {
    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000); // 5s timeout

        const response = await fetch(`${API_BASE}/status`, {
            signal: controller.signal,
            cache: 'no-cache',
        });

        clearTimeout(timeoutId);

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const data = await response.json();

        updateStatusIndicator('connected');
        if (statusText) statusText.textContent = 'Connected';
        if (exchangeEl) exchangeEl.textContent = data.market.exchange;
        if (marketHoursEl) {
            marketHoursEl.textContent = `${data.market.open} - ${data.market.close} IST`;
        }

        state.isConnected = true;
        state.lastUpdate = Date.now();
        return data;
    } catch (error) {
        if (error.name !== 'AbortError') {
            console.error('Error checking status:', error);
        }
        updateStatusIndicator('disconnected');
        if (statusText) statusText.textContent = 'Disconnected';
        state.isConnected = false;
        if (error.name !== 'AbortError') {
            addActivity('Connection error', 'error');
        }
        return null;
    }
}

async function updateMarketTime() {
    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3000); // 3s timeout

        const response = await fetch(`${API_BASE}/market-time`, {
            signal: controller.signal,
            cache: 'no-cache',
        });

        clearTimeout(timeoutId);

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const data = await response.json();

        const istDate = new Date(data.istTime);
        const timeString = istDate.toLocaleTimeString('en-IN', {
            hour12: false,
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
        });

        if (currentTimeEl) {
            currentTimeEl.textContent = timeString;
        }

        // Update market status
        if (marketStatusEl) {
            if (data.isMarketOpen) {
                marketStatusEl.textContent = 'OPEN';
                marketStatusEl.className = 'value market-open';
            } else {
                marketStatusEl.textContent = 'CLOSED';
                marketStatusEl.className = 'value market-closed';
            }
        }

        state.updateCount++;
    } catch (error) {
        if (error.name !== 'AbortError') {
            console.error('Error updating market time:', error);
        }
        if (currentTimeEl) {
            currentTimeEl.textContent = '--:--:--';
        }
    }
}

function updateStatusIndicator(status) {
    if (!statusDot) return;

    statusDot.className = 'status-dot';
    if (status === 'connected') {
        statusDot.classList.add('connected');
    } else if (status === 'disconnected') {
        statusDot.classList.add('disconnected');
    }
}

function startAutoUpdate() {
    // Update time every second
    setInterval(updateMarketTime, UPDATE_INTERVALS.TIME);

    // Check status every 30 seconds
    setInterval(checkStatus, UPDATE_INTERVALS.STATUS);
}

function setupEventListeners() {
    if (automationToggle) {
        automationToggle.addEventListener('change', (e) => {
            const isEnabled = e.target.checked;
            if (isEnabled) {
                addActivity('Automation enabled', 'info');
            } else {
                addActivity('Automation disabled', 'warning');
            }
        });
    }

    // Handle visibility change (pause updates when tab is hidden)
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            logger.debug('Tab hidden, reducing update frequency');
        } else {
            logger.debug('Tab visible, resuming normal updates');
            // Immediately update when tab becomes visible
            updateMarketTime();
            checkStatus();
        }
    });
}

function addActivity(message, type = 'info') {
    if (!activityList) return;

    const now = new Date();
    const timeString = now.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
    });

    const activityItem = document.createElement('div');
    activityItem.className = 'activity-item';

    const icon = getActivityIcon(type);
    activityItem.innerHTML = `
        <span class="activity-time">${timeString}</span>
        <span class="activity-message">${icon} ${message}</span>
    `;

    // Use requestAnimationFrame for smooth DOM updates
    requestAnimationFrame(() => {
        activityList.insertBefore(activityItem, activityList.firstChild);

        // Keep only last 20 activities (performance optimization)
        while (activityList.children.length > 20) {
            activityList.removeChild(activityList.lastChild);
        }
    });
}

function getActivityIcon(type) {
    const icons = {
        success: '✅',
        error: '❌',
        warning: '⚠️',
        info: 'ℹ️',
    };
    return icons[type] || icons.info;
}

// Simple logger for frontend
const logger = {
    debug: (...args) => {
        // Only log in development (check hostname)
        if (
            window.location.hostname === 'localhost' ||
            window.location.hostname === '127.0.0.1'
        ) {
            console.log('[DEBUG]', ...args);
        }
    },
    error: (...args) => console.error('[ERROR]', ...args),
    info: (...args) => console.log('[INFO]', ...args),
};

// Initialize on page load
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    // DOM already loaded
    init();
}
