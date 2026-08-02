import {
  RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar,
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell,
} from 'recharts';
import { SCORE_LABELS, getScoreColor } from '../utils';
import type { RiskScores } from '../types';

interface ScoreChartProps {
  scores: RiskScores;
}

export function ScoreRadarChart({ scores }: ScoreChartProps) {
  const data = Object.entries(scores).filter(([, value]) => value !== null).map(([key, value]) => ({
    category: SCORE_LABELS[key] || key,
    score: value,
    fullMark: 100,
  }));

  return (
    <ResponsiveContainer width="100%" height={350}>
      <RadarChart data={data}>
        <PolarGrid stroke="#e5e7eb" />
        <PolarAngleAxis dataKey="category" tick={{ fontSize: 11, fill: '#6b7280' }} />
        <PolarRadiusAxis angle={90} domain={[0, 100]} tick={{ fontSize: 10 }} />
        <Radar
          name="Score"
          dataKey="score"
          stroke="#6366f1"
          fill="#6366f1"
          fillOpacity={0.3}
          strokeWidth={2}
        />
      </RadarChart>
    </ResponsiveContainer>
  );
}

export function ScoreBarChart({ scores }: ScoreChartProps) {
  const data = Object.entries(scores)
    .filter(([, value]) => value !== null)
    .map(([key, value]) => ({
      name: (SCORE_LABELS[key] || key).replace(' ', '\n'),
      score: value,
    }))
    .sort((a, b) => a.score - b.score);

  return (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={data} layout="vertical" margin={{ left: 20, right: 20 }}>
        <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} />
        <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 10 }} />
        <Tooltip
          formatter={(value: number) => [`${value}/100`, 'Score']}
          contentStyle={{ borderRadius: '8px', border: '1px solid #e5e7eb' }}
        />
        <Bar dataKey="score" radius={[0, 4, 4, 0]} barSize={16}>
          {data.map((entry, index) => (
            <Cell key={index} fill={getScoreColor(entry.score)} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

interface CookieCategoryChartProps {
  byCategory: Record<string, number>;
}

export function CookieCategoryChart({ byCategory }: CookieCategoryChartProps) {
  const colors: Record<string, string> = {
    ESSENTIAL: '#16a34a',
    ANALYTICS: '#6366f1',
    ADVERTISING: '#dc2626',
    FUNCTIONAL: '#ca8a04',
    AUTHENTICATION: '#0891b2',
    UNKNOWN: '#6b7280',
  };

  const data = Object.entries(byCategory).map(([name, value]) => ({
    name: name.charAt(0) + name.slice(1).toLowerCase(),
    value,
    color: colors[name] || '#6b7280',
  }));

  if (data.length === 0) return <p className="text-gray-500 text-sm">No cookies detected</p>;

  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={data}>
        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} />
        <Tooltip contentStyle={{ borderRadius: '8px', border: '1px solid #e5e7eb' }} />
        <Bar dataKey="value" radius={[4, 4, 0, 0]}>
          {data.map((entry, index) => (
            <Cell key={index} fill={entry.color} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
