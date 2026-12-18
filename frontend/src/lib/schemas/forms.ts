import { z } from 'zod';

export const loginFormSchema = z.object({
  email: z.string().trim().email('Enter a valid work email address.'),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
  rememberStation: z.boolean().default(true),
});

export type LoginFormValues = z.infer<typeof loginFormSchema>;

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

export const qualityRulesFormSchema = z.object({
  pass_min_score: z.coerce.number().min(0).max(100),
  manual_review_min_score: z.coerce.number().min(0).max(100),
  critical_defect_forces_fail: z.boolean(),
  unresolved_anomaly_forces_review: z.boolean(),
  severity_penalties: z.object({
    low: z.coerce.number().min(0).max(100),
    medium: z.coerce.number().min(0).max(100),
    high: z.coerce.number().min(0).max(100),
    critical: z.coerce.number().min(0).max(100),
  }),
});

export type QualityRulesFormValues = z.infer<typeof qualityRulesFormSchema>;
