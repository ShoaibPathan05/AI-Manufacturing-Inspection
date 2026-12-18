import { useNavigate } from 'react-router-dom';
import { AppShell, PageHeader } from '@/components/layout';
import { Card } from '@/components/ui';
import { useCreateProduct } from '@/hooks/useApiQueries';
import { useToast } from '@/hooks/useToast';
import type { ProductFormValues } from '@/lib/schemas/forms';
import { ProductForm } from './ProductFormModal';

export function ProductFormPage() {
  const navigate = useNavigate();
  const { notify } = useToast();
  const createMutation = useCreateProduct();

  const handleCreate = async (values: ProductFormValues) => {
    try {
      const created = await createMutation.mutateAsync({
        product_code: values.product_code,
        name: values.name,
        category: values.category,
        description: values.description || undefined,
        active: values.active,
      });
      notify({
        variant: 'success',
        title: 'Product profile created',
        description: `${created.data.name} (${created.data.product_code}) saved.`,
      });
      navigate(`/products/${created.data.product_id}`);
    } catch (err) {
      notify({
        variant: 'error',
        title: 'Unable to create product',
        description: err instanceof Error ? err.message : 'Backend API unavailable.',
      });
    }
  };

  return (
    <AppShell
      title="New Product Profile"
      breadcrumbs={[
        { label: 'Overview', to: '/dashboard' },
        { label: 'Products', to: '/products' },
        { label: 'New Product' },
      ]}
    >
      <PageHeader
        title="Create Product Profile"
        description="Define a new product type inspection profile and criteria."
      />
      <Card className="max-w-2xl p-6">
        <ProductForm
          isPending={createMutation.isPending}
          onSubmit={handleCreate}
          onCancel={() => navigate('/products')}
        />
      </Card>
    </AppShell>
  );
}
