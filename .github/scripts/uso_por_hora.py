import json, sys
d = json.load(open(sys.argv[1]))
rows = d.get("result") or []
tot = 0
for r in rows:
    n = r.get("total_rest_requests", 0) + r.get("total_auth_requests", 0) + r.get("total_storage_requests", 0) + r.get("total_realtime_requests", 0)
    tot += n
    print(f"  {r['timestamp'][5:16]}  rest={r.get('total_rest_requests',0):>6}  auth={r.get('total_auth_requests',0):>5}  storage={r.get('total_storage_requests',0):>4}  realtime={r.get('total_realtime_requests',0):>3}")
print("  total:", tot)
