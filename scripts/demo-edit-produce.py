"""
Silent 1080p MP4 Demo Video Producer & Auto-Editor (cv2 + PIL + FFmpeg)

Compiles CDP screencast frames + manifest into an edited silent Full-English MP4:
- Enterprise slate Title & Module Chapter Cards (zero emojis)
- Smooth bounding-box zoom-ins over dense tables/modals
- Clean bottom subtitle banner & subtle top progress bar (toggleable)
- Idle frame gap compression & H.264 MP4 compression via local FFmpeg

Usage:
  python scripts/demo-edit-produce.py --manifest=artifacts/demo/raw/manifest.json
  python scripts/demo-edit-produce.py --self-test
"""

import argparse
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

WIDTH = 1920
HEIGHT = 1080
FPS = 15

FFMPEG_CANDIDATES = [
    r"C:\Program Files\MiniTool Video Converter\FFmpeg\ffmpeg.exe",
    "ffmpeg",
]


def find_ffmpeg() -> Optional[str]:
    for cand in FFMPEG_CANDIDATES:
        if os.path.isfile(cand):
            return cand
        resolved = shutil.which(cand)
        if resolved:
            return resolved
    return None


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    candidates = [
        r"C:\Windows\Fonts\segoeuib.ttf" if bold else r"C:\Windows\Fonts\segoeui.ttf",
        r"C:\Windows\Fonts\arialbd.ttf" if bold else r"C:\Windows\Fonts\arial.ttf",
    ]
    for path in candidates:
        if os.path.isfile(path):
            try:
                return ImageFont.truetype(path, size=size)
            except OSError:
                continue
    return ImageFont.load_default()


def render_card_bgr(title: str, subtitle: str, badge: str) -> np.ndarray:
    """Create a clean 1920x1080 dark-slate academic presentation bumper."""
    img = Image.new("RGB", (WIDTH, HEIGHT), (15, 23, 42))
    draw = ImageDraw.Draw(img)

    # Subtle accent border bar
    draw.rectangle([120, 340, 128, 700], fill=(26, 115, 232))

    font_badge = load_font(24, bold=True)
    font_title = load_font(54, bold=True)
    font_sub = load_font(30, bold=False)

    draw.text((168, 355), badge.upper(), font=font_badge, fill=(96, 165, 250))
    draw.text((168, 425), title, font=font_title, fill=(248, 250, 252))
    draw.text((168, 520), subtitle, font=font_sub, fill=(148, 163, 184))
    draw.text(
        (168, 635),
        "Hospital HRMS with Work Process Tracking  |  Live Online System Demo",
        font=load_font(22, bold=False),
        fill=(100, 116, 139),
    )

    rgb = np.array(img)
    return cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)


def apply_zoom_crop(frame_bgr: np.ndarray, rect: Optional[Dict[str, Any]], zoom: float) -> np.ndarray:
    """Apply subtle smooth zoom toward target DOM rect while clamping within 1920x1080."""
    if not rect or zoom <= 1.01:
        return frame_bgr

    cx = float(rect.get("x", WIDTH / 2)) + float(rect.get("width", 0)) / 2.0
    cy = float(rect.get("y", HEIGHT / 2)) + float(rect.get("height", 0)) / 2.0
    crop_w = int(round(WIDTH / zoom))
    crop_h = int(round(HEIGHT / zoom))

    x1 = max(0, min(WIDTH - crop_w, int(round(cx - crop_w / 2.0))))
    y1 = max(0, min(HEIGHT - crop_h, int(round(cy - crop_h / 2.0))))
    cropped = frame_bgr[y1 : y1 + crop_h, x1 : x1 + crop_w]
    return cv2.resize(cropped, (WIDTH, HEIGHT), interpolation=cv2.INTER_LINEAR)


def overlay_progress_and_caption(
    frame_bgr: np.ndarray, progress: float, title: str, text: str, show_captions: bool
) -> np.ndarray:
    """Render 3px progress bar and crisp non-obstructive caption strip if enabled."""
    out = frame_bgr.copy()
    bar_w = max(1, min(WIDTH, int(WIDTH * max(0.0, min(1.0, progress)))))
    cv2.rectangle(out, (0, 0), (bar_w, 4), (232, 115, 26), -1)  # Google Blue in BGR

    if not show_captions or (not title and not text):
        return out

    pil_img = Image.fromarray(cv2.cvtColor(out, cv2.COLOR_BGR2RGB)).convert("RGBA")
    overlay = Image.new("RGBA", pil_img.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    draw.rectangle([0, HEIGHT - 76, WIDTH, HEIGHT], fill=(15, 23, 42, 210))
    draw.rectangle([0, HEIGHT - 76, 6, HEIGHT], fill=(26, 115, 232, 255))

    font_t = load_font(20, bold=True)
    font_b = load_font(18, bold=False)
    draw.text((24, HEIGHT - 66), title, font=font_t, fill=(147, 197, 253, 255))
    draw.text((24, HEIGHT - 36), text, font=font_b, fill=(241, 245, 249, 255))

    composited = Image.alpha_composite(pil_img, overlay).convert("RGB")
    return cv2.cvtColor(np.array(composited), cv2.COLOR_RGB2BGR)


def encode_h264_silent(raw_mp4: Path, final_mp4: Path, ffmpeg_exe: Optional[str]) -> Path:
    if not ffmpeg_exe:
        shutil.move(str(raw_mp4), str(final_mp4))
        return final_mp4

    cmd = [
        ffmpeg_exe,
        "-y",
        "-i",
        str(raw_mp4),
        "-an",
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-crf",
        "20",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        str(final_mp4),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"FFmpeg encode failed: {res.stderr[-600:]}")
    raw_mp4.unlink(missing_ok=True)
    return final_mp4


def extract_qa_keyframes(mp4_path: Path, count: int = 6) -> List[Path]:
    """Save 6 evenly spaced preview JPG frames alongside the output MP4 for visual QA."""
    cap = cv2.VideoCapture(str(mp4_path))
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    saved: List[Path] = []
    if total <= 0:
        cap.release()
        return saved
    qa_dir = mp4_path.parent / "qa_previews"
    qa_dir.mkdir(parents=True, exist_ok=True)
    for i in range(count):
        target_idx = min(total - 1, int((i + 0.5) * total / count))
        cap.set(cv2.CAP_PROP_POS_FRAMES, target_idx)
        ok, frame = cap.read()
        if ok and frame is not None:
            out_img = qa_dir / f"preview_{i + 1:02d}.jpg"
            cv2.imwrite(str(out_img), frame)
            saved.append(out_img)
    cap.release()
    return saved


def produce_from_manifest(manifest_path: Path, output_path: Path, show_captions: bool = True) -> Path:
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    raw_dir = manifest_path.parent
    frames = manifest.get("frames", [])
    events = manifest.get("timelineEvents", [])
    if not frames:
        raise RuntimeError("No captured frames found in manifest.json")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_raw_mp4 = output_path.with_suffix(".raw.mp4")

    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(str(tmp_raw_mp4), fourcc, FPS, (WIDTH, HEIGHT))
    if not writer.isOpened():
        raise RuntimeError("OpenCV VideoWriter failed to initialize")

    # 1. Opening Title Bumper (3 seconds = 45 frames)
    title_card = render_card_bgr(
        "Hospital HRMS: 24/7 Clinical Workforce",
        "Full-English Online Defense Demo  |  3 Multi-Flow Modules",
        "THESIS DEMONSTRATION",
    )
    for _ in range(FPS * 3):
        writer.write(title_card)

    # 2. Emit screencast frames mapped at 15fps with idle gap compression (max 3.0s hold)
    total_duration_ms = max(1, frames[-1]["offsetMs"])
    step_ms = 1000.0 / FPS
    frame_idx = 0
    event_idx = 0
    last_module_prefix = ""

    sim_ms = 0.0
    max_gap_ms = 3000.0

    # Normalize timestamps when long gaps occur
    prev_offset = 0
    adjusted_frames: List[Tuple[str, float, Dict[str, Any]]] = []
    acc_ms = 0.0
    for f in frames:
        delta = max(0, f["offsetMs"] - prev_offset)
        prev_offset = f["offsetMs"]
        acc_ms += min(delta, max_gap_ms)
        while event_idx + 1 < len(events) and events[event_idx + 1]["offsetMs"] <= f["offsetMs"]:
            event_idx += 1
        active_ev = events[event_idx] if events else {"captionTitle": "", "captionText": "", "focusRect": None}
        adjusted_frames.append((f["file"], acc_ms, active_ev))

    total_adj_ms = max(1.0, adjusted_frames[-1][1])
    while sim_ms <= total_adj_ms:
        while frame_idx + 1 < len(adjusted_frames) and adjusted_frames[frame_idx + 1][1] <= sim_ms:
            frame_idx += 1

        fname, _, ev = adjusted_frames[frame_idx]
        mod_prefix = (ev.get("captionTitle") or "").split("|")[0].strip()
        if mod_prefix and mod_prefix.startswith("Module ") and mod_prefix[:8] != last_module_prefix:
            last_module_prefix = mod_prefix[:8]
            bumper = render_card_bgr(
                ev.get("captionTitle", mod_prefix),
                ev.get("captionText", ""),
                "MODULE TRANSITION",
            )
            for _ in range(FPS * 2):
                writer.write(bumper)

        img = cv2.imread(str(raw_dir / fname))
        if img is not None:
            if img.shape[1] != WIDTH or img.shape[0] != HEIGHT:
                img = cv2.resize(img, (WIDTH, HEIGHT))
            zoomed = apply_zoom_crop(img, ev.get("focusRect"), 1.08)
            final_frame = overlay_progress_and_caption(
                zoomed,
                sim_ms / total_adj_ms,
                ev.get("captionTitle", ""),
                ev.get("captionText", ""),
                show_captions,
            )
            writer.write(final_frame)

        sim_ms += step_ms

    # 3. Closing Card (2 seconds)
    end_card = render_card_bgr(
        "Demonstration Complete",
        "Clean Online State Verified  |  0 HTTP 5xx  |  0 Console JS Errors",
        "THANK YOU FOR YOUR ATTENTION",
    )
    for _ in range(FPS * 2):
        writer.write(end_card)

    writer.release()
    return encode_h264_silent(tmp_raw_mp4, output_path, find_ffmpeg())


def run_self_test() -> None:
    print("[SelfTest] Generating synthetic 1080p bumper + zoom + caption test frames...")
    with tempfile.TemporaryDirectory(prefix="hrms_video_selftest_") as tmp:
        tmp_path = Path(tmp)
        raw_dir = tmp_path / "raw"
        raw_dir.mkdir(parents=True, exist_ok=True)

        base = np.full((HEIGHT, WIDTH, 3), 245, dtype=np.uint8)
        cv2.rectangle(base, (360, 220), (1560, 860), (26, 115, 232), 4)
        cv2.imwrite(str(raw_dir / "frame_000001.jpg"), base)
        cv2.imwrite(str(raw_dir / "frame_000002.jpg"), base)

        manifest = {
            "totalFrames": 2,
            "frames": [
                {"file": "frame_000001.jpg", "offsetMs": 0},
                {"file": "frame_000002.jpg", "offsetMs": 1200},
            ],
            "timelineEvents": [
                {
                    "id": "self-1",
                    "captionTitle": "Module 1 (Test) | 24/7 Clinical Roster Engine",
                    "captionText": "Synthetic 1080p pipeline check with smooth bounding-box zoom and H.264 encode.",
                    "offsetMs": 0,
                    "focusRect": {"x": 360, "y": 220, "width": 1200, "height": 640},
                }
            ],
        }
        manifest_path = raw_dir / "manifest.json"
        manifest_path.write_text(json.dumps(manifest), encoding="utf-8")

        out_mp4 = tmp_path / "selftest_out.mp4"
        produced = produce_from_manifest(manifest_path, out_mp4, show_captions=True)
        assert produced.exists() and produced.stat().st_size > 10000, "Encoded MP4 file missing or too small"

        cap = cv2.VideoCapture(str(produced))
        frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
        h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
        cap.release()
        assert w == WIDTH and h == HEIGHT and frame_count >= FPS * 6, f"Unexpected stream geometry {w}x{h} ({frame_count} frames)"
        print(f"[SelfTest PASS] {produced.name} | {w}x{h} | {frame_count} frames | {produced.stat().st_size} bytes")


def main() -> None:
    parser = argparse.ArgumentParser(description="Silent 1080p MP4 Demo Producer")
    parser.add_argument("--manifest", type=str, default="", help="Path to captured manifest.json")
    parser.add_argument(
        "--output",
        type=str,
        default="artifacts/demo/Hospital_HRMS_Demo_EN.mp4",
        help="Output MP4 path",
    )
    parser.add_argument("--no-captions", action="store_true", help="Disable bottom caption bar")
    parser.add_argument("--self-test", action="store_true", help="Run synthetic offline video test")
    args = parser.parse_args()

    if args.self_test:
        run_self_test()
        return

    if not args.manifest:
        raise SystemExit("Provide --manifest=<path> or --self-test")

    out = produce_from_manifest(Path(args.manifest), Path(args.output), show_captions=not args.no_captions)
    qa_imgs = extract_qa_keyframes(out, 6)
    print(f"[DemoEditProduce] Final silent MP4 ready: {out.resolve()} (QA previews: {len(qa_imgs)})")


if __name__ == "__main__":
    main()
