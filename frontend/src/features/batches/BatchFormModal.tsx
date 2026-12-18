import { zodResolver } from '@hookform/resolvers/zod';
import { X } from 'lucide-react';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui';
import { batchFormSchema, type BatchFormValues } from '@/lib/schemas/forms';
import type { Batch, Product } from '@/types';

export function BatchFormModal({
  open,
  products,
  initialBatch,
  defaultProductId,
  isPending,
  onSubmit,
  onClose,
}: {
  open: boolean;
  products: Product[];
  initialBatch?: Batch | null;
  defaultProductId?: string;
  isPending: boolean;
  onSubmit: (values: BatchFormValues) => Promise<void> | void;
  onClose: () => void;
}) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<BatchFormValues>({
    resolver: zodResolver(batchFormSchema),
    defaultValues: {
      product_id: initialBatch?.product_id ?? defaultProductId ?? products[0]?.product_id ?? '',
      batch_code: initialBatch?.batch_code ?? '',
      production_line_id: initialBatch?.production_line_id ?? '',
      planned_quantity: initialBatch?.planned_quantity ?? '',
      status: (initialBatch?.status as BatchFormValues['status']) ?? 'active',
      started_at: initialBatch?.started_at ? initialBatch.started_at.slice(0, 16) : '',
    },
  });

  useEffect(() => {
    if (!open) return;
    reset({
      product_id: initialBatch?.product_id ?? defaultProductId ?? products[0]?.product_id ?? '',
      batch_code: initialBatch?.batch_code ?? '',
      production_line_id: initialBatch?.production_line_id ?? '',
      planned_quantity: initialBatch?.planned_quantity ?? '',
      status: (initialBatch?.status as BatchFormValues['status']) ?? 'active',
      started_at: initialBatch?.started_at ? initialBatch.started_at.slice(0, 16) : '',
    });
  }, [open, initialBatch, defaultProductId, products, reset]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isPending) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, isPending, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-inverse-surface/40 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="batch-modal-title"
      onClick={() => {
        if (!isPending) onClose();
      }}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-card border border-outline-subtle bg-surface-card p-6 shadow-elevated"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2
            id="batch-modal-title"
            className="font-display text-lg font-bold text-inverse-surface"
          >
            {initialBatch ? `Edit Batch — ${initialBatch.batch_code}` : 'Create Production Batch'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-secondary hover:bg-surface-container"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div className="rounded-xl border border-primary/15 bg-secondary-container/40 px-3.5 py-2.5 text-xs text-primary">
            A <strong>Batch</strong> represents a production lot linked to a Product Profile.
            Individual unit serial numbers or barcodes are recorded during inspection.
          </div>

          <div>
            <label
              htmlFor="batch-product-id"
              className="mb-1 block text-xs font-semibold text-inverse-surface"
            >
              Product Profile *
            </label>
            <select
              id="batch-product-id"
              {...register('product_id')}
              className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 text-sm text-inverse-surface focus:border-primary focus:outline-none"
            >
              <option value="">Select product profile...</option>
              {products.map((p) => (
                <option key={p.product_id} value={p.product_id}>
                  {p.name} ({p.product_code})
                </option>
              ))}
            </select>
            {errors.product_id ? (
              <p className="mt-1 text-xs text-error">{errors.product_id.message}</p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="batch-code"
                className="mb-1 block text-xs font-semibold text-inverse-surface"
              >
                Batch Code *
              </label>
              <input
                id="batch-code"
                type="text"
                placeholder="e.g. BATCH-2026-1218-A"
                {...register('batch_code')}
                className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 font-mono text-sm text-inverse-surface focus:border-primary focus:outline-none"
              />
              {errors.batch_code ? (
                <p className="mt-1 text-xs text-error">{errors.batch_code.message}</p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="batch-line"
                className="mb-1 block text-xs font-semibold text-inverse-surface"
              >
                Production Line
              </label>
              <input
                id="batch-line"
                type="text"
                placeholder="e.g. LINE-01"
                {...register('production_line_id')}
                className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 font-mono text-sm text-inverse-surface focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="batch-quantity"
                className="mb-1 block text-xs font-semibold text-inverse-surface"
              >
                Planned Qty
              </label>
              <input
                id="batch-quantity"
                type="number"
                placeholder="e.g. 5000"
                {...register('planned_quantity')}
                className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 font-mono text-sm text-inverse-surface focus:border-primary focus:outline-none"
              />
              {errors.planned_quantity ? (
                <p className="mt-1 text-xs text-error">{errors.planned_quantity.message}</p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="batch-status"
                className="mb-1 block text-xs font-semibold text-inverse-surface"
              >
                Status
              </label>
              <select
                id="batch-status"
                {...register('status')}
                className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 text-sm text-inverse-surface focus:border-primary focus:outline-none"
              >
                <option value="planned">Planned</option>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="completed">Completed</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="batch-started"
                className="mb-1 block text-xs font-semibold text-inverse-surface"
              >
                Production Date
              </label>
              <input
                id="batch-started"
                type="datetime-local"
                {...register('started_at')}
                className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-2.5 text-xs text-inverse-surface focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <Button variant="secondary" onClick={onClose} disabled={isPending}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={isPending}>
              {isPending ? 'Saving...' : initialBatch ? 'Save Batch' : 'Create Batch'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
