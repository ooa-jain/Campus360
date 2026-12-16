"""Makes the four small pictures on the home page cards with ComfyUI, on this computer.

    python art/make.py                  the chosen pictures, into frontend/public/art
    python art/make.py --try 1,2        a version of each with these seeds, into art/tries
    python art/make.py --try 1 fest     the same, for one picture

Uses ComfyUI if it is already open; otherwise starts it and stops it afterwards.
Set COMFY to its folder (default: ~/ComfyUI). Run it with ComfyUI's own Python, ~/ComfyUI/.venv/Scripts/python.exe
"""
import io, json, os, subprocess, sys, time, urllib.parse, urllib.request
from pathlib import Path
from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
COMFY = Path(os.environ.get("COMFY", Path.home() / "ComfyUI"))
OUT = HERE.parent / "frontend/public/art"
URL = "http://127.0.0.1:8188"
STYLE = "flat vector poster illustration, bold simple shapes, clean solid colours, screen print, minimal, "
# name: (what it shows, chosen seed)
PICTURES = {
    "fest": ("theatre stage seen from the front, coral red curtains on both sides, two big triangular spotlight beams, row of bunting flags, navy blue background, coral and cream", 6),
    "sport": ("empty outdoor basketball court with one hoop and a large sun, sky blue and orange and navy blue", 1),
    "field": ("green farm fields and rolling hills with one small village house and a large sun, green and cream and yellow", 1),
    "work": ("one open navy blue laptop on a yellow table, one hanging lamp above, one round potted plant, plain cream wall, front view, geometric, 1960s travel poster, yellow and navy blue and cream", 6),
}
NEVER = "person, people, face, hands, text, letters, numbers, watermark, logo, signature, photo, realistic, 3d render, gradient, noise, clutter, busy, blurry, distorted, low quality, frame, border"


def call(path, body=None):
    data = None if body is None else json.dumps(body).encode()
    with urllib.request.urlopen(urllib.request.Request(URL + path, data, {"Content-Type": "application/json"}), timeout=60) as r:
        return r.read()


def graph(name, seed):
    return {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": "DreamShaper_8_pruned.safetensors"}},
        "2": {"class_type": "LoraLoader", "inputs": {"model": ["1", 0], "clip": ["1", 1], "lora_name": "lcm-lora-sdv1-5.safetensors", "strength_model": 1, "strength_clip": 1}},
        "3": {"class_type": "ModelSamplingDiscrete", "inputs": {"model": ["2", 0], "sampling": "lcm", "zsnr": False}},
        "4": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 1], "text": STYLE + PICTURES[name][0]}},
        "5": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 1], "text": NEVER}},
        "6": {"class_type": "EmptyLatentImage", "inputs": {"width": 512, "height": 512, "batch_size": 1}},
        "7": {"class_type": "KSampler", "inputs": {"model": ["3", 0], "positive": ["4", 0], "negative": ["5", 0], "latent_image": ["6", 0], "seed": seed, "steps": 7, "cfg": 1.8, "sampler_name": "lcm", "scheduler": "sgm_uniform", "denoise": 1}},
        "8": {"class_type": "VAEDecode", "inputs": {"samples": ["7", 0], "vae": ["1", 2]}},
        "9": {"class_type": "SaveImage", "inputs": {"images": ["8", 0], "filename_prefix": f"bba-{name}"}},
    }


def make(name, seed):
    job = json.loads(call("/prompt", {"prompt": graph(name, seed)}))["prompt_id"]
    start = time.time()
    while not (done := json.loads(call(f"/history/{job}")).get(job)):
        time.sleep(1)
    if done["status"]["status_str"] != "success":
        raise SystemExit(json.dumps(done["status"])[:1500])
    img = done["outputs"]["9"]["images"][0]
    print(f"{name} seed {seed}: {time.time() - start:.0f} s", flush=True)
    return Image.open(io.BytesIO(call("/view?" + urllib.parse.urlencode({k: img[k] for k in ("filename", "subfolder", "type")})))).convert("RGB")


def flat(img):
    """Fewer, cleaner colours, so the four pictures look like one set of posters."""
    img = img.filter(ImageFilter.MedianFilter(5))
    return img.quantize(12, dither=Image.Dither.NONE).convert("RGB").filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.SMOOTH)


def up():
    try:
        call("/system_stats")
        return True
    except OSError:
        return False


def main():
    server = None
    if not up():
        py = COMFY / ".venv/Scripts/python.exe"
        server = subprocess.Popen([str(py), "main.py", "--cpu", "--listen", "127.0.0.1", "--disable-auto-launch"], cwd=COMFY, stdout=open(HERE / "comfy.log", "w"), stderr=subprocess.STDOUT)
        while not up():
            time.sleep(1)
            if server.poll() is not None:
                raise SystemExit("ComfyUI stopped; see art/comfy.log")
    try:
        if "--try" in sys.argv:
            (HERE / "tries").mkdir(exist_ok=True)
            at = sys.argv.index("--try") + 1
            for seed in sys.argv[at].split(","):
                for name in sys.argv[at + 1:] or PICTURES:
                    make(name, int(seed)).save(HERE / f"tries/{name}-{seed}.png")
        else:
            OUT.mkdir(exist_ok=True)
            for name, (_, seed) in PICTURES.items():
                flat(make(name, seed)).save(OUT / f"{name}.webp", quality=88)
    finally:
        if server:
            server.terminate()


main()
