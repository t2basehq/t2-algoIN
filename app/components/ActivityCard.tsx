'use client';

interface Activity {
  time: string;
  message: string;
  type: 'success' | 'error' | 'warning' | 'info';
}

interface ActivityCardProps {
  activities: Activity[];
}

function getActivityIcon(type: Activity['type']): string {
  const icons = {
    success: '✅',
    error: '❌',
    warning: '⚠️',
    info: 'ℹ️',
  };
  return icons[type] || icons.info;
}

export default function ActivityCard({ activities }: ActivityCardProps) {
  return (
    <div className="card activity-card">
      <div className="card-header">
        <h2>Recent Activity</h2>
        <span className="card-icon">📋</span>
      </div>
      <div className="card-content">
        <div className="activity-list">
          {activities.length === 0 ? (
            <div className="activity-item">
              <span className="activity-time">--:--</span>
              <span className="activity-message">System initialized and ready</span>
            </div>
          ) : (
            activities.map((activity, index) => (
              <div key={index} className="activity-item">
                <span className="activity-time">{activity.time}</span>
                <span className="activity-message">
                  {getActivityIcon(activity.type)} {activity.message}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

