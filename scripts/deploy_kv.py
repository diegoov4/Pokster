#!/usr/bin/env python3
"""Sube public/ a KV y publica el Worker con la configuración wrangler.kv.jsonc.

Alternativa a `npm run deploy` para entornos donde no se pueden subir assets.
Necesita CLOUDFLARE_API_TOKEN y CLOUDFLARE_ACCOUNT_ID. Con --solo-codigo no vuelve a subir img/ ni audio/.
"""
import base64, json, os, pathlib, re, subprocess, sys, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
conf = (ROOT / "wrangler.kv.jsonc").read_text()
ns = re.search(r'"id": "([0-9a-f]{32})"', conf).group(1)
api = f"https://api.cloudflare.com/client/v4/accounts/{os.environ['CLOUDFLARE_ACCOUNT_ID']}/storage/kv/namespaces/{ns}/bulk"

files = [f for f in sorted((ROOT / "public").rglob("*")) if f.is_file()]
if "--solo-codigo" in sys.argv:
    files = [f for f in files if f.parent.name not in ("img", "audio")]
for i in range(0, len(files), 40):
    body = [{"key": f.relative_to(ROOT / "public").as_posix(), "value": base64.b64encode(f.read_bytes()).decode(), "base64": True}
            for f in files[i:i + 40]]
    req = urllib.request.Request(api, json.dumps(body).encode(), method="PUT", headers={
        "Authorization": "Bearer " + os.environ["CLOUDFLARE_API_TOKEN"], "Content-Type": "application/json"})
    r = json.load(urllib.request.urlopen(req, timeout=120))
    failed = (r.get("result") or {}).get("unsuccessful_keys")
    if not r["success"] or failed:
        sys.exit(f"Error al subir: {r}")
print(len(files), "archivos en KV")
subprocess.run(["npx", "wrangler", "deploy", "-c", "wrangler.kv.jsonc"], cwd=ROOT, check=True)
