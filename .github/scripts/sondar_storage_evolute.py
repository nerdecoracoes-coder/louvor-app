import json, os, urllib.request, urllib.error
OLD="nzkjpeggckvjhfsyluar"; NEW="ysfihsnogkpsgmgchxza"
def api(tok, path):
    r = urllib.request.Request("https://api.supabase.com"+path, headers={"Authorization":"Bearer "+tok,"User-Agent":"x"})
    return json.load(urllib.request.urlopen(r, timeout=60))
def keys(tok, ref):
    k = api(tok, f"/v1/projects/{ref}/api-keys?reveal=true")
    return next(x["api_key"] for x in k if x["name"]=="service_role")
def req(url, key, method="GET"):
    r = urllib.request.Request(url, method=method, headers={"Authorization":"Bearer "+key,"apikey":key,"User-Agent":"x"})
    try:
        with urllib.request.urlopen(r, timeout=60) as x: return x.status, x.read()
    except urllib.error.HTTPError as e: return e.code, e.read()[:200]
ko = keys(os.environ["EVO_OLD_TOKEN"], OLD); kn = keys(os.environ["SUPABASE_ACCESS_TOKEN"], NEW)
for nome, ref, k in (("ANTIGO", OLD, ko), ("NOVO", NEW, kn)):
    s, b = req(f"https://{ref}.supabase.co/storage/v1/bucket", k)
    print(nome, "buckets:", s, [(x["name"], "público" if x["public"] else "privado") for x in json.loads(b)] if s == 200 else b)
