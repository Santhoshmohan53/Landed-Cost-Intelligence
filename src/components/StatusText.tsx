import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import { CalculationStatus, InputClassification, RiskEvaluationResult } from '../core/types';

export function CalculationStatusText({ status }: { status: CalculationStatus }) {
  if (status === CalculationStatus.VALID) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Valid</span>
      </span>
    );
  }
  if (status === CalculationStatus.WARNING_ASSUMPTIONS_USED) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Assumptions Used</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap">
      <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Blocked</span>
    </span>
  );
}

export function RiskBandText({
  band,
  score,
}: {
  band: RiskEvaluationResult['riskBand'];
  score?: string;
}) {
  const colorMap: Record<RiskEvaluationResult['riskBand'], string> = {
    LOW: 'text-emerald-700',
    MEDIUM: 'text-amber-700',
    HIGH: 'text-red-700',
    UNKNOWN: 'text-slate-600',
  };
  const labelMap: Record<RiskEvaluationResult['riskBand'], string> = {
    LOW: 'Low Risk',
    MEDIUM: 'Medium Risk',
    HIGH: 'High Risk',
    UNKNOWN: 'Unknown Risk',
  };

  return (
    <span className={`text-xs font-medium whitespace-nowrap ${colorMap[band]}`}>
      {labelMap[band]}
      {score !== undefined && (
        <span className="font-mono tabular-nums text-slate-500 ml-1">({score})</span>
      )}
    </span>
  );
}

export function ProvenanceText({ classification }: { classification: InputClassification }) {
  const map: Record<InputClassification, { label: string; cls: string }> = {
    [InputClassification.VERIFIED]: { label: 'Verified', cls: 'text-emerald-700' },
    [InputClassification.SOURCED_ESTIMATE]: { label: 'Sourced Estimate', cls: 'text-amber-700' },
    [InputClassification.USER_ASSUMPTION]: { label: 'User Assumption', cls: 'text-orange-700' },
    [InputClassification.MISSING]: { label: 'Missing', cls: 'text-red-700 font-semibold' },
  };
  const item = map[classification];
  return <span className={`text-xs font-medium whitespace-nowrap ${item.cls}`}>{item.label}</span>;
}
