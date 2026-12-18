import { zodResolver } from '@hookform/resolvers/zod';
import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui';
import { useModalEntrance } from '@/lib/animations/gsapMotion';
import { productFormSchema, type ProductFormValues } from '@/lib/schemas/forms';
import type { Product } from '@/types';

export function ProductForm({
  initialProduct,
  isPending,
  onSubmit,
  onCancel,
  submitLabel,
}: {
  initialProduct?: Product | null;
  isPending: boolean;
  onSubmit: (values: ProductFormValues) => Promise<void> | void;
  onCancel?: () => void;
  submitLabel?: string;
}) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ProductFormValues>({
    resolver: zodResolver(productFormSchema),
    defaultValues: {
      product_code: initialProduct?.product_code ?? '',
      name: initialProduct?.name ?? '',
      category: initialProduct?.category ?? '',
      description: initialProduct?.description ?? '',
      active: initialProduct?.active ?? true,
    },
  });

  useEffect(() => {
    reset({
      product_code: initialProduct?.product_code ?? '',
      name: initialProduct?.name ?? '',
      category: initialProduct?.category ?? '',
      description: initialProduct?.description ?? '',
      active: initialProduct?.active ?? true,
    });
  }, [initialProduct, reset]);

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <div className="rounded-xl border border-primary/15 bg-secondary-container/40 px-3.5 py-2.5 text-xs text-primary">
        A <strong>Product Profile</strong> defines a reusable product type (e.g., 10ml Amber Vial),
        not each individual physical unit. Attach serial numbers/barcodes per inspection.
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="product-form-name"
            className="mb-1 block text-xs font-semibold text-inverse-surface"
          >
            Product Name *
          </label>
          <input
            id="product-form-name"
            type="text"
            placeholder="e.g. 10ml Amber Borosilicate Vial"
            {...register('name')}
            className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 text-sm text-inverse-surface focus:border-primary focus:outline-none"
          />
          {errors.name ? <p className="mt-1 text-xs text-error">{errors.name.message}</p> : null}
        </div>

        <div>
          <label
            htmlFor="product-form-code"
            className="mb-1 block text-xs font-semibold text-inverse-surface"
          >
            Product Code (SKU) *
          </label>
          <input
            id="product-form-code"
            type="text"
            placeholder="e.g. SKU-409"
            {...register('product_code')}
            className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 font-mono text-sm text-inverse-surface focus:border-primary focus:outline-none"
          />
          {errors.product_code ? (
            <p className="mt-1 text-xs text-error">{errors.product_code.message}</p>
          ) : null}
        </div>
      </div>

      <div>
        <label
          htmlFor="product-form-category"
          className="mb-1 block text-xs font-semibold text-inverse-surface"
        >
          Category *
        </label>
        <input
          id="product-form-category"
          type="text"
          placeholder="e.g. Pharmaceutical Glassware"
          {...register('category')}
          className="h-10 w-full rounded-xl border border-outline/30 bg-surface-card px-3 text-sm text-inverse-surface focus:border-primary focus:outline-none"
        />
        {errors.category ? (
          <p className="mt-1 text-xs text-error">{errors.category.message}</p>
        ) : null}
      </div>

      <div>
        <label
          htmlFor="product-form-description"
          className="mb-1 block text-xs font-semibold text-inverse-surface"
        >
          Inspection Description / Notes
        </label>
        <textarea
          id="product-form-description"
          rows={3}
          placeholder="Describe critical surfaces, tolerances, or lighting setup..."
          {...register('description')}
          className="w-full rounded-xl border border-outline/30 bg-surface-card p-3 text-sm text-inverse-surface focus:border-primary focus:outline-none"
        />
        {errors.description ? (
          <p className="mt-1 text-xs text-error">{errors.description.message}</p>
        ) : null}
      </div>

      <label className="flex items-center gap-2.5 text-xs font-medium text-inverse-surface">
        <input
          type="checkbox"
          {...register('active')}
          className="h-4 w-4 rounded border-outline/40 accent-primary"
        />
        <span>Profile active for production line inspections</span>
      </label>

      <div className="flex items-center justify-end gap-2.5 pt-2">
        {onCancel ? (
          <Button variant="secondary" onClick={onCancel} disabled={isPending}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" variant="primary" disabled={isPending}>
          {isPending ? 'Saving...' : submitLabel ?? (initialProduct ? 'Save Changes' : 'Create Product')}
        </Button>
      </div>
    </form>
  );
}

export function ProductFormModal({
  open,
  initialProduct,
  isPending,
  onSubmit,
  onClose,
}: {
  open: boolean;
  initialProduct?: Product | null;
  isPending: boolean;
  onSubmit: (values: ProductFormValues) => Promise<void> | void;
  onClose: () => void;
}) {
  const backdropRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  useModalEntrance(open, backdropRef, panelRef);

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
      ref={backdropRef}
      className="fixed inset-0 z-50 flex items-center justify-center bg-inverse-surface/40 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
      onClick={() => {
        if (!isPending) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-card border border-outline-subtle bg-surface-card p-6 shadow-elevated"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2
            id="product-modal-title"
            className="font-display text-lg font-bold text-inverse-surface"
          >
            {initialProduct ? `Edit Product — ${initialProduct.product_code}` : 'Add Product Profile'}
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

        <ProductForm
          initialProduct={initialProduct}
          isPending={isPending}
          onSubmit={onSubmit}
          onCancel={onClose}
        />
      </div>
    </div>
  );
}
