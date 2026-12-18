import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, ClipboardCheck, ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button, Card } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useSubmitReview } from '@/hooks/useApiQueries';
import { useToast } from '@/hooks/useToast';
import { reviewFormSchema, type ReviewFormValues } from '@/lib/schemas/forms';
import { updateWorkspaceInspection } from '@/lib/workspace/workspaceStore';
import type { Defect, Inspection, ReviewAction } from '@/types';

const REVIEW_ACTIONS: Array<{ value: ReviewAction; label: string; hint: string }> = [
  {
    value: 'confirm_defect',
    label: 'Confirm Defect',
    hint: 'Verify AI-detected defect is genuine.',
  },
  {
    value: 'false_positive',
    label: 'Mark False Positive',
    hint: 'Flag an incorrect detection for dataset review.',
  },
  {
    value: 'correct_defect_type',
    label: 'Correct Defect Type',
    hint: 'Relabel an unknown anomaly or misclassified defect.',
  },
  {
    value: 'change_severity',
    label: 'Change Severity',
    hint: 'Adjust severity rating with justification.',
  },
  {
    value: 'accept_with_reason',
    label: 'Mark Acceptable with Reason',
    hint: 'Approve unit despite minor/cosmetic finding.',
  },
];

const REVIEW_STATE_STYLES: Record<string, string> = {
  pending: 'bg-warning-container text-warning border-warning/20',
  confirmed: 'bg-secondary-container text-primary border-primary/20',
  rejected: 'bg-error-container text-error border-error/20',
  corrected: 'bg-secondary-container text-primary border-primary/20',
};

export function HumanReviewPanel({
  inspection,
  selectedDefectId,
  isBackendOffline,
  onReviewSubmitted,
}: {
  inspection: Inspection;
  selectedDefectId: string | null;
  isBackendOffline: boolean;
  onReviewSubmitted?: (updated: Inspection) => void;
}) {
  const { user, isDemoSession } = useAuth();
  const { notify } = useToast();
  const submitReviewMutation = useSubmitReview(inspection.inspection_id);
  const [submittedNote, setSubmittedNote] = useState<string | null>(null);

  const {
    register,
    watch,
    setValue,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ReviewFormValues>({
    resolver: zodResolver(reviewFormSchema),
    defaultValues: {
      action: 'confirm_defect',
      defect_id: selectedDefectId ?? inspection.defects[0]?.defect_id ?? '',
      corrected_defect_type: '',
      corrected_severity: 'medium',
      reason: '',
    },
  });

  useEffect(() => {
    if (selectedDefectId) {
      setValue('defect_id', selectedDefectId);
    }
  }, [selectedDefectId, setValue]);

  const currentAction = watch('action');
  const reviewState = inspection.review_state ?? 'pending';

  const onSubmit = async (values: ReviewFormValues) => {
    setSubmittedNote(null);
    if (isBackendOffline) {
      const nextReviewState =
        values.action === 'false_positive'
          ? 'rejected'
          : values.action === 'correct_defect_type' || values.action === 'change_severity'
            ? 'corrected'
            : 'confirmed';

      let updatedInspection: Inspection | null = null;
      updateWorkspaceInspection(
        user?.user_id,
        isDemoSession || Boolean(inspection.is_demo),
        inspection.inspection_id,
        (prev) => {
          updatedInspection = {
            ...prev,
            // Preserve original AI decision unchanged; record human review separately
            review_state: nextReviewState,
            operator_note: values.reason,
          };
          return updatedInspection;
        },
      );

      const resolved = updatedInspection ?? {
        ...inspection,
        review_state: nextReviewState,
        operator_note: values.reason,
      };
      setSubmittedNote(
        `Human review saved locally (${values.action.replace(/_/g, ' ')}). Original AI decision (${inspection.decision ?? 'Pending'}) preserved unchanged.`,
      );
      reset({
        action: values.action,
        defect_id: values.defect_id,
        corrected_defect_type: '',
        corrected_severity: 'medium',
        reason: '',
      });
      onReviewSubmitted?.(resolved);
      notify({
        variant: 'success',
        title: 'Human review recorded',
        description: `Review state updated to "${nextReviewState}" (original AI decision preserved).`,
      });
      return;
    }

    try {
      const response = await submitReviewMutation.mutateAsync({
        action: values.action,
        defect_id: values.defect_id || undefined,
        corrected_defect_type:
          values.action === 'correct_defect_type' ? values.corrected_defect_type : undefined,
        corrected_severity:
          values.action === 'change_severity' ? values.corrected_severity : undefined,
        reason: values.reason,
      });

      setSubmittedNote(
        `Review recorded (${values.action.replace(/_/g, ' ')}). Feedback queued for steward verification — no automatic retraining occurs on click.`,
      );
      reset({
        action: values.action,
        defect_id: values.defect_id,
        corrected_defect_type: '',
        corrected_severity: 'medium',
        reason: '',
      });
      onReviewSubmitted?.(response.data);
      notify({
        variant: 'success',
        title: 'Human review submitted',
        description: `Updated review state for inspection ${inspection.inspection_id.slice(0, 8)}.`,
      });
    } catch (err) {
      notify({
        variant: 'error',
        title: 'Failed to submit review',
        description: err instanceof Error ? err.message : 'Request failed.',
      });
    }
  };

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-outline-subtle pb-3">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="h-4 w-4 text-primary" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-inverse-surface">
            Human-in-the-Loop Quality Review
          </h2>
        </div>

        <span
          className={`rounded-pill border px-2.5 py-0.5 font-mono text-[11px] font-semibold capitalize ${
            REVIEW_STATE_STYLES[reviewState] ?? 'border-outline/20 bg-surface-container text-secondary'
          }`}
        >
          Review State: {reviewState}
        </span>
      </div>

      {submittedNote ? (
        <div
          role="status"
          className="mb-4 flex items-start gap-2 rounded-xl border border-primary/20 bg-secondary-container/50 p-3 text-xs text-primary"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{submittedNote}</span>
        </div>
      ) : null}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {/* Review Action Selector */}
        <div>
          <span className="mb-2 block text-xs font-semibold text-inverse-surface">
            Review Action *
          </span>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {REVIEW_ACTIONS.map((opt) => {
              const active = currentAction === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setValue('action', opt.value, { shouldValidate: true })}
                  className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                    active
                      ? 'border-primary bg-secondary-container/50 text-primary'
                      : 'border-outline-subtle bg-surface text-inverse-surface hover:bg-surface-container/70'
                  }`}
                >
                  <p className="text-xs font-semibold">{opt.label}</p>
                  <p className="mt-0.5 text-[11px] text-secondary">{opt.hint}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Target Defect Selector */}
        {inspection.defects.length > 0 ? (
          <div>
            <label
              htmlFor="review-defect-id"
              className="mb-1 block text-xs font-semibold text-inverse-surface"
            >
              Target Defect (optional)
            </label>
            <select
              id="review-defect-id"
              {...register('defect_id')}
              className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
            >
              <option value="">Entire Inspection</option>
              {inspection.defects.map((d: Defect, idx: number) => (
                <option key={d.defect_id} value={d.defect_id}>
                  #{idx + 1} — {d.defect_type} ({d.severity})
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {currentAction === 'correct_defect_type' ? (
          <div>
            <label
              htmlFor="review-corrected-type"
              className="mb-1 block text-xs font-semibold text-inverse-surface"
            >
              Corrected Defect Type *
            </label>
            <input
              id="review-corrected-type"
              type="text"
              placeholder="e.g. scratch, crack, dent, pinhole, surface contamination"
              {...register('corrected_defect_type')}
              className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
            />
            {errors.corrected_defect_type ? (
              <p className="mt-1 text-xs text-error">{errors.corrected_defect_type.message}</p>
            ) : null}
          </div>
        ) : null}

        {currentAction === 'change_severity' ? (
          <div>
            <label
              htmlFor="review-corrected-severity"
              className="mb-1 block text-xs font-semibold text-inverse-surface"
            >
              Updated Severity *
            </label>
            <select
              id="review-corrected-severity"
              {...register('corrected_severity')}
              className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
            {errors.corrected_severity ? (
              <p className="mt-1 text-xs text-error">{errors.corrected_severity.message}</p>
            ) : null}
          </div>
        ) : null}

        <div>
          <label
            htmlFor="review-reason"
            className="mb-1 block text-xs font-semibold text-inverse-surface"
          >
            Reviewer Notes / Justification *
          </label>
          <textarea
            id="review-reason"
            rows={3}
            placeholder="Document visual evidence, lighting notes, or reason for override/acceptance..."
            {...register('reason')}
            className="w-full rounded-xl border border-outline/30 bg-surface-card p-3 text-xs text-inverse-surface focus:border-primary focus:outline-none"
          />
          {errors.reason ? (
            <p className="mt-1 text-xs text-error">{errors.reason.message}</p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="flex items-center gap-1.5 text-[11px] text-secondary">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Audit record preserves original AI output unchanged.</span>
          </p>

          <Button type="submit" variant="primary" disabled={submitReviewMutation.isPending}>
            {submitReviewMutation.isPending ? 'Submitting Review...' : 'Submit Human Review'}
          </Button>
        </div>
      </form>
    </Card>
  );
}
