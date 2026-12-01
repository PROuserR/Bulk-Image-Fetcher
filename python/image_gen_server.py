#!/usr/bin/env python3
"""
FrameVault Built-in Local AI Image Generation Server
Supports quantized GGUF DiT/diffusion models (e.g. MOSS-Image-Base-UD-Q5_K_XL.gguf,
qwen_image_2.1_turbo_Q4_K_M.gguf, FLUX GGUF, SDXL) and safetensors/Diffusers pipelines.
"""

import argparse
import base64
import importlib.util
import inspect
import io
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass


GGUF_MAGIC = b"GGUF"

# GGUF metadata value types
GGUF_TYPE_UINT8 = 0
GGUF_TYPE_INT8 = 1
GGUF_TYPE_UINT16 = 2
GGUF_TYPE_INT16 = 3
GGUF_TYPE_UINT32 = 4
GGUF_TYPE_INT32 = 5
GGUF_TYPE_FLOAT32 = 6
GGUF_TYPE_BOOL = 7
GGUF_TYPE_STRING = 8
GGUF_TYPE_ARRAY = 9
GGUF_TYPE_UINT64 = 10
GGUF_TYPE_INT64 = 11
GGUF_TYPE_FLOAT64 = 12


def _read_gguf_string(f) -> str:
    raw_len = f.read(8)
    if len(raw_len) < 8:
        raise EOFError("Truncated GGUF string length")
    (length,) = struct.unpack("<Q", raw_len)
    if length > 16 * 1024 * 1024:
        raise ValueError(f"Unreasonable GGUF string length: {length}")
    if length > 2048:
        data = f.read(256)
        f.seek(length - 256, os.SEEK_CUR)
        return data.decode("utf-8", errors="replace")
    data = f.read(length)
    if len(data) < length:
        raise EOFError("Truncated GGUF string body")
    return data.decode("utf-8", errors="replace")


def _skip_or_read_gguf_value(f, vtype: int, depth: int = 0) -> Any:
    if depth > 4:
        raise ValueError("Nested GGUF array depth exceeded")
    scalar_formats = {
        GGUF_TYPE_UINT8: ("<B", 1),
        GGUF_TYPE_INT8: ("<b", 1),
        GGUF_TYPE_UINT16: ("<H", 2),
        GGUF_TYPE_INT16: ("<h", 2),
        GGUF_TYPE_UINT32: ("<I", 4),
        GGUF_TYPE_INT32: ("<i", 4),
        GGUF_TYPE_FLOAT32: ("<f", 4),
        GGUF_TYPE_BOOL: ("<?", 1),
        GGUF_TYPE_UINT64: ("<Q", 8),
        GGUF_TYPE_INT64: ("<q", 8),
        GGUF_TYPE_FLOAT64: ("<d", 8),
    }
    if vtype in scalar_formats:
        fmt, size = scalar_formats[vtype]
        raw = f.read(size)
        if len(raw) < size:
            raise EOFError("Truncated GGUF scalar")
        return struct.unpack(fmt, raw)[0]
    if vtype == GGUF_TYPE_STRING:
        return _read_gguf_string(f)
    if vtype == GGUF_TYPE_ARRAY:
        hdr = f.read(12)
        if len(hdr) < 12:
            raise EOFError("Truncated GGUF array header")
        elem_type, count = struct.unpack("<IQ", hdr)
        if count > 2_000_000:
            raise ValueError(f"Unreasonable GGUF array count: {count}")
        # Skip fixed-width scalar arrays fast
        if elem_type in scalar_formats:
            _, size = scalar_formats[elem_type]
            f.seek(size * count, os.SEEK_CUR)
            return f"<array[{count}]>"
        if count > 64:
            for _ in range(count):
                _skip_or_read_gguf_value(f, elem_type, depth + 1)
            return f"<array[{count}]>"
        return [_skip_or_read_gguf_value(f, elem_type, depth + 1) for _ in range(count)]
    raise ValueError(f"Unsupported GGUF value type: {vtype}")


def inspect_gguf_header(file_path: str) -> Dict[str, Any]:
    path = Path(file_path)
    info: Dict[str, Any] = {
        "valid": False,
        "path": str(path),
        "sizeBytes": path.stat().st_size if path.is_file() else 0,
        "metadata": {},
    }
    try:
        with open(path, "rb") as f:
            magic = f.read(4)
            if magic != GGUF_MAGIC:
                return info
            hdr = f.read(20)
            if len(hdr) < 20:
                return info
            version, tensor_count, kv_count = struct.unpack("<IQQ", hdr)
            info["valid"] = True
            info["version"] = version
            info["tensorCount"] = tensor_count
            info["kvCount"] = kv_count

            meta: Dict[str, Any] = {}
            max_kv = min(kv_count, 256)
            for _ in range(max_kv):
                key = _read_gguf_string(f)
                raw_type = f.read(4)
                if len(raw_type) < 4:
                    break
                (vtype,) = struct.unpack("<I", raw_type)
                val = _skip_or_read_gguf_value(f, vtype)
                if key.startswith("general.") or key in (
                    "tokenizer.ggml.model",
                    "sd.architecture",
                    "diffusion.architecture",
                ):
                    meta[key] = val
            info["metadata"] = meta
    except Exception as exc:
        info["error"] = str(exc)
    return info


def find_sd_cli_binary() -> Optional[str]:
    env_bin = os.environ.get("SD_CPP_BIN", "").strip()
    if env_bin and os.path.isfile(env_bin):
        return env_bin

    exe_names = ["sd-cli.exe", "sd.exe"] if os.name == "nt" else ["sd-cli", "sd"]
    script_dir = Path(__file__).resolve().parent
    root_dir = script_dir.parent

    search_dirs = [
        script_dir / "bin",
        root_dir / "models" / "bin",
        root_dir / "models" / "image-gen" / "bin",
        Path("/opt/sdcpp/bin"),
        Path("/usr/local/bin"),
    ]
    for d in search_dirs:
        for name in exe_names:
            candidate = d / name
            if candidate.is_file():
                return str(candidate)

    for name in exe_names:
        found = shutil.which(name)
        if found:
            return found
    return None


def detect_engines() -> Dict[str, Any]:
    has_pil = importlib.util.find_spec("PIL") is not None
    has_gguf = importlib.util.find_spec("gguf") is not None
    has_sdcpp = importlib.util.find_spec("stable_diffusion_cpp") is not None
    has_diffusers = importlib.util.find_spec("diffusers") is not None
    has_torch = importlib.util.find_spec("torch") is not None
    sd_cli_bin = find_sd_cli_binary()

    cuda_available = False
    mps_available = False
    if has_torch:
        try:
            import torch

            cuda_available = bool(torch.cuda.is_available())
            mps_available = bool(
                hasattr(torch.backends, "mps") and torch.backends.mps.is_available()
            )
        except Exception:
            pass

    ready = has_sdcpp or bool(sd_cli_bin) or (has_diffusers and has_torch)
    return {
        "ok": True,
        "ready": ready,
        "pythonExecutable": sys.executable,
        "pythonVersion": f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}",
        "engines": {
            "stableDiffusionCppPython": has_sdcpp,
            "sdCliBinary": sd_cli_bin,
            "diffusers": has_diffusers and has_torch,
            "torch": has_torch,
            "gguf": has_gguf,
            "pillow": has_pil,
        },
        "acceleration": {
            "cuda": cuda_available,
            "mps": mps_available,
        },
    }


def _pil_to_b64_png(img: Any) -> str:
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode("ascii")


def _decode_data_url_to_image(data_url: str):
    from PIL import Image

    raw = data_url.strip()
    if "," in raw and raw.startswith("data:"):
        raw = raw.split(",", 1)[1]
    img_bytes = base64.b64decode(raw)
    return Image.open(io.BytesIO(img_bytes)).convert("RGB")


def _infer_model_role_and_family(model_path: str, gguf_arch: str = "") -> Tuple[str, str]:
    name = os.path.basename(model_path).lower()
    arch = (gguf_arch or "").lower()
    if "moss" in name or "moss" in arch:
        return ("diffusion" if name.endswith(".gguf") else "checkpoint", "moss-image")
    if "qwen" in name and "image" in name or "qwen_image" in arch:
        return ("diffusion", "qwen-image")
    if "flux" in name or "chroma" in name or "flux" in arch:
        return ("diffusion" if name.endswith(".gguf") or "unet" in name else "checkpoint", "flux")
    if name.endswith(".gguf"):
        if "sdxl" in name or "sd15" in name or "sd1.5" in name:
            return ("checkpoint", "sdxl" if "sdxl" in name else "sd15")
        return ("diffusion", "gguf")
    return ("checkpoint", "checkpoint")


class EngineCache:
    def __init__(self):
        self._lock = threading.Lock()
        self._sdcpp_key: Optional[Tuple[Any, ...]] = None
        self._sdcpp_instance: Any = None
        self._diffusers_key: Optional[Tuple[Any, ...]] = None
        self._diffusers_pipe: Any = None

    def get_lock(self) -> threading.Lock:
        return self._lock

    def get_or_load_sdcpp(self, cfg: Dict[str, Any]) -> Any:
        from stable_diffusion_cpp import StableDiffusion

        model_path = cfg["modelPath"]
        text_encoder = cfg.get("textEncoderPath") or ""
        vae_path = cfg.get("vaePath") or ""
        clip_on_cpu = bool(cfg.get("clipOnCpu", True))
        device = cfg.get("device") or "auto"
        needs_encode = cfg.get("mode") == "img2img" and bool(cfg.get("initImageDataUrl"))

        key = (model_path, text_encoder, vae_path, clip_on_cpu, device, needs_encode)
        if self._sdcpp_instance is not None and self._sdcpp_key == key:
            return self._sdcpp_instance

        # Release previous pipeline before loading a new multi-GB model
        self._sdcpp_instance = None
        self._sdcpp_key = None

        gguf_arch = ""
        if model_path.lower().endswith(".gguf"):
            gguf_arch = str(
                inspect_gguf_header(model_path).get("metadata", {}).get("general.architecture", "")
            )
        role, family = _infer_model_role_and_family(model_path, gguf_arch)

        sig_params = inspect.signature(StableDiffusion.__init__).parameters
        kwargs: Dict[str, Any] = {}

        if role == "diffusion" and "diffusion_model_path" in sig_params:
            kwargs["diffusion_model_path"] = model_path
        elif "model_path" in sig_params:
            kwargs["model_path"] = model_path
        elif "diffusion_model_path" in sig_params:
            kwargs["diffusion_model_path"] = model_path

        if vae_path and "vae_path" in sig_params:
            kwargs["vae_path"] = vae_path

        if text_encoder:
            te_lower = os.path.basename(text_encoder).lower()
            if family in ("moss-image", "qwen-image"):
                for param_name in (
                    "llm_path",
                    "qwen2vl_path",
                    "text_encoder_path",
                    "t5xxl_path",
                    "clip_l_path",
                ):
                    if param_name in sig_params:
                        kwargs[param_name] = text_encoder
                        break
            elif "t5" in te_lower and "t5xxl_path" in sig_params:
                kwargs["t5xxl_path"] = text_encoder
            elif "clip_l" in te_lower and "clip_l_path" in sig_params:
                kwargs["clip_l_path"] = text_encoder
            else:
                for param_name in ("llm_path", "text_encoder_path", "t5xxl_path", "clip_l_path"):
                    if param_name in sig_params:
                        kwargs[param_name] = text_encoder
                        break

        if "keep_clip_on_cpu" in sig_params:
            kwargs["keep_clip_on_cpu"] = clip_on_cpu
        elif "clip_on_cpu" in sig_params:
            kwargs["clip_on_cpu"] = clip_on_cpu

        if "vae_tiling" in sig_params:
            kwargs["vae_tiling"] = True

        if needs_encode and "vae_decode_only" in sig_params:
            kwargs["vae_decode_only"] = False

        instance = StableDiffusion(**kwargs)
        # Verify the underlying C pointer was actually allocated
        for attr in ("sd_ctx", "ctx", "_ctx"):
            if hasattr(instance, attr) and not getattr(instance, attr):
                raise RuntimeError(
                    "stable-diffusion.cpp failed to initialize model context (NULL sd_ctx). "
                    "Verify companion LLM/Text Encoder and VAE files match this GGUF model."
                )
        self._sdcpp_instance = instance
        self._sdcpp_key = key
        return instance

    def get_or_load_diffusers(self, cfg: Dict[str, Any]) -> Tuple[Any, str]:
        import torch
        from diffusers import DiffusionPipeline

        model_path = cfg["modelPath"]
        device_pref = cfg.get("device") or "auto"
        if device_pref == "cuda" or (device_pref == "auto" and torch.cuda.is_available()):
            device = "cuda"
            dtype = torch.float16
        elif device_pref == "mps" or (
            device_pref == "auto"
            and hasattr(torch.backends, "mps")
            and torch.backends.mps.is_available()
        ):
            device = "mps"
            dtype = torch.float16
        else:
            device = "cpu"
            dtype = torch.float32

        key = (model_path, device)
        if self._diffusers_pipe is not None and self._diffusers_key == key:
            return self._diffusers_pipe, device

        self._diffusers_pipe = None
        self._diffusers_key = None

        if os.path.isdir(model_path):
            pipe = DiffusionPipeline.from_pretrained(model_path, torch_dtype=dtype)
        elif hasattr(DiffusionPipeline, "from_single_file"):
            pipe = DiffusionPipeline.from_single_file(model_path, torch_dtype=dtype)
        else:
            from diffusers import StableDiffusionPipeline, StableDiffusionXLPipeline

            try:
                pipe = StableDiffusionXLPipeline.from_single_file(model_path, torch_dtype=dtype)
            except Exception:
                pipe = StableDiffusionPipeline.from_single_file(model_path, torch_dtype=dtype)

        pipe = pipe.to(device)
        self._diffusers_pipe = pipe
        self._diffusers_key = key
        return pipe, device


ENGINE_CACHE = EngineCache()


def _normalize_sampler_for_sdcpp(sampler: str) -> str:
    s = (sampler or "euler").strip().lower()
    mapping = {
        "flow_match": "euler",
        "euler": "euler",
        "euler_a": "euler_a",
        "euler a": "euler_a",
        "heun": "heun",
        "dpm2": "dpm2",
        "dpm++2s_a": "dpm++2s_a",
        "dpm++2m": "dpm++2m",
        "dpm++ 2m": "dpm++2m",
        "dpm++2mv2": "dpm++2mv2",
        "lcm": "lcm",
    }
    return mapping.get(s, "euler")


def _run_with_sdcpp(req: Dict[str, Any]) -> Dict[str, Any]:
    sd = ENGINE_CACHE.get_or_load_sdcpp(req)

    is_img2img = req.get("mode") == "img2img" and bool(req.get("initImageDataUrl"))
    gen_fn = None
    if is_img2img and hasattr(sd, "img_to_img"):
        gen_fn = sd.img_to_img
    elif is_img2img and hasattr(sd, "img2img"):
        gen_fn = sd.img2img
    elif hasattr(sd, "txt_to_img") and not is_img2img:
        gen_fn = sd.txt_to_img
    elif hasattr(sd, "generate_image"):
        gen_fn = sd.generate_image
    elif hasattr(sd, "txt2img"):
        gen_fn = sd.txt2img
    elif hasattr(sd, "txt_to_img"):
        gen_fn = sd.txt_to_img
    else:
        raise RuntimeError(
            "Installed stable-diffusion-cpp-python has no txt_to_img/generate_image method."
        )

    sig_params = inspect.signature(gen_fn).parameters
    kwargs: Dict[str, Any] = {
        "prompt": req["prompt"],
    }
    if "negative_prompt" in sig_params:
        kwargs["negative_prompt"] = req.get("negativePrompt", "")
    if "width" in sig_params:
        kwargs["width"] = int(req.get("width", 1024))
    if "height" in sig_params:
        kwargs["height"] = int(req.get("height", 1024))
    if "sample_steps" in sig_params:
        kwargs["sample_steps"] = int(req.get("steps", 20))
    elif "steps" in sig_params:
        kwargs["steps"] = int(req.get("steps", 20))
    if "cfg_scale" in sig_params:
        kwargs["cfg_scale"] = float(req.get("cfgScale", 4.0))
    if "seed" in sig_params:
        kwargs["seed"] = int(req.get("seed", 42))
    if "batch_count" in sig_params:
        kwargs["batch_count"] = int(req.get("batchCount", 1))
    if "sample_method" in sig_params:
        kwargs["sample_method"] = _normalize_sampler_for_sdcpp(req.get("sampler", "euler"))
    elif "sampling_method" in sig_params:
        kwargs["sampling_method"] = _normalize_sampler_for_sdcpp(req.get("sampler", "euler"))
    if req.get("flowShift") is not None and "flow_shift" in sig_params:
        kwargs["flow_shift"] = float(req["flowShift"])

    if is_img2img:
        init_img = _decode_data_url_to_image(req["initImageDataUrl"])
        if "image" in sig_params:
            kwargs["image"] = init_img
        elif "init_image" in sig_params:
            kwargs["init_image"] = init_img
        if "strength" in sig_params:
            kwargs["strength"] = float(req.get("denoisingStrength", 0.65))

    output_images = gen_fn(**kwargs)
    if not isinstance(output_images, (list, tuple)):
        output_images = [output_images]

    b64_list: List[str] = []
    for img in output_images:
        if img is not None:
            b64_list.append(_pil_to_b64_png(img))
    if not b64_list:
        raise RuntimeError("stable-diffusion-cpp-python produced zero images.")
    return {
        "images": b64_list,
        "seed": int(req.get("seed", 42)),
        "engineUsed": "stable-diffusion-cpp-python",
    }


def _run_with_sd_cli(sd_cli_bin: str, req: Dict[str, Any]) -> Dict[str, Any]:
    model_path = req["modelPath"]
    gguf_arch = ""
    if model_path.lower().endswith(".gguf"):
        gguf_arch = str(
            inspect_gguf_header(model_path).get("metadata", {}).get("general.architecture", "")
        )
    role, family = _infer_model_role_and_family(model_path, gguf_arch)

    with tempfile.TemporaryDirectory(prefix="fv_sdcli_") as tmpdir:
        out_path = os.path.join(tmpdir, "output.png")
        cmd: List[str] = [sd_cli_bin]

        if role == "diffusion":
            cmd.extend(["--diffusion-model", model_path])
        else:
            cmd.extend(["-m", model_path])

        if req.get("vaePath"):
            cmd.extend(["--vae", req["vaePath"]])

        te_path = req.get("textEncoderPath") or ""
        if te_path:
            te_name = os.path.basename(te_path).lower()
            if family in ("moss-image", "qwen-image"):
                cmd.extend(["--llm", te_path])
            elif "t5" in te_name:
                cmd.extend(["--t5xxl", te_path])
            elif "clip_l" in te_name:
                cmd.extend(["--clip_l", te_path])
            else:
                cmd.extend(["--llm", te_path])

        if req.get("clipOnCpu", True):
            cmd.append("--clip-on-cpu")

        cmd.extend(
            [
                "-p",
                req["prompt"],
                "-n",
                req.get("negativePrompt", ""),
                "-W",
                str(int(req.get("width", 1024))),
                "-H",
                str(int(req.get("height", 1024))),
                "--steps",
                str(int(req.get("steps", 20))),
                "--cfg-scale",
                str(float(req.get("cfgScale", 4.0))),
                "--sampling-method",
                _normalize_sampler_for_sdcpp(req.get("sampler", "euler")),
                "-s",
                str(int(req.get("seed", 42))),
                "-o",
                out_path,
            ]
        )

        if (req.get("batchCount") or 1) != 1:
            cmd.extend(["-b", str(int(req.get("batchCount", 1)))])

        if req.get("flowShift") is not None:
            cmd.extend(["--flow-shift", str(float(req["flowShift"]))])

        if req.get("mode") == "img2img" and req.get("initImageDataUrl"):
            init_img = _decode_data_url_to_image(req["initImageDataUrl"])
            init_path = os.path.join(tmpdir, "init.png")
            init_img.save(init_path, format="PNG")
            cmd.extend(["-i", init_path, "--strength", str(float(req.get("denoisingStrength", 0.65)))])

        proc = subprocess.run(
            cmd,
            shell=False,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=600,
        )
        if proc.returncode != 0:
            err_tail = (proc.stderr or proc.stdout or "").strip()[-600:]
            raise RuntimeError(f"sd-cli exited with code {proc.returncode}: {err_tail}")

        out_files = sorted(
            str(p)
            for p in Path(tmpdir).glob("output*.png")
            if p.is_file() and p.stat().st_size > 0
        )
        if not out_files:
            raise RuntimeError("sd-cli completed without producing an output PNG file.")

        images_b64 = []
        for fpath in out_files:
            with open(fpath, "rb") as f:
                images_b64.append(base64.b64encode(f.read()).decode("ascii"))
        return {
            "images": images_b64,
            "seed": int(req.get("seed", 42)),
            "engineUsed": "sd-cli",
        }


def _run_with_diffusers(req: Dict[str, Any]) -> Dict[str, Any]:
    import torch

    pipe, device = ENGINE_CACHE.get_or_load_diffusers(req)
    generator = torch.Generator(device=device if device != "mps" else "cpu").manual_seed(
        int(req.get("seed", 42))
    )
    kwargs: Dict[str, Any] = {
        "prompt": req["prompt"],
        "negative_prompt": req.get("negativePrompt", ""),
        "width": int(req.get("width", 1024)),
        "height": int(req.get("height", 1024)),
        "num_inference_steps": int(req.get("steps", 20)),
        "guidance_scale": float(req.get("cfgScale", 4.0)),
        "num_images_per_prompt": int(req.get("batchCount", 1)),
        "generator": generator,
    }
    if req.get("mode") == "img2img" and req.get("initImageDataUrl"):
        kwargs["image"] = _decode_data_url_to_image(req["initImageDataUrl"])
        kwargs["strength"] = float(req.get("denoisingStrength", 0.65))

    result = pipe(**kwargs)
    imgs = getattr(result, "images", None) or []
    b64_list = [_pil_to_b64_png(im) for im in imgs if im is not None]
    if not b64_list:
        raise RuntimeError("Diffusers pipeline returned zero images.")
    return {
        "images": b64_list,
        "seed": int(req.get("seed", 42)),
        "engineUsed": f"diffusers ({device})",
    }


def _validate_companion_requirements(req: Dict[str, Any]) -> None:
    model_path = str(req.get("modelPath") or "").strip()
    text_encoder = str(req.get("textEncoderPath") or "").strip()
    vae_path = str(req.get("vaePath") or "").strip()

    gguf_arch = ""
    if model_path.lower().endswith(".gguf"):
        gguf_arch = str(
            inspect_gguf_header(model_path).get("metadata", {}).get("general.architecture", "")
        )
    role, family = _infer_model_role_and_family(model_path, gguf_arch)
    if role == "diffusion" and family in ("moss-image", "qwen-image", "flux"):
        missing = []
        if not text_encoder:
            hint = (
                "Qwen3.5 / Qwen2.5-VL LLM GGUF"
                if family in ("moss-image", "qwen-image")
                else "t5xxl / clip_l encoder"
            )
            missing.append(f"Text Encoder / LLM ({hint})")
        if not vae_path:
            hint = "qwen_image_vae.safetensors" if family == "qwen-image" else "matching VAE (.safetensors)"
            missing.append(f"VAE ({hint})")
        if missing:
            raise ValueError(
                f"{os.path.basename(model_path)} is a standalone diffusion weight file that requires: "
                f"{' and '.join(missing)}. Set them in Companion Encoders or place them in the same folder."
            )


def run_generation(req: Dict[str, Any]) -> Dict[str, Any]:
    model_path = str(req.get("modelPath") or "").strip()
    if not model_path:
        raise ValueError("A local model file path is required.")
    if not os.path.exists(model_path):
        raise FileNotFoundError(f"Model file not found on disk: {model_path}")

    _validate_companion_requirements(req)

    started = time.time()
    caps = detect_engines()
    engines = caps["engines"]

    with ENGINE_CACHE.get_lock():
        if engines["stableDiffusionCppPython"]:
            try:
                out = _run_with_sdcpp(req)
            except Exception as sdcpp_err:
                ENGINE_CACHE._sdcpp_instance = None
                ENGINE_CACHE._sdcpp_key = None
                if engines["sdCliBinary"]:
                    out = _run_with_sd_cli(engines["sdCliBinary"], req)
                else:
                    msg = str(sdcpp_err)
                    if "null pointer" in msg.lower():
                        raise RuntimeError(
                            "stable-diffusion-cpp-python C++ context failed (NULL pointer access). "
                            "Your PyPI wheel may be older than this GGUF model (such as MOSS-Image or Qwen-Image 2.1 Turbo) "
                            "or memory/VRAM allocation failed. Click 'Install Built-in Engine' to install the latest prebuilt "
                            "sd-cli binary, and confirm Companion Text Encoder / LLM and VAE files are selected."
                        ) from sdcpp_err
                    raise
        elif engines["sdCliBinary"]:
            out = _run_with_sd_cli(engines["sdCliBinary"], req)
        elif engines["diffusers"] and not model_path.lower().endswith(".gguf"):
            out = _run_with_diffusers(req)
        elif model_path.lower().endswith(".gguf"):
            raise RuntimeError(
                "No GGUF image inference backend is installed yet. Click 'Install Built-in Engine' to install stable-diffusion-cpp-python or prebuilt sd-cli into this workspace."
            )
        else:
            raise RuntimeError(
                "No Python image inference backend is installed yet. Click 'Install Built-in Engine' to set up the built-in runtime."
            )

    out["durationMs"] = max(1, int((time.time() - started) * 1000))
    return out


class ImageGenHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:
        return

    def _send_json(self, status: int, payload: Dict[str, Any]) -> None:
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _read_json(self) -> Dict[str, Any]:
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > 50 * 1024 * 1024:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_GET(self) -> None:
        if self.path.split("?")[0] == "/health":
            self._send_json(200, detect_engines())
            return
        self._send_json(404, {"error": "Not found"})

    def do_POST(self) -> None:
        route = self.path.split("?")[0]
        try:
            body = self._read_json()
        except Exception as exc:
            self._send_json(400, {"error": f"Invalid JSON payload: {exc}"})
            return

        if route == "/inspect-gguf":
            file_path = str(body.get("path") or "").strip()
            if not file_path or not os.path.isfile(file_path):
                self._send_json(400, {"error": "Valid file path is required."})
                return
            self._send_json(200, inspect_gguf_header(file_path))
            return

        if route in ("/generate", "/v1/images/generations"):
            try:
                result = run_generation(body)
                self._send_json(200, result)
            except FileNotFoundError as exc:
                self._send_json(404, {"error": str(exc)})
            except ValueError as exc:
                self._send_json(400, {"error": str(exc)})
            except Exception as exc:
                self._send_json(500, {"error": str(exc)})
            return

        self._send_json(404, {"error": f"Unknown route: {route}"})


def main() -> int:
    parser = argparse.ArgumentParser(description="FrameVault Built-in Python Image Gen Server")
    parser.add_argument("--host", default="127.0.0.1", help="Bind address (default 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8199, help="Listen port (default 8199)")
    parser.add_argument("--check", action="store_true", help="Print engine capabilities as JSON and exit")
    parser.add_argument("--inspect-gguf", default="", help="Inspect a GGUF header and exit")
    args = parser.parse_args()

    if args.inspect_gguf:
        print(json.dumps(inspect_gguf_header(args.inspect_gguf), indent=2))
        return 0

    if args.check:
        print(json.dumps(detect_engines(), indent=2))
        return 0

    host = "127.0.0.1" if args.host not in ("127.0.0.1", "localhost", "::1") else args.host
    server = ThreadingHTTPServer((host, args.port), ImageGenHandler)
    print(f"FrameVault Python Image Gen Server listening on http://{host}:{args.port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
