"""WideResNet50-2 (layer2 + layer3) PatchCore feature extractor in ONNX Runtime (no runtime PyTorch needed)."""

from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np

from ai_model.registry import compute_sha256

IMAGENET_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
IMAGENET_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)


def export_wideresnet50_2_patchcore_onnx(
    output_onnx_path: Path,
    *,
    input_size: tuple[int, int] = (224, 224),
    embed_dim: int = 384,
) -> tuple[Path, str]:
    """Export frozen ImageNet WideResNet50-2 layer2+layer3 patch feature extractor to ONNX.

    Architecture matches PatchCore (Roth et al., CVPR 2022):
    - Frozen torchvision `wide_resnet50_2` (IMAGENET1K_V2 or V1 fallback) up to `layer3`.
    - Local neighborhood aggregation (`AvgPool2d(kernel_size=3, stride=1, padding=1)`) on both
      `layer2` (512 ch @ H/8 x W/8) and `layer3` (1024 ch @ H/16 x W/16).
    - Bilinear upsampling of `layer3` to match `layer2` grid (28x28 at 224x224 input).
    - Concatenation (1536 ch) + deterministic 1D channel adaptive average pool (`embed_dim=384`)
      yielding shape `[B, H_grid * W_grid, embed_dim]` for compact CPU/GPU coreset scoring.
    """
    try:
        import torch
        import torch.nn as nn
        import torch.nn.functional as F
        from torchvision.models import Wide_ResNet50_2_Weights, wide_resnet50_2
    except ImportError as exc:
        raise RuntimeError(
            "Exporting WideResNet50-2 ONNX requires 'torch' and 'torchvision' in ai-model/.venv or Colab."
        ) from exc

    class _PatchCoreWideResNet50Backbone(nn.Module):
        def __init__(self, target_dim: int) -> None:
            super().__init__()
            try:
                base = wide_resnet50_2(weights=Wide_ResNet50_2_Weights.IMAGENET1K_V2)
            except Exception:
                base = wide_resnet50_2(weights=Wide_ResNet50_2_Weights.IMAGENET1K_V1)
            base.eval()
            for p in base.parameters():
                p.requires_grad_(False)
            self.conv1 = base.conv1
            self.bn1 = base.bn1
            self.relu = base.relu
            self.maxpool = base.maxpool
            self.layer1 = base.layer1
            self.layer2 = base.layer2
            self.layer3 = base.layer3
            self.agg = nn.AvgPool2d(kernel_size=3, stride=1, padding=1)
            self.target_dim = target_dim

        def forward(self, x: torch.Tensor) -> torch.Tensor:
            x = self.conv1(x)
            x = self.bn1(x)
            x = self.relu(x)
            x = self.maxpool(x)
            x = self.layer1(x)
            f2 = self.layer2(x)
            f3 = self.layer3(f2)

            p2 = self.agg(f2)
            p3 = self.agg(f3)
            p3_up = F.interpolate(p3, size=p2.shape[-2:], mode="bilinear", align_corners=False)
            fused = torch.cat([p2, p3_up], dim=1)  # [B, 1536, Gh, Gw]
            bsz, ch, gh, gw = fused.shape
            # Reshape spatial patches -> [B * Gh * Gw, 1, 1536] and pool channel groups -> [B, Gh * Gw, target_dim]
            flat = fused.permute(0, 2, 3, 1).reshape(bsz * gh * gw, 1, ch)
            pooled = F.adaptive_avg_pool1d(flat, self.target_dim).reshape(bsz, gh * gw, self.target_dim)
            return pooled

    module = _PatchCoreWideResNet50Backbone(embed_dim).eval()
    target = Path(output_onnx_path).resolve()
    target.parent.mkdir(parents=True, exist_ok=True)
    dummy = torch.zeros(1, 3, input_size[1], input_size[0], dtype=torch.float32)

    with torch.no_grad():
        torch.onnx.export(
            module,
            dummy,
            str(target),
            input_names=["images"],
            output_names=["patch_embeddings"],
            dynamic_axes={"images": {0: "batch"}, "patch_embeddings": {0: "batch"}},
            opset_version=17,
            do_constant_folding=True,
        )
    return target, compute_sha256(target)


class WideResNetOnnxFeatureExtractor:
    """Thread-safe ONNX Runtime feature extractor for WideResNet50-2 layer2+layer3 embeddings."""

    def __init__(
        self,
        onnx_path: Path,
        *,
        input_size: tuple[int, int] = (224, 224),
        expected_sha256: str | None = None,
    ) -> None:
        import onnxruntime as ort

        resolved = Path(onnx_path).resolve()
        if not resolved.is_file():
            raise FileNotFoundError(f"WideResNet50-2 ONNX backbone missing at {resolved}")
        if expected_sha256:
            actual_sha = compute_sha256(resolved)
            if actual_sha != expected_sha256.strip().lower():
                raise ValueError(
                    f"WideResNet50-2 ONNX checksum mismatch: expected {expected_sha256}, got {actual_sha}"
                )
        self._onnx_path = resolved
        self._input_size = input_size
        self._session = ort.InferenceSession(
            str(resolved),
            providers=["CPUExecutionProvider"],
        )
        self._input_name = self._session.get_inputs()[0].name

    def extract(self, rgb_array: np.ndarray) -> np.ndarray:
        """Extract [N_patches, embed_dim] L2-normalized float32 embeddings from RGB uint8 image."""
        target_w, target_h = self._input_size
        resized = cv2.resize(rgb_array, (target_w, target_h), interpolation=cv2.INTER_LINEAR)
        img_f = resized.astype(np.float32) / 255.0
        norm = (img_f - IMAGENET_MEAN) / IMAGENET_STD
        tensor = np.transpose(norm, (2, 0, 1))[None, ...].astype(np.float32)
        out = self._session.run(None, {self._input_name: tensor})[0]
        feats = np.asarray(out[0], dtype=np.float32)
        norms = np.linalg.norm(feats, axis=1, keepdims=True)
        return feats / np.maximum(norms, 1e-6)
