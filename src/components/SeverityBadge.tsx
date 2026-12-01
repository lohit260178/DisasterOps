import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Info,
} from 'lucide-react';
import type { SeverityLevel } from '../shared/types';

interface SeverityIndicatorProps {
  level: SeverityLevel;
  compact?: boolean;
}

const CONFIG: Record<
  SeverityLevel,
  {
    label: string;
    textClass: string;
    Icon: typeof AlertOctagon;
  }
> = {
  CRITICAL: {
    label: 'Critical',
    textClass: 'text-red-400',
    Icon: AlertOctagon,
  },
  HIGH: {
    label: 'High',
    textClass: 'text-orange-400',
    Icon: AlertTriangle,
  },
  MODERATE: {
    label: 'Moderate',
    textClass: 'text-yellow-400',
    Icon: Info,
  },
  LOW: {
    label: 'Low',
    textClass: 'text-cyan-400',
    Icon: CheckCircle2,
  },
};

/**
 * Accessibility-compliant severity indicator: communicates state with both
 * explicit text label and icon (never color alone, no pill enclosure).
 */
export function SeverityIndicator({ level, compact = false }: SeverityIndicatorProps) {
  const { label, textClass, Icon } = CONFIG[level] ?? CONFIG.MODERATE;

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono text-xs font-semibold tracking-wide whitespace-nowrap ${textClass}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{compact ? label.slice(0, 4).toUpperCase() : label}</span>
    </span>
  );
}
