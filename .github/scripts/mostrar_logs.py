import json, sys
d = json.load(open(sys.argv[1]))
rows = d.get("result") if isinstance(d, dict) else None
if rows is None:
    print(str(d)[:400])
else:
    for r in rows:
        print("  ", r)
