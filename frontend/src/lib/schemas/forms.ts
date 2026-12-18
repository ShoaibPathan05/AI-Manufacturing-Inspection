import { z } from 'zod';

export const loginFormSchema = z.object({
  email: z.string().trim().email('Enter a valid work email address.'),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
  rememberStation: z.boolean().default(true),
});

export type LoginFormValues = z.infer<typeof loginFormSchema>;

export const signUpFormSchema = z
  .object({
    name: z.string().trim().min(2, 'Full name is required (min 2 characters).'),
    email: z.string().trim().email('Enter a valid work email address.'),
    factoryName: z.string().trim().min(2, 'Plant or organization name is required.'),
    role: z.enum(['supervisor', 'operator', 'inspector', 'admin']).default('supervisor'),
    password: z.string().min(6, 'Password must be at least 6 characters.'),
    confirmPassword: z.string().min(6, 'Confirm your password.'),
  })
  .refine((vals) => vals.password === vals.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match.',
  });

export type SignUpFormValues = z.infer<typeof signUpFormSchema>;

export const productFormSchema = z.object({
  product_code: z
    .string()
    .trim()
    .min(2, 'Product code is required (min 2 characters).')
    .max(64, 'Product code must be 64 characters or less.'),
  name: z.string().trim().min(2, 'Product name is required.'),
  category: z.string().trim().min(2, 'Category is required.'),
  description: z.string().trim().max(500).optional().or(z.literal('')),
  active: z.boolean().default(true),
});

export type ProductFormValues = z.infer<typeof productFormSchema>;

export const batchFormSchema = z.object({
  product_id: z.string().uuid('Select a valid product profile.'),
  batch_code: z.string().trim().min(2, 'Batch code is required.'),
  production_line_id: z.string().trim().optional().or(z.literal('')),
  planned_quantity: z
    .union([z.coerce.number().int().positive('Planned quantity must be positive'), z.literal('')])
    .optional(),
  status: z.enum(['planned', 'active', 'paused', 'completed']).default('active'),
  started_at: z.string().trim().optional().or(z.literal('')),
});

export type BatchFormValues = z.infer<typeof batchFormSchema>;

export const reviewFormSchema = z
  .object({
    action: z.enum([
      'confirm_defect',
      'false_positive',
      'correct_defect_type',
      'change_severity',
      'accept_with_reason',
    ]),
    defect_id: z.string().optional().or(z.literal('')),
    corrected_defect_type: z.string().trim().optional().or(z.literal('')),
    corrected_severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
    reason: z
      .string()
      .trim()
      .min(3, 'Provide reviewer notes or justification (min 3 characters).')
      .max(500, 'Reviewer notes must be 500 characters or less.'),
  })
  .superRefine((val, ctx) => {
    if (val.action === 'correct_defect_type' && !val.corrected_defect_type) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['corrected_defect_type'],
        message: 'Specify the corrected defect type.',
      });
    }
    if (val.action === 'change_severity' && !val.corrected_severity) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['corrected_severity'],
        message: 'Select the updated severity.',
      });
    }
  });

export type ReviewFormValues = z.infer<typeof reviewFormSchema>;

export const qualityRulesFormSchema = z
  .object({
    pass_min_score: z.coerce.number().min(0).max(100),
    manual_review_min_score: z.coerce.number().min(0).max(100),
    fail_max_score: z.coerce.number().min(0).max(100).optional(),
    critical_defect_forces_fail: z.boolean(),
    unresolved_anomaly_forces_review: z.boolean(),
    severity_penalties: z.object({
      low: z.coerce.number().min(0).max(100),
      medium: z.coerce.number().min(0).max(100),
      high: z.coerce.number().min(0).max(100),
      critical: z.coerce.number().min(0).max(100),
    }),
    allowed_defect_types: z.array(z.string()).min(1, 'Select at least one tracked defect category').optional(),
    max_acceptable_severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
    max_permitted_defect_count: z.coerce.number().int().min(0).max(50).optional(),
    critical_defect_types: z.array(z.string()).optional(),
    detection_confidence_threshold: z.coerce.number().min(10).max(99).optional(),
    min_defect_size_px: z.coerce.number().min(10).max(10000).optional(),
    detection_sensitivity: z.enum(['conservative', 'balanced', 'high']).optional(),
    default_material_type: z.string().max(120).optional(),
    default_batch_code: z.string().max(80).optional(),
  })
  .refine((v) => v.manual_review_min_score <= v.pass_min_score, {
    message: 'Manual review minimum score cannot exceed PASS minimum score.',
    path: ['manual_review_min_score'],
  });

export type QualityRulesFormValues = z.infer<typeof qualityRulesFormSchema>;
