import {
  SYNTHETIC_BATCHES,
  SYNTHETIC_INSPECTIONS,
  SYNTHETIC_PRODUCTS,
  SYNTHETIC_QUALITY_RULES,
} from '@/lib/demo/syntheticData';
import type {
  AuthUser,
  Batch,
  DashboardOverview,
  DefectAnalytics,
  Inspection,
  Product,
  ProductReferenceImage,
  QualityRules,
  ReportRecord,
  UserRole,
  VideoInspectionSession,
} from '@/types';

const ACCOUNTS_KEY = 'inspectra_accounts_v1';
const WORKSPACE_PREFIX = 'inspectra_workspace_v1_';
const DEMO_SANDBOX_KEY = 'inspectra_demo_sandbox_v1';
export const WORKSPACE_UPDATED_EVENT = 'inspectra:workspace-updated';

export interface StoredAccount {
  user: AuthUser;
  passwordHash: string;
  createdAt: string;
}

export interface WorkspaceData {
  products: Product[];
  batches: Batch[];
  inspections: Inspection[];
  reports: ReportRecord[];
  qualityRules: QualityRules;
  videoSessions?: VideoInspectionSession[];
}

export const DEFAULT_QUALITY_RULES: QualityRules = {
  version: 'v1',
  pass_min_score: 90,
  manual_review_min_score: 70,
  fail_max_score: 69,
  critical_defect_forces_fail: true,
  unresolved_anomaly_forces_review: true,
  severity_penalties: {
    low: 5,
    medium: 12,
    high: 22,
    critical: 40,
  },
  allowed_defect_types: [
    'scratch',
    'dent',
    'crack',
    'chip',
    'crimp defect',
    'label misalignment',
    'print smudge',
    'missing component',
  ],
  max_acceptable_severity: 'medium',
  max_permitted_defect_count: 2,
  critical_defect_types: ['crack', 'chip', 'missing component'],
  detection_confidence_threshold: 75,
  min_defect_size_px: 120,
  detection_sensitivity: 'balanced',
  default_material_type: 'Borosilicate Glass',
  default_batch_code: 'BATCH-2026-1218-A',
  updated_at: '2026-12-18T10:00:00Z',
};

const DEFAULT_RULES: QualityRules = DEFAULT_QUALITY_RULES;

function safeStorageGet(storage: Storage | undefined, key: string): string | null {
  try {
    return storage ? storage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeStorageSet(storage: Storage | undefined, key: string, value: string): void {
  try {
    storage?.setItem(key, value);
  } catch {
    // Ignore quota errors cleanly
  }
}

function encodeLocalPassword(password: string): string {
  // Simple deterministic obfuscation for local-only fallback store (never used as production auth)
  let hash = 2166136261;
  for (let i = 0; i < password.length; i += 1) {
    hash ^= password.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `loc_${(hash >>> 0).toString(16)}`;
}

export function listLocalAccounts(): StoredAccount[] {
  if (typeof window === 'undefined') return [];
  const raw = safeStorageGet(window.localStorage, ACCOUNTS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredAccount[]) : [];
  } catch {
    return [];
  }
}

export function registerLocalAccount(params: {
  name: string;
  email: string;
  password: string;
  factoryName: string;
  role: UserRole;
}): AuthUser {
  const normalizedEmail = params.email.trim().toLowerCase();
  const accounts = listLocalAccounts();
  if (accounts.some((acc) => acc.user.email.toLowerCase() === normalizedEmail)) {
    throw new Error('An account with this email already exists. Please use Login instead.');
  }

  const userId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `usr-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;

  const newUser: AuthUser = {
    user_id: userId,
    name: params.name.trim(),
    email: normalizedEmail,
    role: params.role,
    factory_name: params.factoryName.trim(),
    station_label: `${params.role.toUpperCase()} · ${params.factoryName.trim()}`,
  };

  const nextAccounts: StoredAccount[] = [
    ...accounts,
    {
      user: newUser,
      passwordHash: encodeLocalPassword(params.password),
      createdAt: new Date().toISOString(),
    },
  ];
  safeStorageSet(window.localStorage, ACCOUNTS_KEY, JSON.stringify(nextAccounts));

  // Initialize a brand-new empty isolated workspace for this user
  const emptyWorkspace: WorkspaceData = {
    products: [],
    batches: [],
    inspections: [],
    reports: [],
    qualityRules: { ...DEFAULT_RULES },
    videoSessions: [],
  };
  saveWorkspaceData(userId, false, emptyWorkspace);

  return newUser;
}

export function authenticateLocalAccount(email: string, password: string): AuthUser | null {
  const normalizedEmail = email.trim().toLowerCase();
  const accounts = listLocalAccounts();
  const match = accounts.find((acc) => acc.user.email.toLowerCase() === normalizedEmail);
  if (!match) return null;

  if (match.passwordHash !== encodeLocalPassword(password)) {
    throw new Error('Incorrect password for this account.');
  }

  return match.user;
}

export function createEmptyWorkspace(): WorkspaceData {
  return {
    products: [],
    batches: [],
    inspections: [],
    reports: [],
    qualityRules: { ...DEFAULT_RULES },
    videoSessions: [],
  };
}

export function createInitialDemoSandbox(): WorkspaceData {
  return {
    products: SYNTHETIC_PRODUCTS.map((p) => ({ ...p })),
    batches: SYNTHETIC_BATCHES.map((b) => ({ ...b })),
    inspections: SYNTHETIC_INSPECTIONS.map((i) => ({ ...i, is_demo: true })),
    reports: [],
    qualityRules: { ...SYNTHETIC_QUALITY_RULES },
    videoSessions: [],
  };
}

export function loadWorkspaceData(userId: string | undefined, isDemoSession: boolean): WorkspaceData {
  if (typeof window === 'undefined') {
    return isDemoSession ? createInitialDemoSandbox() : createEmptyWorkspace();
  }

  if (isDemoSession) {
    const raw = safeStorageGet(window.sessionStorage, DEMO_SANDBOX_KEY);
    if (raw) {
      try {
        return JSON.parse(raw) as WorkspaceData;
      } catch {
        // Fallback to clean demo seed
      }
    }
    const seed = createInitialDemoSandbox();
    safeStorageSet(window.sessionStorage, DEMO_SANDBOX_KEY, JSON.stringify(seed));
    return seed;
  }

  if (!userId) return createEmptyWorkspace();
  const raw = safeStorageGet(window.localStorage, `${WORKSPACE_PREFIX}${userId}`);
  if (!raw) return createEmptyWorkspace();
  try {
    return JSON.parse(raw) as WorkspaceData;
  } catch {
    return createEmptyWorkspace();
  }
}

export function saveWorkspaceData(
  userId: string | undefined,
  isDemoSession: boolean,
  data: WorkspaceData,
): void {
  if (typeof window === 'undefined') return;
  if (isDemoSession) {
    safeStorageSet(window.sessionStorage, DEMO_SANDBOX_KEY, JSON.stringify(data));
  } else if (userId) {
    safeStorageSet(window.localStorage, `${WORKSPACE_PREFIX}${userId}`, JSON.stringify(data));
  }
  try {
    window.dispatchEvent(new CustomEvent(WORKSPACE_UPDATED_EVENT));
  } catch {
    // Guard against non-browser custom event issues
  }
}

export function upsertVideoInspectionSession(
  userId: string | undefined,
  isDemoSession: boolean,
  session: VideoInspectionSession,
): WorkspaceData {
  const current = loadWorkspaceData(userId, isDemoSession);
  const existing = current.videoSessions ?? [];
  const exists = existing.some((s) => s.session_id === session.session_id);
  const nextSessions = exists
    ? existing.map((s) => (s.session_id === session.session_id ? session : s))
    : [session, ...existing];
  const next: WorkspaceData = {
    ...current,
    videoSessions: nextSessions,
  };
  saveWorkspaceData(userId, isDemoSession, next);
  return next;
}

export function deleteWorkspaceInspection(
  userId: string | undefined,
  isDemoSession: boolean,
  inspectionId: string,
): { workspace: WorkspaceData; removedStorageUri: string | null } {
  const current = loadWorkspaceData(userId, isDemoSession);
  const target = current.inspections.find((i) => i.inspection_id === inspectionId);
  const remaining = current.inspections.filter((i) => i.inspection_id !== inspectionId);

  const nextSessions = (current.videoSessions ?? []).map((sess) => {
    if (!target || target.video_session_id !== sess.session_id) return sess;
    const sessionItems = remaining.filter((i) => i.video_session_id === sess.session_id);
    return {
      ...sess,
      total_detected: sessionItems.length,
      pass_count: sessionItems.filter((i) => i.decision === 'PASS').length,
      fail_count: sessionItems.filter((i) => i.decision === 'FAIL').length,
      review_count: sessionItems.filter((i) => i.decision === 'MANUAL_REVIEW').length,
    };
  });

  const next: WorkspaceData = {
    ...current,
    inspections: remaining,
    videoSessions: nextSessions,
  };
  saveWorkspaceData(userId, isDemoSession, next);
  return {
    workspace: next,
    removedStorageUri: target?.image_storage_uri ?? null,
  };
}

export function deleteWorkspaceVideoSession(
  userId: string | undefined,
  isDemoSession: boolean,
  sessionId: string,
): { workspace: WorkspaceData; removedStorageUris: string[] } {
  const current = loadWorkspaceData(userId, isDemoSession);
  const removedStorageUris = current.inspections
    .filter((i) => i.video_session_id === sessionId && i.image_storage_uri)
    .map((i) => i.image_storage_uri as string);

  const next: WorkspaceData = {
    ...current,
    inspections: current.inspections.filter((i) => i.video_session_id !== sessionId),
    videoSessions: (current.videoSessions ?? []).filter((s) => s.session_id !== sessionId),
  };
  saveWorkspaceData(userId, isDemoSession, next);
  return { workspace: next, removedStorageUris };
}

export function appendWorkspaceInspection(
  userId: string | undefined,
  isDemoSession: boolean,
  inspection: Inspection,
): WorkspaceData {
  const current = loadWorkspaceData(userId, isDemoSession);
  const next: WorkspaceData = {
    ...current,
    inspections: [{ ...inspection, is_demo: isDemoSession }, ...current.inspections],
  };
  saveWorkspaceData(userId, isDemoSession, next);
  return next;
}

export function updateWorkspaceInspection(
  userId: string | undefined,
  isDemoSession: boolean,
  inspectionId: string,
  updater: (prev: Inspection) => Inspection,
): WorkspaceData {
  const current = loadWorkspaceData(userId, isDemoSession);
  const next: WorkspaceData = {
    ...current,
    inspections: current.inspections.map((item) =>
      item.inspection_id === inspectionId ? updater(item) : item,
    ),
  };
  saveWorkspaceData(userId, isDemoSession, next);
  return next;
}

export function appendWorkspaceProduct(
  userId: string | undefined,
  isDemoSession: boolean,
  product: Product,
): WorkspaceData {
  const current = loadWorkspaceData(userId, isDemoSession);
  const next: WorkspaceData = {
    ...current,
    products: [product, ...current.products],
  };
  saveWorkspaceData(userId, isDemoSession, next);
  return next;
}

/**
 * Soft-archives a product profile so it is excluded from active selection
 * while preserving 100% of associated historical inspection records & reports.
 */
export function archiveWorkspaceProduct(
  userId: string | undefined,
  isDemoSession: boolean,
  productId: string,
): WorkspaceData {
  const current = loadWorkspaceData(userId, isDemoSession);
  const nowIso = new Date().toISOString();
  const next: WorkspaceData = {
    ...current,
    products: current.products.map((p) =>
      p.product_id === productId
        ? { ...p, active: false, archived_at: nowIso, updated_at: nowIso }
        : p,
    ),
  };
  saveWorkspaceData(userId, isDemoSession, next);
  return next;
}

export function updateWorkspaceProduct(
  userId: string | undefined,
  isDemoSession: boolean,
  productId: string,
  updates: Partial<Product>,
): WorkspaceData {
  const current = loadWorkspaceData(userId, isDemoSession);
  const nowIso = new Date().toISOString();
  const next: WorkspaceData = {
    ...current,
    products: current.products.map((p) =>
      p.product_id === productId ? { ...p, ...updates, updated_at: nowIso } : p,
    ),
  };
  saveWorkspaceData(userId, isDemoSession, next);
  return next;
}

export function saveWorkspaceQualityRules(
  userId: string | undefined,
  isDemoSession: boolean,
  rules: QualityRules,
): WorkspaceData {
  const current = loadWorkspaceData(userId, isDemoSession);
  const next: WorkspaceData = {
    ...current,
    qualityRules: { ...rules, updated_at: new Date().toISOString() },
  };
  saveWorkspaceData(userId, isDemoSession, next);
  return next;
}

export function resetWorkspaceQualityRules(
  userId: string | undefined,
  isDemoSession: boolean,
): WorkspaceData {
  return saveWorkspaceQualityRules(userId, isDemoSession, {
    ...DEFAULT_QUALITY_RULES,
    updated_at: new Date().toISOString(),
  });
}

export function appendWorkspaceBatch(
  userId: string | undefined,
  isDemoSession: boolean,
  batch: Batch,
): WorkspaceData {
  const current = loadWorkspaceData(userId, isDemoSession);
  const next: WorkspaceData = {
    ...current,
    batches: [batch, ...current.batches],
  };
  saveWorkspaceData(userId, isDemoSession, next);
  return next;
}

export function addWorkspaceReferenceImage(
  userId: string | undefined,
  isDemoSession: boolean,
  productId: string,
  imageMeta: ProductReferenceImage,
): WorkspaceData {
  const current = loadWorkspaceData(userId, isDemoSession);
  const nextProducts = current.products.map((p) => {
    if (p.product_id !== productId) return p;
    const updatedRefs = [imageMeta, ...(p.reference_images ?? [])];
    return {
      ...p,
      reference_images: updatedRefs,
      reference_image_count: updatedRefs.length,
      updated_at: new Date().toISOString(),
    };
  });
  const next: WorkspaceData = { ...current, products: nextProducts };
  saveWorkspaceData(userId, isDemoSession, next);
  return next;
}

export function removeWorkspaceReferenceImage(
  userId: string | undefined,
  isDemoSession: boolean,
  productId: string,
  referenceImageId: string,
): WorkspaceData {
  const current = loadWorkspaceData(userId, isDemoSession);
  const nextProducts = current.products.map((p) => {
    if (p.product_id !== productId) return p;
    const updatedRefs = (p.reference_images ?? []).filter(
      (img) => img.reference_image_id !== referenceImageId,
    );
    return {
      ...p,
      reference_images: updatedRefs,
      reference_image_count: updatedRefs.length,
      updated_at: new Date().toISOString(),
    };
  });
  const next: WorkspaceData = { ...current, products: nextProducts };
  saveWorkspaceData(userId, isDemoSession, next);
  return next;
}

export function updateWorkspaceReferenceImageAngle(
  userId: string | undefined,
  isDemoSession: boolean,
  productId: string,
  referenceImageId: string,
  angleLabel: string,
  replacement?: Partial<ProductReferenceImage>,
): WorkspaceData {
  const current = loadWorkspaceData(userId, isDemoSession);
  const nextProducts = current.products.map((p) => {
    if (p.product_id !== productId) return p;
    const updatedRefs = (p.reference_images ?? []).map((img) =>
      img.reference_image_id === referenceImageId
        ? { ...img, angle_label: angleLabel, ...replacement }
        : img,
    );
    return {
      ...p,
      reference_images: updatedRefs,
      updated_at: new Date().toISOString(),
    };
  });
  const next: WorkspaceData = { ...current, products: nextProducts };
  saveWorkspaceData(userId, isDemoSession, next);
  return next;
}

export function computeWorkspaceOverview(inspections: Inspection[]): DashboardOverview {
  const total = inspections.length;
  if (total === 0) {
    return {
      total_inspections: 0,
      pass_count: 0,
      fail_count: 0,
      manual_review_count: 0,
      pass_rate: null,
      fail_rate: null,
      defect_rate: null,
      average_quality_score: null,
      recent_inspections: [],
      defect_distribution: [],
      batch_trend: [],
      line_summaries: [],
    };
  }

  let passCount = 0;
  let failCount = 0;
  let reviewCount = 0;
  let defectiveUnits = 0;
  let scoreSum = 0;
  let scoreCount = 0;
  const defectCounts = new Map<string, number>();
  const dailyMap = new Map<
    string,
    { pass_count: number; fail_count: number; manual_review_count: number }
  >();

  for (const item of inspections) {
    if (item.decision === 'PASS') passCount += 1;
    else if (item.decision === 'FAIL') failCount += 1;
    else if (item.decision === 'MANUAL_REVIEW') reviewCount += 1;

    if (item.defects.length > 0) defectiveUnits += 1;
    if (typeof item.quality_score === 'number') {
      scoreSum += item.quality_score;
      scoreCount += 1;
    }

    for (const d of item.defects) {
      const label = d.defect_type || 'Unknown';
      defectCounts.set(label, (defectCounts.get(label) ?? 0) + 1);
    }

    const dayKey = item.created_at.slice(0, 10);
    const dayBucket = dailyMap.get(dayKey) ?? {
      pass_count: 0,
      fail_count: 0,
      manual_review_count: 0,
    };
    if (item.decision === 'PASS') dayBucket.pass_count += 1;
    else if (item.decision === 'FAIL') dayBucket.fail_count += 1;
    else if (item.decision === 'MANUAL_REVIEW') dayBucket.manual_review_count += 1;
    dailyMap.set(dayKey, dayBucket);
  }

  return {
    total_inspections: total,
    pass_count: passCount,
    fail_count: failCount,
    manual_review_count: reviewCount,
    pass_rate: Number(((passCount / total) * 100).toFixed(1)),
    fail_rate: Number(((failCount / total) * 100).toFixed(1)),
    defect_rate: Number(((defectiveUnits / total) * 100).toFixed(1)),
    average_quality_score: scoreCount > 0 ? Number((scoreSum / scoreCount).toFixed(1)) : null,
    recent_inspections: inspections.slice(0, 8),
    defect_distribution: Array.from(defectCounts.entries()).map(([defect_type, count]) => ({
      defect_type,
      count,
    })),
    batch_trend: Array.from(dailyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, counts]) => ({ date, ...counts })),
    line_summaries: [],
  };
}

export function computeWorkspaceAnalytics(inspections: Inspection[]): DefectAnalytics {
  if (inspections.length === 0) {
    return {
      defect_trends: [],
      defect_categories: [],
      severity_distribution: [],
      batch_comparisons: [],
    };
  }

  const categoryCounts = new Map<string, number>();
  const severityCounts = new Map<'low' | 'medium' | 'high' | 'critical', number>();
  const dateBuckets = new Map<string, { defects: number; pass: number; total: number }>();

  let totalDefects = 0;

  for (const item of inspections) {
    const day = item.created_at.slice(0, 10);
    const bucket = dateBuckets.get(day) ?? { defects: 0, pass: 0, total: 0 };
    bucket.total += 1;
    if (item.decision === 'PASS') bucket.pass += 1;
    bucket.defects += item.defects.length;
    dateBuckets.set(day, bucket);

    for (const d of item.defects) {
      totalDefects += 1;
      categoryCounts.set(d.defect_type, (categoryCounts.get(d.defect_type) ?? 0) + 1);
      severityCounts.set(d.severity, (severityCounts.get(d.severity) ?? 0) + 1);
    }
  }

  return {
    defect_trends: Array.from(dateBuckets.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, v]) => ({
        date,
        total_defects: v.defects,
        pass_rate: v.total > 0 ? Number(((v.pass / v.total) * 100).toFixed(1)) : null,
      })),
    defect_categories: Array.from(categoryCounts.entries()).map(([defect_type, count]) => ({
      defect_type,
      count,
      percentage: totalDefects > 0 ? Number(((count / totalDefects) * 100).toFixed(1)) : 0,
    })),
    severity_distribution: (['low', 'medium', 'high', 'critical'] as const)
      .filter((sev) => (severityCounts.get(sev) ?? 0) > 0)
      .map((severity) => ({
        severity,
        count: severityCounts.get(severity) ?? 0,
      })),
    batch_comparisons: [],
  };
}
