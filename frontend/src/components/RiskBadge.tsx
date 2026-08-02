import { getRiskBgClass, getScoreColor, getRiskScoreColor } from '../utils';

interface RiskBadgeProps {
  level: string;
  size?: 'sm' | 'md' | 'lg';
}

export default function RiskBadge({ level, size = 'md' }: RiskBadgeProps) {
  const sizeClasses = {
    sm: 'text-xs px-2.5 py-0.5 font-bold rounded-full',
    md: 'text-sm px-3.5 py-1 font-bold rounded-full',
    lg: 'text-base px-4 py-1.5 font-extrabold rounded-full',
  };

  return (
    <span className={`inline-flex items-center justify-center ${getRiskBgClass(level)} ${sizeClasses[size]}`}>
      {level}
    </span>
  );
}

interface ScoreRingProps {
  score: number;
  size?: number;
  label?: string;
  isRiskScore?: boolean;
}

export function ScoreRing({ score, size = 160, label, isRiskScore = true }: ScoreRingProps) {
  const strokeWidth = size >= 150 ? 10 : 7;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;
  const color = isRiskScore ? getRiskScoreColor(score) : getScoreColor(score);

  const scoreTextSize = size >= 150 ? 'text-4xl' : size >= 120 ? 'text-2xl' : 'text-xl';
  const labelTextSize = size >= 150 ? 'text-[10px]' : 'text-[9px]';

  return (
    <div className="flex flex-col items-center relative">
      <svg width={size} height={size} className="transform -rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--glass-border)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="score-ring transition-all duration-1000"
        />
      </svg>
      <div className="absolute flex flex-col items-center justify-center inset-0 px-1 text-center" style={{ width: size, height: size }}>
        <span className={`${scoreTextSize} font-extrabold leading-none`} style={{ color }}>{score}</span>
        {label && (
          <span className={`${labelTextSize} font-bold uppercase tracking-tight mt-1 leading-none max-w-[90%] text-center`} style={{ color: 'var(--text-muted)' }}>
            {label}
          </span>
        )}
      </div>
    </div>
  );
}

interface ProgressBarProps {
  progress: number;
  message?: string;
  status?: string;
}

export function ProgressBar({ progress, message, status }: ProgressBarProps) {
  return (
    <div className="w-full">
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-semibold" style={{ color: 'var(--text-main)' }}>{message || 'Processing...'}</span>
        <span className="text-sm font-extrabold" style={{ color: 'var(--accent-primary)' }}>{progress}%</span>
      </div>
      <div className="w-full rounded-full h-3 overflow-hidden" style={{ background: 'rgba(148, 163, 184, 0.2)' }}>
        <div
          className="h-full bg-gradient-to-r from-blue-500 to-indigo-600 rounded-full transition-all duration-500 progress-animate"
          style={{ width: `${progress}%` }}
        />
      </div>
      {status && (
        <p className="text-xs mt-2 capitalize font-medium" style={{ color: 'var(--text-muted)' }}>{status.toLowerCase().replace(/_/g, ' ')}</p>
      )}
    </div>
  );
}
