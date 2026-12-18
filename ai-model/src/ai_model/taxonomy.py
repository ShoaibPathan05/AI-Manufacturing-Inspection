"""Canonical industrial defect taxonomy and vetted dataset label mappings."""

from __future__ import annotations

from dataclasses import dataclass

from ai_model.product_profiles import ProductFamilyDefinition, load_product_families


@dataclass(frozen=True, slots=True)
class DefectClassDefinition:
    """Semantic definition of a canonical manufacturing defect class."""

    key: str
    display_name: str
    description: str
    default_critical: bool
    applicable_families: tuple[str, ...]


CANONICAL_DEFECT_TAXONOMY: dict[str, DefectClassDefinition] = {
    "scratch": DefectClassDefinition(
        key="scratch",
        display_name="Scratch",
        description="Elongated linear abrasion, score mark, or tooling scuff on product surface.",
        default_critical=False,
        applicable_families=(
            "metal_components",
            "automotive_parts",
            "plastic_products",
            "electronic_pcbs",
            "textile_fabric",
        ),
    ),
    "dent": DefectClassDefinition(
        key="dent",
        display_name="Dent",
        description="Localized depression, impact ding, or permanent surface indentation.",
        default_critical=False,
        applicable_families=(
            "metal_components",
            "automotive_parts",
            "plastic_products",
            "bottles_packaging",
        ),
    ),
    "crack": DefectClassDefinition(
        key="crack",
        display_name="Crack",
        description="Structural fracture, fissure, or split compromising integrity.",
        default_critical=True,
        applicable_families=(
            "metal_components",
            "automotive_parts",
            "plastic_products",
            "electronic_pcbs",
            "bottles_packaging",
        ),
    ),
    "rust": DefectClassDefinition(
        key="rust",
        display_name="Rust",
        description="Iron oxide discoloration or flaking oxidation on ferrous metal surfaces.",
        default_critical=False,
        applicable_families=("metal_components", "automotive_parts"),
    ),
    "corrosion": DefectClassDefinition(
        key="corrosion",
        display_name="Corrosion",
        description="Chemical or electrochemical pitting and surface degradation.",
        default_critical=False,
        applicable_families=("metal_components", "automotive_parts", "electronic_pcbs"),
    ),
    "deformation": DefectClassDefinition(
        key="deformation",
        display_name="Deformation",
        description="Warping, bending, crease, or geometric distortion outside tolerance.",
        default_critical=False,
        applicable_families=(
            "metal_components",
            "automotive_parts",
            "plastic_products",
            "textile_fabric",
            "bottles_packaging",
        ),
    ),
    "hole": DefectClassDefinition(
        key="hole",
        display_name="Hole / Pinhole",
        description="Unintended puncture, void, blowhole, or deep perforation.",
        default_critical=True,
        applicable_families=(
            "metal_components",
            "automotive_parts",
            "plastic_products",
            "electronic_pcbs",
            "textile_fabric",
            "bottles_packaging",
        ),
    ),
    "stain": DefectClassDefinition(
        key="stain",
        display_name="Stain / Contamination",
        description="Oil spot, water mark, chemical smudge, or foreign residue on surface.",
        default_critical=False,
        applicable_families=(
            "metal_components",
            "plastic_products",
            "electronic_pcbs",
            "textile_fabric",
            "bottles_packaging",
        ),
    ),
    "tear": DefectClassDefinition(
        key="tear",
        display_name="Tear",
        description="Ripped fabric fibers, torn film, or torn packaging label/seal.",
        default_critical=True,
        applicable_families=("textile_fabric", "bottles_packaging"),
    ),
    "missing_component": DefectClassDefinition(
        key="missing_component",
        display_name="Missing Component",
        description="Absent fastener, PCB component, bottle cap, or required sub-assembly part.",
        default_critical=True,
        applicable_families=("automotive_parts", "electronic_pcbs", "bottles_packaging"),
    ),
    "solder_defect": DefectClassDefinition(
        key="solder_defect",
        display_name="Solder Defect",
        description="Solder bridge, open circuit, spur, cold joint, or excess copper trace.",
        default_critical=True,
        applicable_families=("electronic_pcbs",),
    ),
    "surface_damage": DefectClassDefinition(
        key="surface_damage",
        display_name="Surface Damage",
        description="Localized surface marring, crazing, inclusion, or rolled pit.",
        default_critical=False,
        applicable_families=(
            "metal_components",
            "automotive_parts",
            "plastic_products",
            "electronic_pcbs",
            "textile_fabric",
            "bottles_packaging",
        ),
    ),
    "packaging_defect": DefectClassDefinition(
        key="packaging_defect",
        display_name="Packaging Defect",
        description="Damaged cap seal, crooked/peeling label, fill defect, or container crimp flaw.",
        default_critical=True,
        applicable_families=("plastic_products", "bottles_packaging"),
    ),
}

# Explicit dataset -> canonical taxonomy mappings preserving visual & semantic compatibility.
# Never blindly collapse unrelated classes across distinct product families.
DATASET_LABEL_MAPPINGS: dict[str, dict[str, str]] = {
    "NEU-DET": {
        "crazing": "crack",
        "inclusion": "surface_damage",
        "patches": "surface_damage",
        "pitted_surface": "corrosion",
        "rolled-in_scale": "surface_damage",
        "scratches": "scratch",
    },
    "GC10-DET": {
        "punching": "hole",
        "welding_line": "surface_damage",
        "crescent_gap": "deformation",
        "water_spot": "stain",
        "oil_spot": "stain",
        "silk_spot": "stain",
        "inclusion": "surface_damage",
        "rolled_pit": "dent",
        "crease": "deformation",
        "waist_folding": "deformation",
    },
    "DeepPCB": {
        "open": "solder_defect",
        "short": "solder_defect",
        "mousebite": "surface_damage",
        "spur": "solder_defect",
        "pinhole": "hole",
        "spurious_copper": "solder_defect",
    },
    "KolektorSDD2": {
        "defect": "crack",
        "crack": "crack",
        "surface_damage": "surface_damage",
    },
    "AITEX": {
        "broken_end": "tear",
        "broken_yarn": "tear",
        "broken_pick": "tear",
        "weft_curling": "deformation",
        "fuzzyball": "surface_damage",
        "cut_selvage": "tear",
        "crease": "deformation",
        "stain": "stain",
        "hole": "hole",
    },
    "BOTTLE-PACKAGING": {
        "broken_large": "crack",
        "broken_small": "crack",
        "contamination": "stain",
        "dent": "dent",
        "scuff": "scratch",
        "label_tear": "tear",
        "packaging_defect": "packaging_defect",
        "missing_cap": "missing_component",
    },
}


def map_source_label(
    dataset_name: str,
    raw_label: str,
    *,
    strict: bool = True,
) -> str:
    """Map a dataset-native defect label into a canonical taxonomy class without guesswork."""
    cleaned = raw_label.strip().lower().replace(" ", "_")
    mapping = DATASET_LABEL_MAPPINGS.get(dataset_name)
    if mapping is not None and cleaned in mapping:
        return mapping[cleaned]
    if cleaned in CANONICAL_DEFECT_TAXONOMY:
        return cleaned
    if strict:
        raise ValueError(
            f"Unmapped label '{raw_label}' for dataset '{dataset_name}'. "
            "Explicit semantic mapping required before training."
        )
    return cleaned


def validate_classes_for_product_family(
    product_family: str,
    class_names: list[str],
    *,
    families: dict[str, ProductFamilyDefinition] | None = None,
) -> list[str]:
    """Return warning messages if a defect class list mixes incompatible product-family classes."""
    catalog = families if families is not None else load_product_families()
    fam = catalog.get(product_family.strip().lower())
    if fam is None:
        return []
    allowed = set(fam.compatible_defect_classes)
    warnings: list[str] = []
    for cls_name in class_names:
        norm = cls_name.strip().lower()
        if norm not in allowed:
            warnings.append(
                f"Class '{cls_name}' is not listed as semantically compatible with "
                f"product family '{product_family}'."
            )
    return warnings
