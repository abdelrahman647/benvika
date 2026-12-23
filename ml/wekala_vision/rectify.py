"""Detect the 4 corner ArUco markers and warp the carpet to a top-down view."""

from __future__ import annotations

import cv2
import numpy as np

from .markers import MARKER_IDS, get_aruco_dictionary

DEFAULT_PX_PER_CM = 20.0


class MarkersNotFoundError(ValueError):
    """Raised when fewer than the 4 required ArUco markers (0-3) are detected."""

    def __init__(self, found_ids: list[int]):
        missing = [mid for mid in MARKER_IDS if mid not in found_ids]
        self.found_ids = sorted(found_ids)
        self.missing_ids = missing
        super().__init__(
            f"Expected 4 ArUco markers (0=TL, 1=TR, 2=BR, 3=BL), "
            f"found {len(self.found_ids)} ({self.found_ids}). Missing IDs: {missing}."
        )


def detect_markers(image_bgr: np.ndarray) -> dict[int, np.ndarray]:
    """Return mapping {marker_id: center_xy} for detected DICT_4X4_50 markers 0..3."""
    if image_bgr.ndim == 3:
        gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY)
    else:
        gray = image_bgr

    dictionary = get_aruco_dictionary()
    if hasattr(cv2.aruco, "ArucoDetector"):
        params = cv2.aruco.DetectorParameters()
        detector = cv2.aruco.ArucoDetector(dictionary, params)
        corners, ids, _ = detector.detectMarkers(gray)
    else:
        params = cv2.aruco.DetectorParameters_create()
        corners, ids, _ = cv2.aruco.detectMarkers(gray, dictionary, parameters=params)

    centers: dict[int, np.ndarray] = {}
    if ids is None:
        return centers

    for corner, raw_id in zip(corners, ids.flatten()):
        marker_id = int(raw_id)
        if marker_id in MARKER_IDS:
            pts = corner.reshape(4, 2)
            centers[marker_id] = pts.mean(axis=0).astype(np.float32)

    return centers


def rectify_image(
    image_bgr: np.ndarray,
    carpet_width_cm: float,
    carpet_height_cm: float,
    px_per_cm: float = DEFAULT_PX_PER_CM,
) -> tuple[np.ndarray, np.ndarray]:
    """Rectify the area between marker centers 0(TL), 1(TR), 2(BR), 3(BL).

    Returns (rectified_bgr, homography_3x3).
    """
    if carpet_width_cm <= 0 or carpet_height_cm <= 0:
        raise ValueError("carpet_width_cm and carpet_height_cm must be positive.")
    if px_per_cm <= 0:
        raise ValueError("px_per_cm must be positive.")

    centers = detect_markers(image_bgr)
    if not all(mid in centers for mid in MARKER_IDS):
        raise MarkersNotFoundError(list(centers.keys()))

    src = np.array(
        [centers[0], centers[1], centers[2], centers[3]],
        dtype=np.float32,
    )

    out_w = int(round(carpet_width_cm * px_per_cm))
    out_h = int(round(carpet_height_cm * px_per_cm))
    dst = np.array(
        [
            [0, 0],
            [out_w - 1, 0],
            [out_w - 1, out_h - 1],
            [0, out_h - 1],
        ],
        dtype=np.float32,
    )

    homography = cv2.getPerspectiveTransform(src, dst)
    rectified = cv2.warpPerspective(
        image_bgr,
        homography,
        (out_w, out_h),
        flags=cv2.INTER_LINEAR,
    )
    return rectified, homography
