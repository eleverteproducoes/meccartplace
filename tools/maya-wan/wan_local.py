"""Fundo do Redmi: ComfyUI local, sem nodos pagos ou chamadas de geração externas."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path, PurePath
import shutil
import subprocess
import sys
import time
from urllib.error import URLError
from urllib.request import Request, ProxyHandler, build_opener, urlopen
import uuid

MODEL_REPO = "https://huggingface.co/Comfy-Org/Wan_2.2_ComfyUI_Repackaged"
MODEL_REVISION = "5df3a4a3ed0628002308022198249dbbbd045d09"
MODELS = (
    ("diffusion_models", "wan2.2_ti2v_5B_fp16.safetensors", 9999658848,
     "456f901338bd9eadbded3828b819109a9b68e8a525ca5cf8d0049a69fcfeca1e"),
    ("text_encoders", "umt5_xxl_fp8_e4m3fn_scaled.safetensors", 6735906897,
     "c3355d30191f1f066b26d93fba017ae9809dce6c627dda5f6a66eaa651204f68"),
    ("vae", "wan2.2_vae.safetensors", 1409400960,
     "e40321bd36b9709991dae2530eb4ac303dd168276980d3e9bc4b6e2b75fed156"),
)
HOST, PORT = "127.0.0.1", 8189
LOCAL = build_opener(ProxyHandler({}))
PRESETS = {
    "leve": (288, 512, 49, 16, 20),     # 9:16, cerca de 3 segundos
    "seguro": (256, 448, 33, 16, 20),   # fallback de memória; o editor reenquadra
}
POSITIVE = ("Cinematic abstract background in a dark empty city bus at night. Close-up of rain streaks on a window. "
            "Soft amber and cherry bokeh lights glide slowly left to right behind the glass, "
            "dark clean negative space in center, subtle smooth movement, no foreground objects, vertical framing.")
NEGATIVE = ("text, lettering, signs, numbers, logos, trademarks, products, packaging, earbuds, humans, "
            "faces, captions, watermark, abrupt cuts, flashing, camera shake, heavy contrast")
PREFIX = "MECCARTPLACE/redmi-fundo-wan"

def graph(preset="leve", seed=206022):
    w, h, frames, fps, steps = PRESETS[preset]
    def node(name, **inputs):
        return {"class_type": name, "inputs": inputs}
    return {
        "37": node("UNETLoader", unet_name=MODELS[0][1], weight_dtype="default"),
        "38": node("CLIPLoader", clip_name=MODELS[1][1], type="wan", device="default"),
        "39": node("VAELoader", vae_name=MODELS[2][1]),
        "48": node("ModelSamplingSD3", model=["37", 0], shift=8),
        "6": node("CLIPTextEncode", text=POSITIVE, clip=["38", 0]),
        "7": node("CLIPTextEncode", text=NEGATIVE, clip=["38", 0]),
        "55": node("Wan22ImageToVideoLatent", width=w, height=h, length=frames, batch_size=1, vae=["39", 0]),
        "3": node("KSampler", seed=seed, steps=steps, cfg=5, sampler_name="uni_pc", scheduler="simple",
                  denoise=1, model=["48", 0], positive=["6", 0], negative=["7", 0], latent_image=["55", 0]),
        "8": node("VAEDecode", samples=["3", 0], vae=["39", 0]),
        "57": node("CreateVideo", images=["8", 0], fps=fps),
        "58": node("SaveVideo", video=["57", 0], filename_prefix=PREFIX, format="mp4", codec="h264"),
    }

def model_url(group, name):
    return f"{MODEL_REPO}/resolve/{MODEL_REVISION}/split_files/{group}/{name}"

def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()

def approved_model(path, size, digest):
    if not path.is_file() or path.stat().st_size != size:
        return False
    mark = path.with_suffix(".maya-verificado.json")
    expected = {"size": size, "mtime_ns": path.stat().st_mtime_ns, "sha256": digest}
    try:
        if json.loads(mark.read_text(encoding="utf-8")) == expected:
            return True
    except (OSError, ValueError):
        pass
    if sha256(path) != digest:
        return False
    mark.write_text(json.dumps(expected), encoding="utf-8")
    return True

def stage_model(root, group, name, size, digest, opener=urlopen):
    path = root / "models" / group / name
    if approved_model(path, size, digest):
        print(f"Ja conferido: {name}", flush=True)
        return
    if path.exists():
        raise RuntimeError(f"Arquivo existente com tamanho ou SHA incorreto: {path}. Mova-o antes de tentar novamente.")
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = path.with_suffix(".part")
    offset = partial.stat().st_size if partial.exists() else 0
    if offset > size:
        raise RuntimeError(f"Download parcial maior que o esperado: {partial}. Mova esse arquivo antes de tentar novamente.")
    if offset < size:
        req = Request(model_url(group, name), headers={"Range": f"bytes={offset}-"} if offset else {})
        print(f"Baixando {name} ({size/1e9:.2f} GB; {offset/1e9:.2f} GB prontos)...", flush=True)
        with opener(req, timeout=70) as reply:
            append = offset > 0 and reply.status == 206
            if append and not reply.headers.get("Content-Range","").startswith(f"bytes {offset}-"):
                raise RuntimeError("A origem retornou um intervalo diferente. A parte anterior foi preservada.")
            if reply.status not in ({200, 206} if offset else {200}):
                raise RuntimeError("Download não confirmado.")
            written = offset if append else 0
            progress = written
            with partial.open("ab" if append else "wb") as out:
                while chunk := reply.read(1024 * 1024):
                    written += len(chunk)
                    if written > size:
                        raise RuntimeError("O arquivo retornado foi maior que o declarado pelo projeto.")
                    out.write(chunk)
                    if written - progress >= 512 * 1024 * 1024:
                        print(f"  {written/1e9:.2f} / {size/1e9:.2f} GB", flush=True)
                        progress = written
    if not partial.is_file() or partial.stat().st_size != size:
        raise RuntimeError(f"Download incompleto de {name}. Rode novamente para retomar.")
    if sha256(partial) != digest:
        raise RuntimeError(f"SHA incorreto em {partial}. Mova o arquivo parcial antes de baixar de novo.")
    partial.rename(path)
    path.with_suffix(".maya-verificado.json").write_text(
        json.dumps({"size":size, "mtime_ns":path.stat().st_mtime_ns,"sha256":digest}), encoding="utf-8")

def install_models(root, allow_download):
    plan = [m for m in MODELS if not approved_model(root / "models" / m[0] / m[1], m[2], m[3])]
    if not plan:
        return
    if not allow_download:
        raise RuntimeError("Modelos faltando. Abra o iniciador para confirmar o download dos pesos oficiais.")
    pending = 0
    for group, name, size, _ in plan:
        dest = root / "models" / group / name
        part = dest.with_suffix(".part")
        pending += max(0, size - (part.stat().st_size if part.is_file() else 0))
    if shutil.disk_usage(root).free < pending + 3*1024**3:
        raise RuntimeError("Espaço livre insuficiente para modelos e export. Libere espaço ou use outro disco.")
    for item in plan:
        stage_model(root, *item)

def request(route, payload=None, timeout=10):
    url = f"http://{HOST}:{PORT}{route}"
    raw = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = Request(url, data=raw, headers={"Content-Type": "application/json"} if raw else {})
    with LOCAL.open(req, timeout=timeout) as reply:
        return json.loads(reply.read(4*1024*1024))

def output_filename(root, entry):
    if not isinstance(entry, dict) or entry.get("type", "output") != "output":
        return None
    name, sub = entry.get("filename"), entry.get("subfolder", "").replace("\\", "/")
    if not isinstance(name, str) or PurePath(name).name != name or "\\" in name or "/" in name or not name.lower().endswith(".mp4"):
        return None
    if sub != "MECCARTPLACE" or not name.startswith("redmi-fundo-wan"):
        return None
    base = (root / "output").resolve()
    path = (base / sub / name).resolve()
    return path if path.is_relative_to(base) and path.is_file() else None

def wait_output(root, prompt_id, process, timeout=3600, interval=5):
    if not isinstance(prompt_id, str):
        raise RuntimeError("O ComfyUI não confirmou o ID da geração.")
    try:
        key = str(uuid.UUID(prompt_id))
    except ValueError as exc:
        raise RuntimeError("O ComfyUI retornou um ID inválido.") from exc
    limit = time.monotonic()+timeout
    while time.monotonic() < limit:
        if process.poll() is not None:
            raise RuntimeError("ComfyUI encerrou durante o render. Veja maya-wan.log.")
        state = request("/history/" + key).get(key)
        if state:
            if state.get("status",{}).get("status_str") == "error":
                raise RuntimeError("Falha no render. Veja maya-wan.log. Para falta de memória, use o modo seguro.")
            groups = state.get("outputs",{}).get("58",{})
            for entries in groups.values():
                for entry in entries if isinstance(entries,list) else ():
                    path = output_filename(root, entry)
                    if path:
                        return path
            if state.get("status",{}).get("completed"):
                raise RuntimeError("O ComfyUI concluiu, mas não confirmou o MP4 esperado.")
        time.sleep(interval)
    raise RuntimeError("Tempo limite da sessão local. Verifique maya-wan.log.")

def validate_nodes(workflow):
    node_info = {}
    for entry in workflow.values():
        node, inputs = entry["class_type"], entry["inputs"]
        if node not in node_info:
            node_info[node] = request("/object_info/" + node).get(node)
        detail = node_info[node]
        if not detail:
            raise RuntimeError(f"Falta o nodo nativo {node}. Atualize o ComfyUI Portable oficial.")
        config = detail.get("input",{})
        declared = {**config.get("required",{}),**config.get("optional",{})}
        if node == "SaveVideo" and declared.get("format", [None])[0] == "COMFY_DYNAMICCOMBO_V3":
            format_spec = declared["format"]
            mp4 = next((x for x in format_spec[1]["options"] if x.get("key") == "mp4"), None)
            nested = (mp4 or {}).get("inputs", {})
            codec_spec = nested.get("required",{}).get("codec") or nested.get("optional",{}).get("codec")
            if not codec_spec or "h264" not in [opt["key"] for opt in codec_spec[1]["options"]]:
                raise RuntimeError("Este ComfyUI não oferece MP4 H.264 na configuração atual.")
            if "codec" in inputs:
                inputs["format.codec"] = inputs.pop("codec")
            declared["format.codec"]=[["h264"]]
        for field,value in inputs.items():
            spec = declared.get(field)
            if not spec:
                raise RuntimeError(f"Versao incompatível do ComfyUI: {node}.{field}.")
            options=spec[0]
            if isinstance(options,list) and not isinstance(value,list) and value not in options:
                raise RuntimeError(f"Opcao não disponível em {node}.{field}: {value}.")

def run(root, preset, seed=206022):
    try:
        request("/system_stats", timeout=1)
    except (URLError, TimeoutError):
        pass
    else:
        raise RuntimeError("Outra sessão da Maya está usando a porta local. Feche-a antes de renderizar.")
    args=[sys.executable,"-s",str(root/"main.py"),"--listen",HOST,"--port",str(PORT),
          "--lowvram","--disable-auto-launch","--disable-all-custom-nodes","--disable-api-nodes"]
    if os.name=="nt":
        args.append("--windows-standalone-build")
    workflow=graph(preset, seed)
    with (root.parent/"maya-wan.log").open("w",encoding="utf-8") as log:
        p=subprocess.Popen(args,cwd=root.parent,stdout=log,stderr=subprocess.STDOUT)
        try:
            for _ in range(120):
                if p.poll() is not None:
                    raise RuntimeError("ComfyUI nao iniciou. Veja maya-wan.log.")
                try:
                    request("/system_stats",timeout=2)
                    break
                except (URLError,TimeoutError):
                    time.sleep(1)
            else:
                raise RuntimeError("ComfyUI demorou para iniciar. Veja maya-wan.log.")
            validate_nodes(workflow)
            started=request("/prompt",{"prompt":workflow,"client_id":str(uuid.uuid4())},timeout=60)
            print("Render local iniciado. Isso pode demorar nesta GPU.",flush=True)
            return wait_output(root,started.get("prompt_id"),p)
        finally:
            if p.poll() is None:
                p.terminate()
                try: p.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    p.kill()
                    p.wait(timeout=5)

def main():
    opts=argparse.ArgumentParser()
    opts.add_argument("--comfy",type=Path,help="Pasta do ComfyUI Portable, que contém ComfyUI e python_embeded.")
    opts.add_argument("--prepare",action="store_true",help="Baixa e confere pesos oficiais se necessário.")
    opts.add_argument("--preset",choices=PRESETS,default="leve")
    opts.add_argument("--workflow",action="store_true",help="Imprime workflow de API sem iniciar ou baixar nada.")
    a=opts.parse_args()
    if a.workflow:
        print(json.dumps(graph(a.preset),indent=2))
        return
    if not a.comfy:
        opts.error("Informe a pasta em --comfy.")
    root=a.comfy.resolve()/"ComfyUI"
    if not (root/"main.py").is_file():
        raise RuntimeError("A pasta selecionada não contém ComfyUI/main.py.")
    try:
        check = subprocess.check_output([sys.executable,"-c",
            "import json,torch; d=torch.cuda.get_device_properties(0); print(json.dumps([d.name,d.total_memory]))"],
            text=True,stderr=subprocess.STDOUT,timeout=90)
        gpu_name,gpu_memory=json.loads(check.strip().splitlines()[-1])
    except (ValueError,IndexError,OSError,subprocess.SubprocessError) as exc:
        raise RuntimeError("CUDA não está disponível. Use ComfyUI Portable NVIDIA e confira o driver.") from exc
    print(f"GPU: {gpu_name} | {gpu_memory/1024**3:.1f} GiB de VRAM",flush=True)
    if gpu_memory < 7.5*1024**3:
        raise RuntimeError("O perfil piloto exige uma GPU NVIDIA com cerca de 8 GiB de VRAM.")
    install_models(root,a.prepare)
    path=run(root,a.preset)
    print(f"MP4 local pronto: {path}\nImporte no Estudio da Maya do Preview. Nada foi publicado.",flush=True)
    if os.name=="nt":
        os.startfile(path.parent)

if __name__=="__main__":
    try: main()
    except (RuntimeError,OSError,ValueError,URLError) as exc:
        print(f"Maya Wan: {exc}", file=sys.stderr)
        sys.exit(1)
