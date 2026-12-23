"""WekalaOS local computer-vision pipeline for flat-lay thrift photos."""

from .color import PALETTE, dominant_colors
from .markers import make_markers
from .measure import classify_size, load_config, measure_shirt
from .pipeline import CONTRACT_VERSION, PipelineError, analyze
from .rectify import MarkersNotFoundError, detect_markers, rectify_image
from .segment import ShirtBlob, extract_shirts, remove_background_mask
from .whitebg import make_white_bg_jpeg

__all__ = [
    "CONTRACT_VERSION",
    "PALETTE",
    "MarkersNotFoundError",
    "PipelineError",
    "ShirtBlob",
    "analyze",
    "classify_size",
    "detect_markers",
    "dominant_colors",
    "extract_shirts",
    "load_config",
    "make_markers",
    "make_white_bg_jpeg",
    "measure_shirt",
    "rectify_image",
    "remove_background_mask",
]
