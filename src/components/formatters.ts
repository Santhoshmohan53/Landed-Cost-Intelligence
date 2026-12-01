import {
  AllocationMethod,
  CalculationStatus,
  ChargeCategory,
  ChargeTreatment,
  InputClassification,
} from '../core/types';

export function formatMoney(value: string, currency?: string): string {
  const num = Number(value);
  if (Number.isNaN(num)) return currency ? `${value} ${currency}` : value;
  const parts = value.split('.');
  const intPart = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const formatted = parts.length > 1 ? `${intPart}.${parts[1]}` : intPart;
  return currency ? `${formatted} ${currency}` : formatted;
}

export function formatSignedMoney(value: string, currency?: string): string {
  const trimmed = value.trim();
  if (trimmed === '0.00' || trimmed === '0' || trimmed === '-0.00') {
    return currency ? `0.00 ${currency}` : '0.00';
  }
  const isNeg = trimmed.startsWith('-');
  const absStr = isNeg ? trimmed.slice(1) : trimmed;
  const sign = isNeg ? '−' : '+';
  return `${sign}${formatMoney(absStr, currency)}`;
}

export function statusMeta(status: CalculationStatus): {
  label: string;
  shortLabel: string;
  textClass: string;
} {
  switch (status) {
    case CalculationStatus.VALID:
      return {
        label: 'Valid · Verified',
        shortLabel: 'Valid',
        textClass: 'text-emerald-700',
      };
    case CalculationStatus.WARNING_ASSUMPTIONS_USED:
      return {
        label: 'Valid · Estimates / Assumptions',
        shortLabel: 'Assumptions Used',
        textClass: 'text-amber-700',
      };
    case CalculationStatus.BLOCKED_MISSING_OR_STALE_RULES:
      return {
        label: 'Blocked · Non-Compliant',
        shortLabel: 'Blocked',
        textClass: 'text-red-700',
      };
  }
}

export function riskBandTextClass(band: 'LOW' | 'MEDIUM' | 'HIGH' | 'UNKNOWN'): string {
  switch (band) {
    case 'LOW':
      return 'text-emerald-700';
    case 'MEDIUM':
      return 'text-amber-700';
    case 'HIGH':
      return 'text-red-700';
    default:
      return 'text-slate-600';
  }
}

export function provenanceLabel(c: InputClassification): string {
  switch (c) {
    case InputClassification.VERIFIED:
      return 'Verified';
    case InputClassification.SOURCED_ESTIMATE:
      return 'Sourced Estimate';
    case InputClassification.USER_ASSUMPTION:
      return 'User Assumption';
    case InputClassification.MISSING:
      return 'Missing';
  }
}

export function categoryLabel(c: ChargeCategory): string {
  const map: Record<ChargeCategory, string> = {
    [ChargeCategory.ORIGIN_INLAND_FREIGHT]: 'Origin Inland Freight',
    [ChargeCategory.ORIGIN_THC_HANDLING]: 'Origin THC & Handling',
    [ChargeCategory.EXPORT_CLEARANCE]: 'Export Clearance',
    [ChargeCategory.MAIN_FREIGHT]: 'Main Carriage Freight',
    [ChargeCategory.MARINE_INSURANCE]: 'Marine Cargo Insurance',
    [ChargeCategory.DEST_THC_HANDLING]: 'Dest. Port THC & Handling',
    [ChargeCategory.IMPORT_BROKERAGE]: 'Import Customs Brokerage',
    [ChargeCategory.DEST_INLAND_FREIGHT]: 'Dest. Inland Haulage',
    [ChargeCategory.OTHER_PRE_IMPORT]: 'Other Pre-Import Charge',
    [ChargeCategory.OTHER_POST_IMPORT]: 'Other Post-Import Charge',
  };
  return map[c] ?? c;
}

export function treatmentLabel(t: ChargeTreatment): string {
  switch (t) {
    case ChargeTreatment.BUYER_PAYS_SEPARATELY:
      return 'Buyer Pays Separately';
    case ChargeTreatment.INCLUDED_IN_UNIT_PRICE:
      return 'Included in Unit Price';
    case ChargeTreatment.SELLER_ACCOUNT_NOT_BILLED:
      return 'Seller Account (Not Billed)';
  }
}

export function allocationLabel(m: AllocationMethod): string {
  switch (m) {
    case AllocationMethod.VALUE:
      return 'By Value';
    case AllocationMethod.QUANTITY:
      return 'By Quantity';
    case AllocationMethod.GROSS_WEIGHT:
      return 'By Gross Weight';
    case AllocationMethod.VOLUME:
      return 'By Volume (CBM)';
    case AllocationMethod.EQUAL_PER_LINE:
      return 'Equal per Line';
  }
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
