"""Hardware, dependency, and compute suitability checks before training or heavy inference."""

from __future__ import annotations

import ctypes
import importlib.util
import os
import platform
import shutil
import sys
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field


class HardwarePreflightReport(BaseModel):
    """Real observed compute environment snapshot."""

    python_version: str
    platform: str
    cpu_cores: int
    ram_total_gb: float
    ram_available_gb: float
    disk_free_gb: float
    cuda_available: bool
    gpu_count: int
    gpu_names: list[str] = Field(default_factory=list)
    installed_packages: dict[str, str | None] = Field(default_factory=dict)
    local_training_feasible: bool
    recommended_yolo_variant: str
    recommended_device: str
    limitations: list[str] = Field(default_factory=list)
    cloud_gpu_recommended: bool


def _get_memory_gb() -> tuple[float, float]:
    if os.name == "nt":
        class MEMORYSTATUSEX(ctypes.Structure):
            _fields_ = [
                ("dwLength", ctypes.c_ulong),
                ("dwMemoryLoad", ctypes.c_ulong),
                ("ullTotalPhys", ctypes.c_ulonglong),
                ("ullAvailPhys", ctypes.c_ulonglong),
                ("ullTotalPageFile", ctypes.c_ulonglong),
                ("ullAvailPageFile", ctypes.c_ulonglong),
                ("ullTotalVirtual", ctypes.c_ulonglong),
                ("ullAvailVirtual", ctypes.c_ulonglong),
                ("ullAvailExtendedVirtual", ctypes.c_ulonglong),
            ]

        mem = MEMORYSTATUSEX()
        mem.dwLength = ctypes.sizeof(MEMORYSTATUSEX)
        ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(mem))
        return round(mem.ullTotalPhys / (1024**3), 2), round(mem.ullAvailPhys / (1024**3), 2)

    if hasattr(os, "sysconf"):
        page_size = os.sysconf("SC_PAGE_SIZE")
        total = page_size * os.sysconf("SC_PHYS_PAGES")
        avail = page_size * os.sysconf("SC_AVPHYS_PAGES")
        return round(total / (1024**3), 2), round(avail / (1024**3), 2)
    return 0.0, 0.0


def inspect_training_environment(workspace_dir: Path | None = None) -> HardwarePreflightReport:
    """Inspect real CPU, RAM, disk, CUDA GPU, and Python ML package compatibility."""
    target = workspace_dir or Path(".")
    du = shutil.disk_usage(target)
    disk_free_gb = round(du.free / (1024**3), 2)
    ram_total_gb, ram_avail_gb = _get_memory_gb()

    pkg_names = (
        "torch",
        "torchvision",
        "ultralytics",
        "anomalib",
        "timm",
        "onnx",
        "onnxruntime",
        "cv2",
        "numpy",
        "scipy",
        "sklearn",
        "albumentations",
    )
    installed: dict[str, str | None] = {}
    for name in pkg_names:
        spec = importlib.util.find_spec(name)
        if spec is None:
            installed[name] = None
        else:
            mod = __import__(name)
            installed[name] = str(getattr(mod, "__version__", "installed"))

    cuda_available = False
    gpu_count = 0
    gpu_names: list[str] = []
    if installed.get("torch"):
        import torch  # type: ignore[import-not-found]

        cuda_available = bool(torch.cuda.is_available())
        gpu_count = int(torch.cuda.device_count()) if cuda_available else 0
        for idx in range(gpu_count):
            gpu_names.append(str(torch.cuda.get_device_name(idx)))

    limitations: list[str] = []
    if not cuda_available:
        limitations.append("No NVIDIA CUDA GPU detected; neural network training runs on CPU only.")
    if ram_avail_gb < 4.0:
        limitations.append(
            f"Low available RAM ({ram_avail_gb} GB free of {ram_total_gb} GB); "
            "multi-epoch YOLO/PatchCore training risks memory exhaustion."
        )
    if not installed.get("torch") or not installed.get("ultralytics"):
        limitations.append(
            "Training libraries (torch/ultralytics) are not installed in this environment."
        )
    if not installed.get("anomalib"):
        limitations.append(
            "anomalib is not installed in this environment; GPU Colab/isolated venv recommended for PatchCore training."
        )
    if disk_free_gb < 10.0:
        limitations.append(f"Low free disk space ({disk_free_gb} GB).")

    feasible = bool(
        installed.get("torch")
        and installed.get("ultralytics")
        and ram_avail_gb >= 3.5
        and disk_free_gb >= 10.0
        and cuda_available
    )
    device = "cuda:0" if cuda_available else "cpu"
    cloud_recommended = (not cuda_available) or ram_avail_gb < 4.0 or not installed.get("torch")

    return HardwarePreflightReport(
        python_version=sys.version.split()[0],
        platform=platform.platform(),
        cpu_cores=os.cpu_count() or 1,
        ram_total_gb=ram_total_gb,
        ram_available_gb=ram_avail_gb,
        disk_free_gb=disk_free_gb,
        cuda_available=cuda_available,
        gpu_count=gpu_count,
        gpu_names=gpu_names,
        installed_packages=installed,
        local_training_feasible=feasible,
        recommended_yolo_variant="yolo26s",
        recommended_device=device,
        limitations=limitations,
        cloud_gpu_recommended=cloud_recommended,
    )
