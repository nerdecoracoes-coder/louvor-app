import os, re, json, urllib.request
req = urllib.request.Request("https://api.supabase.com/v1/projects/nzkjpeggckvjhfsyluar/functions/push-notify/body",
    headers={"Authorization": "Bearer " + os.environ["EVO_OLD_TOKEN"], "User-Agent": "x"})
t = urllib.request.urlopen(req, timeout=90).read().decode("utf-8", "ignore")
i = t.find("source/index.ts"); j = t.find("import", i)
src = t[j:]
k = src.find("\n/* esm.sh")
src = src[:k] if k > 0 else src
src = re.sub(r"[^\x09\x0a\x0d\x20-\x7e -￿]+", "", src).strip() + "\n"
assert "Deno.serve" in src and "webpush.setVapidDetails" in src and src.rstrip().endswith("});"), "extração incompleta"
os.makedirs("pn", exist_ok=True); open("pn/index.ts", "w").write(src)
print("código extraído:", len(src), "caracteres; linhas:", src.count("\n"))
