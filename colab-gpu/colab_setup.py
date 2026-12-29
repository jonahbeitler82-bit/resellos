"""
Colab GPU Starter für ResellOS:
- Startet ComfyUI + FLUX.1-schnell-fp8 (0 € Open-Source Studio-Foto-Generator)
- Optional: Startet Ollama + gemma3:12b (0 € Vision + Text für Buy Advisor, Listings & Relist)
- Öffnet sichere Cloudflare Quick-Tunnels (https://....trycloudflare.com), die direkt
  in ResellOS (http://localhost:3847/settings) funktionieren – auch vom iPhone aus!
"""

COMFYUI_INSTALL_AND_START = r"""
import os, re, subprocess, time, urllib.request

# 1. GPU prüfen
print("=== 1. GPU-Check ===")
gpu = subprocess.run(["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader"], capture_output=True, text=True)
if gpu.returncode != 0:
    raise RuntimeError("Keine NVIDIA-GPU aktiv! Bitte in Colab: Laufzeit -> Laufzeittyp ändern -> T4 (High-RAM) oder L4 wählen.")
print("Aktive GPU:", gpu.stdout.strip())

# 2. ComfyUI installieren (falls noch nicht da)
if not os.path.exists("/content/ComfyUI"):
    print("=== 2. Installiere ComfyUI ===")
    subprocess.run(["git", "clone", "--depth", "1", "https://github.com/comfyanonymous/ComfyUI.git", "/content/ComfyUI"], check=True)
    subprocess.run(["pip", "install", "-q", "-r", "/content/ComfyUI/requirements.txt"], check=True)

# 3. FLUX.1-schnell-fp8 All-in-One Checkpoint herunterladen (~17 GB, ~50 Sek. auf Google Fiber, 100% kostenlos & ungated)
ckpt_dir = "/content/ComfyUI/models/checkpoints"
os.makedirs(ckpt_dir, exist_ok=True)
ckpt_path = os.path.join(ckpt_dir, "flux1-schnell-fp8.safetensors")
if not os.path.exists(ckpt_path):
    print("=== 3. Lade FLUX.1-schnell-fp8 (~17 GB auf Colab Fiber) ===")
    url = "https://huggingface.co/Comfy-Org/flux1-schnell/resolve/main/flux1-schnell-fp8.safetensors"
    subprocess.run(["wget", "-q", "--show-progress", "-O", ckpt_path, url], check=True)
else:
    print("=== 3. FLUX.1-schnell-fp8 bereits vorhanden ===")

# 4. cloudflared herunterladen (für HTTPS-Tunnel zu ResellOS & Browser)
if not os.path.exists("/usr/local/bin/cloudflared"):
    subprocess.run(["wget", "-q", "-O", "/usr/local/bin/cloudflared", "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64"], check=True)
    os.chmod("/usr/local/bin/cloudflared", 0o755)

# 5. ComfyUI im Hintergrund starten
subprocess.run(["pkill", "-f", "ComfyUI/main.py"], stderr=subprocess.DEVNULL)
comfy_log = open("/content/comfyui.log", "w")
subprocess.Popen(
    ["python3", "/content/ComfyUI/main.py", "--listen", "127.0.0.1", "--port", "8188", "--lowvram"],
    stdout=comfy_log, stderr=subprocess.STDOUT
)

print("Warte auf ComfyUI auf Port 8188...")
for _ in range(90):
    try:
        with urllib.request.urlopen("http://127.0.0.1:8188/system_stats", timeout=2) as r:
            if r.status == 200:
                print("ComfyUI läuft lokal auf Port 8188!")
                break
    except Exception:
        time.sleep(1)
else:
    raise RuntimeError("ComfyUI konnte nicht gestartet werden. Siehe /content/comfyui.log")

# 6. Cloudflare HTTPS Tunnel starten
subprocess.run(["pkill", "-f", "cloudflared.*8188"], stderr=subprocess.DEVNULL)
cf_log_path = "/content/cf_comfyui.log"
cf_log = open(cf_log_path, "w")
subprocess.Popen(
    ["cloudflared", "tunnel", "--url", "http://127.0.0.1:8188", "--no-autoupdate"],
    stdout=cf_log, stderr=subprocess.STDOUT
)

tunnel_url = None
for _ in range(30):
    time.sleep(1)
    txt = open(cf_log_path).read()
    m = re.search(r"https://[a-z0-9-]+\.trycloudflare\.com", txt)
    if m:
        tunnel_url = m.group(0)
        break

if not tunnel_url:
    raise RuntimeError("Cloudflare Tunnel URL nicht gefunden. Siehe /content/cf_comfyui.log")

print("\n" + "=" * 60)
print("COMFYUI_URL=" + tunnel_url)
print("=" * 60)
print("1) Direkt im Browser öffnen:", tunnel_url)
print("2) In ResellOS -> Einstellungen -> ComfyUI Server-URL eintragen!")
"""
