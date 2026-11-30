import json, os, sys, urllib.request, urllib.error
T = os.environ["EVO_OLD_TOKEN"]
def get(path):
    r = urllib.request.Request("https://api.supabase.com" + path, headers={"Authorization": "Bearer " + T, "User-Agent": "inv"})
    try:
        with urllib.request.urlopen(r, timeout=60) as x:
            return x.status, json.loads(x.read() or b"null")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:200]
st, orgs = get("/v1/organizations")
print("organizações:", st, [(o.get("name")) for o in orgs] if st == 200 else orgs)
st, projs = get("/v1/projects")
print("projetos:", st)
if st != 200:
    print(projs); sys.exit(0)
SEG = ("pass", "secret", "key", "token", "jwt")
for p in projs:
    ref = p["id"]
    print(f"\n== {p['name']} ref={ref} status={p.get('status')} região={p.get('region')}")
    s, fn = get(f"/v1/projects/{ref}/functions")
    print("  funções:", s, [f["slug"] for f in fn] if s == 200 else fn)
    s, sec = get(f"/v1/projects/{ref}/secrets")
    print("  segredos (nomes):", s, [x["name"] for x in sec] if s == 200 else sec)
    s, a = get(f"/v1/projects/{ref}/config/auth")
    if s != 200:
        print("  auth:", s, a); continue
    ext = sorted(k.replace("external_", "").replace("_enabled", "") for k, v in a.items() if k.startswith("external_") and k.endswith("_enabled") and v)
    print("  provedores ligados:", ext)
    print("  site_url:", a.get("site_url"), "| allow:", a.get("uri_allow_list"))
    print("  smtp:", a.get("smtp_host"), a.get("smtp_port"), a.get("smtp_user") and "(usuário definido)", "| remetente:", a.get("smtp_admin_email"))
    print("  autoconfirm:", a.get("mailer_autoconfirm"), "| templates personalizados:", sorted(k for k in a if k.startswith("mailer_templates_") and a[k] and k.endswith("_content")))
