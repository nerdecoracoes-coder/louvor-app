import json, os, re, sys, urllib.request, urllib.error
OLD = os.environ["EVO_OLD_TOKEN"]; NEW = os.environ["SUPABASE_ACCESS_TOKEN"]
def call(tok, method, path, body=None, raw=False):
    r = urllib.request.Request("https://api.supabase.com" + path, method=method, data=json.dumps(body).encode() if body is not None else None,
        headers={"Authorization": "Bearer " + tok, "Content-Type": "application/json", "User-Agent": "cp"})
    try:
        with urllib.request.urlopen(r, timeout=90) as x:
            d = x.read(); return x.status, (d if raw else json.loads(d or b"null"))
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:300]
OLD_EVO, NEW_EVO = "nzkjpeggckvjhfsyluar", "ysfihsnogkpsgmgchxza"
NEW_SOM = "wnjwreadargjztjdjtpb"
s, a = call(OLD, "GET", f"/v1/projects/{OLD_EVO}/config/auth")
gk = {k: v for k, v in a.items() if k.startswith("external_google")}
print("campos google no antigo:", {k: (v if isinstance(v, bool) else ("(definido)" if v else v)) for k, v in gk.items()})
s, r = call(NEW, "PATCH", f"/v1/projects/{NEW_EVO}/config/auth", {k: v for k, v in gk.items()})
print("PATCH google:", s, r if s != 200 else "")
s, n = call(NEW, "GET", f"/v1/projects/{NEW_EVO}/config/auth")
print("Evolute novo google:", {k: (v if isinstance(v, bool) else bool(v)) for k, v in n.items() if k.startswith("external_google")})
s, r = call(NEW, "PATCH", f"/v1/projects/{NEW_SOM}/config/auth", {"mailer_autoconfirm": True})
print("Somos autoconfirm ligado:", s)
s, n = call(NEW, "GET", f"/v1/projects/{NEW_SOM}/config/auth"); print("Somos novo autoconfirm:", n.get("mailer_autoconfirm"))
s, body = call(OLD, "GET", f"/v1/projects/{OLD_EVO}/functions/push-notify/body", raw=True)
t = body.decode("utf-8", "ignore")
i = t.find("source/index.ts"); j = t.find("import", i)
src = t[j:j + 30000]
end = src.find("---EDGE-RUNTIME-METADATA---")
src = src[:end] if end > 0 else src
src = re.sub(r"[^\x09\x0a\x0d\x20-\x7e -￿]+", "", src)
open("push-notify.index.ts", "w").write(src)
print("=== push-notify fonte (", len(src), "caracteres ) ===")
print(re.sub(r"[A-Za-z0-9_\-]{40,}", "***", src)[:14000])
