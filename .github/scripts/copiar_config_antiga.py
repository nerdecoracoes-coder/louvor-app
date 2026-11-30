import json, os, sys, urllib.request, urllib.error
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
OLD_SOM, NEW_SOM = "vqjcnrkbajgtlflklkfx", "wnjwreadargjztjdjtpb"
s, a = call(OLD, "GET", f"/v1/projects/{OLD_EVO}/config/auth")
cid = a.get("external_google_client_id"); sec = a.get("external_google_secret")
print("Google antigo: ligado=", a.get("external_google_enabled"), "| client_id presente=", bool(cid), "| secret presente=", bool(sec), "| secret mascarado=", bool(sec) and set(sec) <= set("*•"))
if cid and sec and not set(sec) <= set("*•"):
    s, r = call(NEW, "PATCH", f"/v1/projects/{NEW_EVO}/config/auth", {"external_google_enabled": True, "external_google_client_id": cid, "external_google_secret": sec,
        "external_google_skip_nonce_check": a.get("external_google_skip_nonce_check", False)})
    print("Google copiado para o Evolute novo:", s)
else:
    print("Não foi possível copiar o Google automaticamente (a API não devolve a chave secreta).")
s, n = call(NEW, "GET", f"/v1/projects/{NEW_EVO}/config/auth"); print("Evolute novo: google ligado=", n.get("external_google_enabled"), "autoconfirm=", n.get("mailer_autoconfirm"))
# Somos: comparar autoconfirm antigo x novo
s, o = call(OLD, "GET", f"/v1/projects/{OLD_SOM}/config/auth"); s, n = call(NEW, "GET", f"/v1/projects/{NEW_SOM}/config/auth")
diff = {k: (o.get(k), n.get(k)) for k in ("mailer_autoconfirm","disable_signup","external_email_enabled","password_min_length","jwt_exp","mailer_secure_email_change_enabled","site_url") if o.get(k) != n.get(k)}
print("Somos: diferenças antigo→novo:", diff)
# função push-notify
s, b = call(OLD, "GET", f"/v1/projects/{OLD_EVO}/functions/push-notify", None); print("função meta:", s, {k: v for k, v in (b.items() if isinstance(b, dict) else []) if k in ("slug","version","verify_jwt","entrypoint_path","status")})
s, body = call(OLD, "GET", f"/v1/projects/{OLD_EVO}/functions/push-notify/body", raw=True)
print("função corpo:", s, len(body) if isinstance(body, (bytes, str)) else body)
if s == 200:
    open("push-notify.body", "wb").write(body)
    t = body.decode("utf-8", "ignore")
    import re
    print("trecho legível (sem chaves):"); print(re.sub(r"(?i)(secret|key|token|password)[\"'\s:=]+[A-Za-z0-9_\-\.]{12,}", r"\1=***", t)[:6000])
