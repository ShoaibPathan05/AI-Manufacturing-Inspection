export interface AngleCoverageEntry {
  angle: string;
  status: 'inspected' | 'pending' | 'not_visible' | 'not_inspected';
  matched_reference_id?: string | null;
  updated_at?: string | null;
}

export const REFERENCE_VIEW_ANGLES = [
  'Front View',
  'Back View',
  'Left Side',
  'Right Side',
  'Top View',
  'Bottom View',
  'Close-Up',
  'Custom Angle',
] as const;

export type ReferenceViewAngle = (typeof REFERENCE_VIEW_ANGLES)[number];
