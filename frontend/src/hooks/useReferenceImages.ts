import { useEffect, useState } from 'react';
import { SYNTHETIC_REFERENCE_IMAGES } from '@/lib/demo/syntheticData';
import { loadReferenceBlobUrl } from '@/lib/storage/referenceImageStore';
import type { Product, ProductReferenceImage } from '@/types';

/**
 * Resolves server-stored, demo, and IndexedDB-backed reference images for a product
 * so both ProductImagesPage and Continuous Inspection render clean multi-angle views.
 */
export function useResolvedReferenceImages(params: {
  product: Product | null | undefined;
  serverImages?: ProductReferenceImage[];
  usingDemo: boolean;
}): ProductReferenceImage[] {
  const { product, serverImages, usingDemo } = params;
  const [resolvedMap, setResolvedMap] = useState<Record<string, string>>({});

  const rawList: ProductReferenceImage[] = (() => {
    if (!product) return [];
    if (serverImages && serverImages.length > 0) return serverImages;
    if (product.reference_images && product.reference_images.length > 0) {
      return product.reference_images;
    }
    if (usingDemo) {
      return SYNTHETIC_REFERENCE_IMAGES[product.product_id] ?? [];
    }
    return [];
  })();

  useEffect(() => {
    let cancelled = false;
    const createdUrls: string[] = [];

    const resolveAll = async () => {
      const updates: Record<string, string> = {};
      for (const img of rawList) {
        const uri = img.storage_uri ?? img.image_url;
        if (uri && uri.startsWith('idb-ref://')) {
          const url = await loadReferenceBlobUrl(uri);
          if (url && !cancelled) {
            createdUrls.push(url);
            updates[img.reference_image_id] = url;
          }
        }
      }
      if (!cancelled && Object.keys(updates).length > 0) {
        setResolvedMap((prev) => ({ ...prev, ...updates }));
      }
    };

    void resolveAll();
    return () => {
      cancelled = true;
      for (const url of createdUrls) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
      }
    };
  }, [rawList]);

  return rawList.map((img) => ({
    ...img,
    image_url: resolvedMap[img.reference_image_id] ?? img.image_url,
  }));
}
