"""Baixa todos os arquivos do Storage de um projeto (públicos e privados) para uma pasta.
Uso: backup_storage.py REF PASTA LISTA.tsv   (LISTA.tsv: bucket<TAB>caminho<TAB>bytes). Chave de serviço em SERVICE_KEY."""
import os, sys, urllib.request, urllib.parse
ref, out, lista = sys.argv[1], sys.argv[2], sys.argv[3]
key = os.environ["SERVICE_KEY"]
ok = fail = total = 0
for line in open(lista, encoding="utf-8"):
    bucket, name, size = line.rstrip("\n").split("\t")
    q = "/".join(urllib.parse.quote(p, safe="") for p in name.split("/"))
    try:
        req = urllib.request.Request(f"https://{ref}.supabase.co/storage/v1/object/{bucket}/{q}", headers={"Authorization": f"Bearer {key}", "apikey": key})
        data = urllib.request.urlopen(req, timeout=60).read()
        dest = os.path.join(out, bucket, name)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        open(dest, "wb").write(data)
        ok += 1; total += len(data)
    except Exception as e:
        fail += 1
        print(f"  falhou: {bucket}/{name}: {e}")
print(f"arquivos salvos: {ok}  falharam: {fail}  tamanho: {total/1e6:.1f} MB")
sys.exit(0 if fail == 0 else 1)
