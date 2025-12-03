'use client';

import { useState } from 'react';
import { useDhanProfile } from '../hooks/useDhanProfile';

export default function DhanAPIKeys() {
  const { profileData, isLoading, error, refreshProfile } = useDhanProfile();
  const [activeTab, setActiveTab] = useState<'generate' | 'trading' | 'data'>('generate');
  const [tokenType, setTokenType] = useState<'access-token' | 'api-key'>('access-token');
  const [copiedToken, setCopiedToken] = useState(false);

  const handleCopyToken = async (token: string) => {
    try {
      await navigator.clipboard.writeText(token);
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 2000);
    } catch (err) {
      console.error('Failed to copy token:', err);
    }
  };

  const handleRevoke = async () => {
    if (confirm('Are you sure you want to revoke this access token?')) {
      // TODO: Implement revoke functionality
      console.log('Revoke token');
    }
  };

  const truncateToken = (token: string | undefined) => {
    if (!token) return '--';
    if (token.length <= 40) return token;
    return `${token.substring(0, 30)}...`;
  };

  return (
    <div className="dhan-api-keys-card">
      {/* Progress Indicator */}
      <div className="dhan-progress-indicator">
        <div className="dhan-progress-label">Steps to be followed:</div>
        <div className="dhan-progress-steps">
          <div className="dhan-progress-step completed">
            <span className="dhan-step-check">✓</span>
            <span className="dhan-step-label">Token Generation</span>
          </div>
          <div className="dhan-progress-connector"></div>
          <div className="dhan-progress-step completed">
            <span className="dhan-step-check">✓</span>
            <span className="dhan-step-label">Data APIs</span>
          </div>
        </div>
      </div>

      {/* Navigation Tabs and Toggle */}
      <div className="dhan-tabs-container">
        <div className="dhan-tabs">
          <button
            className={`dhan-tab ${activeTab === 'generate' ? 'active' : ''}`}
            onClick={() => setActiveTab('generate')}
          >
            Generate Access Token / API Key
          </button>
          <button
            className={`dhan-tab ${activeTab === 'trading' ? 'active' : ''}`}
            onClick={() => setActiveTab('trading')}
          >
            Trading APIs
          </button>
          <button
            className={`dhan-tab ${activeTab === 'data' ? 'active' : ''}`}
            onClick={() => setActiveTab('data')}
          >
            Data APIs
          </button>
        </div>
        <div className="dhan-token-toggle">
          <span className="dhan-toggle-label">Access Token</span>
          <div 
            className="dhan-toggle-switch"
            onClick={() => setTokenType(tokenType === 'access-token' ? 'api-key' : 'access-token')}
          >
            <div className={`dhan-toggle-indicator ${tokenType === 'access-token' ? 'active' : ''}`}></div>
          </div>
          <span className="dhan-toggle-connector">—</span>
          <span className="dhan-toggle-label">API Key</span>
        </div>
      </div>

      {/* Table Section */}
      <div className="dhan-table-container">
        {isLoading ? (
          <div className="dhan-loading">
            <div className="spinner"></div>
            <p>Loading API keys...</p>
          </div>
        ) : error && !profileData ? (
          <div className="dhan-error">
            <p>{error}</p>
          </div>
        ) : (
          <table className="dhan-api-table">
            <thead>
              <tr>
                <th>Application Name</th>
                <th>Access Token</th>
                <th>Time to Expiry</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="dhan-app-name">
                  {profileData?.applicationName || 'Day40'}
                </td>
                <td className="dhan-token-cell">
                  <span className="dhan-token-text">
                    {truncateToken(profileData?.accessToken)}
                  </span>
                  <button
                    className="dhan-copy-button"
                    onClick={() => handleCopyToken(profileData?.accessToken || '')}
                    title={copiedToken ? 'Copied!' : 'Copy to clipboard'}
                  >
                    {copiedToken ? (
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <polyline points="20 6 9 17 4 12"></polyline>
                      </svg>
                    ) : (
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                      </svg>
                    )}
                  </button>
                </td>
                <td className="dhan-expiry">
                  {profileData?.timeToExpiry || '22 Hours, 40 Minutes'}
                </td>
                <td>
                  <span className={`dhan-status-badge ${profileData?.status?.toLowerCase() || 'active'}`}>
                    {profileData?.status || 'Active'}
                  </span>
                </td>
                <td>
                  <button
                    className="dhan-revoke-button"
                    onClick={handleRevoke}
                  >
                    Revoke
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

