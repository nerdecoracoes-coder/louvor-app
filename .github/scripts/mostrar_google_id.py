import json, os, urllib.request
r = urllib.request.Request("https://api.supabase.com/v1/projects/ysfihsnogkpsgmgchxza/config/auth", headers={"Authorization": "Bearer " + os.environ["SUPABASE_ACCESS_TOKEN"], "User-Agent": "x"})
a = json.load(urllib.request.urlopen(r, timeout=60))
cid = a.get("external_google_client_id") or ""
print("ID DO CLIENTE GOOGLE (público, não é segredo):", cid.replace(".", " . "))
