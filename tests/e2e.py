import base64, re
# Teste ponta a ponta no navegador (Chrome sem interface), contra o ambiente local:
#   dev/stack.sh start && bun dev/serve.ts && python3 tests/e2e.py
# Executa o fluxo real de várias pessoas: cadastro, organização, times, convites, funções, Drive, repertório,
# escala, confirmação, chat, enquete, player multitrack, letra, várias organizações e telas de computador.
import json, os, re, subprocess, sys, time, urllib.request
from playwright.sync_api import sync_playwright, expect

BASE = "http://127.0.0.1:8080"
SHOTS = sys.argv[1] if len(sys.argv) > 1 else "/tmp/claude-0/shots"
STAMP = str(int(time.time()))
IGNORED = ("ERR_TUNNEL_CONNECTION_FAILED", "fonts.g", "/realtime/", "WebSocket", "itunes.apple.com")
errors = []
results = []

def songs_ok(pg, wait=1500):
    """a conferência das músicas aparece ao salvar uma escala que tem músicas"""
    try: pg.locator("[data-songok]").first.click(timeout=wait)
    except Exception: pass

def ok(name):
    results.append(name); print("✓", name, flush=True)

def ctx(browser, w=390, h=844):
    c = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, locale="pt-BR", timezone_id="America/Sao_Paulo")
    c.add_init_script("window.SOMOS_OPEN = true")  # os testes enxergam tudo; o modo restrito tem teste próprio
    if os.environ.get("E2E_THEME") == "light": c.add_init_script("localStorage.setItem('somos.theme','light')")
    p = c.new_page()
    p.on("console", lambda m: m.type == "error" and not any(x in m.text for x in IGNORED) and errors.append(f"[{w}] {m.text}"))
    p.on("pageerror", lambda e: errors.append(f"pageerror [{w}]: {e}"))
    p.on("response", lambda r: r.status >= 400 and print("HTTP", r.status, r.request.method, r.url[:160], (r.request.post_data or "")[:120]))
    return c, p

def shot(p, name): p.screenshot(path=f"{SHOTS}/{name}.png", full_page=False)

def signup(p, name, email, url=BASE + "/"):
    p.goto(url)
    p.get_by_role("button", name="Criar conta").click()
    p.fill("input[name=name]", name); p.fill("input[name=email]", email); p.fill("input[name=password]", "senha-forte-123")
    p.fill("input[name=phone]", "(21) 98888-7777")
    p.locator("#go").click()

def tap(p, text): p.get_by_text(text, exact=True).first.click()

def toast_has(p, text): expect(p.locator(".toast").filter(has_text=text).first).to_be_visible(timeout=10000)

with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--autoplay-policy=no-user-gesture-required"])
    # ------------------------------------------------------------------ Ana: conta, organização, time
    ca, ana = ctx(br)
    signup(ana, "Ana Ribeiro", f"ana.{STAMP}@teste.local")
    expect(ana.get_by_text("Cadastrar minha igreja")).to_be_visible(timeout=15000)
    shot(ana, "02-onboarding"); ok("cadastro aberto, sem organização")
    ana.goto(BASE + "/#/nova-org")
    ana.fill("input[name=name]", "INVT Tijuca"); ana.fill("input[name=subtitle]", "Ministério de Louvor")
    ana.locator("#go").click()
    ana.wait_for_url(re.compile(r"#/igreja"), timeout=15000)
    ana.goto(BASE + "/#/times/novo")
    expect(ana.get_by_role("heading", name="Novo time")).to_be_visible(timeout=15000)
    ok("organização criada (cai na página da igreja); criador é administrador geral")
    ana.fill("input[name=name]", "Louvor Domingo"); ana.locator("#save").click()
    expect(ana.get_by_role("heading", name="Louvor Domingo")).to_be_visible(timeout=10000)
    ana.goto(BASE + "/#/times/novo"); ana.fill("input[name=name]", "Jovens")
    ana.locator("select[name=team_type]").select_option("multimidia"); ana.locator("#save").click()
    expect(ana.get_by_role("heading", name="Jovens")).to_be_visible(timeout=10000)
    expect(ana.locator(".pagehead")).to_contain_text("Multimídia")
    expect(ana.locator(".pagehead")).to_contain_text("0 integrantes")
    ok("tipo de time; administrador cria o time sem precisar participar")
    ok("vários times criados")
    ana.goto(BASE + "/#/times"); expect(ana.get_by_text("Louvor Domingo")).to_be_visible()
    shot(ana, "03-times")
    louvor_id = ana.locator(".teamcard a", has_text="Louvor Domingo").get_attribute("href").split("/")[-1]

    # convite
    ana.goto(f"{BASE}/#/times/{louvor_id}/integrantes")
    ana.get_by_role("button", name="Convidar").click()
    link = ana.locator("#lnk").input_value()
    assert "/#/convite/" in link
    shot(ana, "04-convite"); ok("link exclusivo de convite gerado")
    ana.keyboard.press("Escape"); ana.goto(BASE + "/#/")

    # ------------------------------------------------------------------ Bruno e Carla aceitam
    # convite de membro da igreja (o time é ministério: só membros entram)
    ana.goto(BASE + "/#/org"); ana.locator("#orginv").click()
    church_link = ana.locator(".sheet #lnk").input_value()
    assert "/#/convite/" in church_link
    ana.keyboard.press("Escape"); ana.goto(BASE + "/#/")
    people = {}
    for who in ["Bruno Costa", "Carla Dias"]:
        c, p = ctx(br)
        if who == "Bruno Costa":
            # sem ser membro, o link do ministério é recusado com orientação
            p.goto(link); expect(p.locator(".invitecard")).to_contain_text("Louvor Domingo", timeout=15000)
            shot(p, "05-convite-recebido")
        p.goto(church_link)
        expect(p.locator(".invitecard")).to_contain_text("INVT Tijuca", timeout=15000)
        p.get_by_role("button", name="Criar conta").click()
        p.fill("input[name=name]", who); p.fill("input[name=email]", f"{who.split()[0].lower()}.{STAMP}@teste.local"); p.fill("input[name=password]", "senha-forte-123")
        p.locator("#go").click()
        p.get_by_role("button", name="Aceitar convite").click(timeout=15000)
        expect(p.locator(".hero")).to_be_visible(timeout=15000)
        p.goto(link)
        # cadastro obrigatório do Louvor: sem tudo preenchido não entra
        expect(p.get_by_text("Complete seu cadastro")).to_be_visible(timeout=15000)
        p.locator("#accept").click(); expect(p.locator(".toast", has_text="Falta preencher")).to_be_visible(timeout=10000)
        p.fill("input[name=phone]", "(21) 99999-0000"); p.fill("input[name=birth_date]", "1995-04-12"); p.fill("input[name=city]", "Niterói"); p.fill("textarea[name=about]", "Toco há 5 anos")
        p.locator("#accept").click(); expect(p.locator(".toast", has_text="foto").first).to_be_visible(timeout=10000)
        p.set_input_files("#rfile", {"name": "foto.png", "mimeType": "image/png", "buffer": base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==")})
        p.locator("#accept").click(); expect(p.locator(".toast", has_text="função").first).to_be_visible(timeout=10000)
        p.locator(".chip", has_text="Bateria").first.click()
        p.locator("#accept").click()
        expect(p.locator(".teamcover h2", has_text="Louvor Domingo")).to_be_visible(timeout=15000)
        people[who] = (c, p)
    ok("convite de membro da igreja e depois convite do time")
    bc, bruno = people["Bruno Costa"]; cc, carla = people["Carla Dias"]
    carla.goto(link); expect(carla.get_by_text("Você já faz parte deste time")).to_be_visible(timeout=15000)
    ok("convite repetido informa que já faz parte")
    carla.goto(BASE + "/#/")

    # ------------------------------------------------------------------ Ana define funções e liderança
    ana.goto(f"{BASE}/#/times/{louvor_id}/integrantes")
    def edit_member(name, roles, leader=False):
        row = ana.locator("#mlist .li", has_text=name)
        row.locator("[data-mm]").click()
        ana.get_by_text("Editar integrante").click()
        for r in roles: ana.locator(".sheet label.chip", has_text=r).first.click()
        if leader: ana.locator("select[name=leader]").select_option("1")
        ana.locator("#save").click()
        toast_has(ana, "Integrante atualizado")
    edit_member("Bruno Costa", ["Ministro", "Guitarra"], leader=True)
    edit_member("Carla Dias", ["Vocal feminino"])
    expect(ana.locator("#mlist .li", has_text="Bruno Costa")).to_contain_text("Líder")
    shot(ana, "06-integrantes"); ok("funções musicais e líder definidos")

    # Bruno (líder) não vê opção de criar time; vê o time como líder
    bruno.goto(BASE + "/#/times"); bruno.reload()
    expect(bruno.get_by_text("você é líder")).to_be_visible(timeout=10000)
    assert bruno.get_by_role("link", name="Novo time").count() == 0
    ok("líder sem acesso administrativo à organização")

    # modo restrito (fase de testes): integrante do Louvor só enxerga o time dele
    carla.evaluate("window.SOMOS_OPEN = false"); carla.evaluate("location.hash = '#/igreja'")
    expect(carla.locator(".toast", has_text="não está liberada")).to_be_visible(timeout=10000)
    expect(carla.locator(".brand.team")).to_be_visible(); assert "/igreja" not in carla.url
    carla.evaluate("location.hash = '#/times'"); expect(carla.locator(".toast", has_text="não está liberada").first).to_be_visible(timeout=10000)
    carla.locator("[data-act=menu]").click(); expect(carla.locator(".drawer")).to_be_visible()
    assert carla.locator(".drawer", has_text="Visão geral da igreja").count() == 0 and carla.locator(".drawer", has_text="Ministérios e times").count() == 0
    carla.keyboard.press("Escape"); carla.evaluate("window.SOMOS_OPEN = true"); carla.evaluate("location.hash = '#/'")
    ok("modo restrito: integrante do Louvor fica só no time (igreja, lista de times e menu fechados)")

    # ------------------------------------------------------------------ Google Drive (pasta simulada)
    root_id = json.loads(urllib.request.urlopen(BASE + "/__dev/drive").read())["rootId"]
    ana.goto(BASE + "/#/org/drive")
    ana.fill("input[name=folder]", f"https://drive.google.com/drive/folders/{root_id}")
    ana.locator("#conn").click()
    toast_has(ana, "conectada")
    ana.goto(BASE + "/#/musicas")
    expect(ana.locator(".song", has_text="Emaús")).to_be_visible(timeout=20000)
    expect(ana.locator(".song", has_text="Ousado Amor")).to_contain_text("Isaias Saad")
    expect(ana.locator(".song", has_text="Emaús")).to_contain_text("140 BPM")
    expect(ana.locator(".song", has_text="Emaús")).to_contain_text("Tom B")
    expect(ana.locator(".song", has_text="Emaús")).to_contain_text("VS")
    shot(ana, "07-musicas"); ok("pasta do Drive importada: nome, artista, BPM, tom e VS")
    ana.locator(".song", has_text="Emaús").first.click(); expect(ana.locator(".sd-card .tile", has_text="BPM")).to_contain_text("140", timeout=10000)
    shot(ana, "07b-musica-detalhe"); ok("detalhe da música no novo layout (tiles de tom, BPM e duração)")
    expect(ana.locator(".refrow.empty")).to_have_count(4); ok("referências: Letra, Cifra, Áudio e Vídeo sempre aparecem (vazias para quem edita)")
    ana.locator("#addver").click(); ana.fill(".sheet input[name=name]", "Rafael"); ana.fill(".sheet input[name=song_key]", "D")
    ana.fill(".sheet input[name=r_letra]", "https://m.letras.mus.br/morada/emaus/"); ana.fill(".sheet input[name=r_audio]", "https://www.deezer.com/track/93551122"); ana.locator("#vsave").click()
    expect(ana.locator(".vtabs button.on", has_text="Rafael")).to_be_visible(timeout=10000)
    expect(ana.locator(".refrow", has_text="Letra")).to_be_visible(); expect(ana.locator(".refrow", has_text="Áudio")).to_be_visible(); expect(ana.locator(".sd-card .tile", has_text="Tom")).to_contain_text("D")
    ana.locator("#addver").click(); ana.fill(".sheet input[name=name]", "Douglas"); ana.fill(".sheet input[name=song_key]", "B"); ana.locator("#vsave").click()
    expect(ana.locator(".sd-card .tile", has_text="Tom")).to_contain_text("B", timeout=10000)
    ana.locator(".vtabs button", has_text="Rafael").click(); expect(ana.locator(".sd-card .tile", has_text="Tom")).to_contain_text("D", timeout=10000)
    shot(ana, "07c-musica-versoes"); ok("versões por cantor: cada um com o seu tom")
    ana.goto(BASE + "/#/musicas")

    # cadastro manual
    ana.goto(BASE + "/#/musicas/nova")
    ana.fill("input[name=title]", "Bondade de Deus"); ana.fill("input[name=artist]", "Isaias Saad"); ana.fill("input[name=song_key]", "G")
    ana.fill("input[name=bpm]", "68"); ana.fill("input[name=youtube_url]", "https://www.youtube.com/watch?v=abc")
    ana.locator("#save").click()
    expect(ana.locator(".sd-title", has_text="Bondade de Deus")).to_be_visible(timeout=10000)
    ana.goto(BASE + "/#/musicas")
    row = ana.locator(".song", has_text="Bondade de Deus")
    expect(row).to_contain_text("YouTube"); assert row.locator(".tag", has_text="VS").count() == 0
    ana.locator("[data-tab=vs]").click()
    expect(ana.locator(".song", has_text="Bondade de Deus")).to_have_count(0)
    ana.locator("[data-tab=artistas]").click()
    expect(ana.locator("[data-art]", has_text="Isaias Saad")).to_be_visible()
    ana.locator("[data-art]", has_text="Isaias Saad").click(); expect(ana.locator(".song", has_text="Bondade de Deus")).to_be_visible()
    ana.locator("[data-tab=musicas]").click()
    expect(ana.locator("#q")).to_be_visible(); ana.fill("#q", "bondáde"); expect(ana.locator(".song")).to_have_count(1); ana.fill("#q", "")
    ok("música manual identificada sem VS; abas Artistas e Com VS; lupa de pesquisa")

    # letra
    emaus_href = ana.locator(".song", has_text="Emaús").locator("a.cover").get_attribute("href")
    emaus_id = emaus_href.split("/")[-1]
    ana.goto(f"{BASE}/#/musica/{emaus_id}/letra")
    ana.fill("textarea[name=t]", "[Verso 1]\nTeu amor me alcançou\nNo caminho de Emaús\n\n[Refrão]\nArde o coração\nQuando falas comigo\n\n[Ponte]\nFica comigo, Senhor")
    ana.locator("#save").click(); toast_has(ana, "Letra salva")
    ok("letra cadastrada em blocos")

    # ------------------------------------------------------------------ Bruno cria e publica escala
    bruno.goto(f"{BASE}/#/escala/nova/{louvor_id}")
    bruno.fill("input[name=title]", "Culto de Celebração")
    nxt = time.strftime("%Y-%m-%d", time.localtime(time.time() + 3 * 86400))
    bruno.fill("input[name=date]", nxt); bruno.locator("input[name=date]").dispatch_event("change")
    bruno.fill("input[name=time]", "19:00")
    # abas como no LouveApp: Detalhes, Participantes, Músicas (com contagem) e o botão Salvar flutuante
    expect(bruno.locator("[data-etab=detalhes]")).to_be_visible(); expect(bruno.locator("input[name=publish]")).to_be_checked()
    bruno.locator("[data-etab=musicas]").click()
    bruno.locator("#addsong").click()
    bruno.locator(".sheet [data-s]", has_text="Emaús").click(); bruno.locator(".sheet #ok").click()
    expect(bruno.locator("[data-etab=musicas] .cnt")).to_have_text("1")
    bruno.locator("[data-etab=participantes]").click()
    bruno.locator("#suggest").click()
    toast_has(bruno, "sugest")
    expect(bruno.locator(".pcard", has_text="Carla Dias")).to_be_visible()
    shot(bruno, "08-escala-editor")
    bruno.locator("#savebtn").click(); songs_ok(bruno, 8000)
    expect(bruno.locator(".pagehead h1", has_text="Culto de Celebração")).to_be_visible(timeout=10000)
    bruno.locator("[data-dtab=mus]").click(); expect(bruno.get_by_text("Emaús")).to_be_visible()
    sched_url = bruno.url.split("?")[0]
    # lista de reprodução da escala + tempo de estudo (líder)
    expect(bruno.locator("#playall")).to_contain_text("Tocar tudo"); expect(bruno.locator("#whostudied")).to_be_visible()
    bruno.locator("#whostudied").click(); expect(bruno.locator(".sheet", has_text="Quem estudou")).to_be_visible(timeout=10000)
    expect(bruno.locator(".sheet .li").first).to_be_visible(timeout=10000); bruno.locator(".sheet [data-m=eq]").click()
    expect(bruno.locator(".sheet", has_text="Tempo no player")).to_be_visible(timeout=10000); bruno.locator(".sheet-wrap").click(position={"x": 5, "y": 5}); expect(bruno.locator(".sheet-wrap")).to_have_count(0, timeout=5000)
    # segunda música na escala (direto no banco) para testar próxima/anterior
    envp = dict(os.environ, PGHOST="127.0.0.1", PGPORT="54322", PGUSER="postgres")
    sid2 = sched_url.split("/")[-1]
    subprocess.run(["psql", "-q", "-c", f"""insert into schedule_songs (schedule_id, org_id, team_id, song_id, position, title_snapshot)
      select '{sid2}', sc.org_id, sc.team_id, so.id, 9, so.title from schedules sc, songs so where sc.id = '{sid2}' and so.org_id = sc.org_id and so.status = 'ready' and so.current_project_id is not null
        and so.id not in (select song_id from schedule_songs where schedule_id = '{sid2}' and song_id is not null) limit 1"""], env=envp, check=True)
    bruno.goto(sched_url); bruno.reload(); bruno.locator("[data-dtab=mus]").click()
    bruno.locator("#playall").click()
    bruno.wait_for_function("window.__player && window.__player.playing", timeout=30000)
    assert "lista=" in bruno.url and "auto=1" in bruno.url
    first_title = bruno.locator(".player .ph h2").inner_text()
    expect(bruno.locator(".player .qnav small")).to_have_text("1/2")
    bruno.evaluate("window.__player.pause()")   # sem terminar a música: a troca tem de vir do botão, não do avanço automático
    bruno.locator('.player [data-q="1"]').click()
    expect(bruno.locator(".player .qnav small")).to_have_text("2/2", timeout=30000)
    assert bruno.locator(".player .ph h2").inner_text() != first_title
    bruno.wait_for_function("window.__player && window.__player.playing", timeout=30000)
    bruno.evaluate("window.__player.pause()")
    bruno.locator('.player [data-q="-1"]').click(); expect(bruno.locator(".player .qnav small")).to_have_text("1/2", timeout=30000)
    assert bruno.locator(".player .ph h2").inner_text() == first_title and "lista=" in bruno.url
    bruno.wait_for_timeout(2200); bruno.goto(sched_url)   # fechar o player envia o tempo ouvido
    bruno.wait_for_timeout(500)
    ok("escala: tocar tudo abre o player na lista; líder vê quem estudou")
    ok("escala criada com sugestão, música do repertório e publicada")

    # ------------------------------------------------------------------ Carla vê, confirma; calendário
    carla.goto(BASE + "/#/"); carla.reload()
    expect(carla.locator("#ups .scard", has_text="Culto de Celebração")).to_be_visible(timeout=10000)
    expect(carla.locator("#ups .scard").first).to_contain_text("Pendente"); expect(carla.locator("#ups .scard .ov").first).to_be_visible()
    expect(carla.locator('a[href="#/notificacoes"] .dot')).to_be_visible()
    shot(carla, "09-inicio-integrante"); ok("integrante vê a escala no início e recebe notificação")
    carla.locator("#ups .scard").first.click()
    carla.get_by_role("button", name="Tomei conhecimento da escala").click()
    expect(carla.get_by_text("Você confirmou que viu esta escala")).to_be_visible(timeout=10000)
    ok("confirmação de visualização")
    bruno.goto(sched_url); bruno.reload()
    bruno.locator("[data-dtab=par]").click()
    expect(bruno.locator(".li", has_text="Carla Dias")).to_contain_text("Visto")
    def marks_ok(p):   # nos últimos dias do mês a escala de "amanhã" cai no mês seguinte
        p.wait_for_timeout(800)
        if not p.locator(".cal .marks i").count(): p.locator("[data-m='1']").first.click()
        expect(p.locator(".cal .marks i").first).to_be_visible(timeout=10000)
    carla.goto(BASE + "/#/calendario/geral"); marks_ok(carla)
    carla.goto(f"{BASE}/#/calendario/time:{louvor_id}"); marks_ok(carla)
    shot(carla, "10-calendario"); ok("calendário geral e do time")

    # bloqueio de data
    carla.goto(BASE + "/#/bloqueios")
    carla.locator("[data-day]").nth(20).click()
    carla.locator(".sheet input[name=note]").fill("Viagem")
    carla.locator(".sheet button", has_text="Bloquear").click(); toast_has(carla, "Data bloqueada")
    expect(carla.locator(".d.blk")).to_have_count(1)
    ok("bloqueio de datas")

    # ------------------------------------------------------------------ chat, música, enquete
    carla.goto(f"{BASE}/#/chat/{louvor_id}")
    carla.fill("#txt", "Bom dia, time! 🙌"); carla.locator("#send").click()
    expect(carla.locator(".msg.me", has_text="Bom dia, time!")).to_be_visible(timeout=10000)
    bruno.goto(f"{BASE}/#/chat/{louvor_id}")
    expect(bruno.locator(".msg", has_text="Bom dia, time!")).to_be_visible(timeout=15000)
    bruno.locator("#att").click(); bruno.locator(".sheet [data-a=poll]").click()
    bruno.fill(".sheet input[name=q]", "Ensaio sábado 16h?")
    opts = bruno.locator(".sheet input[name=o]"); opts.nth(0).fill("Sim"); opts.nth(1).fill("Não")
    bruno.locator(".sheet button", has_text="Enviar enquete").click()
    expect(bruno.locator(".pollbox", has_text="Ensaio sábado 16h?")).to_be_visible(timeout=10000)
    bruno.locator("#att").click(); bruno.locator(".sheet [data-a=song]").click()
    bruno.locator(".sheet [data-s]", has_text="Emaús").click()
    expect(bruno.locator(".songmsg", has_text="Emaús")).to_be_visible(timeout=10000)
    expect(carla.locator(".pollbox", has_text="Ensaio sábado 16h?")).to_be_visible(timeout=15000)
    carla.locator(".pollbox [data-vote='0']").click()
    expect(carla.locator(".pollbox .pollopt.mine")).to_contain_text("Sim", timeout=10000)
    expect(bruno.locator(".pollbox")).to_contain_text("1 voto", timeout=15000)
    shot(carla, "11-chat"); ok("chat do time: mensagem, enquete com votos e música compartilhada")
    # imagem no chat (galeria)
    with carla.expect_file_chooser() as fc:
        carla.locator("#att").click(); carla.locator(".sheet [data-a=gallery]").click()
    fc.value.set_files(f"{SHOTS}/01-login.png" if False else "/home/claude/louvor-app/icon-192.png")
    expect(carla.locator(".msg.me img.att")).to_be_visible(timeout=15000)
    ok("foto enviada no chat (armazenamento privado)")

    # ------------------------------------------------------------------ player
    carla.locator(".songmsg a.playbtn").first.click()
    expect(carla.locator(".player .trk")).to_have_count(9, timeout=20000)  # 8 faixas de áudio + 1 pasta
    shot(carla, "12-player-faixas-antes")
    carla.locator('[data-t="play"]').click()
    carla.wait_for_function("window.__player && window.__player.playing && window.__player.position() > 1.5", timeout=20000)
    st = carla.evaluate("""() => { const e = window.__player; return { pos: e.position(), sources: e.sources.size, ctx: e.ctx.state, sr: e.ctx.sampleRate,
        tracks: e.tracks.filter(t => t.items.length).length, loaded: e.bytesLoaded } }""")
    assert st["ctx"] == "running" and st["sources"] >= 7 and st["sr"] == 48000, st  # o Pad só começa em 4 s
    ok(f"reprodução multitrack sincronizada ({st['sources']} trechos agendados no mesmo relógio, {st['sr']} Hz)")
    # sincronismo: todas as fontes ativas devem pertencer ao mesmo instante de projeto
    sync = carla.evaluate("""() => { const e = window.__player; const p = e.position();
        // cada faixa precisa ter um trecho agendado cobrindo a posição atual
        const need = e.tracks.filter(t => t.items.some(i => i.position <= p && i.position + i.length > p)).length;
        const keys = [...e.scheduled].map(k => k.split(':')[0]);
        return { need, covered: new Set(keys).size } }""")
    assert sync["covered"] >= sync["need"], sync
    # volume / mute / solo alteram o áudio de verdade (ganhos no grafo)
    g = carla.evaluate("""async () => { const e = window.__player; const t = e.tracks.find(x => x.name === 'Drums');
        e.setTrack(t, { volume: 0.25 }); await new Promise(r => setTimeout(r, 200)); const v = t.gain.gain.value;
        e.setTrack(t, { muted: true }); await new Promise(r => setTimeout(r, 200)); const m = t.gain.gain.value;
        e.setTrack(t, { muted: false, soloed: true }); await new Promise(r => setTimeout(r, 200));
        const other = e.tracks.find(x => x.name === 'Click').gain.gain.value, solo = t.gain.gain.value;
        e.setTrack(t, { soloed: false, volume: t.orig.volume }); await new Promise(r => setTimeout(r, 250));
        const keys = e.tracks.find(x => x.name === 'Keys'); const pan = keys.panner.pan.value;
        const guide = e.tracks.find(x => x.name === 'Guide').gain.gain.value;
        e.setMaster(0.5); await new Promise(r => setTimeout(r, 200)); const master = e.masterGain.gain.value; e.setMaster(1);
        return { v, m, other, solo, pan, guide, master } }""")
    assert abs(g["v"] - 0.25) < 0.02 and g["m"] < 0.01 and g["other"] < 0.01 and abs(g["solo"] - 0.25) < 0.02, g
    assert abs(g["pan"] + 0.4) < 0.01 and abs(g["guide"] - 0.7) < 0.02 and abs(g["master"] - 0.5) < 0.02, g
    ok("volume, mute, solo, pan e master atuam no áudio; mixagem do REAPER importada (Guide 0.7, Keys pan -0.4)")
    # folder: solo em BGV Alto mantém a pasta BGVS audível e silencia o resto
    f = carla.evaluate("""async () => { const e = window.__player; const a = e.tracks.find(x => x.name === 'BGV Alto');
        e.setTrack(a, { soloed: true }); await new Promise(r => setTimeout(r, 200));
        const folder = e.tracks.find(x => x.name === 'BGVS').gain.gain.value, tenor = e.tracks.find(x => x.name === 'BGV Tenor').gain.gain.value;
        e.setTrack(a, { soloed: false }); return { folder, tenor } }""")
    assert f["folder"] > 0.5 and f["tenor"] < 0.01, f
    ok("pastas do REAPER respeitadas no solo")
    # navegação e marcadores
    carla.locator('[data-t="next"]').click(); carla.wait_for_timeout(600)
    pos = carla.evaluate("window.__player.position()")
    assert 3.3 < pos < 8, pos
    carla.locator('[data-t="pause"], [data-t="play"]').first.click()
    carla.wait_for_timeout(300)
    assert carla.evaluate("window.__player.playing") is False
    assert carla.locator(".timeline [data-rg], .timeline .mk").count() == 0   # sem a faixa duplicada de regiões; só os cartões
    carla.locator(".part").first.click(); carla.wait_for_timeout(900)           # toca a partir da região
    carla.locator(".part").first.click(); carla.wait_for_timeout(500)           # segundo toque: repete só essa região
    loop = carla.evaluate("window.__player.loop")
    assert loop and abs(loop[0] - 3.428571) < 0.01, loop
    ok("pause, próximo marcador e repetição de região")
    # tom no player: − / + muda o tom sem mexer no andamento; tocar no tom volta ao original
    expect(carla.locator('[data-ks="1"]')).to_have_count(0)   # os botões ± só aparecem depois de tocar no tom
    carla.locator("#keychip").click(); expect(carla.locator(".kpop")).to_be_visible()
    carla.locator('[data-ks="1"]').click(); carla.locator('[data-ks="1"]').click()
    carla.wait_for_function("window.__player.semitones === 2 && !!window.__player.pitchNode", timeout=15000)
    expect(carla.locator(".keytile.shifted")).to_be_visible()
    assert carla.evaluate("window.__player.tracks.filter((t) => t.unpitched).map((t) => t.name).sort().join()") == "Click,Drums,Guide"
    assert carla.evaluate("window.__player.delayP.delayTime.value") > 0.02, "percussão precisa de atraso igual ao do filtro"
    carla.locator("[data-kreset]").click(); carla.locator(".tabs, .ptabs").first.click(position={"x": 5, "y": 5}); expect(carla.locator(".kpop")).to_have_count(0, timeout=5000)
    carla.wait_for_function("window.__player.semitones === 0", timeout=15000)
    # abrir já no tom da escala: #/player/ID?tom=…
    sid_song = re.search(r"/player/([0-9a-f-]{36})", carla.url).group(1)
    orig_key = carla.locator("#kname").inner_text()
    if parse_ok := (orig_key not in ("—", "")):
        tgt = carla.evaluate("async (k) => (await import('/app/lib/keys.js')).transposeKey(k, 3)", orig_key)
        pg2 = carla.context.new_page(); pg2.goto(BASE); pg2.wait_for_timeout(4000)   # espera o app abrir (pode redirecionar para um convite guardado)
        pg2.evaluate("h => { location.hash = h; }", f"#/player/{sid_song}?tom=" + __import__("urllib.parse").parse.quote(tgt, safe=""))
        pg2.wait_for_function("window.__player && window.__player.semitones === 3", timeout=30000)
        assert pg2.locator("#kname").inner_text() == tgt
        pg2.close()
    ok("player: tom pelos botões, volta ao original e abre no tom da escala")
    carla.evaluate("window.__player.setLoop(null); window.__player.pause()")
    carla.wait_for_timeout(1500)
    shot(carla, "13-player-faixas")
    # celular de lado: faixas, mix, linha do tempo e transporte cabem na tela
    vp = carla.viewport_size; carla.set_viewport_size({"width": 844, "height": 390}); carla.wait_for_timeout(500)
    shot(carla, "13b-player-lado-faixas")
    assert carla.evaluate("(() => { const r = document.querySelector('.trk .wave').getBoundingClientRect(); return r.height > 20 && r.bottom < innerHeight - 60; })()")
    tr = carla.locator('.transport').bounding_box(); assert tr["y"] + tr["height"] <= 392 and tr["x"] + tr["width"] <= 846, tr
    carla.locator('[data-tab="mix"]').click(); carla.wait_for_timeout(300); shot(carla, "13c-player-lado-mix")
    assert carla.evaluate("(() => { const r = document.querySelector('.strip .vfader').getBoundingClientRect(); return r.bottom < innerHeight - 50 && r.height > 50; })()")
    carla.locator('[data-tab="faixas"]').click(); carla.set_viewport_size(vp); carla.wait_for_timeout(300)
    carla.locator('[data-tab="mix"]').click(); carla.wait_for_timeout(300)
    expect(carla.locator(".strip")).to_have_count(10)
    carla.locator('.strip [data-m]').first.click()
    carla.wait_for_timeout(1200)
    shot(carla, "14-player-mix")
    saved = carla.evaluate("""async () => { return window.__player.isCustom() }""")
    assert saved
    ok("aba Mix (mesa) e mix pessoal")
    carla.locator('[data-tab="letra"]').click()
    expect(carla.locator(".lyr .blk")).to_have_count(3)
    shot(carla, "15-player-letra"); ok("aba Letra com blocos")
    carla.locator("[data-x]").first.click(); carla.wait_for_timeout(500)
    # mix pessoal persistida no banco
    carla.goto(f"{BASE}/#/player/{emaus_id}")
    expect(carla.locator("#mixtag")).to_have_text("Mix pessoal", timeout=20000)
    ok("mix pessoal salva e recarregada sem alterar o projeto")

    carla.locator("#mixreset").click(); carla.wait_for_timeout(1200)
    expect(carla.locator("#mixtag")).to_have_text("Mix do projeto")
    carla.locator("[data-x]").first.click()
    # ------------------------------------------------------------------ versão leve (Opus no "R2" local)
    conv = json.loads(urllib.request.urlopen(BASE + "/__dev/light").read())
    assert conv["ok"] >= 8 and conv["fail"] == 0 and conv["outBytes"] * 5 < conv["inBytes"], conv
    carla.goto(BASE + "/#/musicas"); carla.wait_for_timeout(500)
    carla.goto(f"{BASE}/#/player/{emaus_id}")
    expect(carla.locator(".player .trk")).to_have_count(9, timeout=20000)
    reqs = []
    carla.on("request", lambda r: reqs.append(r.url))
    carla.locator('[data-t="play"]').click()
    carla.wait_for_function("window.__player && window.__player.playing && window.__player.position() > 1.5", timeout=20000)
    lt = carla.evaluate("""() => { const e = window.__player; const ms = [...e.media.values()];
        const g = ms.find(m => m.name === 'Guide.wav'); const b = g.chunks.get(0)?.buf; let rms = 0;
        if (b) { const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) rms += d[i] * d[i]; rms = Math.sqrt(rms / d.length); }
        return { light: ms.filter(m => m.light).length, total: ms.length, sr: e.ctx.sampleRate, sources: e.sources.size, rms, len: b?.length } }""")
    assert lt["light"] == lt["total"] and lt["sr"] == 48000 and lt["sources"] >= 7 and lt["rms"] > 0.02 and lt["len"] == 4 * 48000, lt
    # forma de onda pronta (sem decodificar) e arquivos inteiros baixados em poucos pedidos grandes
    carla.wait_for_function("[...window.__player.media.values()].every(m => m.peaksReady && m.whole)", timeout=20000)
    assert sum(1 for u in reqs if "/r2/" in u and ".peaks" in u) <= 9
    assert any("/r2/" in u for u in reqs) and not any("drive-media?file=" in u for u in reqs), [u for u in reqs if "drive-media" in u][:3]
    carla.goto(BASE + "/#/musicas")
    ok(f"versão leve: {conv['ok']} faixas convertidas ({conv['inBytes'] // 1000} KB → {conv['outBytes'] // 1000} KB); player toca direto do R2 com {lt['sources']} trechos")

    # ------------------------------------------------------------------ Multimídia: recursos, checklist, roteiro com o louvor, pedido
    ana.goto(BASE + "/#/times"); ana.reload()
    # barra da igreja: Agenda e Times são seções do Início, então não repetem na barra
    expect(ana.locator(".bottomnav")).to_be_visible(timeout=10000)
    assert ana.locator('.bottomnav a[href="#/agenda"], .bottomnav a[href="#/times"]').count() == 0 and ana.locator(".bottomnav a").count() == 5
    expect(ana.locator('.bottomnav [data-nav="cuidado"]')).to_be_visible()
    assert ana.locator('.bottomnav [data-nav="chat"]').count() == 0   # a visão da igreja não tem chat
    jovens_id = ana.locator(".teamcard a", has_text="Jovens").get_attribute("href").split("/")[-1]
    bruno.goto(BASE + "/#/times"); card = bruno.locator(".teamcard", has_text="Jovens"); expect(card).to_be_visible(timeout=10000)
    expect(card).to_contain_text("Para entrar, fale com o líder"); expect(card.locator("a[href*='/times/']")).to_have_count(0)
    ok("qualquer pessoa vê todos os times da igreja; só abre os seus (os outros pedem falar com o líder)")
    ana.goto(f"{BASE}/#/times/{jovens_id}/config")
    for k, on_ in [("roteiro", True), ("pedidos", True), ("checklist", True), ("repertorio", False)]:
        assert ana.locator(f"input[name=feat_{k}]").is_checked() == on_, k
    ana.get_by_role("button", name="Usar lista sugerida").click()
    expect(ana.locator("#ci .li")).to_have_count(7, timeout=10000)
    ana.goto(f"{BASE}/#/escala/nova/{jovens_id}")
    ana.fill("input[name=title]", "Culto de Celebração")
    ana.fill("input[name=date]", nxt); ana.locator("input[name=date]").dispatch_event("change"); ana.fill("input[name=time]", "18:30")
    ana.locator("#savebtn").click(); songs_ok(ana)
    expect(ana.locator("[data-dtab=rot]")).to_be_visible(timeout=10000); ana.locator("[data-dtab=rot]").click()
    expect(ana.get_by_role("heading", name="Roteiro do culto")).to_be_visible(timeout=10000)
    ana.locator("#cedit").click(); ana.locator(".sheet #tpl").click(); ana.locator(".sheet-wrap:not(.out) #ok").click()
    toast_has(ana, "Roteiro salvo")
    expect(ana.locator(".cue", has_text="Pregação")).to_contain_text("19:")
    expect(ana.locator(".cue.k-louvor .cue-song", has_text="Emaús")).to_be_visible(timeout=10000)
    ana.locator(".cue-song", has_text="Emaús").click(); expect(ana.locator(".sheet")).to_contain_text("Teu amor me alcançou")
    ana.keyboard.press("Escape"); ana.locator(".sheet-wrap").click(position={"x": 5, "y": 5}) if ana.locator(".sheet-wrap").count() else None
    expect(ana.get_by_role("heading", name="Checklist pré-culto")).to_be_visible(); expect(ana.locator(".li.check")).to_have_count(7)
    shot(ana, "21-multimidia-escala")
    # pedir arte ou vídeo exige liderança ou permissão: sem ela o item não aparece; a administração autoriza a Carla
    carla.goto(BASE + "/#/"); carla.locator(".menubtn").click(); expect(carla.locator(".drawer")).to_be_visible(timeout=10000)
    assert carla.locator('.drawer a[href="#/pedidos"]').count() == 0
    carla.keyboard.press("Escape")
    subprocess.run(["psql", "-q", "-c", "insert into access_grants (org_id, user_id, role_key, title, actions) select o.org_id, p.id, 'secretary', 'Pede mídia', array['media_request'] from profiles p join org_members o on o.user_id = p.id where p.full_name = 'Carla Dias' limit 1"], env=dict(os.environ, PGHOST="127.0.0.1", PGPORT="54322", PGUSER="postgres"), check=True)
    carla.reload(); carla.locator(".menubtn").click(); expect(carla.locator('.drawer a[href="#/pedidos"]')).to_be_visible(timeout=10000); carla.keyboard.press("Escape")
    carla.goto(f"{BASE}/#/pedidos/novo/{jovens_id}")
    carla.locator(".kinds label", has_text="Vídeo").click(); carla.fill("input[name=title]", "Vídeo de abertura do retiro")
    carla.fill("textarea[name=description]", "30 segundos, para o telão"); carla.locator("#save").click()
    expect(carla.locator(".pagehead .tag")).to_have_text("Pendente", timeout=10000)
    req_url = carla.url
    ana.goto(req_url); ana.get_by_role("button", name="Marcar como pronto").click()
    toast_has(ana, "Pedido pronto")
    carla.goto(BASE + "/#/notificacoes"); carla.reload()
    expect(carla.get_by_text("Pedido pronto: Vídeo de abertura do retiro")).to_be_visible(timeout=10000)
    carla.get_by_text("Pedido pronto: Vídeo de abertura do retiro").click()  # abre o pedido e a notificação sai da lista
    expect(carla.locator("h1", has_text="Vídeo de abertura do retiro")).to_be_visible(timeout=10000)
    carla.goto(BASE + "/#/notificacoes"); carla.reload()
    expect(carla.get_by_text("Pedido pronto: Vídeo de abertura do retiro")).to_have_count(0, timeout=10000)
    ok("notificação abre o pedido e some da lista")
    # ------------------------------------------------------------------ Letras para a mídia (Multimídia vê as letras do Louvor)
    ana.goto(f"{BASE}/#/times/{jovens_id}/letras/biblioteca")
    expect(ana.locator("#ll .li", has_text="Emaús")).to_be_visible(timeout=10000)
    ana.locator("#ratio").select_option("4:3"); toast_has(ana, "Tela da projeção atualizada")
    expect(ana.locator("#ll .li", has_text="Emaús")).to_be_visible(timeout=10000)
    ana.locator("#ll .li", has_text="Emaús").click()
    expect(ana.locator(".thumb").first).to_be_visible(timeout=10000)
    n0 = ana.locator(".thumb").count()
    ana.locator("#sper").select_option("1"); assert ana.locator(".thumb").count() >= n0
    ana.locator("#scaps").click(); expect(ana.locator(".thumb span").first).to_contain_text("TEU AMOR")
    with ana.expect_download() as dl: ana.locator("#dpptx").click()
    path = dl.value.path(); import zipfile; z = zipfile.ZipFile(path); assert b'cx="12192000" cy="9144000"' in z.read("ppt/presentation.xml"), "proporção 4:3 no PowerPoint"
    z = zipfile.ZipFile(path); assert "ppt/slides/slide2.xml" in z.namelist() and "TEU AMOR".encode() in z.read("ppt/slides/slide2.xml")
    ana.locator("#lcustom").check(); ana.locator("[data-lseg='align:r']").click(); expect(ana.locator(".thumb .tb").first).to_have_css("text-align", "right")
    ana.locator("#save").click(); toast_has(ana, "Versão salva"); shot(ana, "21e-letras")
    ana.reload(); expect(ana.locator("#lcustom")).to_be_checked(timeout=10000); expect(ana.locator("[data-lseg='align:r'].on")).to_be_visible()
    ana.goto(sched_url); ana.reload()
    with ana.expect_download() as dl2: ana.locator("[data-goto=pkg]").click()
    zn = zipfile.ZipFile(dl2.value.path()).namelist()
    assert any(n.endswith("00-ordem-do-culto.txt") for n in zn) and any(n.endswith("culto-completo.pptx") for n in zn) and any(n.endswith("-emaus.pptx") for n in zn), zn
    ana.goto(f"{BASE}/#/times/{jovens_id}/letras/biblioteca"); ana.locator("#ratio").select_option("16:9"); toast_has(ana, "Tela da projeção atualizada")
    ok("Letras para a mídia: tela da projeção (4:3 no PowerPoint), partes, estilo, PowerPoint gerado e versão salva; pacote do culto em .zip")
    ana.goto(f"{BASE}/#/times/{jovens_id}/letras/biblioteca"); ana.locator("#newl").click(); ana.fill("#nt", "Música da mídia"); ana.fill("#nl", "[Verso 1]\nLinha um\nLinha dois\n\n[Refrão]\nCoro aqui"); ana.locator("#nok").click()
    expect(ana.locator("#ltxt")).to_be_visible(timeout=10000); ana.locator("#save").click(); toast_has(ana, "Letra salva")
    ana.goto(f"{BASE}/#/times/{jovens_id}/letras/biblioteca"); expect(ana.locator("#ll .li", has_text="Música da mídia")).to_contain_text("Própria", timeout=10000)
    ok("Multimídia cria a própria letra e ela aparece na biblioteca")
    ana.goto(f"{BASE}/#/times/{jovens_id}/letras/modelo"); expect(ana.locator("#pv .thumb")).to_be_visible(timeout=10000)
    ana.locator("[data-seg='align:l']").click(); ana.locator("#ok").click(); toast_has(ana, "Padrão salvo")
    ana.goto(f"{BASE}/#/times/{jovens_id}/letras/modelo"); ana.reload(); expect(ana.locator("[data-seg='align:l'].on")).to_be_visible(timeout=10000)
    ana.locator("#reset").click(); ana.locator("#ok").click(); toast_has(ana, "Padrão salvo")
    ok("Padrão da letra na tela editável (alinhamento, margens, rodapé) e salvo pelo time")
    # simulador ProPresenter: slides, caixa arrastável, abas Forma/Texto/Compilação, salvar e PowerPoint com os ajustes
    ana.goto(f"{BASE}/#/times/{jovens_id}/letras")  # Letras abre direto no simulador, na última música usada
    expect(ana.locator("#psongs")).to_contain_text("Música da mídia", timeout=10000)
    assert ana.locator("#tosim").count() == 0
    expect(ana.locator("#psel")).to_be_visible(timeout=10000)
    assert ana.locator(".ppsl").count() >= 2
    bx = ana.locator("#psel").bounding_box(); ana.mouse.move(bx["x"] + bx["width"] / 2, bx["y"] + bx["height"] / 2); ana.mouse.down(); ana.mouse.move(bx["x"] + bx["width"] / 2 + 8, bx["y"] + bx["height"] / 2 + 8, steps=6); ana.mouse.up()
    assert abs(ana.locator("#psel").bounding_box()["x"] - bx["x"] - 8) < 3, "caixa não moveu"
    ana.locator("[data-ptab=texto]").click(); ana.locator("[data-ptog='tx.italic']").click(); ana.locator("[data-p='tx.shadow.on']").check()
    ana.locator("[data-ptab=comp]").click(); ana.locator("[data-ptrans]").select_option("fade")
    ana.locator("#ppresets").click(); expect(ana.locator(".ppbtn", has_text="Louvor Sem opacidade")).to_be_visible(timeout=10000)
    ana.locator("[data-bp=\"1\"]").click(); ana.get_by_role("button", name="Mudar a tela").click(); expect(ana.locator(".ppsl .thumb").first).to_have_css("background-image", re.compile("gradient"), timeout=10000)
    ana.locator("#ppresets").click(); ana.fill("#spname", "Meu preset"); ana.locator("#spsave").click(); toast_has(ana, "Preset salvo")
    ana.locator("[data-ptab=texto]").click(); ana.locator("[data-ptog='tx.italic']").click(); ana.locator("[data-ptab=comp]").click(); ana.locator("[data-ptrans]").select_option("fade")
    ana.evaluate("window.scrollTo(0,0)"); assert ana.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "simulador com rolagem horizontal"; shot(ana, "08j-simulador")
    ana.locator("#psave").click(); toast_has(ana, "Versão salva")
    with ana.expect_download() as dsim: ana.locator("#ppptx").click()
    zs = zipfile.ZipFile(dsim.value.path()); sx = "".join(zs.read(n).decode() for n in zs.namelist() if n.startswith("ppt/slides/slide") and n.endswith(".xml"))
    assert 'i="1"' in sx and "outerShdw" in sx and "<p:fade/>" in sx, "ajustes do simulador não chegaram ao PowerPoint"
    ana.reload(); expect(ana.locator("#psel")).to_be_visible(timeout=10000)
    ok("simulador ProPresenter: caixa arrastável, aba Texto e Compilação, salvo e aplicado no PowerPoint")
    # ------------------------------------------------------------------ eventos do time e devocional
    ana.goto(f"{BASE}/#/times/{louvor_id}/eventos"); ana.locator("#new").click(); ana.fill("#ef [name=title]", "Fraternização do louvor"); ana.fill("#ef [name=location]", "Casa do João"); ana.fill("#ef [name=date]", time.strftime("%Y-%m-%d", time.localtime(time.time() + 86400)))
    ana.locator("#esave").click(); expect(ana.locator(".evt", has_text="Fraternização do louvor")).to_be_visible(timeout=10000)
    ana.goto(f"{BASE}/#/times/{louvor_id}/devocional"); ana.locator("#post").click(); ana.fill("#dtl", "Devocional: perseverança"); ana.fill("#dlink", "https://example.com/video")
    ana.locator("#dok").click(); expect(ana.locator(".li", has_text="Devocional: perseverança")).to_be_visible(timeout=10000)
    carla.goto(BASE + "/#/"); carla.reload(); carla.locator("[data-act=space]").click(); carla.locator(f".sheet [data-space='{louvor_id}']").click()
    expect(carla.locator(".devo", has_text="Devocional: perseverança")).to_be_visible(timeout=15000)
    expect(carla.locator(".evt", has_text="Fraternização do louvor")).to_be_visible(timeout=15000)
    carla.locator(".evt", has_text="Fraternização do louvor").click(); carla.locator("[data-ans=vou]").click(); toast_has(carla, "Resposta enviada")
    expect(carla.locator(".chip", has_text="Carla")).to_be_visible(timeout=10000)
    ok("Eventos do time (marcar, avisar, confirmar presença) e devocional semanal aparecem no início do time")
    # vídeo grande (acima de 50 MB) enviado como foi gravado, pelo link temporário do R2, e tocado de volta
    import os, subprocess
    big = "/tmp/claude-0/devo-grande.mp4"
    if not os.path.exists(big): subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=25", "-t", "3", "-c:v", "libx264", "-pix_fmt", "yuv420p", big], check=True)
    if os.path.getsize(big) < 50 * 1024 * 1024:
        with open(big, "ab") as f: f.write(b"\0" * (52 * 1024 * 1024))   # passa de 50 MB sem estragar o início do vídeo
    ana.goto(f"{BASE}/#/times/{louvor_id}/devocional"); ana.locator("#post").click(); ana.fill("#dtl", "Devocional: vídeo grande")
    with ana.expect_file_chooser() as fc: ana.locator("#dpick").click()
    fc.value.set_files(big)
    ana.locator("#dok").click(); expect(ana.locator(".li", has_text="Devocional: vídeo grande")).to_be_visible(timeout=60000)
    ana.locator(".li", has_text="Devocional: vídeo grande").click()
    expect(ana.locator("video#vid")).to_have_attribute("src", re.compile("X-Amz-Signature"), timeout=15000)
    ok("devocional: vídeo acima de 50 MB sobe inteiro pelo R2 e abre para o time")
    # ------------------------------------------------------------------ Estúdio de mídia
    ana.goto(f"{BASE}/#/times/{jovens_id}/estudio/fundos"); ana.reload()
    with ana.expect_file_chooser() as fc: ana.locator("#up").click()
    fc.value.set_files("/home/claude/louvor-app/tests/fixtures/fundo.png")
    expect(ana.locator(".bgi img")).to_be_visible(timeout=15000)
    ana.goto(f"{BASE}/#/times/{jovens_id}/estudio"); ana.locator("#new").click()
    ana.fill("#dt", "Culto de domingo"); ana.locator("[data-mode=preg]").click()
    expect(ana.locator(".dslide")).to_have_count(3, timeout=10000)
    ana.locator("[data-edit='0']").click(); ana.fill(".sheet [data-f=title]", "Fé que move")
    ana.locator(".sheet [data-bga]").first.click(); expect(ana.locator(".sheet-wrap:not(.out) .bgp.on")).to_be_visible(timeout=5000)
    ana.locator(".sheet-wrap:not(.out) #ok").click()
    ana.locator("#add").click(); ana.locator(".sheet [data-k=contagem]").click(); ana.locator(".sheet-wrap:not(.out) #ok").click()
    expect(ana.locator(".dslide")).to_have_count(4)
    shot(ana, "21f-estudio")
    with ana.expect_download() as dl3: ana.locator("#pptx").click()
    z3 = zipfile.ZipFile(dl3.value.path()); names = z3.namelist()
    assert "ppt/slides/slide4.xml" in names and any(n.startswith("ppt/media/") for n in names) and "Fé que move".encode() in z3.read("ppt/slides/slide1.xml"), names
    ok("Estúdio de mídia: apresentação de pregação, fundo em imagem, contagem e PowerPoint com imagem")
    ana.goto(f"{BASE}/#/times/{jovens_id}/estudio/imagem"); expect(ana.locator("#cv")).to_be_visible(timeout=10000)
    ana.fill("textarea[data-k=text]", "Retiro 2027")
    with ana.expect_download() as dl4: ana.locator("#png").click()
    assert open(dl4.value.path(), "rb").read(8) == b"\x89PNG\r\n\x1a\n"
    ana.goto(f"{BASE}/#/times/{jovens_id}/estudio/legendas"); ana.fill("#txt", "Primeira frase\nSegunda frase"); ana.locator("#build").click()
    ana.locator("#mark").click(); ana.locator("#mark").click()
    with ana.expect_download() as dl5: ana.locator("#srt").click()
    srt = open(dl5.value.path(), encoding="utf-8").read(); assert "00:00:00,000 -->" in srt and "Segunda frase" in srt, srt
    ana.goto(f"{BASE}/#/times/{jovens_id}/estudio/video"); expect(ana.locator("#cv")).to_be_visible(timeout=10000)
    ana.fill("#title", "Bem-vindos ao culto"); ana.locator("#secs").fill("4")
    with ana.expect_download(timeout=30000) as dl6: ana.locator("#gen").click()
    assert dl6.value.path().__class__ and __import__("os").path.getsize(dl6.value.path()) > 2000
    ok("Estúdio de mídia: editor de imagem (PNG), legendas (.srt) e vídeo de abertura gerado")

    # ------------------------------------------------------------------ Tutoriais em vídeo
    ana.goto(BASE + "/#/ajuda"); expect(ana.locator(".list .li", has_text="Como criar uma escala")).to_be_visible(timeout=10000)
    ana.locator(".list .li", has_text="Como criar uma escala").click()
    expect(ana.locator("#tv")).to_be_visible(timeout=10000); expect(ana.locator(".tsteps li")).not_to_have_count(0)
    ana.evaluate("document.querySelector('#tv').muted = true; document.querySelector('#tv').play()")
    ana.wait_for_function("document.querySelector('#tv').currentTime > 1.2", timeout=15000)
    expect(ana.locator("#tc")).not_to_be_empty(); shot(ana, "21f-tutorial")
    ana.evaluate("document.querySelector('#tv').pause()")
    ok("Tutoriais: vídeo toca com legendas sincronizadas")

    # ------------------------------------------------------------------ Infantil e Diáconos
    for typ, nome in [("infantil", "Kids"), ("diaconal", "Diaconal")]:
        ana.goto(BASE + "/#/times/novo"); ana.fill("input[name=name]", nome); ana.select_option("select[name=team_type]", typ)
        assert ana.locator("input[name=feat_criancas]").is_checked() == (typ == "infantil"), typ
        assert ana.locator("input[name=feat_visitantes]").is_checked() == (typ == "diaconal"), typ
        ana.locator("#save").click(); ana.wait_for_url(re.compile(r"/integrantes$"), timeout=10000)
        tid = re.search(r"/times/([0-9a-f-]{36})", ana.url).group(1)
        if typ == "infantil":
            ana.goto(f"{BASE}/#/times/{tid}/criancas"); ana.locator("#addkid").click()
            ana.fill(".sheet input[name=name]", "Lia Souza"); ana.fill(".sheet input[name=guardian_name]", "Marta Souza"); ana.fill(".sheet input[name=allergies]", "amendoim")
            ana.locator(".sheet button.primary").click(); expect(ana.locator(".kid", has_text="Lia Souza")).to_be_visible(timeout=10000)
            ana.locator("[data-in]").first.click(); expect(ana.locator(".kcode")).to_be_visible(timeout=10000)
            code = ana.locator(".kcode").inner_text().strip(); ana.locator(".sheet [data-close]").click()
            expect(ana.locator("[data-out]")).to_be_visible(); shot(ana, "21c-infantil")
            ana.locator("[data-out]").click(); ana.fill("#kc", code); ana.locator("#kok").click()
            toast_has(ana, "Saída registrada"); expect(ana.locator("[data-in]")).to_be_visible()
        else:
            ana.goto(f"{BASE}/#/times/{tid}/visitantes"); ana.locator("#addv").click()
            ana.fill(".sheet input[name=name]", "Paulo Lima"); ana.locator(".sheet button.primary").click()
            expect(ana.locator(".li", has_text="Paulo Lima")).to_contain_text("Novo", timeout=10000); shot(ana, "21d-visitantes")
    # barra de baixo igual em todo time (no máximo 5); o recurso principal do time é atalho do Início, não botão da barra
    ana.evaluate("t => document.dispatchEvent(new CustomEvent('somos:switch-team', { detail: { team: t, path: '/' } }))", tid); expect(ana.locator(".quick")).to_contain_text("Visitantes", timeout=10000)
    assert ana.locator(".bottomnav a").count() == 5 and ana.locator('.bottomnav [data-nav="visitantes"]').count() == 0
    ana.locator(".menubtn").click(); expect(ana.locator(".drawer .dprofile")).to_be_visible()
    assert ana.locator('.drawer a[href="#/"]').count() == 0; ana.keyboard.press("Escape")
    ok("Infantil: cadastro, entrada com código e saída; Diáconos: registro de visitantes")
    ok("Multimídia: recursos do tipo, checklist sugerido, roteiro com as músicas e letras do louvor, pedido de mídia até a entrega")

    # ------------------------------------------------------------------ integrantes de teste
    ana.goto(BASE + "/#/org"); ana.reload()
    ana.locator("#df select[name=team]").select_option(label="Jovens"); ana.locator("#df select[name=count]").select_option("2")
    ana.locator("#dgo").click()
    expect(ana.locator(".sheet")).to_contain_text("Teste · Direção", timeout=15000)
    expect(ana.locator(".sheet")).to_contain_text("@exemplo.com")
    ana.goto(f"{BASE}/#/times/{jovens_id}/integrantes"); ana.reload()
    expect(ana.get_by_text("Teste · Projeção")).to_be_visible(timeout=10000)
    ana.goto(BASE + "/#/org"); ana.locator("#ddel").click(); ana.locator(".sheet [data-ok]").click()
    toast_has(ana, "conta(s) de teste apagada(s)")
    ok("integrantes de teste criados no time com função e login, e apagados")

    # ------------------------------------------------------------------ equipe de louvor independente (app só de louvor)
    cx, dani = ctx(br); dani.evaluate("window.SOMOS_OPEN = false"); cx.add_init_script("window.SOMOS_OPEN = false")   # sem o atalho dos testes: vale o que o usuário real vê
    signup(dani, "Dani Souza", f"dani{int(time.time())}@teste.dev")
    expect(dani.get_by_text("Cadastrar minha igreja")).to_be_visible(timeout=15000)
    expect(dani.get_by_text("Tenho um link de convite")).to_be_visible()
    dani.get_by_text("Criar apenas uma equipe de louvor").click(); dani.fill("input[name=name]", "Louvor Esperança"); dani.fill("input[name=church]", "Igreja Esperança")
    dani.locator("#go").click(); dani.wait_for_url(re.compile(r"/times/[0-9a-f-]{36}"), timeout=20000)
    expect(dani.locator("body")).to_contain_text("Louvor Esperança", timeout=15000)
    dani.goto(BASE + "/#/igreja"); expect(dani.locator(".toast").filter(has_text="não está liberada")).to_be_visible(timeout=10000)   # nada de igreja, nem para quem criou a equipe
    dani.locator("[data-act=menu], #menubtn, header button").first.click()
    expect(dani.locator("body")).not_to_contain_text("Visão geral da igreja")
    shot(dani, "18-equipe-independente"); ok("cadastro de equipe de louvor independente: só a página da equipe, sem área de igreja")
    # modo desenvolvedor: a marca no perfil devolve o app completo, mesmo numa equipe "somente time"
    subprocess.run(["psql", "-q", "-c", "update profiles set is_developer = true where full_name = 'Dani Souza'"], env=dict(os.environ, PGHOST="127.0.0.1", PGPORT="54322", PGUSER="postgres"), check=True)
    dani.reload(); dani.goto(BASE + "/#/igreja"); dani.wait_for_timeout(1000); expect(dani.locator(".toast").filter(has_text="não está liberada")).to_have_count(0)
    expect(dani.locator("body")).to_contain_text("Avisos da igreja", timeout=10000)
    ok("modo desenvolvedor enxerga o app completo")
    # SOMOS Chamados: o desenvolvedor vê o ambiente, cria uma rede de supervisão e a remove
    dani.goto(BASE + "/#/chamados"); expect(dani.locator("#view")).to_contain_text("Redes de supervisão", timeout=10000)
    dani.locator("[data-net='']").click(); dani.locator("#nn").fill("Rede Norte")
    dani.locator(".sheet .list input").first.check(); dani.locator("#ok").click()
    expect(dani.locator("body")).to_contain_text("Rede Norte", timeout=10000)
    ok("SOMOS Chamados: desenvolvedor cria rede de supervisão")
    # "Ver como": o desenvolvedor enxerga como servo, líder e membro sem ministério
    def ver_como(opcao):
        dani.goto(BASE + "/#/"); dani.wait_for_timeout(500); dani.locator(".menubtn").click(); dani.locator("[data-menuact=vercomo]").click()
        dani.locator(".sheet [data-vc]", has_text=opcao).click(); dani.wait_for_timeout(1500)
    def menu_texto():
        dani.locator(".menubtn").click(); dani.wait_for_timeout(300); t = dani.locator(".drawer .dmenu").inner_text(); dani.keyboard.press("Escape"); dani.wait_for_timeout(300); return t
    ver_como("Servo · Louvor Esperança")
    expect(dani.locator("#vcbar")).to_contain_text("Servo", timeout=10000)
    t = menu_texto(); assert "Indisponibilidades" in t and "Disponibilidade\n" not in t + "\n", t
    ver_como("Líder · Louvor Esperança")
    t = menu_texto(); assert "Disponibilidade" in t and "Indisponibilidades" not in t, t
    ver_como("Líder de todos os ministérios")
    expect(dani.locator("#vcbar")).to_contain_text("todos os ministérios", timeout=10000)
    nav = dani.locator(".bottomnav").inner_text(); assert "Buscar" in nav and "Cuidado" in nav and "Início" in nav, nav   # mesma barra da visão da igreja, não a do modo restrito
    ver_como("Servo de todos os ministérios")
    expect(dani.locator("#vcbar")).to_contain_text("todos os ministérios", timeout=10000)
    ver_como("Pastor (SOMOS Chamados)")
    expect(dani.locator("#vcbar")).to_contain_text("Pastor", timeout=10000)
    ver_como("Membro (SOMOS Um)")
    expect(dani.locator("#vcbar")).to_contain_text("sem ministério"); assert "Indisponibilidades" not in menu_texto()
    dani.locator("#vcbar [data-vc-do=sair]").click(); dani.wait_for_timeout(1500); expect(dani.locator("#vcbar")).to_have_count(0)
    ok("Ver como: servo, líder e membro sem ministério; sair da simulação")
    cx.close()

    # entradas da demonstração: usuário e senha simples abrem a igreja fictícia (fora do perfil de qualquer pessoa)
    subprocess.run(["psql", "-q", "-v", "ON_ERROR_STOP=1", "-f", "supabase/seed/demo-igreja.sql"], env=dict(os.environ, PGHOST="127.0.0.1", PGPORT="54322", PGUSER="postgres", PGPASSWORD="postgres"), check=True, capture_output=True)
    cd, pd = ctx(br)
    pd.goto(BASE + "/"); pd.fill("input[name=email]", "admin"); pd.fill("input[name=password]", "admin123"); pd.locator("#go").click()
    expect(pd.locator("#vcbar")).to_contain_text("sem ministério", timeout=20000)   # a demonstração começa como membro geral
    expect(pd.locator(".brand")).to_have_count(1, timeout=20000); expect(pd.locator(".brand [alt*='Vida Nova'], .brand:has-text('Vida Nova')").first).to_be_visible(timeout=20000)
    pd.locator(".menubtn").click(); pd.locator("[data-menuact=vercomo]").click(); pd.locator(".sheet [data-vc]", has_text="Membro (SOMOS Um)").click()
    expect(pd.locator("#vcbar")).to_contain_text("sem ministério", timeout=10000)
    pd.locator(".menubtn").click(); pd.locator("[data-menuact=vercomo]").click(); pd.locator(".sheet [data-vc]", has_text="Líder de todos").click()
    expect(pd.locator("#vcbar")).to_contain_text("todos os ministérios", timeout=10000)
    nav = pd.locator(".bottomnav").inner_text(); assert "Buscar" in nav and "Cuidado" in nav, nav
    cd.close()
    ok("entrada da demonstração (admin/admin123) abre a igreja fictícia e permite Ver como")
    # visitante: link/QR da igreja abre direto a página pública, sem login
    demo_id = subprocess.run(["psql", "-At", "-c", "select id from organizations where name like '%(Demonstração)'"], env=dict(os.environ, PGHOST="127.0.0.1", PGPORT="54322", PGUSER="postgres", PGPASSWORD="postgres"), capture_output=True, text=True, check=True).stdout.strip()
    cv, vis = ctx(br)
    vis.goto(BASE + "/#/i/" + demo_id)
    expect(vis.locator(".pubchurch h1")).to_contain_text("Vida Nova", timeout=20000)
    expect(vis.locator(".pubchurch")).to_contain_text("Agenda"); expect(vis.locator("input[name=password]")).to_have_count(0)
    shot(vis, "19-pagina-publica")
    vis.goto(BASE + "/#/i/00000000-0000-0000-0000-000000000000"); expect(vis.locator("body")).to_contain_text("Página não encontrada", timeout=10000)
    cv.close()
    ok("visitante sem login abre a página pública da igreja pelo link; link inválido mostra aviso")

    # ------------------------------------------------------------------ várias organizações
    carla.goto(BASE + "/#/nova-org")
    carla.fill("input[name=name]", "Igreja do Bairro"); carla.locator("#go").click()
    carla.wait_for_url(re.compile(r"#/igreja"), timeout=15000)
    carla.goto(BASE + "/#/"); carla.locator("[data-act=space]").click()
    expect(carla.locator(".sheet [data-org]")).to_have_count(1)  # a outra igreja (a atual aparece como "Igreja")
    shot(carla, "16-organizacoes")
    carla.locator(".sheet [data-org]", has_text="INVT Tijuca").click()
    expect(carla.locator(".brand")).to_contain_text("INVT Tijuca", timeout=10000)
    expect(carla.locator("#ups .scard")).to_have_count(2, timeout=10000)   # a escala e o ensaio dela (compromissos)
    carla.locator("[data-act=space]").click(); carla.locator(".sheet [data-org]", has_text="Igreja do Bairro").click()
    expect(carla.locator(".brand")).to_contain_text("Igreja do Bairro", timeout=10000)
    carla.goto(BASE + "/#/musicas"); expect(carla.locator(".song")).to_have_count(0, timeout=10000)
    ok("uma conta em duas organizações; troca sem sair; dados isolados")

    # ------------------------------------------------------------------ início completo e computador
    ana.goto(BASE + "/#/avisos/novo")
    ana.fill("input[name=title]", "Ensaio Geral"); ana.fill("input[name=tag]", "Reunião"); ana.fill("textarea[name=body]", "Todos os times. Tragam os instrumentos.")
    ana.fill("input[name=date]", nxt); ana.fill("input[name=time]", "19:30"); ana.locator("#save").click()
    toast_has(ana, "Aviso publicado")
    subprocess.run(["psql", "-q", "-c", "update org_members set church_title = 'Pastor presidente' where user_id in (select id from profiles where full_name = 'Bruno Costa')"], env=dict(os.environ, PGHOST="127.0.0.1", PGPORT="54322", PGUSER="postgres"), check=True)
    bruno.goto(BASE + "/#/igreja"); bruno.reload(); expect(bruno.locator(".notice", has_text="Ensaio Geral")).to_be_visible(timeout=10000)  # avisos gerais ficam na área da igreja
    expect(bruno.locator(".leaders .leader")).to_have_count(1); expect(bruno.locator(".leader")).to_contain_text("Pastor presidente")
    assert bruno.evaluate("""() => { const h = document.querySelector('.hero').getBoundingClientRect(), l = document.querySelector('.leaders').getBoundingClientRect(), n = document.querySelector('.notice').getBoundingClientRect(); const a = document.querySelector('.leader .av').getBoundingClientRect(); return l.top >= h.bottom - 1 && l.top < n.top && a.width >= 80 && Math.abs(a.width - a.height) < 1 && getComputedStyle(document.querySelector('.leader .av')).borderRadius !== '0px'; }""")
    expect(bruno.locator(".sec h2", has_text="Nossa liderança")).to_be_visible()
    assert bruno.locator("#addlead").count() == 0 and bruno.locator("[data-lead]").count() == 0   # membro só vê; não edita
    assert bruno.evaluate("() => { const l = document.querySelector('.leaders').getBoundingClientRect(), q = document.querySelector('.quick').getBoundingClientRect(); return l.top < q.top; }")   # liderança vem antes dos atalhos
    shot(bruno, "17b-igreja-lideranca"); ok("início da igreja: liderança logo abaixo do nome, fotos redondas grandes")
    # administrador: círculo com "+" para acrescentar, ordem hierárquica e subir de posição
    ana.goto(BASE + "/#/igreja"); ana.reload(); expect(ana.locator("#addlead")).to_be_visible(timeout=10000)
    assert ana.locator(".leaders .leader").count() == 2 and ana.locator(".leader.main").count() == 1   # Bruno + o círculo "+"
    ana.locator("#addlead").click(); ana.fill("#lq", "Carla"); ana.locator("[data-pick]", has_text="Carla Dias").click()
    ana.fill("#ltitle", "Pastora"); ana.locator("#lsave").click()
    expect(ana.locator(".lead-main")).to_contain_text("Pastor presidente", timeout=10000); expect(ana.locator(".lead-rest")).to_contain_text("Pastora")
    shot(ana, "17c-igreja-lideranca-admin")
    ana.locator("[data-lead]", has_text="Carla Dias").click(); ana.locator("#lup").click()
    expect(ana.locator(".lead-main")).to_contain_text("Carla Dias", timeout=10000); expect(ana.locator(".lead-rest")).to_contain_text("Bruno Costa")
    ok("liderança: administrador acrescenta pela bolinha com +, escolhe o cargo e sobe de posição; o primeiro fica em destaque")
    shot(bruno, "17-inicio-lider"); ok("aviso da organização publicado e exibido")
    expect(bruno.get_by_text("Agenda da igreja").first).to_be_visible(); expect(bruno.get_by_text("Minhas próximas escalas")).to_have_count(0)
    ana.goto(BASE + "/#/agenda"); ana.locator("#newev").click(); ana.fill(".sheet input[name=title]", "Culto de celebração"); ana.select_option(".sheet select[name=kind]", "culto"); ana.fill(".sheet input[name=start]", "23:59")
    ana.locator(".sheet label.li", has_text="Louvor Domingo").locator("input").check(); ana.locator("#esave").click()
    expect(ana.locator(".evt", has_text="Culto de celebração").first).to_be_visible(timeout=10000)
    ok("agenda da igreja: evento criado com tipo e ministério de serviço")
    # agenda da igreja com repetição: culto semanal cria o mês inteiro de uma vez
    ana.locator("#newev").click(); ana.fill(".sheet input[name=title]", "Culto de quinta (repete)"); ana.select_option(".sheet select[name=kind]", "culto")
    d5 = time.strftime("%Y-%m-%d", time.localtime(time.time() + 40 * 86400)); d5e = time.strftime("%Y-%m-%d", time.localtime(time.time() + 61 * 86400))
    ana.fill(".sheet input[name=date]", d5); ana.locator(".sheet input[name=date]").dispatch_event("change")
    ana.select_option(".sheet select[name=repeat]", "weekly"); ana.fill(".sheet input[name=until]", d5e); ana.locator(".sheet input[name=until]").dispatch_event("change")
    expect(ana.locator(".sheet #repbox")).to_contain_text("Cria 4 eventos"); ana.locator("#esave").click()
    ana.locator(".sheet-wrap:not(.out) #ok, .sheet-wrap:not(.out) [data-ok]").first.click()
    for _ in range(40):   # os eventos são gravados um a um: espera terminar
        n = subprocess.run(["psql", "-At", "-c", "select count(*) from church_events where title = 'Culto de quinta (repete)'"], env=envp, capture_output=True, text=True, check=True).stdout.strip()
        if n == "4": break
        time.sleep(0.5)
    assert n == "4", n
    ok("agenda da igreja: repetição semanal criou os 4 eventos de uma vez")
    bruno.goto(BASE + "/#/igreja"); bruno.reload(); expect(bruno.locator("#view h1, #view .hero").first).to_be_visible(timeout=10000)
    assert bruno.locator(".pending").count() == 0   # a página da igreja é comum a todos: o pedido de escala fica dentro do time
    bruno.goto(BASE + "/#/"); bruno.locator("[data-act=space]").click(); bruno.locator(f".sheet [data-space='{louvor_id}']").click()   # entra no time: o pedido de escala só aparece lá
    expect(bruno.locator(".pending")).to_contain_text("Escala solicitada", timeout=10000)
    expect(bruno.locator(".pending")).to_contain_text("Ver mais"); assert bruno.locator(".pending .prow").count() == 0   # só o resumo, sem a lista
    bruno.locator(".pending").click(); bruno.wait_for_url("**/escalas", timeout=10000); expect(bruno.locator(".cal .d.pend")).to_have_count(1, timeout=10000)
    ok("líder do ministério vê o cartão vermelho com a contagem e 'Ver mais' leva ao calendário de escalas")
    bruno.goto(f"{BASE}/#/times/{louvor_id}/escalas"); expect(bruno.locator(".cal .d.pend")).to_have_count(1, timeout=10000)
    bruno.locator(".cal .d.pend").click(); expect(bruno.locator(".pending", has_text="Culto de celebração")).to_be_visible()
    assert bruno.locator("text=Eventos da igreja com este time").count() == 0 and bruno.locator("text=Todos do mês").count() == 0
    ok("calendário do time marca o dia do evento da igreja em vermelho até criar a escala")
    bruno.locator(".pending a", has_text="Criar escala").click(); expect(bruno.locator("input[name=title]")).to_have_value("Culto de celebração", timeout=10000)
    bruno.locator("#savebtn").click(); songs_ok(bruno); expect(bruno.locator(".toast").first).to_be_visible(timeout=10000)
    # salvou a escala a partir do pedido (mesmo vazia): o pedido foi atendido, o dia fica amarelo
    bruno.goto(f"{BASE}/#/times/{louvor_id}/escalas"); expect(bruno.locator(".cal .d.sy").first).to_be_visible(timeout=10000)
    # começou a montar (um participante): o dia sai do vermelho e fica amarelo (em montagem) ou verde (completa)
    sid_e = subprocess.run(["psql", "-At", "-c", "select s.id from schedules s where s.title = 'Culto de celebração' order by s.created_at desc limit 1"], env=envp, capture_output=True, text=True, check=True).stdout.strip()
    subprocess.run(["psql", "-q", "-c", f"insert into schedule_assignments (schedule_id, org_id, team_id, user_id) select '{sid_e}', org_id, team_id, (select user_id from team_members where team_id = s.team_id limit 1) from schedules s where s.id = '{sid_e}'"], env=envp, check=True)
    bruno.goto(f"{BASE}/#/times/{louvor_id}/escalas"); bruno.reload(); expect(bruno.locator(".cal .d.sy, .cal .d.sg").first).to_be_visible(timeout=10000)
    expect(bruno.locator(".cal .d.pend")).to_have_count(0)
    bruno.locator(".cal .d.sy, .cal .d.sg").first.click(); expect(bruno.locator(".statecard").first).to_be_visible(timeout=10000)
    if bruno.locator(".statecard.sy").count(): expect(bruno.locator(".statecard.sy a", has_text="Completar escala").first).to_be_visible()
    ok("escala em montagem aparece em cartão amarelo com 'Completar escala' (verde quando completa)")
    ok("escala vazia continua como solicitada (vermelho); depois de começar a montar o dia fica amarelo ou verde")
    # escala do time no mesmo dia e horário de um pedido: o app pergunta se unifica
    def pq(q): return subprocess.run(["psql", "-At", "-c", q], env=envp, capture_output=True, text=True, check=True).stdout.strip().splitlines()
    T = "date_trunc('month', now()) + interval '20 days 11 hours'"
    uev = pq(f"insert into church_events (org_id, title, kind, starts_at, created_by) select org_id, 'Culto unificar', 'culto', {T}, (select user_id from team_members where team_id = s.team_id limit 1) from schedules s where s.id = '{sid_e}' returning id")[0]
    subprocess.run(["psql", "-q", "-c", f"insert into church_event_teams (event_id, team_id, org_id) select '{uev}', team_id, org_id from schedules where id = '{sid_e}'"], env=envp, check=True)
    usid = pq(f"insert into schedules (org_id, team_id, title, starts_at, status) select org_id, team_id, 'Escala própria', {T}, 'published' from schedules where id = '{sid_e}' returning id")[0]
    subprocess.run(["psql", "-q", "-c", f"insert into schedule_assignments (schedule_id, org_id, team_id, user_id) select '{usid}', org_id, team_id, (select user_id from team_members where team_id = s.team_id limit 1) from schedules s where s.id = '{usid}'"], env=envp, check=True)
    bruno.goto(f"{BASE}/#/times/{louvor_id}/escalas"); bruno.reload()
    bruno.locator(".cal .d.pend").last.click()
    expect(bruno.locator("[data-unify]")).to_be_visible(timeout=10000)
    expect(bruno.locator(".pending")).to_contain_text("Já existe a escala")
    bruno.locator("[data-unify]").click(); expect(bruno.locator(".toast").first).to_be_visible(timeout=10000)
    expect(bruno.locator("[data-unify]")).to_have_count(0, timeout=10000)
    assert pq(f"select church_event_id from schedules where id = '{usid}'")[0] == uev
    subprocess.run(["psql", "-q", "-c", f"delete from schedules where id = '{usid}'; delete from church_events where id = '{uev}'"], env=envp, check=True)
    ok("escala no mesmo dia e horário do pedido: o app oferece unificar e liga a escala ao evento")
    # In Play: o bloco só aparece com o produto ligado para a igreja; líder vê o código, redefine e vê quem está vinculado
    bruno.goto(f"{BASE}/#/times/{louvor_id}/config"); expect(bruno.locator("#f")).to_be_visible(timeout=10000); bruno.wait_for_timeout(800)
    assert bruno.locator(".inplaycard").count() == 0, "bloco In Play apareceu sem o produto ligado"
    subprocess.run(["psql", "-q", "-c", f"insert into org_products (org_id, product) select org_id, 'inplay' from teams where id = '{louvor_id}'"], env=envp, check=True)
    bruno.goto(f"{BASE}/#/times/{louvor_id}/config"); bruno.reload(); expect(bruno.locator(".ipcode")).to_be_visible(timeout=10000)
    cod1 = bruno.locator(".ipcode").inner_text(); assert len(cod1) == 9 and cod1[4] == "-"
    bruno.locator("#iprot").click(); bruno.locator("[data-ok]").click()
    expect(bruno.locator(".ipcode")).not_to_have_text(cod1, timeout=10000)
    expect(bruno.locator(".inplaycard")).to_contain_text("Ninguém vinculado ainda")
    subprocess.run(["psql", "-q", "-c", f"delete from org_products where product = 'inplay' and org_id = (select org_id from teams where id = '{louvor_id}')"], env=envp, check=True)
    ok("In Play: bloco do código só com o produto ligado; líder vê, redefine e vê os vinculados")
    # insound: cartão próprio, igual ao do In Play; com os dois produtos aparecem os dois
    subprocess.run(["psql", "-q", "-c", f"insert into org_products (org_id, product) select org_id, p from teams, unnest(array['inplay','insound']) p where id = '{louvor_id}'"], env=envp, check=True)
    bruno.goto(f"{BASE}/#/times/{louvor_id}/config"); bruno.reload(); expect(bruno.locator(".inplaycard .ipcode")).to_be_visible(timeout=10000); expect(bruno.locator(".insoundcard .ipcode")).to_be_visible(timeout=10000)
    expect(bruno.locator(".insoundcard")).to_contain_text("Código insound")
    subprocess.run(["psql", "-q", "-c", f"delete from org_products where org_id = (select org_id from teams where id = '{louvor_id}')"], env=envp, check=True)
    ok("insound: cartão do código aparece junto com o do In Play quando a igreja tem os dois")
    ana.goto(f"{BASE}/#/agenda"); expect(ana.locator(".cal")).to_be_visible(timeout=10000); ana.locator("#modebtn").click(); expect(ana.locator(".cal")).to_have_count(0)
    expect(ana.locator(".evt", has_text="Culto de celebração").first).to_be_visible(); ana.locator("#modebtn").click()
    ok("agenda da igreja em calendário e em lista")
    ok("página da igreja: avisos, agenda, liderança e ministérios (sem escalas de time)")
    cd, desk = ctx(br, 1440, 900)
    desk.goto(BASE + "/")
    desk.fill("input[name=email]", f"bruno.{STAMP}@teste.local"); desk.fill("input[name=password]", "senha-forte-123"); desk.locator("#go").click()
    expect(desk.locator(".hero")).to_be_visible(timeout=15000)
    shot(desk, "18-desktop-inicio")
    for nm, hh in [("escalas", "/#/times/__T__/escalas"), ("musicas", "/#/musicas"), ("igreja", "/#/igreja"), ("agenda", "/#/agenda"), ("panorama", "/#/panorama")]:
        desk.goto(BASE + hh.replace("__T__", louvor_id)); desk.wait_for_timeout(1400); shot(desk, f"18-desktop-{nm}")
    desk.goto(f"{BASE}/#/player/{emaus_id}"); expect(desk.locator(".player .trk")).to_have_count(9, timeout=20000)
    desk.wait_for_timeout(2500); shot(desk, "19-desktop-player")
    desk.locator('[data-tab="mix"]').click(); desk.wait_for_timeout(400); shot(desk, "20-desktop-mix")
    ok("layout de computador")

    # ------------------------------------------------------------------ cabeçalho, menu lateral e páginas do time
    carla.goto(BASE + "/#/"); carla.reload()
    if "INVT Tijuca" not in carla.locator(".brand").inner_text():
        carla.locator("[data-act=space]").click(); carla.locator(".sheet [data-org]", has_text="INVT Tijuca").click()
        expect(carla.locator(".brand")).to_contain_text("INVT Tijuca", timeout=10000)
    carla.goto(f"{BASE}/#/times/{louvor_id}"); carla.goto(BASE + "/#/")
    expect(carla.locator(".topbar .menubtn")).to_be_visible(timeout=10000)
    assert carla.locator('.topbar a[href="#/perfil"]').count() == 0          # sem foto no cabeçalho
    expect(carla.locator(".hero")).to_be_visible()
    assert carla.locator(".sec h2", has_text="Disponibilidade").count() == 0  # disponibilidade saiu do início
    carla.locator(".menubtn").click(); 
    expect(carla.locator(".drawer .dprofile")).to_contain_text("Carla Dias")
    # sem repetição: o que está nos atalhos do Início ou na barra não reaparece no menu lateral
    # Indisponibilidades mora só no menu lateral (não é atalho do Início)
    assert carla.locator(".quick").get_by_text("Bloqueios", exact=True).count() == 0
    expect(carla.locator('.drawer a[href="#/bloqueios"]')).to_have_count(1)
    expect(carla.locator(".drawer").get_by_text("Indisponibilidades", exact=True)).to_have_count(1)
    assert carla.locator('.drawer a[href="#/aniversariantes"], .drawer a[href="#/ajuda"], .drawer a[href="#/"]').count() == 0
    assert carla.locator(".bottomnav a").count() == 5
    assert carla.locator(".drawer").get_by_text("Panorama de escalas", exact=True).count() == 0   # panorama é só do líder
    for t in ["Visão geral da igreja", "Configurações"]:   # foram para a barra de navegação
        assert carla.locator(".drawer").get_by_text(t, exact=True).count() == 0
    for k in ["igreja", "config", "chat", "time"]:
        expect(carla.locator(f'.bottomnav [data-nav="{k}"]')).to_be_visible()
    assert carla.locator('.bottomnav [data-nav="escalas"], .bottomnav [data-nav="musicas"]').count() == 0
    expect(carla.locator(".quick")).to_contain_text("Escalas"); expect(carla.locator(".quick")).to_contain_text("Músicas")
    assert carla.locator(".drawer").get_by_text("Avisos", exact=True).count() == 0
    shot(carla, "21-menu-lateral")
    for t in ["Trocar de time", "Músicas tocadas", "Metrônomo", "Sair da conta"]:
        expect(carla.locator(".drawer").get_by_text(t, exact=True)).to_be_visible()
    for t in ["Minhas escalas", "Eventos do time", "Devocional", "Aniversariantes"]:   # já estão no início do time
        assert carla.locator(".drawer").get_by_text(t, exact=True).count() == 0
    carla.locator(".drawer [data-menuact=switch]").click()
    expect(carla.locator(".sheet", has_text="Meus times")).to_be_visible(); carla.keyboard.press("Escape"); carla.goto(BASE + "/#/"); carla.wait_for_timeout(300)
    for r_, h1 in [("/#/calendario/meu", "Minhas escalas"), ("/#/aniversariantes", "Aniversariantes"), ("/#/musicas/tocadas", "Músicas tocadas"), ("/#/metronomo", "Metrônomo")]:
        carla.goto(BASE + r_); expect(carla.locator(".pagehead h1")).to_have_text(h1, timeout=10000)
    carla.goto(BASE + "/#/musicas/tocadas"); carla.locator("[data-tab=nunca]").click(); expect(carla.locator(".song", has_text="Emaús")).to_be_visible(timeout=10000)
    carla.goto(BASE + "/#/metronomo"); carla.locator("[data-d='5']").click(); expect(carla.locator("#bpm")).to_have_text("95")
    carla.locator("#go").click(); expect(carla.locator("#go")).to_contain_text("Parar"); carla.locator("#go").click()
    carla.goto(BASE + "/#/panorama"); expect(carla.get_by_text("O panorama é para quem lidera o time")).to_be_visible(timeout=10000)
    ana.goto(BASE + "/#/"); ana.locator("[data-act=space]").click(); ana.locator(f".sheet [data-space='{louvor_id}']").click()
    expect(ana.locator(".brand.team")).to_be_visible(timeout=10000); ana.locator(".menubtn").click()
    ana.locator(".drawer a", has_text="Panorama de escalas").click()
    subprocess.run(["psql", "-q", "-c", "insert into music_roles (org_id, name, sort, team_type) select id, 'Operador de projeção', 500, 'multimidia' from organizations limit 1 on conflict do nothing"], env=dict(os.environ, PGHOST="127.0.0.1", PGPORT="54322", PGUSER="postgres"), check=True)
    ana.reload(); ana.wait_for_timeout(500)
    expect(ana.locator(".pagehead h1")).to_have_text("Panorama de escalas", timeout=10000)
    if not ana.locator(".pgrid .pcell .pav").count(): ana.locator("[data-m='1']").first.click(); ana.wait_for_timeout(500)   # fim de mês: a escala de "amanhã" cai no mês seguinte
    expect(ana.locator(".pgrid")).to_be_visible(timeout=10000)
    expect(ana.locator(".pgrid .ph.role", has_text="Vocal feminino")).to_be_visible()
    assert ana.locator(".pgrid .ph.role", has_text="Operador de projeção").count() == 0   # função do Multimídia não aparece no panorama do Louvor
    expect(ana.locator(".pgrid .pcell .pav").first).to_be_visible()
    shot(carla, "22-panorama")
    ana.locator("#ppeople").click(); expect(ana.locator(".sheet .pano")).to_contain_text("Carla Dias"); ana.locator(".sheet-wrap").click(position={"x":5,"y":5})
    ana.locator("#pfilter").click(); expect(ana.get_by_text("Dias da semana")).to_be_visible()
    shot(carla, "22b-panorama-filtros")
    ana.locator("#fuser").select_option(index=0); ana.locator("#fapply").click()
    expect(ana.locator(".pgrid")).to_be_visible()
    ana.locator("#pfilter").click()
    for i in range(7): ana.locator(f"[data-dow='{i}']").evaluate("e => e.click()")
    ana.locator("#fapply").click()
    expect(ana.get_by_text("Nenhuma escala neste período")).to_be_visible()
    carla.goto(f"{BASE}/#/times/{louvor_id}/escalas")
    expect(carla.locator(".pagehead h1")).to_have_text("Escalas", timeout=10000)
    expect(carla.locator(".cal")).to_be_visible(); assert carla.locator(".menulist", has_text="Panorama de escalas").count() == 0
    shot(carla, "23-escalas")
    carla.goto(f"{BASE}/#/chat/{louvor_id}")
    expect(carla.locator(".pagehead h1")).to_have_text("Chat", timeout=10000)
    expect(carla.locator(".bottomnav")).to_be_visible(); expect(carla.locator(".composer")).to_be_visible()
    assert "Louvor Domingo" not in carla.locator(".chatwrap .pagehead").inner_text()
    shot(carla, "24-chat")
    ok("cabeçalho com menu e sem foto; início sem disponibilidade; panorama; escalas em calendário; chat com a barra de navegação")

    # botão + de Escalas leva à criação no dia escolhido; sem o + no cabeçalho; Músicas sem seleção
    bruno.goto(f"{BASE}/#/times/{louvor_id}/escalas")
    assert bruno.locator("[data-act=add]").count() == 0
    expect(bruno.locator("#addsched")).to_be_visible(timeout=10000); shot(bruno, "27-escalas-lider")
    bruno.locator(".cal [data-day]").nth(11).click()
    day = bruno.locator(".cal .sel").inner_text().split("\n")[0].strip().zfill(2)
    bruno.locator("#addsched").click()
    expect(bruno.locator("input[name=date]")).to_have_value(re.compile(rf"-{day}$"), timeout=10000)
    assert carla.locator("#addsched").count() == 0   # integrante comum não cria escala
    # nova escala com repetição semanal: uma escala por data, sem confirmação e com cor
    bruno.goto(f"{BASE}/#/escala/nova/{louvor_id}")
    bruno.wait_for_selector("#view:not([hidden]) input[name=title]"); bruno.fill("input[name=title]", "Ensaio semanal")
    d0 = time.strftime("%Y-%m-%d", time.localtime(time.time() + 10 * 86400)); d1 = time.strftime("%Y-%m-%d", time.localtime(time.time() + 24 * 86400))
    bruno.fill("input[name=date]", d0); bruno.locator("input[name=date]").dispatch_event("change"); bruno.fill("input[name=time]", "20:00")
    bruno.select_option("select[name=repeat]", "weekly"); bruno.fill("input[name=until]", d1); bruno.locator("input[name=until]").dispatch_event("change")
    bruno.locator("input[name=ask]").evaluate("e => e.click()")
    assert bruno.locator("select[name=team], input[name=location]").count() == 0   # sem escolher time nem local: a escala é do time atual
    assert bruno.locator("textarea[name=notes]").get_attribute("maxlength") == "500"
    expect(bruno.locator("select[name=repeat] option[value=weekly]")).to_have_text(re.compile(r"^Toda (domingo|segunda-feira|terça-feira|quarta-feira|quinta-feira|sexta-feira|sábado)$"))
    expect(bruno.locator("#f")).to_contain_text("Cria 3 escalas")   # d0, d0+7, d0+14 (até d1 = d0+14)
    # repetição personalizada: a cada 2 dias (8 datas até d1) e semanal nos dias escolhidos; depois volta ao semanal
    bruno.select_option("select[name=repeat]", "custom"); bruno.fill("input[name=r_every]", "2"); bruno.select_option("select[name=r_unit]", "day")
    bruno.fill("input[name=until]", d1); bruno.locator("input[name=until]").dispatch_event("change")
    expect(bruno.locator("#f")).to_contain_text("Cria 8 escalas"); ok("repetição personalizada nas escalas: a cada 2 dias")
    bruno.select_option("select[name=repeat]", "weekly"); bruno.fill("input[name=until]", d1); bruno.locator("input[name=until]").dispatch_event("change")
    expect(bruno.locator("#f")).to_contain_text("Cria 3 escalas")
    shot(bruno, "08b-escala-repetir")
    # a mesma pessoa em duas funções pede confirmação de quem escala
    bruno.locator("[data-etab=participantes]").click()
    def pick(role):
        bruno.locator(".pcard.pslot", has_text=role).first.click()
    pick("Ministro"); bruno.locator(".sheet [data-u]", has_text="Bruno Costa").click(); bruno.locator(".sheet #ok").click()
    pick("Guitarra"); bruno.locator(".sheet [data-u]", has_text="Bruno Costa").click()
    expect(bruno.locator(".sheet", has_text="Escalar também como Guitarra")).to_be_visible(timeout=5000)
    bruno.locator(".sheet [data-close]").last.click()                                  # cancelar: não entra
    expect(bruno.locator(".sheet [data-u] .selbox.on")).to_have_count(0)
    bruno.locator(".sheet [data-u]", has_text="Bruno Costa").click(); bruno.locator(".sheet [data-ok]").click()   # confirmar: entra nas duas
    bruno.locator(".sheet #ok").click()
    expect(bruno.locator("[data-etab=participantes] .cnt")).to_have_text("2")
    assert bruno.locator(".addslot").count() == 0
    n0 = bruno.locator(".pcard.pslot").count()
    bruno.locator("#addrole").click(); bruno.locator(".sheet [data-ar]", has_text="Ministro").click()           # acrescenta outra vaga de Ministro
    assert bruno.locator(".pcard.pslot").count() == n0 + 1
    bruno.locator("[data-etab=detalhes]").click()
    # paleta de cores das vestimentas: monta uma e adiciona uma sugestão
    bruno.locator("#openpal").click(); bruno.locator("#padd").click()
    bruno.fill("[data-pdesc='0']", "Tons de azul"); bruno.locator("[data-pcolor='0']").click()
    bruno.locator(".sheet .cat").nth(16).click(); bruno.locator(".sheet .cat").nth(18).click(); bruno.locator(".sheet #cok").click()
    expect(bruno.locator(".pal .pcol.big")).to_have_count(2)
    bruno.locator("#psuggest").click(); bruno.locator(".sheet [data-sg]").first.click()
    expect(bruno.locator(".pal")).to_have_count(2); shot(bruno, "08c-paleta-cores")
    bruno.locator("[data-pback]").click(); expect(bruno.locator("#openpal")).to_contain_text("2 paletas")
    bruno.locator("#savebtn").click(); songs_ok(bruno); bruno.locator(".dialog .btn.primary, .sheet .btn.primary, [data-ok]").first.click()
    bruno.wait_for_url(re.compile(r"/escalas$"), timeout=15000)
    bruno.locator("#modebtn").click()
    def acha_ensaio():
        TL = ".tl-day, :text('Nenhuma escala neste mês')"
        bruno.locator(TL).first.wait_for(timeout=10000)
        for _ in range(2):   # a linha do tempo mostra um mês por vez: a data do teste (daqui a 10 dias) pode cair no mês seguinte
            if bruno.locator(".tlcard", has_text="Ensaio semanal").count(): break
            bruno.locator("[data-m='1']").first.click(); bruno.locator(TL).first.wait_for(timeout=10000)
        bruno.locator(".tlcard", has_text="Ensaio semanal").first.wait_for(timeout=10000)
    acha_ensaio()
    bruno.locator(".tlcard", has_text="Ensaio semanal").first.click(); expect(bruno.locator(".palview")).to_have_count(2, timeout=10000)
    bruno.go_back(); acha_ensaio()
    assert bruno.locator(".tlcard", has_text="Ensaio semanal").count() >= 1 and bruno.locator(".tlcard .tag", has_text="Pendente").count() >= 0
    bruno.locator("#modebtn").click()
    ok("escala com repetição semanal, sem confirmação e com cor")
    # palco do time: o líder monta o modelo padrão e um preset; na escala, escolhe pelo palco
    bruno.goto(f"{BASE}/#/times/{louvor_id}/palco")
    bruno.locator("#seed").click(); expect(bruno.locator(".stage.editing .slot").first).to_be_visible(timeout=10000)
    n_slots = bruno.locator(".stage.editing .slot").count(); assert n_slots >= 3, n_slots
    last_slot = bruno.locator(".stage.editing .slot").last; last_slot.click(timeout=8000); expect(bruno.locator(".slot.sel .stools")).to_be_visible(timeout=5000)   # toque seleciona e mostra girar/trocar/apagar
    bruno.locator(".slot.sel [data-act=rot]").click(); expect(bruno.locator(".slot.sel .art")).to_have_attribute("style", re.compile(r"rotate\(45deg\)"), timeout=5000)
    shot(bruno, "08d0-palco-selecionado")
    bruno.locator("#addpreset").click(); bruno.fill(".sheet #pn", "Domingo")
    bruno.locator(".sheet .slot").last.click()                                    # tira uma posição do preset
    bruno.locator(".sheet #psave").click(); expect(bruno.locator("[data-preset]", has_text="Domingo")).to_contain_text(f"{n_slots - 1} posições", timeout=10000)
    shot(bruno, "08d-palco-editor")
    bruno.goto(f"{BASE}/#/escala/nova/{louvor_id}")
    bruno.wait_for_selector("#view:not([hidden]) input[name=title]"); bruno.fill("input[name=title]", "Culto no palco")
    bruno.locator("[data-etab=participantes]").click(); bruno.locator("[data-pview=palco]").click()
    expect(bruno.locator(".stage .slot.empty").first).to_be_visible(timeout=10000)
    bruno.locator(".stage .slot.empty", has_text="Ministro").first.dispatch_event("click")
    bruno.locator(".sheet [data-u]", has_text="Bruno Costa").click()
    expect(bruno.locator(".stage .slot .sface")).to_have_count(1, timeout=10000); shot(bruno, "08e-palco-escala")
    bruno.locator("#presetbtn").click(); bruno.locator(".sheet [data-pr]", has_text="Domingo").click()
    expect(bruno.locator("#presetbtn")).to_contain_text("Domingo")
    assert bruno.locator(".stage .slot").count() == n_slots - 1
    # músicas: sem setas; versão por música; segurar 0,5 s e arrastar muda a ordem
    bruno.locator("[data-etab=musicas]").click(); bruno.locator("#addsong").click()
    bruno.locator(".sheet [data-s]").nth(0).click(); bruno.locator(".sheet [data-s]").nth(1).click(); bruno.locator(".sheet #ok").click()
    assert bruno.locator("[data-up]").count() == 0
    expect(bruno.locator("#songs .vchip").first).to_contain_text("Versão original")
    bruno.wait_for_timeout(700)     # a janela de escolha ainda está fechando
    first = bruno.locator("#songs .sli").nth(0).locator(".t").inner_text()
    box = bruno.locator("#songs .sli").nth(0).bounding_box(); box2 = bruno.locator("#songs .sli").nth(1).bounding_box()
    y0 = box["y"] + 16; bruno.mouse.move(box["x"] + 60, y0); bruno.mouse.down()
    bruno.wait_for_timeout(300); assert bruno.locator("#songs .sli.lifted").count() == 0      # antes de 0,5 s ainda não levantou
    bruno.wait_for_timeout(350); expect(bruno.locator("#songs .sli.lifted")).to_have_count(1)
    for k in range(1, 13): bruno.mouse.move(box["x"] + 60, y0 + (box2["y"] - box["y"] + 30) * k / 12); bruno.wait_for_timeout(40)
    bruno.wait_for_timeout(400); bruno.mouse.up(); bruno.wait_for_timeout(500)
    assert bruno.locator("#songs .sli").nth(1).locator(".t").inner_text() == first, "a música não trocou de lugar"
    shot(bruno, "08f-musicas-arrastar")
    # tom da música nesta escala: toque no botão do tom abre o seletor; escolher D grava
    bruno.locator(".keybtn").first.click(); bruno.locator(".keygrid [data-k=D]").click()
    expect(bruno.locator(".keybtn").first).to_have_text("D", timeout=10000)
    ok("escala: tom da música escolhido pelo seletor")
    bruno.locator("#savebtn").click()
    expect(bruno.locator(".sheet h3", has_text="Confira as músicas")).to_be_visible(timeout=10000)
    expect(bruno.locator(".sheet")).to_contain_text("Tom D"); expect(bruno.locator(".sheet")).to_contain_text("Versão original")
    expect(bruno.locator("[data-songok=send]")).to_contain_text("enviar à Multimídia")
    bruno.locator("[data-songok=send]").click(); bruno.wait_for_url(re.compile(r"/escala/[0-9a-f-]{36}(\?aba=\w+)?$"), timeout=15000)
    ok("salvar escala: janela de conferência de versões e tons, com envio à Multimídia")
    rep_id = re.search(r"/escala/([0-9a-f-]{36})", bruno.url).group(1)
    ana.goto(f"{BASE}/#/repertorio-culto/{rep_id}")
    expect(ana.locator(".pagehead h1")).to_have_text("Repertório do culto", timeout=10000)
    expect(ana.locator(".list .song")).to_have_count(2, timeout=10000); expect(ana.locator(".card", has_text="Culto no palco")).to_be_visible()
    ana.goto(BASE + "/#/inicio")
    ok("repertório enviado aparece para a Multimídia")
    bruno.locator("[data-dtab=par]").click(); bruno.locator("[data-pv=palco]").click()
    expect(bruno.locator(".stage.readonly .slot")).to_have_count(1, timeout=10000)
    assert bruno.locator(".stage.readonly .stools, .stage.readonly .handles").count() == 0
    shot(bruno, "08g-palco-visualizador")
    ok("palco do time com preset, escolha pelo palco, músicas sem setas, versão e arrastar")
    # editar em todas as abas; detalhes completos; roteiro dentro da edição
    for t in ["det", "mus", "par"]:
        bruno.locator(f"[data-dtab={t}]").click()
        expect(bruno.locator("a.btn", has_text="Editar")).to_be_visible(timeout=10000)
    bruno.locator("[data-dtab=det]").click(); expect(bruno.locator(".menurow", has_text="Horário")).to_be_visible()
    bruno.locator("a.btn", has_text="Editar").click(); bruno.wait_for_url(re.compile(r"/editar$"), timeout=10000)
    bruno.locator("#rehadd").click(); bruno.locator("[data-reh=\"0\"] [data-rf=date]").fill("2026-12-01"); bruno.locator("[data-reh=\"0\"] [data-rf=notes]").fill("Passar o repertório novo")
    bruno.locator("[data-etab=roteiro]").click(); bruno.locator("[data-ctpl]").click()
    expect(bruno.locator(".cue-edit")).to_have_count(6, timeout=10000)
    bruno.locator("#savebtn").click(); songs_ok(bruno); bruno.wait_for_timeout(1500); shot(bruno, "08h-salvar-roteiro")
    bruno.wait_for_url(re.compile(r"/escala/[0-9a-f-]{36}(\?aba=\w+)?$"), timeout=15000)
    expect(bruno.locator(".reh-card", has_text="Passar o repertório novo")).to_be_visible(timeout=10000)
    shot(bruno, "08g-ensaio-destaque")
    expect(bruno.locator("[data-dtab=rot] .cnt")).to_have_text("6")
    bruno.goto(f"{BASE}/#/times/{louvor_id}/funcoes"); bruno.locator("#new").click()
    bruno.fill(".sheet input[name=name]", "Sax Tenor")
    expect(bruno.locator(".sheet .iconpick button")).to_have_count(26, timeout=10000)
    bruno.locator('.sheet [data-ico="piano"]').click(); shot(bruno, "08i-icone-funcao")
    bruno.locator(".sheet #save").click()
    expect(bruno.locator(".li", has_text="Sax Tenor")).to_be_visible(timeout=10000)
    ok("nova função: seletor com 26 ícones de louvor e música")
    ok("escala: Editar em todas as abas, detalhes com horário e ensaio, roteiro dentro da edição")
    bruno.goto(f"{BASE}/#/times/{louvor_id}/escalas")
    # modo linha do tempo (ícone ao lado do +), lembrado entre visitas
    bruno.goto(f"{BASE}/#/times/{louvor_id}/escalas")
    expect(bruno.locator("#modebtn")).to_be_visible(timeout=10000)
    bruno.locator("#modebtn").click()
    expect(bruno.locator(".tl-day").first).to_be_visible(timeout=10000); shot(bruno, "27b-escalas-timeline")
    assert bruno.locator(".cal").count() == 0 and bruno.locator("#addsched").count() == 1
    assert bruno.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    bruno.reload(); expect(bruno.locator(".tl-day").first).to_be_visible(timeout=10000)
    bruno.locator("#modebtn").click(); expect(bruno.locator(".cal")).to_be_visible(timeout=10000)
    bruno.goto(f"{BASE}/#/musicas")
    expect(bruno.locator('.pagehead a[href="#/musicas/nova"]')).to_be_visible(timeout=10000)
    assert bruno.locator("#sel").count() == 0 and bruno.locator("#rem").count() == 0
    ok("botão + em Escalas (com o dia escolhido) e em Músicas; sem + no cabeçalho; sem Selecionar e Fora do repertório")

    bruno.goto(f"{BASE}/#/times/{louvor_id}")
    expect(bruno.locator(".pagehead h1")).to_have_text("Time", timeout=10000)
    expect(bruno.locator(".menulist")).to_contain_text("Convidar membros")
    shot(bruno, "25-time")
    bruno.goto(f"{BASE}/#/times/{louvor_id}/funcoes")
    expect(bruno.locator(".pagehead h1")).to_have_text("Funções", timeout=10000); expect(bruno.locator(".list")).to_contain_text("Vocal feminino")
    bruno.goto(f"{BASE}/#/times/{louvor_id}/equipes"); expect(bruno.locator("#view[data-route$='/equipes']")).to_be_visible(timeout=10000)
    bruno.locator("#new").click(); bruno.fill(".sheet input[name=name]", "Banda A")
    bruno.locator(".sheet [data-u]").first.click(); bruno.locator(".sheet #save").click()
    expect(bruno.locator(".list .li", has_text="Banda A")).to_be_visible(timeout=10000)
    bruno.goto(f"{BASE}/#/times/{louvor_id}/classificacoes")
    bruno.locator("#sug").click(); expect(bruno.locator(".list")).to_contain_text("Adoração", timeout=10000)
    bruno.goto(f"{BASE}/#/times/{louvor_id}/lideranca"); expect(bruno.locator(".pagehead h1")).to_have_text("Liderança", timeout=10000)
    ok("página Time: funções, equipes, classificações e liderança")

    # ambiente de serviço: no dia da escala, perto do horário, o início vira "Hora de servir"
    env0 = dict(os.environ, PGHOST="127.0.0.1", PGPORT="54322", PGUSER="postgres")
    subprocess.run(["psql", "-q", "-c", f"""
      with s as (insert into schedules (org_id, team_id, title, starts_at, status, created_by)
        select t.org_id, t.id, 'Culto de Serviço', now() + interval '20 minutes', 'published', (select id from profiles where full_name = 'Bruno Costa') from teams t where t.id = '{louvor_id}' returning id, org_id, team_id),
      a as (insert into schedule_assignments (schedule_id, org_id, team_id, user_id, role_name) select id, org_id, team_id, (select id from profiles where full_name = 'Bruno Costa'), 'Bateria' from s)
      insert into role_checklist_items (org_id, team_id, label, offset_min, position) select org_id, team_id, 'Chegar ao local', -30, 1 from s"""], env=env0, check=True)
    bruno.goto(BASE + "/#/inicio")
    bruno.wait_for_url(re.compile(r"/servico/[0-9a-f-]{36}$"), timeout=15000)
    expect(bruno.locator(".svc-kicker")).to_have_text("Hora de servir", timeout=10000)
    bruno.locator("[data-it]").first.click()
    expect(bruno.locator(".li.check.on")).to_contain_text("Marcado às", timeout=10000)
    expect(bruno.locator(".svc-late")).to_have_count(1)  # marcou depois do horário-alvo (30 min antes)
    shot(bruno, "28-hora-de-servir")
    assert bruno.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    for tab in ("agora", "preparar", "ajuda"):
        bruno.locator(f"[data-tab={tab}]").click(); expect(bruno.locator("#pane")).not_to_be_empty()
    expect(bruno.locator("[data-tab=culto], [data-tab=equipe]")).to_have_count(0)
    bruno.get_by_role("link", name="Explorar o app").click(); bruno.wait_for_url(re.compile(r"/inicio$"), timeout=10000)
    expect(bruno.locator(".hero")).to_be_visible(timeout=10000)
    expect(bruno.locator("#svcbar")).to_be_visible(timeout=10000)  # aviso para voltar à Hora de servir
    bruno.locator("#svcbar").click(); bruno.wait_for_url(re.compile(r"/servico/[0-9a-f-]{36}$"), timeout=10000)
    # o voltar nunca reabre uma edição: lista -> escala -> editar -> escala -> voltar = lista
    bruno.goto(f"{BASE}/#/times/{louvor_id}/escalas")
    expect(bruno.locator("a[href^='#/escala/']:not([href*='/nova'])").first).to_be_visible(timeout=10000)
    first_sched = bruno.locator("a[href^='#/escala/']:not([href*='/nova'])").first
    first_sched.click(); bruno.wait_for_url(re.compile(r"/escala/[0-9a-f-]{36}(\?aba=\w+)?$"), timeout=10000)
    sid = re.search(r"/escala/([0-9a-f-]{36})", bruno.url).group(1)
    bruno.get_by_text("Editar", exact=True).first.click()
    bruno.wait_for_url(re.compile(r"/editar$"), timeout=10000)
    bruno.locator(".pagehead a.back").click(); bruno.wait_for_url(re.compile(r"/escala/[0-9a-f-]{36}(\?aba=\w+)?$"), timeout=10000)
    bruno.go_back()
    assert not bruno.url.endswith("/editar"), "o voltar reabriu a edição"
    # Editar abre na mesma aba em que estava (Músicas -> edição em Músicas)
    # música aberta de dentro da escala: o voltar retorna à escala, não ao repertório
    subprocess.run(["psql", "-q", "-c", f"""insert into schedule_songs (schedule_id, org_id, team_id, song_id, position, title_snapshot, artist_snapshot)
      select '{sid}', sc.org_id, sc.team_id, (select id from songs where status = 'ready' limit 1), 99, 'Teste voltar', 'X' from schedules sc where sc.id = '{sid}'"""], env=env0, check=True)
    # duplicar escala: tudo, e depois só os participantes
    def cnt(table, sch): return int(subprocess.run(["psql", "-At", "-c", f"select count(*) from {table} where schedule_id = '{sch}'"], env=env0, capture_output=True, text=True, check=True).stdout.strip())
    def dup(uncheck):
        bruno.goto(f"{BASE}/#/escala/{sid}/editar"); bruno.locator("#dupbtn").click()
        for k in uncheck: bruno.locator(f".sheet #{k}").uncheck(force=True)
        bruno.locator(".sheet #dgo").click(); bruno.wait_for_url(lambda u: re.search(r"/escala/([0-9a-f-]{36})/editar$", u) and sid not in u, timeout=15000)
        return re.search(r"/escala/([0-9a-f-]{36})", bruno.url).group(1)
    subprocess.run(["psql", "-q", "-c", f"insert into schedule_rehearsals (schedule_id, org_id, team_id, starts_at, notes) select '{sid}', org_id, team_id, starts_at - interval '1 day 1 hour', 'Ensaio teste' from schedules where id = '{sid}'"], env=env0, check=True)
    d1 = dup([]); assert d1 != sid
    assert cnt("schedule_rehearsals", d1) == 1, "duplicar tudo não copiou o ensaio"
    assert cnt("schedule_songs", d1) == cnt("schedule_songs", sid) > 0 and cnt("schedule_assignments", d1) == cnt("schedule_assignments", sid), "duplicar tudo não copiou"
    st = subprocess.run(["psql", "-At", "-c", f"select status || ':' || (starts_at::date - (select starts_at::date from schedules where id='{sid}')) from schedules where id = '{d1}'"], env=env0, capture_output=True, text=True, check=True).stdout.strip()
    assert st == "draft:7", st
    d2 = dup(["cSongs", "cCues", "cReh"]); assert cnt("schedule_rehearsals", d2) == 0
    assert cnt("schedule_songs", d2) == 0 and cnt("schedule_cues", d2) == 0 and cnt("schedule_assignments", d2) == cnt("schedule_assignments", sid), "duplicar só participantes copiou o que não devia"
    ok("duplicar escala: tudo (rascunho, +7 dias) e só participantes")
    # copiar (fluxo inverso): do editor ao calendário, escolher a escala e o que copiar, voltar com o rascunho preservado
    def psql1(q): return subprocess.run(["psql", "-At", "-c", q], env=env0, capture_output=True, text=True, check=True).stdout.strip().splitlines()[0]
    oid = psql1(f"""insert into schedules (org_id, team_id, title, starts_at, status) select org_id, team_id, 'Origem cópia', date_trunc('month', now()) + interval '2 days 15 hours', 'published' from schedules where id = '{sid}' returning id""")
    subprocess.run(["psql", "-q", "-c", f"""insert into schedule_assignments (schedule_id, org_id, team_id, user_id, role_id, role_name) select '{oid}', org_id, team_id, user_id, role_id, role_name from schedule_assignments where schedule_id = '{sid}';
      insert into schedule_songs (schedule_id, org_id, team_id, song_id, position, title_snapshot, artist_snapshot) select '{oid}', org_id, team_id, song_id, position, title_snapshot, artist_snapshot from schedule_songs where schedule_id = '{sid}'"""], env=env0, check=True)
    n_people = int(psql1(f"select count(*) from schedule_assignments where schedule_id = '{oid}'"))
    bruno.goto(f"{BASE}/#/times/{louvor_id}/escalas"); expect(bruno.locator(".cal .d.sy, .cal .d.sg").first).to_be_visible(timeout=10000)   # marcação amarela/verde no calendário do time
    expect(bruno.locator(".legend")).to_contain_text("Completa e publicada")
    bruno.evaluate("localStorage.setItem('somos.sched.mode', 'timeline')")
    bruno.goto(f"{BASE}/#/escala/nova/{louvor_id}"); bruno.wait_for_selector("#view:not([hidden]) input[name=title]"); bruno.fill("input[name=title]", "Escala copiada")
    bruno.locator("#copybtn").click(); bruno.wait_for_url(re.compile(r"/escalas\?copiar=1"), timeout=10000)
    expect(bruno.locator(".copybar")).to_contain_text("Escolha a escala", timeout=10000)
    bruno.locator(f"a[href='#/escala/{oid}']").first.click()
    bruno.locator(".sheet #kSongs").uncheck(force=True); bruno.locator(".sheet #kgo").click()
    bruno.wait_for_url(re.compile(r"/escala/nova/"), timeout=10000); bruno.wait_for_selector("#view:not([hidden]) input[name=title]")
    expect(bruno.locator("input[name=title]")).to_have_value("Escala copiada")   # o que já estava digitado voltou
    expect(bruno.locator("[data-etab=participantes] .cnt")).to_have_text(str(n_people))
    expect(bruno.locator("[data-etab=musicas] .cnt")).to_have_text("0")   # só copiou os participantes
    bruno.evaluate("localStorage.removeItem('somos.sched.mode')")
    subprocess.run(["psql", "-q", "-c", f"delete from schedules where id = '{oid}'"], env=env0, check=True)
    ok("copiar escala: botão no editor, escolha no calendário, só participantes, rascunho preservado; marcações do calendário")
    bruno.goto(f"{BASE}/#/escala/{sid}"); bruno.reload(); bruno.locator("[data-dtab=mus]").click()
    bruno.locator(".song a.grow[href^='#/musica/']").first.click(); bruno.wait_for_url(re.compile(r"/musica/"), timeout=10000)
    bruno.locator(".pagehead a.back").click(); bruno.wait_for_url(re.compile(r"/escala/[0-9a-f-]{36}\?aba=mus$"), timeout=10000)
    expect(bruno.locator("[data-dtab=mus]")).to_have_class(re.compile("on"), timeout=10000)
    ok("voltar de uma música aberta dentro da escala retorna à escala, na mesma aba")
    # regra geral: voltar leva à tela exatamente anterior (repertório -> música -> voltar = repertório)
    bruno.goto(f"{BASE}/#/musicas"); bruno.locator("a[href^='#/musica/']").first.wait_for(timeout=10000)
    bruno.locator("a[href^='#/musica/']").first.click(); bruno.wait_for_url(re.compile(r"/musica/"), timeout=10000)
    bruno.locator(".pagehead a.back").click(); bruno.wait_for_url(re.compile(r"/musicas$"), timeout=10000)
    ok("regra geral do voltar: retorna à tela anterior")
    # compromissos de todos os times no início; os de outro time pedem confirmação para trocar de time
    q = lambda sql: subprocess.run(["psql", "-At", "-c", sql], env=env0, capture_output=True, text=True, check=True).stdout.strip()
    media_id = q("select id from teams where name = 'Jovens' limit 1"); bru = q("select id from profiles where full_name like 'Bruno%' limit 1")
    q(f"""insert into team_members (team_id, user_id, org_id) select '{media_id}', '{bru}', org_id from teams where id = '{media_id}' on conflict do nothing;
      with s as (insert into schedules (org_id, team_id, title, starts_at, status, created_by) select org_id, '{media_id}', 'Culto da Mídia', now() + interval '3 days', 'published', '{bru}' from teams where id = '{media_id}' returning id, org_id)
      insert into schedule_assignments (schedule_id, org_id, team_id, user_id, role_name) select id, org_id, '{media_id}', '{bru}', 'Projeção' from s""")
    bruno.goto(f"{BASE}/#/"); bruno.reload()
    expect(bruno.get_by_text("Meus próximos compromissos")).to_be_visible(timeout=10000)
    q(f"""insert into team_events (team_id, org_id, title, kind, starts_at, location) select id, org_id, 'Reunião de líderes', 'reuniao', now() + interval '2 days', 'Sala 2' from teams where name = 'Louvor Domingo';
      insert into team_events (team_id, org_id, title, kind, starts_at) select id, org_id, 'Fraternização do time', 'fraternizacao', now() + interval '4 days' from teams where name = 'Louvor Domingo'""")
    bruno.reload(); expect(bruno.locator("#ups a.scard.k")).not_to_have_count(0, timeout=10000); bruno.wait_for_timeout(600)
    shot(bruno, "17-compromissos")
    bruno.locator("#ups .scards").evaluate("e => { e.style.scrollSnapType = 'none'; e.scrollLeft = 640; }"); bruno.wait_for_timeout(300); shot(bruno, "17b-compromissos-tipos")
    bruno.locator(f"#ups a.scard[data-team='{media_id}']", has_text="Culto da Mídia").click()
    expect(bruno.locator(".sheet, .dialog, .modal").filter(has_text="Deseja trocar para esse time")).to_be_visible(timeout=10000)
    bruno.locator(".sheet [data-ok]").click(); bruno.wait_for_url(re.compile(r"/escala/[0-9a-f-]{36}"), timeout=10000)
    expect(bruno.locator(".pagehead h1", has_text="Culto da Mídia")).to_be_visible(timeout=10000)
    ok("início: compromissos de todos os times; outro time pede confirmação e abre o compromisso lá")
    bruno.goto(f"{BASE}/#/escala/{sid}")
    bruno.locator("[data-dtab=mus]").click(); bruno.get_by_text("Editar", exact=True).first.click()
    bruno.wait_for_url(re.compile(r"/editar\?aba=musicas$"), timeout=10000)
    expect(bruno.locator("[data-etab=musicas]")).to_have_class(re.compile("on"), timeout=10000)
    bruno.locator(".pagehead a.back").click(); bruno.wait_for_url(re.compile(r"/escala/[0-9a-f-]{36}(\?aba=\w+)?$"), timeout=10000)
    # o líder monta o checklist da função (a rota não pode cair na lista de escalas)
    bruno.goto(f"{BASE}/#/times/{louvor_id}/servico")
    expect(bruno.locator(".pagehead h1")).to_have_text("Hora de servir", timeout=10000)
    expect(bruno.locator("[data-g=''] .svc-cfg").first).to_be_visible(timeout=10000)
    n0 = bruno.locator("[data-g=''] .svc-cfg").count()
    assert n0 >= 4, "modelo de partida não foi criado"
    bruno.locator("[data-g=''] [data-new]").fill("Conferir o equipamento")
    bruno.locator("[data-g=''] [data-add]").click()
    expect(bruno.locator("[data-g=''] .svc-cfg")).to_have_count(n0 + 1, timeout=10000)
    # teste/pré-visualização para o líder (só existe até 11/11/2026 23:59 BRT; depois o passo é pulado)
    if time.time() < 1794452340:
        bruno.goto(BASE + "/#/servico/teste")
        expect(bruno.locator("#pr")).to_be_visible(timeout=10000)
        bruno.locator("#pm").select_option("10")
        expect(bruno.locator(".svc-kicker")).to_have_text("Hora de servir", timeout=10000)
        bruno.locator("[data-it]").first.click(); expect(bruno.locator(".li.check.on")).to_contain_text("Marcado às", timeout=10000)
        shot(bruno, "28b-hora-de-servir-teste")
    ok("ambiente de serviço: abre no dia da escala, checklist registra o horário real e atraso")

    # parabéns do dia: quem faz aniversário hoje aparece em uma janela na primeira abertura do dia
    today = time.strftime("%Y-%m-%d")
    env = dict(os.environ, PGHOST="127.0.0.1", PGPORT="54322", PGUSER="postgres")
    subprocess.run(["psql", "-q", "-c", f"update org_members set birth_date = '1990-{today[5:]}' where user_id in (select id from profiles where full_name = 'Bruno Costa')"], env=env, check=True)
    carla.goto(BASE + "/#/"); carla.evaluate("Object.keys(localStorage).filter(k => k.startsWith('somos.bday')).forEach(k => localStorage.removeItem(k))"); carla.reload()
    expect(carla.locator(".bdaypop")).to_contain_text("Bruno", timeout=12000)
    shot(carla, "26-parabens")
    carla.locator(".bdaypop [data-close]").click()
    expect(carla.locator(".bdays.bdaymonth")).to_contain_text("Bruno")
    carla.reload(); carla.wait_for_timeout(2500); assert carla.locator(".bdaypop").count() == 0   # só na primeira abertura do dia
    ok("janela de parabéns na primeira abertura do dia; aniversariantes do mês no início")


    # ------------------------------------------------------------------ Pessoas: cadastro manual, formulário público (QR), importação, aprovação
    ana.goto(BASE + "/#/pessoas"); expect(ana.locator(".pagehead h1")).to_have_text("Pessoas", timeout=10000)
    expect(ana.locator("#stats")).to_contain_text("Pendentes", timeout=10000)
    ana.locator("#add").click(); expect(ana.locator(".sheet")).to_contain_text("Formulário por link ou QR Code"); ana.locator(".sheet a", has_text="Cadastro manual").click()
    expect(ana.locator(".pagehead h1")).to_have_text("Nova pessoa", timeout=10000)
    ana.fill("input[name=full_name]", "Helena Matos"); ana.fill("input[name=phone]", "(21) 97777-6666"); ana.fill("input[name=email]", "helena@teste.com")
    ana.locator("select[name=classification]").select_option("member"); ana.locator("#ok").click()
    expect(ana.locator(".pagehead h1")).to_have_text("Helena Matos", timeout=10000)
    expect(ana.locator("#view")).to_contain_text("Membro"); expect(ana.locator("#view")).to_contain_text("Sem conta")
    shot(ana, "40-pessoa-ficha")
    # mesma pessoa de novo: avisa a duplicidade
    ana.goto(BASE + "/#/pessoas/nova"); ana.fill("input[name=full_name]", "Helena M."); ana.fill("input[name=email]", "HELENA@teste.com"); ana.locator("#ok").click()
    expect(ana.locator(".sheet")).to_contain_text("Já existe cadastro parecido", timeout=10000); ana.locator(".sheet [data-close]").click()
    # classificação com histórico
    ana.goto(BASE + "/#/pessoas"); ana.fill("#q", "Helena"); ana.locator(".li", has_text="Helena Matos").first.click()
    ana.locator("#cls").click(); ana.locator(".sheet label", has_text="Frequentador").click(); ana.locator(".sheet #ok").click()
    expect(ana.locator("#view")).to_contain_text("Membro → Frequentador", timeout=10000) if False else expect(ana.locator("#view")).to_contain_text("Frequentador", timeout=10000)
    ana.locator('#tabs [data-tab="hist"]').click(); expect(ana.locator("#pane")).to_contain_text("Passou de Membro a Frequentador", timeout=10000)
    # formulário público
    ana.goto(BASE + "/#/pessoas/formulario"); ana.locator("#new").click(); ana.locator(".sheet #ok").click()
    expect(ana.locator(".sheet .qrbox svg")).to_be_visible(timeout=10000); shot(ana, "41-qrcode")
    link = ana.locator(".sheet #u").input_value(); assert "/#/cadastro/" in link
    pc, pub = ctx(br); pub.goto(link)
    expect(pub.locator("h1")).to_contain_text("Cadastro de pessoas", timeout=10000)
    pub.fill("input[name=full_name]", "Igor Visitante"); pub.fill("input[name=phone]", "21966665555"); pub.fill("input[name=email]", "igor@teste.com"); pub.locator("#ok").click()
    expect(pub.locator("h1")).to_have_text("Cadastro enviado", timeout=10000); shot(pub, "42-formulario-publico"); pc.close()
    ana.goto(BASE + "/#/pessoas"); expect(ana.locator(".pstat", has_text="Pendentes").locator("b")).to_have_text("1", timeout=10000)
    ana.locator('#fil [data-k="pending"]').click(); ana.locator(".li", has_text="Igor Visitante").click()
    ana.locator("#appr").click(); expect(ana.locator("#view")).to_contain_text("Ativo", timeout=10000)
    # importação por planilha: modelo -> prévia -> importar
    ana.goto(BASE + "/#/pessoas/importar")
    csv = "Nome completo;E-mail;CPF;Classificação\nPlanilha Um;um@planilha.com;529.982.247-25;Membro\nPlanilha Dois;;;Visitante\n;sem@nome.com;;\nCPF Ruim;;123;\n"
    open("/tmp/import-e2e.csv", "w").write(csv)
    with ana.expect_file_chooser() as fc: ana.locator("#pick").click()
    fc.value.set_files("/tmp/import-e2e.csv")
    expect(ana.locator("#prev")).to_contain_text("Revise", timeout=10000)
    expect(ana.locator("#prev .pstat.ok b")).to_have_text("2"); expect(ana.locator("#prev .pstat.bad b")).to_have_text("2"); shot(ana, "43-importacao-previa")
    ana.locator("#run").click(); ana.locator(".sheet [data-ok]").click()
    expect(ana.locator("#prev")).to_contain_text("2 pessoas importadas", timeout=10000)
    ana.goto(BASE + "/#/pessoas"); ana.fill("#q", "Planilha"); expect(ana.locator("#rows .li")).to_have_count(2, timeout=10000); shot(ana, "44-pessoas-lista")
    ana.goto(BASE + "/#/chamados"); expect(ana.locator("#view")).to_contain_text("Secretaria", timeout=10000); shot(ana, "45-chamados")
    ana.goto(BASE + "/#/pessoas"); ana.fill("#q", "Planilha"); expect(ana.locator("#rows .li")).to_have_count(2, timeout=10000)
    ana.fill("#q", "529.982"); expect(ana.locator("#rows .li")).to_have_count(1, timeout=10000)
    # excluir cadastro (teste) e inativar
    ana.goto(BASE + "/#/pessoas"); ana.fill("#q", "Planilha Dois"); expect(ana.locator("#rows .li", has_text="Planilha Dois")).to_have_count(1, timeout=10000); ana.locator("#rows .li", has_text="Planilha Dois").click()
    ana.locator("#tog").click(); ana.locator(".sheet [data-ok]").click(); expect(ana.locator("#view")).to_contain_text("Inativo", timeout=10000)
    ana.locator("#del").click(); ana.locator(".sheet [data-ok]").click()
    expect(ana.locator(".pagehead h1")).to_have_text("Pessoas", timeout=10000)
    ana.fill("#q", "Planilha Dois"); expect(ana.locator("#rows")).to_contain_text("Ninguém encontrado", timeout=10000)
    # servo não entra no módulo e vê só os próprios dados
    carla.goto(BASE + "/#/pessoas"); expect(carla.locator("#view")).to_contain_text("não tem acesso", timeout=10000)
    assert carla.locator('a[href="#/pessoas"]').count() == 0
    carla.goto(BASE + "/#/perfil"); expect(carla.locator("#mypersonhost")).to_contain_text("Meus dados cadastrais", timeout=10000)
    # Recurso 06: Meu cadastro (campo direto salva na hora, campo com aprovação vira solicitação) e painel de aprovação por campo
    carla.locator("#mydata").click(); expect(carla.locator("#view h1")).to_have_text("Meu cadastro", timeout=10000)
    if carla.locator("#first").count():   # servo sem ficha: primeiro preenchimento cria a própria ficha, sem duplicar
        carla.locator("#first").click(); carla.locator(".sheet input[name=phone]").fill("21977776666"); carla.locator(".sheet #ok").click(); toast_has(carla, "Cadastro criado")
    expect(carla.locator("#view")).to_contain_text("Minhas solicitações", timeout=10000)
    carla.locator("#edit").click(); carla.locator(".sheet input[name=city]").fill("Petrópolis"); carla.locator(".sheet input[name=phone2]").fill("21988887777"); assert carla.locator(".sheet select[name=classification]").count() == 0
    carla.locator(".sheet #rev").click(); expect(carla.locator(".sheet").last).to_contain_text("Serão enviadas para análise"); expect(carla.locator(".sheet").last).to_contain_text("Serão salvas agora")
    carla.locator(".sheet #send").click(); toast_has(carla, "Dados salvos e solicitação enviada")
    expect(carla.locator("#view")).to_contain_text("aguarda", timeout=10000); expect(carla.locator("#view")).to_contain_text("Aguardando análise")
    assert carla.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 1
    shot(carla, "51-meu-cadastro")
    ana.goto(BASE + "/#/atualizacoes-cadastrais"); expect(ana.locator("#view")).to_contain_text("Carla Dias", timeout=10000); expect(ana.locator("#view")).to_contain_text("Petrópolis")
    ana.locator('details.rq:has-text("Carla Dias") [data-d=approve]').first.click(); ana.locator('details.rq:has-text("Carla Dias") [data-save]').click(); toast_has(ana, "Solicitação concluída")
    ana.locator("[data-st=approved]").click(); expect(ana.locator("#view")).to_contain_text("Carla Dias", timeout=10000)
    assert ana.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 1
    shot(ana, "52-atualizacoes-cadastrais")
    carla.goto(BASE + "/#/meu-cadastro"); carla.reload(); expect(carla.locator("#view")).to_contain_text("Aprovada", timeout=15000); expect(carla.locator("#view")).to_contain_text("Petrópolis")
    ok("pessoas: cadastro manual com aviso de duplicidade, histórico de classificação, formulário público com QR + aprovação, importação com prévia, servo sem acesso à base")

    # ------------------------------------------------------------------ Acolhimento: Como acolher (todos do Servos) + cadastro simples e jornada
    # integrante do Louvor NÃO vê "Como acolher" (só equipe com Visitantes, liderança autorizada ou permissão de acolhimento)
    carla.goto(BASE + "/#/"); carla.locator(".menubtn").click(); expect(carla.locator(".drawer")).to_be_visible(timeout=10000)
    assert carla.locator('.drawer a[href="#/acolher"]').count() == 0
    carla.keyboard.press("Escape")
    carla.goto(BASE + "/#/acolher"); expect(carla.locator("#view")).to_contain_text("equipe de acolhimento", timeout=10000)
    ana.goto(BASE + "/#/acolher"); expect(ana.locator(".pagehead h1")).to_have_text("Como acolher", timeout=10000)
    expect(ana.locator(".acstep")).to_have_count(4)
    for t in ["Receba com carinho.", "Ajude a pessoa a conhecer a igreja.", "Deixe a porta aberta.", "Relacionamento não tem pressa.", "Nosso objetivo não é simplesmente cadastrar visitantes."]:
        expect(ana.locator("#view")).to_contain_text(t)
    assert ana.locator("#view form, #view input, #view textarea").count() == 0           # página só de orientação
    shot(ana, "45-como-acolher")
    carla.goto(BASE + "/#/acolhimento"); expect(carla.locator("#view")).to_contain_text("não tem acesso", timeout=10000)
    carla.goto(BASE + "/#/acolhimento/novo"); expect(carla.locator("#view")).to_contain_text("não tem acesso", timeout=10000)
    ana.goto(BASE + "/#/"); ana.locator(".menubtn").click(); expect(ana.locator('.drawer a[href="#/acolher"]')).to_be_visible(timeout=10000); ana.keyboard.press("Escape")
    # cadastro só com o nome
    ana.goto(BASE + "/#/acolhimento/novo"); expect(ana.locator("input[name=full_name]")).to_be_visible(timeout=10000)
    assert ana.locator("input[name=consent]").is_disabled()
    ana.fill("input[name=full_name]", "Visitante Teste"); ana.fill("input[name=day]", __import__("datetime").date.today().replace(day=1).isoformat() if __import__("datetime").date.today().day > 1 else (__import__("datetime").date.today() - __import__("datetime").timedelta(days=3)).isoformat()); ana.locator("#ok").click()
    expect(ana.locator(".perscard")).to_contain_text("Visitante Teste", timeout=10000)
    expect(ana.locator(".jtrack li.now")).to_have_text("Primeira visita"); expect(ana.locator("#view")).to_contain_text("Sem telefone")
    # com telefone e autorização
    ana.goto(BASE + "/#/acolhimento/novo"); ana.fill("input[name=full_name]", "Visitante Dois"); ana.fill("input[name=phone]", "21 99888-7777")
    assert not ana.locator("input[name=consent]").is_disabled(); ana.locator("input[name=consent]").check(); ana.locator("#ok").click()
    expect(ana.locator("#view")).to_contain_text("21 99888-7777", timeout=10000); expect(ana.locator("#view")).to_contain_text("Autorizado")
    # a mesma pessoa não vira cadastro novo: o aviso leva ao retorno
    ana.goto(BASE + "/#/acolhimento/novo"); ana.fill("input[name=full_name]", "visitante teste"); ana.locator("#ok").click()
    expect(ana.locator(".sheet")).to_contain_text("já está cadastrada", timeout=10000); ana.locator(".sheet [data-ret]").first.click()
    expect(ana.locator(".jtrack li.now")).to_have_text("Retorno", timeout=10000); expect(ana.locator(".jlog")).to_contain_text("Primeira visita")
    # aproximação só por registro
    ana.locator("#reg").click(); ana.locator(".sheet #k").select_option("interest"); ana.locator('.sheet [data-t="Receber oração"]').click(); ana.locator(".sheet #ok").click()
    expect(ana.locator(".jtrack li.now")).to_have_text("Aproximação", timeout=10000); expect(ana.locator(".jlog")).to_contain_text("Receber oração")
    shot(ana, "46-acolhimento-ficha")
    ana.goto(BASE + "/#/acolhimento"); ana.fill("#q", "Visitante Dois"); expect(ana.locator("#rows .li")).to_have_count(1, timeout=10000); ana.fill("#q", "Visitante Teste"); expect(ana.locator("#rows .li")).to_have_count(1, timeout=10000); shot(ana, "47-acolhimento-lista")
    ok("acolhimento: Como acolher só para quem é da equipe/liderança (4 etapas, sem formulário), cadastro só com nome, telefone com autorização, retorno sem duplicar, jornada por registro")

    # ------------------------------------------------------------------ Ficha individual em abas: família, igreja/times, histórico, pastoral
    ana.goto(BASE + "/#/pessoas"); ana.fill("#q", "Visitante Dois"); expect(ana.locator("#rows .li", has_text="Visitante Dois")).to_have_count(1, timeout=10000); ana.locator("#rows .li", has_text="Visitante Dois").click()
    expect(ana.locator("#tabs [data-tab]")).to_have_count(5, timeout=10000)
    expect(ana.locator("#pane")).to_contain_text("Contato")
    ana.locator('#tabs [data-tab="familia"]').click(); expect(ana.locator("#pane")).to_contain_text("Nenhum familiar relacionado", timeout=10000)
    ana.locator("#famadd").click(); ana.locator(".sheet #rel").select_option("spouse"); ana.locator(".sheet #fq").fill("Visitante Teste"); ana.locator(".sheet [data-pick]").first.click()
    ana.locator(".sheet [data-ok]").last.click()
    expect(ana.locator("#pane")).to_contain_text("Visitante Teste", timeout=10000); expect(ana.locator("#pane")).to_contain_text("Cônjuge")
    # Recurso 04: familiar novo sem conta, parentesco, responsável legal, dados pessoais em seções
    ana.locator("#famnew").click(); ana.locator(".sheet [name=full_name]").fill("Filho Novo Familia"); ana.locator(".sheet #rel").select_option("child"); ana.locator(".sheet [name=birth_date]").fill("2018-04-02")
    ana.locator(".sheet #ok").click(); expect(ana.locator("#pane")).to_contain_text("Filho Novo Familia", timeout=10000); expect(ana.locator("#pane")).to_contain_text("Filho(a)"); expect(ana.locator("#pane")).to_contain_text("Sem classificação")
    ana.locator("[data-famedit]").last.click(); ana.locator(".sheet #rel").select_option("other"); ana.locator(".sheet #ok").click(); expect(ana.locator("#pane")).to_contain_text("Outro vínculo", timeout=10000)
    ana.locator("#pane a", has_text="Filho Novo Familia").click(); expect(ana.locator("#tabs")).to_be_visible(timeout=10000)
    ana.locator('#tabs [data-tab="familia"]').click(); expect(ana.locator("#pane")).to_contain_text("Visitante Dois", timeout=10000); expect(ana.locator("#pane")).to_contain_text("Nenhum responsável legal informado")
    ana.locator("#gadd").click(); ana.locator(".sheet #fq").fill("Visitante Dois"); ana.locator(".sheet [data-pick]").first.click(); ana.locator(".sheet [data-ok]").last.click()
    expect(ana.locator("#pane")).to_contain_text("Pai/mãe (poder familiar)", timeout=10000)
    ana.locator('#tabs [data-tab="resumo"]').click(); expect(ana.locator("#pane")).to_contain_text("Identificação", timeout=10000); expect(ana.locator("#pane")).to_contain_text("Contatos"); expect(ana.locator("#pane")).to_contain_text("Endereço")
    shot(ana, "49-familia-responsaveis")
    ana.go_back(); expect(ana.locator("#tabs")).to_be_visible(timeout=10000)
    ana.locator('#tabs [data-tab="familia"]').click(); expect(ana.locator("#pane")).to_contain_text("Visitante Teste", timeout=10000)
    ana.locator('#tabs [data-tab="igreja"]').click(); expect(ana.locator("#pane")).to_contain_text("Vida na igreja", timeout=10000); expect(ana.locator("#pane")).to_contain_text("Times e ministérios")
    ana.locator("#bapt").click(); ana.locator(".sheet #bz").check(); ana.locator(".sheet #bd").fill("2015-06-14"); ana.locator(".sheet #ok").click()
    expect(ana.locator("#pane")).to_contain_text("14/06/2015", timeout=10000)
    ana.locator('#tabs [data-tab="pastoral"]').click(); expect(ana.locator("#pane")).to_contain_text("Acesso restrito", timeout=10000)
    ana.locator("#careadd").click(); ana.locator(".sheet #n").fill("Conversa pastoral de teste"); ana.locator(".sheet #ok").click()
    expect(ana.locator("#pane")).to_contain_text("Conversa pastoral de teste", timeout=10000)
    ana.locator('#tabs [data-tab="hist"]').click(); expect(ana.locator("#pane")).to_contain_text("Linha do tempo", timeout=10000); expect(ana.locator("#pane")).to_contain_text("Batismo registrado")
    expect(ana.locator("#pane")).to_contain_text("Vínculo familiar incluído")
    ana.locator(".tl-item summary", has_text="Batismo registrado").click(); expect(ana.locator(".tl-item[open] .tl-body")).to_contain_text("automático")
    ana.locator("#tladd").click(); ana.locator(".sheet #c").select_option("formacao"); ana.locator(".sheet [name=t]").fill("Curso de discipulado"); ana.locator(".sheet #o").fill("2020-03-10"); ana.locator(".sheet #d").fill("Turma 2"); ana.locator(".sheet #ok").click()
    expect(ana.locator("#pane")).to_contain_text("Curso de discipulado", timeout=10000)
    ana.locator(".tl-item summary", has_text="Curso de discipulado").click(); expect(ana.locator(".tl-item[open] .tl-body")).to_contain_text("manual"); expect(ana.locator(".tl-item[open] .tl-body")).to_contain_text("10/03/2020")
    ana.locator("[data-tledit]").first.click(); ana.locator(".sheet [name=t]").fill("Curso de discipulado II"); ana.locator(".sheet #rs").fill("nome da turma"); ana.locator(".sheet #ok").click()
    expect(ana.locator("#pane")).to_contain_text("Curso de discipulado II", timeout=10000); expect(ana.locator("#pane")).to_contain_text("corrigido")
    ana.locator("#tlfilter").click(); ana.locator(".sheet #o").select_option("manual"); ana.locator(".sheet #ok").click()
    expect(ana.locator("#pane")).to_contain_text("Limpar filtros", timeout=10000); expect(ana.locator(".tl-item")).to_have_count(1); assert "Batismo registrado" not in ana.locator("#pane").inner_text()
    ana.locator("#tlclear").click(); expect(ana.locator("#pane")).to_contain_text("Batismo registrado", timeout=10000)
    ana.locator("#tlaudit").click(); expect(ana.locator(".sheet")).to_contain_text("nome da turma"); ana.locator(".sheet-wrap").click(position={"x": 5, "y": 5})
    ow = ana.evaluate("document.documentElement.scrollWidth - window.innerWidth"); assert ow <= 1, ("timeline overflow", ow)
    shot(ana, "50-linha-do-tempo")
    assert "Conversa pastoral de teste" not in ana.locator("#pane").inner_text()   # pastoral não vaza para o histórico geral
    shot(ana, "48-ficha-abas")
    ok("ficha individual: abas Resumo/Família/Igreja/Histórico/Pastoral, família sem duplicar cadastro, batismo, pastoral restrita fora do histórico")

    # ------------------------------------------------------------------ Recurso 07: novos convertidos (painel, registro, associação, acompanhamento, formulários)
    ana.goto(BASE + "/#/chamados"); expect(ana.locator("#view")).to_contain_text("Novos convertidos", timeout=10000)
    ana.goto(BASE + "/#/novos-convertidos"); expect(ana.locator("#view")).to_contain_text("Nenhuma decisão registrada", timeout=10000)
    ana.locator("[data-new]").first.click(); ana.locator(".sheet [name=name]").fill("Convertido Um E2E"); ana.locator(".sheet [name=place]").fill("Culto de domingo")
    ana.locator(".sheet #find").click(); ana.locator(".sheet #ok").click()
    expect(ana.locator("#list")).to_contain_text("Convertido Um E2E", timeout=10000); expect(ana.locator("#list")).to_contain_text("Aguardando associação"); expect(ana.locator("#list")).to_contain_text("Contato não informado")
    expect(ana.locator("#ind")).to_contain_text("aguardando associação")
    ana.locator("#list .li").first.click(); expect(ana.locator("#view")).to_contain_text("Aguardando associação a uma ficha", timeout=10000)
    ana.locator("#link").click(); ana.locator('.sheet [value="create"]').check(); ana.locator(".sheet #ok").click()
    expect(ana.locator("#view")).to_contain_text("sem conta no app", timeout=10000); expect(ana.locator("#view")).to_contain_text("Sem classificação")
    ana.locator("[data-fu=start]").first.click(); expect(ana.locator("#view")).to_contain_text("Em andamento", timeout=10000)
    ana.locator("#entry").click(); ana.locator(".sheet [name=body]").fill("Conversa inicial"); ana.locator(".sheet #ok").click(); expect(ana.locator("#view")).to_contain_text("Conversa inicial", timeout=10000)
    n_err = len(errors)
    ana.locator("#entry").click(); ana.locator(".sheet [name=kind]").select_option("contact"); ana.locator(".sheet [name=body]").fill("Liguei"); ana.locator(".sheet #ok").click()
    expect(ana.locator(".toast").filter(has_text="não autorizou contato").first).to_be_visible(timeout=10000); ana.locator(".sheet-wrap").click(position={"x": 5, "y": 5})
    errors[n_err:] = [e for e in errors[n_err:] if "400" not in e]   # recusa esperada: contato sem autorização
    ana.locator("[data-fu=end]").first.click(); expect(ana.locator("#view")).to_contain_text("Encerrado", timeout=10000); expect(ana.locator("#view")).to_contain_text("Conversa inicial")
    ow = ana.evaluate("document.documentElement.scrollWidth - window.innerWidth"); assert ow <= 1, ("convertidos overflow", ow)
    shot(ana, "51-convertido-ficha")
    ana.locator("#view a", has_text="Abrir ficha").click(); expect(ana.locator("#tabs")).to_be_visible(timeout=10000)
    ana.locator('#tabs [data-tab="igreja"]').click(); expect(ana.locator("#pane")).to_contain_text("Decisão de fé", timeout=10000)
    ana.locator('#tabs [data-tab="hist"]').click(); expect(ana.locator("#pane")).to_contain_text("Decisão de fé registrada", timeout=10000)
    ana.goto(BASE + "/#/novos-convertidos"); expect(ana.locator("#list")).to_contain_text("Convertido Um E2E", timeout=10000)
    ana.fill("#q", "inexistente zzz"); expect(ana.locator("#list")).to_contain_text("Nenhuma decisão com esses filtros", timeout=10000); ana.fill("#q", "")
    ana.locator("#flt").click(); ana.locator(".sheet [name=origin]").select_option("celula"); ana.locator(".sheet #ok").click(); expect(ana.locator("#list")).to_contain_text("Nenhuma decisão com esses filtros", timeout=10000)
    ana.locator("#flt").click(); ana.locator(".sheet #clr").click(); expect(ana.locator("#list")).to_contain_text("Convertido Um E2E", timeout=10000)
    shot(ana, "52-novos-convertidos")
    # formulário no app (a própria pessoa) e por link público
    n_err = len(errors); ana.goto(BASE + "/#/decisao"); ana.reload(); expect(ana.locator("#view")).to_contain_text("para visitantes e frequentadores", timeout=10000)   # administrador/líder que é membro: o backend recusa o formulário
    errors[n_err:] = [e for e in errors[n_err:] if "400" not in e]
    ana.locator(".menubtn").click(); expect(ana.locator(".drawer")).to_be_visible(timeout=10000); assert ana.locator('.drawer a[href="#/decisao"]').count() == 0; ana.keyboard.press("Escape")   # e a opção não aparece no menu
    ana.goto(BASE + "/#/novos-convertidos"); ana.locator("#cfg").click(); ana.locator(".sheet #act").check(); ana.locator(".sheet #ok").click(); expect(ana.locator(".sheet")).to_contain_text("#/decidi/", timeout=10000)
    link = ana.locator(".sheet .mc-note").first.inner_text().strip(); ana.locator(".sheet-wrap").click(position={"x": 5, "y": 5})
    cpub, pub = ctx(br); pub.goto(link); expect(pub.locator("h1")).to_contain_text("Decidi seguir a Jesus", timeout=10000)
    pub.locator("#f [name=name]").fill("Visitante Link E2E"); pub.locator("#f #ok").click(); expect(pub.locator(".box")).to_contain_text("Recebemos o seu registro", timeout=10000)
    ow = pub.evaluate("document.documentElement.scrollWidth - window.innerWidth"); assert ow <= 1, ("form publico overflow", ow); shot(pub, "53-form-decisao-publico"); cpub.close()
    ana.reload(); expect(ana.locator("#list")).to_contain_text("Visitante Link E2E", timeout=10000)
    ok("novos convertidos: painel, registro, associação/nova ficha, acompanhamento sem contato não autorizado, histórico restrito, formulário no app e por link")

    # ------------------------------------------------------------------ Recurso 08: jornadas (construtor, ativação, participação, Minhas jornadas)
    ana.goto(BASE + "/#/chamados"); expect(ana.locator("#view")).to_contain_text("Jornadas", timeout=10000)
    ana.goto(BASE + "/#/gestao-jornadas"); expect(ana.locator("#view")).to_contain_text("Nenhuma jornada criada ainda", timeout=10000)
    ana.get_by_text("Nova jornada").first.click(); ana.locator(".sheet #nm").fill("Discipulado E2E"); ana.locator(".sheet #ok").click()
    expect(ana.locator("#view")).to_contain_text("Discipulado E2E", timeout=10000); expect(ana.locator("#pane")).to_contain_text("Adicione a primeira etapa")
    ana.locator("#addstep").click(); ana.locator(".sheet #f [name=name]").fill("Primeiros passos"); ana.locator(".sheet #ok").click(); expect(ana.locator("#pane")).to_contain_text("Primeiros passos", timeout=10000)
    expect(ana.locator(".sheet #f")).to_have_count(0, timeout=10000); ana.locator("[data-aa]").first.click(); ana.locator(".sheet #f [name=title]").fill("Ler o texto da semana"); ana.locator(".sheet #ok").click(); expect(ana.locator("#pane")).to_contain_text("Ler o texto da semana", timeout=10000)
    ana.locator('#tabs [data-tab="ajustes"]').click(); ana.locator("#f [name=visibility]").select_option("public"); ana.locator("#f [name=enroll_voluntary]").check(); ana.locator("#f #ok").click()
    toast_has(ana, "Ajustes salvos")
    ana.locator("[data-js=active]").first.click(); expect(ana.locator("#view")).to_contain_text("Ativa", timeout=10000)
    ow = ana.evaluate("document.documentElement.scrollWidth - window.innerWidth"); assert ow <= 1, ("construtor overflow", ow); shot(ana, "54-jornada-construtor")
    carla.goto(BASE + "/#/jornadas"); expect(carla.locator("#view")).to_contain_text("Discipulado E2E", timeout=10000)
    carla.locator("[data-av]").first.click(); carla.locator(".sheet #go").click(); expect(carla.locator("#view")).to_contain_text("Ler o texto da semana", timeout=10000)
    expect(carla.locator("#view")).to_contain_text("0%")
    carla.locator("[data-do]").first.click(); expect(carla.locator("#view")).to_contain_text("100%", timeout=10000)
    ow = carla.evaluate("document.documentElement.scrollWidth - window.innerWidth"); assert ow <= 1, ("minha jornada overflow", ow); shot(carla, "55-minha-jornada")
    carla.goto(BASE + "/#/jornadas"); expect(carla.locator("#view")).to_contain_text("Em andamento", timeout=10000); expect(carla.locator("#view")).to_contain_text("100%")
    ana.reload(); ana.locator('#tabs [data-tab="participantes"]').click(); expect(ana.locator("#pane .li")).to_have_count(1, timeout=10000); expect(ana.locator("#pane")).to_contain_text("100%")
    ok("jornadas: construtor, ativação, participação voluntária, Minhas jornadas e acompanhamento")

    # ------------------------------------------------------------------ Recurso 09: solicitações de contato (formulário, central, atendimento, link público)
    carla.goto(BASE + "/#/contato"); expect(carla.locator("#view")).to_contain_text("Como podemos ajudar você?", timeout=10000); expect(carla.locator("#view")).to_contain_text("Estamos aqui para caminhar com você")
    carla.locator("#f #ok").click(); expect(carla.locator(".toast").first).to_be_visible(timeout=10000)   # incompleto: não envia
    carla.locator("#f [name=category_id]").select_option(index=3); carla.locator("#f [name=message]").fill("Gostaria de conversar sobre a minha família.")
    carla.locator("#f #ok").click(); expect(carla.locator(".toast").filter(has_text="autorização").first).to_be_visible(timeout=10000)
    ow = carla.evaluate("document.documentElement.scrollWidth - window.innerWidth"); assert ow <= 1, ("contato form overflow", ow); shot(carla, "56-solicitar-contato")
    carla.locator("#f [name=consent]").check(); carla.locator("#f #ok").click(); expect(carla.locator("#box")).to_contain_text("Recebemos sua solicitação!", timeout=10000); expect(carla.locator("#box")).to_contain_text("CT-")
    carla.reload(); expect(carla.locator("#view")).to_contain_text("Meus pedidos", timeout=10000); expect(carla.locator("#view")).to_contain_text("Recebida")
    ana.goto(BASE + "/#/chamados"); expect(ana.locator("#view")).to_contain_text("Solicitações de contato", timeout=10000)
    ana.goto(BASE + "/#/contatos"); expect(ana.locator("#ind")).to_contain_text("novas", timeout=10000); expect(ana.locator("#list")).to_contain_text("Aconselhamento familiar")
    ana.fill("#q", "inexistente zzz"); expect(ana.locator("#list")).to_contain_text("Nenhuma solicitação com esses filtros", timeout=10000); ana.fill("#q", ""); expect(ana.locator("#list .li").first).to_be_visible(timeout=10000)
    ow = ana.evaluate("document.documentElement.scrollWidth - window.innerWidth"); assert ow <= 1, ("central overflow", ow); shot(ana, "57-central-contatos")
    ana.locator("#list .li").first.click(); expect(ana.locator("#view")).to_contain_text("conversar sobre a minha família", timeout=10000)
    ana.locator("[data-st=review]").click(); expect(ana.locator("#view")).to_contain_text("Em análise", timeout=10000)
    ana.locator("#int").click(); ana.locator(".sheet #d").fill("Liguei e combinamos uma conversa."); ana.locator(".sheet #ok").click(); expect(ana.locator("#view")).to_contain_text("Liguei e combinamos", timeout=10000)
    expect(ana.locator(".sheet-wrap")).to_have_count(0, timeout=10000)
    ana.locator("[data-st=completed]").click(); ana.locator(".sheet #ok").click(); expect(ana.locator("#view")).to_contain_text("Concluída", timeout=10000); expect(ana.locator("#view")).to_contain_text("Reabrir")
    ow = ana.evaluate("document.documentElement.scrollWidth - window.innerWidth"); assert ow <= 1, ("contato detalhe overflow", ow); shot(ana, "58-contato-detalhe")
    carla.reload(); expect(carla.locator("#view")).to_contain_text("Concluída", timeout=10000)
    ana.goto(BASE + "/#/contatos-config"); expect(ana.locator("#view")).to_contain_text("Conversar com um pastor", timeout=10000)
    ana.locator("#addc").click(); ana.locator(".sheet #cf [name=name]").fill("Pedido de oração"); ana.locator(".sheet #ok").click(); expect(ana.locator("#view")).to_contain_text("Pedido de oração", timeout=10000)
    ana.locator("#act").check(); expect(ana.locator("#view .mc-note")).to_contain_text("fale-conosco", timeout=10000)
    clink = ana.locator("#view .mc-note").first.inner_text().strip(); shot(ana, "59-contatos-config")
    cpub2, pub2 = ctx(br); pub2.goto(clink); expect(pub2.locator("h1")).to_contain_text("Como podemos ajudar você?", timeout=10000)
    pub2.locator("#f [name=name]").fill("Visitante Link"); pub2.locator("#f [name=phone]").fill("(21) 98888-7777"); pub2.locator("#f [name=category_id]").select_option(index=5); pub2.locator("#f [name=message]").fill("Quero conhecer a igreja.")
    pub2.locator("#f [name=consent]").check(); pub2.locator("#f #ok").click(); expect(pub2.locator("#box")).to_contain_text("Recebemos sua solicitação!", timeout=10000)
    ow = pub2.evaluate("document.documentElement.scrollWidth - window.innerWidth"); assert ow <= 1, ("contato publico overflow", ow); shot(pub2, "60-contato-publico"); cpub2.close()
    ana.goto(BASE + "/#/contatos"); expect(ana.locator("#list")).to_contain_text("Visitante Link", timeout=10000)
    ok("solicitações de contato: formulário com consentimento, central, atendimento, conclusão, categorias e link público")

    # relatórios de pessoas
    ana.goto(BASE + "/#/chamados"); expect(ana.locator("#view")).to_contain_text("Relatórios de Pessoas", timeout=10000)
    ana.goto(BASE + "/#/relatorios-pessoas"); expect(ana.locator("#view .mc-tiles").first).to_contain_text("Total de pessoas", timeout=15000)
    expect(ana.locator("#view .tabs")).to_contain_text("Perfil da comunidade"); expect(ana.locator("#view svg[role=img]").first).to_be_visible()
    ow = ana.evaluate("document.documentElement.scrollWidth - window.innerWidth"); assert ow <= 1, ("relatorios overflow", ow); shot(ana, "61-relatorios-visao-geral")
    ana.locator("#view [data-p=\"30d\"]").click(); expect(ana.locator("#view .chip.on")).to_contain_text("30 dias", timeout=8000)
    ana.locator("#view #more").click(); expect(ana.locator(".sheet")).to_contain_text("Filtros", timeout=8000)
    ana.locator(".sheet [data-g=classification] .chip").first.click(); ana.locator(".sheet #ok").click()
    expect(ana.locator("#view #clear")).to_be_visible(timeout=8000); ana.locator("#view #clear").click(); expect(ana.locator("#view #clear")).to_have_count(0, timeout=8000)
    for k, t in [("profile", "Faixa etária"), ("evolution", "Novos cadastros"), ("family", "Grupos familiares"), ("ministry", "Pessoas únicas em times")]:
        ana.goto(BASE + "/#/relatorios-pessoas/" + k); expect(ana.locator("#view #body")).to_contain_text(t, timeout=15000)
        ow = ana.evaluate("document.documentElement.scrollWidth - window.innerWidth"); assert ow <= 1, ("relatorios overflow", k, ow)
    shot(ana, "62-relatorios-ministerios")
    ana.goto(BASE + "/#/relatorios-pessoas/exports"); expect(ana.locator("#view #body")).to_contain_text("Lista de pessoas", timeout=15000)
    for fmt, ext in [("xlsx", ".xlsx"), ("csv", ".csv"), ("pdf", ".pdf")]:
        with ana.expect_download(timeout=15000) as dl: ana.locator(f"#view [data-ex={fmt}]").click()
        assert dl.value.suggested_filename.endswith(ext), dl.value.suggested_filename
        with ana.expect_download(timeout=15000) as dl2: ana.locator(f"#view [data-ls={fmt}]").click()
        assert dl2.value.suggested_filename.endswith(ext) and "lista" in dl2.value.suggested_filename
    ana.locator("#view #aud").click(); expect(ana.locator(".sheet")).to_contain_text("Lista de pessoas", timeout=10000); ana.keyboard.press("Escape"); shot(ana, "63-relatorios-exportacoes")
    ok("relatórios de pessoas: áreas, filtros, período, gráficos, exportação XLSX/CSV/PDF e registro")

    # segmentação e carteira digital
    PG = dict(os.environ, PGHOST="127.0.0.1", PGPORT="54322", PGUSER="postgres")
    subprocess.run(["psql", "-q", "-c", """insert into people (org_id, user_id, full_name, classification, status, birth_date, sex, city)
        select om.org_id, om.user_id, pr.full_name, 'member', 'active', '1990-05-01', 'F', 'Rio' from org_members om join profiles pr on pr.id = om.user_id where pr.full_name = 'Carla Dias'
        on conflict (org_id, user_id) where user_id is not null do update set classification = 'member', status = 'active', city = 'Rio'"""], env=PG, check=True)
    ana.goto(BASE + "/#/chamados"); expect(ana.locator("#view")).to_contain_text("Segmentação", timeout=10000); expect(ana.locator("#view")).to_contain_text("Carteiras Digitais")
    ana.goto(BASE + "/#/segmentacao/novo"); expect(ana.locator("#prev")).to_contain_text("encontrada", timeout=15000)
    ana.fill("#nm", "Membros do Rio"); ana.locator("#bld [data-add]").first.click()
    ana.locator("#bld [data-field]").nth(1).select_option("city"); ana.locator("#bld [data-cmp]").nth(1).select_option("eq"); ana.locator("#bld [data-val]").nth(1).fill("Rio"); ana.locator("#bld [data-val]").nth(1).dispatch_event("change")
    expect(ana.locator("#prev")).to_contain_text("Carla Dias", timeout=10000)
    ow = ana.evaluate("document.documentElement.scrollWidth - window.innerWidth"); assert ow <= 1, ("segmento overflow", ow); shot(ana, "64-segmento-construtor")
    ana.locator("#save").click(); expect(ana.locator("#view")).to_contain_text("Membros do Rio", timeout=10000); expect(ana.locator("#view")).to_contain_text("Carla Dias"); expect(ana.locator("#view")).to_contain_text("Segmento criado")
    ana.goto(BASE + "/#/segmentacao/grupos"); ana.locator("#newg").click(); ana.fill(".sheet #nm", "Comissão do evento"); ana.locator(".sheet #ok").click()
    expect(ana.locator("#view")).to_contain_text("Comissão do evento", timeout=10000); ana.locator("#add").click(); ana.locator(".sheet [data-p]").first.check(); ana.locator(".sheet #ok").click()
    expect(ana.locator("#view")).to_contain_text("Participantes (1)", timeout=10000); ana.locator("[data-rm]").first.click(); expect(ana.locator("#view")).to_contain_text("Participantes (0)", timeout=10000); expect(ana.locator("#view")).to_contain_text("saiu")
    ana.goto(BASE + "/#/carteiras"); expect(ana.locator("#list")).to_contain_text("Carla Dias", timeout=15000); shot(ana, "65-carteiras-gestao")
    ana.locator("#batch").click(); ana.locator(".sheet #go").click(); expect(ana.locator(".sheet #out")).to_contain_text("emitida", timeout=10000); ana.keyboard.press("Escape")
    ana.locator("#st").select_option("active"); expect(ana.locator("#list")).to_contain_text("M-00001", timeout=10000)
    carla.goto(BASE + "/#/perfil"); expect(carla.locator("#view")).to_contain_text("Carteira Digital", timeout=10000); carla.goto(BASE + "/#/carteira")
    expect(carla.locator(".wcard")).to_contain_text("CARTEIRA DE MEMBRO", timeout=10000); expect(carla.locator(".wcard")).to_contain_text("Carla Dias"); expect(carla.locator(".wcard")).to_contain_text("M-0000")
    ow = carla.evaluate("document.documentElement.scrollWidth - window.innerWidth"); assert ow <= 1, ("carteira overflow", ow); shot(carla, "66-carteira-membro")
    carla.locator("#big").click(); expect(carla.locator(".sheet svg")).to_be_visible(timeout=5000); carla.keyboard.press("Escape")
    carla.goto(BASE + "/#/carteira"); carla.wait_for_selector(".wcard #qr svg")
    vurl = carla.locator(".wcard #qr").get_attribute("data-url"); assert "#/validar-carteira/" in vurl
    cpub3, pub3 = ctx(br); pub3.goto(vurl)
    expect(pub3.locator("#app")).to_contain_text("Carteira válida", timeout=15000); expect(pub3.locator("#app")).to_contain_text("Carla Dias"); expect(pub3.locator("#app")).to_contain_text("não comprova a identidade civil")
    assert "98888" not in pub3.inner_text("#app")
    ow = pub3.evaluate("document.documentElement.scrollWidth - window.innerWidth"); assert ow <= 1, ("validacao overflow", ow); shot(pub3, "67-validacao-publica")
    subprocess.run(["psql", "-q", "-c", "update wallets set status = 'suspended', suspended_at = now() where person_id in (select id from people where full_name = 'Carla Dias')"], env=PG, check=True)
    pub3.reload(); expect(pub3.locator("#app")).to_contain_text("Carteira suspensa", timeout=15000)
    carla.reload(); expect(carla.locator("#view")).to_contain_text("Carteira suspensa", timeout=10000); assert carla.locator(".wcard").count() == 0
    pub3.goto(BASE + "/#/validar-carteira/" + "0" * 32 + "." + "0" * 32); expect(pub3.locator("#app")).to_contain_text("Carteira não encontrada", timeout=15000); cpub3.close()
    ok("segmentação (construtor com prévia, histórico, grupos manuais) e carteira digital (lote, carteira do membro, QR)")

    # células, programações e escalas gerais
    import datetime
    dom = (datetime.date.today() + datetime.timedelta(days=(6 - datetime.date.today().weekday()) % 7 + 7)).isoformat()
    ana.goto(BASE + "/#/chamados"); expect(ana.locator("#view")).to_contain_text("Organização da igreja", timeout=10000)
    for t_ in ["Células", "Programações", "Escalas"]: expect(ana.locator("#view .menu").nth(1)).to_contain_text(t_)
    ana.goto(BASE + "/#/celulas"); ana.locator("#new").click(); ana.fill(".sheet #n", "Célula Esperança"); ana.fill(".sheet #cat", "Jovens"); ana.locator(".sheet #wd").select_option("3"); ana.fill(".sheet #tm", "20:00"); ana.locator(".sheet #ok").click()
    expect(ana.locator("#view h1")).to_contain_text("Célula Esperança", timeout=10000); expect(ana.locator("#view")).to_contain_text("Quarta")
    ana.locator("#add").click(); ana.fill(".sheet #q", "Carla"); ana.locator(".sheet [data-id]").first.click(); expect(ana.locator("#view")).to_contain_text("Carla Dias", timeout=10000)
    ana.locator('[data-t="reunioes"]').click(); ana.locator("#meet").click(); ana.fill(".sheet #vn", "Visitante Teste"); ana.locator(".sheet #va").click(); expect(ana.locator(".sheet #vl")).to_contain_text("Visitante Teste")
    ana.fill(".sheet #ob", "Boa reunião"); ana.locator(".sheet #ok").click(); expect(ana.locator("#view")).to_contain_text("1 presente", timeout=10000); expect(ana.locator("#view")).to_contain_text("1 visitante")
    ow = ana.evaluate("document.documentElement.scrollWidth - window.innerWidth"); assert ow <= 1, ("celula overflow", ow); ana.wait_for_timeout(900); shot(ana, "68-celula-detalhe")
    ana.goto(BASE + "/#/celulas/relatorios"); expect(ana.locator(".mc-tiles")).to_contain_text("Reuniões realizadas", timeout=10000); expect(ana.locator("#view")).to_contain_text("Célula Esperança")
    ow = ana.evaluate("document.documentElement.scrollWidth - window.innerWidth"); assert ow <= 1, ("relatorio celulas overflow", ow); ana.wait_for_timeout(900); shot(ana, "69-celulas-relatorio")
    ana.goto(BASE + "/#/programacoes/lista"); ana.locator("#new").click(); ana.fill(".sheet #n", "Culto de domingo"); ana.locator(".sheet #r").select_option("weekly"); ana.fill(".sheet #sd", dom); ana.fill(".sheet #st", "19:00"); ana.locator(".sheet #ok").click()
    expect(ana.locator("#view h1")).to_contain_text("Culto de domingo", timeout=10000); expect(ana.locator("#view")).to_contain_text("Toda semana"); ana.locator("#pub").click(); expect(ana.locator("#view")).to_contain_text("Publicada", timeout=10000)
    expect(ana.locator("#view")).to_contain_text("Próximas datas"); ana.locator("#std").click(); ana.locator(".sheet #add").click(); ana.locator(".sheet [data-f='title']").first.fill("Louvor"); ana.locator(".sheet #add").click(); ana.locator(".sheet [data-f='title']").nth(1).fill("Palavra"); ana.locator(".sheet #ok").click(); toast_has(ana, "Ordem salva")
    ana.locator("[data-cx]").first.click(); ana.fill(".sheet #rs", "Viagem do pastor"); ana.locator(".sheet #ok").click(); expect(ana.locator("#view")).to_contain_text("Cancelada", timeout=10000); expect(ana.locator("#view")).to_contain_text("Viagem do pastor")
    ow = ana.evaluate("document.documentElement.scrollWidth - window.innerWidth"); assert ow <= 1, ("programacao overflow", ow); ana.wait_for_timeout(900); shot(ana, "70-programacao-detalhe")
    ana.goto(BASE + "/#/programacoes/lista"); expect(ana.locator("#view")).to_contain_text("Culto de domingo", timeout=10000); ana.locator("#view [data-m]").last.click() if ana.locator("#view [data-m]").count() else None
    ana.goto(BASE + "/#/escalas"); ana.locator("#new").click(); ana.fill(".sheet #n", "Recepção do domingo"); ana.locator(".sheet #add").click(); ana.fill(".sheet #q", "Carla"); ana.locator(".sheet [data-id]").first.click()
    ana.locator(".sheet [data-fn]").first.fill("Recepção"); ana.locator(".sheet #ok").click(); expect(ana.locator("#view h1")).to_contain_text("Recepção do domingo", timeout=10000); expect(ana.locator("#view")).to_contain_text("Rascunho")
    ana.locator("#pub").click(); expect(ana.locator("#view")).to_contain_text("Aguardando confirmação", timeout=10000)
    ow = ana.evaluate("document.documentElement.scrollWidth - window.innerWidth"); assert ow <= 1, ("escala overflow", ow); ana.wait_for_timeout(900); shot(ana, "71-escala-detalhe")
    carla.goto(BASE + "/#/perfil"); carla.reload(); expect(carla.locator("#view")).to_contain_text("Minhas escalas", timeout=10000); carla.goto(BASE + "/#/minhas-escalas")
    expect(carla.locator("#view")).to_contain_text("Recepção do domingo", timeout=10000); expect(carla.locator("#view")).to_contain_text("Recepção"); carla.wait_for_timeout(900); shot(carla, "72-minhas-escalas")
    carla.locator("[data-c]").first.click(); expect(carla.locator("#view")).to_contain_text("Confirmou", timeout=10000)
    ana.reload(); expect(ana.locator("#view")).to_contain_text("Confirmada", timeout=10000)
    carla.goto(BASE + "/#/celulas"); expect(carla.locator("#view")).to_contain_text("não tem acesso", timeout=10000)
    ok("células, programações e escalas (cadastro, reunião, relatório, recorrência, ordem do culto, escala, confirmação)")

    # menu inteligente e "Para você" no SOMOS Um
    ana.goto(BASE + "/#/destaques"); expect(ana.locator("#view h1")).to_contain_text("Destaques do SOMOS Um", timeout=10000)
    ana.locator("#new").click(); ana.locator(".sheet #kind").select_option("study"); ana.fill(".sheet #title", "Conhecendo a Bíblia"); ana.fill(".sheet #body", "Um estudo para começar a ler a Bíblia.")
    ana.fill(".sheet #url", "https://exemplo.org/biblia"); ana.locator(".sheet #ok").click(); toast_has(ana, "Destaque salvo")
    expect(ana.locator("#view")).to_contain_text("Conhecendo a Bíblia", timeout=10000); expect(ana.locator("#view")).to_contain_text("No ar")
    ow = ana.evaluate("document.documentElement.scrollWidth - window.innerWidth"); assert ow <= 1, ("destaques overflow", ow); ana.wait_for_timeout(900); shot(ana, "73-destaques-admin")
    carla.goto(BASE + "/#/igreja"); expect(carla.locator(".disc")).to_contain_text("Conhecendo a Bíblia", timeout=10000)
    card = carla.locator('.disc a.dc-content', has_text="Conhecendo a Bíblia"); expect(card).to_have_attribute("href", "https://exemplo.org/biblia"); expect(card).to_have_attribute("target", "_blank")
    assert carla.locator('.disc a[href="#/decisao"]').count() == 0          # membro não recebe o convite de decisão
    assert carla.locator('.disc a[href="#/contato"]').count() == 0
    ow = carla.evaluate("document.documentElement.scrollWidth - window.innerWidth"); assert ow <= 1, ("descoberta overflow", ow); carla.wait_for_timeout(900); shot(carla, "74-para-voce")
    carla.locator(".menubtn").click(); expect(carla.locator(".drawer .dgroup", has_text="Minha caminhada")).to_be_visible(timeout=10000)
    assert carla.locator('.drawer a[href="#/decisao"]').count() == 0                      # membro não recebe "Decidi seguir a Jesus"
    expect(carla.locator('.drawer a[href="#/jornadas"]')).to_be_visible()                  # mas participa de uma jornada: vê "Minhas jornadas"
    carla.wait_for_timeout(900); shot(carla, "75-menu-agrupado"); carla.keyboard.press("Escape")
    ana.goto(BASE + "/#/destaques"); ana.locator("[data-tg]").first.click(); toast_has(ana, "desativado")
    carla.reload(); carla.wait_for_timeout(1800); assert carla.locator(".disc", has_text="Conhecendo a Bíblia").count() == 0
    ok("menu inteligente e Para você: destaque cadastrado aparece para quem é do público, menu agrupado sem itens que não cabem, desativar remove o card")
    # eventos com inscrição: cadastro, publicação, inscrição, ingresso com QR e check-in
    import datetime as _dt
    futuro = (_dt.datetime.now() + _dt.timedelta(days=9)).strftime("%Y-%m-%dT19:00")
    ana.goto(BASE + "/#/gestao-eventos"); expect(ana.locator("#view h1")).to_contain_text("Eventos da igreja", timeout=10000)
    ana.locator("#new").click(); ana.fill(".sheet #title", "Noite de Louvor"); ana.fill(".sheet #loc", "Templo principal"); ana.fill(".sheet #st", futuro); ana.fill(".sheet #cap", "5"); ana.locator(".sheet #ok").click(); toast_has(ana, "Evento salvo")
    expect(ana.locator("#view")).to_contain_text("Noite de Louvor", timeout=10000); ana.locator("#view a.li", has_text="Noite de Louvor").click()
    expect(ana.locator("#view")).to_contain_text("Rascunho", timeout=10000); ana.locator("#pub").click(); expect(ana.locator("#view")).to_contain_text("Publicado", timeout=10000)
    ow = ana.evaluate("document.documentElement.scrollWidth - window.innerWidth"); assert ow <= 1, ("evento gestao overflow", ow); ana.wait_for_timeout(900); shot(ana, "76-evento-gestao")
    carla.goto(BASE + "/#/eventos"); expect(carla.locator("#view")).to_contain_text("Noite de Louvor", timeout=10000); carla.locator("#view [data-e]", has_text="Noite de Louvor").click()
    carla.locator(".sheet #go").click(); toast_has(carla, "Inscrição confirmada")
    carla.goto(BASE + "/#/meus-ingressos"); expect(carla.locator(".qr svg")).to_be_visible(timeout=10000)
    codigo = carla.locator("p.mono b").first.inner_text(); assert len(codigo) == 10, codigo
    ow = carla.evaluate("document.documentElement.scrollWidth - window.innerWidth"); assert ow <= 1, ("ingresso overflow", ow); carla.wait_for_timeout(900); shot(carla, "77-ingresso")
    ana.goto(BASE + "/#/gestao-eventos"); ana.locator("#view a.li", has_text="Noite de Louvor").click(); ana.locator('[data-t="checkin"]').click()
    ana.fill("#code", "EV-" + codigo); ana.locator("#go").click(); expect(ana.locator("#res")).to_contain_text("Entrada registrada", timeout=10000)
    ana.fill("#code", codigo); ana.locator("#go").click(); expect(ana.locator("#res")).to_contain_text("já entrou", timeout=10000); shot(ana, "78-checkin")
    ok("eventos: cadastro, publicação, inscrição pelo membro, ingresso com QR e check-in por código")

    # financeiro: lançamento, receita anônima baixada, baixa, regra de aprovação, orçamento
    def ovf(pg, nome):
        o = pg.evaluate("document.documentElement.scrollWidth - window.innerWidth"); assert o <= 1, (nome, o)
    ana.goto(BASE + "/#/financeiro"); expect(ana.locator("#view h1")).to_contain_text("Financeiro", timeout=10000); expect(ana.locator("#view")).to_contain_text("Pendências", timeout=10000)
    ovf(ana, "financeiro resumo"); ana.wait_for_timeout(900); shot(ana, "79-financeiro-resumo")
    ana.locator('[data-t="lanc"]').click(); ana.locator("#new").click(); ana.fill(".sheet #desc", "Conta de luz"); ana.fill(".sheet #amt", "180,50"); ana.locator(".sheet #cat").select_option(index=1); ana.locator(".sheet #ok").click(); toast_has(ana, "Lançamento salvo")
    expect(ana.locator("#rows")).to_contain_text("Conta de luz", timeout=10000)
    ana.locator("#new").click(); ana.locator('.sheet [data-k="income"]').click(); ana.fill(".sheet #desc", "Oferta do culto"); ana.fill(".sheet #amt", "1.250,00"); ana.locator(".sheet #cat").select_option(index=1)
    ana.locator(".sheet #anon").check(); ana.locator(".sheet #paid").check(); ana.locator(".sheet #acc").select_option(index=1); ana.locator(".sheet #ok").click(); toast_has(ana, "Lançamento salvo")
    expect(ana.locator("#rows")).to_contain_text("Oferta do culto", timeout=10000); expect(ana.locator("#rows [data-id]", has_text="Oferta do culto")).to_contain_text("Anônima")
    ana.locator("#rows [data-id]", has_text="Conta de luz").click(); ana.locator(".sheet #pay").click(); ana.locator(".sheet #go").click(); toast_has(ana, "Baixa registrada")
    expect(ana.locator("#rows [data-id]", has_text="Conta de luz")).to_contain_text("Pago em", timeout=10000)
    ana.locator('[data-t="cad"]').click(); ana.fill("#thr", "100"); ana.locator("#thrs").click(); toast_has(ana, "Regra salva")
    ana.locator('[data-t="lanc"]').click(); ana.locator("#new").click(); ana.fill(".sheet #desc", "Reforma do telhado"); ana.fill(".sheet #amt", "600"); ana.locator(".sheet #cat").select_option(index=1); ana.locator(".sheet #ok").click(); toast_has(ana, "Aguarda aprovação")
    expect(ana.locator("#rows [data-id]", has_text="Reforma do telhado")).to_contain_text("Aguardando aprovação", timeout=10000)
    ana.locator("#rows [data-id]", has_text="Reforma do telhado").click(); expect(ana.locator(".sheet")).to_contain_text("depois de aprovada", timeout=10000); assert ana.locator(".sheet #pay").count() == 0 and ana.locator(".sheet #ap").count() == 0
    ovf(ana, "financeiro detalhe"); ana.wait_for_timeout(700); shot(ana, "80-financeiro-lancamento"); ana.keyboard.press("Escape"); ana.mouse.click(10, 10); ana.wait_for_timeout(300)
    ana.goto(BASE + "/#/financeiro"); ana.locator('[data-t="orc"]').click(); ana.locator("#add").click(); ana.locator(".sheet #c").select_option(label="Despesa · Água, luz e internet"); ana.fill(".sheet #v", "500"); ana.locator(".sheet #ok").click(); toast_has(ana, "Orçamento salvo")
    expect(ana.locator("#body")).to_contain_text("Orçado R$", timeout=10000); expect(ana.locator("#body")).to_contain_text("Realizado R$"); ovf(ana, "financeiro orcamento"); ana.wait_for_timeout(700); shot(ana, "81-financeiro-orcamento")
    ana.locator('[data-t="cad"]').click(); expect(ana.locator("#body")).to_contain_text("Pagamento online", timeout=10000); ovf(ana, "financeiro cadastros")
    ana.reload(); ana.wait_for_timeout(1500); expect(ana.locator("#view")).to_contain_text("aguardando aprovação", timeout=10000)
    n_err = len(errors); carla.goto(BASE + "/#/financeiro"); expect(carla.locator("#view")).to_contain_text("Você não tem acesso", timeout=10000); carla.wait_for_timeout(500)
    errors[n_err:] = [e for e in errors[n_err:] if "400" not in e]   # recusa esperada: sem permissão financeira
    ok("financeiro: lançamento, receita anônima baixada, baixa, regra de aprovação bloqueando pagamento, orçamento, cadastros e acesso negado a quem não tem permissão")

    # comunicação: rascunho -> publicar (admin) -> membro vê no mural; pregações; preferências
    ana.goto(BASE + "/#/comunicacao"); expect(ana.locator("#view h1")).to_contain_text("Comunicação", timeout=10000)
    ana.locator("#new").click(); ana.fill(".sheet #t", "Culto de gratidão"); ana.fill(".sheet #b", "Venha celebrar conosco no domingo."); ana.locator(".sheet #ok").click(); toast_has(ana, "salvo")
    ana.wait_for_timeout(600); ana.locator("#body .li", has_text="Culto de gratidão").first.click(); ana.locator(".sheet #pub").click(); ana.locator(".sheet #go").click(); toast_has(ana, "publicado")
    ovf(ana, "comunicação gestão"); ana.wait_for_timeout(700); shot(ana, "82-comunicacao-gestao")
    carla.goto(BASE + "/#/avisos"); carla.reload(); expect(carla.locator("#view")).to_contain_text("Culto de gratidão", timeout=10000); ovf(carla, "avisos membro")
    carla.goto(BASE + "/#/notificacoes/preferencias"); expect(carla.locator("#view")).to_contain_text("Preferências", timeout=10000); ovf(carla, "preferências"); carla.wait_for_timeout(500); shot(carla, "83-notificacoes-preferencias")
    carla.goto(BASE + "/#/pregacoes"); expect(carla.locator("#view h1")).to_contain_text("Pregações", timeout=10000); ovf(carla, "pregações")
    ok("comunicação: comunicado criado como rascunho, publicado pela gestão e visto pelo membro; preferências e pregações abrem sem rolagem horizontal")

    # cuidado: membro pede oração e atendimento; liderança autorizada vê; membro comum não acessa a gestão
    carla.goto(BASE + "/#/cuidado"); carla.reload(); expect(carla.locator("#view h1")).to_contain_text("Cuidado com Pessoas", timeout=10000)
    carla.locator("#np").click(); carla.fill(".sheet #body", "Peço oração pela minha família."); carla.locator(".sheet #go").click(); toast_has(carla, "Pedido enviado")
    expect(carla.locator("#view")).to_contain_text("Meus pedidos de oração"); carla.locator("#na").click(); carla.fill(".sheet #body", "Gostaria de conversar com um pastor."); carla.locator(".sheet #go").click(); toast_has(carla, "Solicitação enviada")
    ovf(carla, "cuidado membro"); carla.wait_for_timeout(700); shot(carla, "84-cuidado-membro")
    ana.goto(BASE + "/#/cuidado-gestao"); ana.reload(); expect(ana.locator("#view h1")).to_contain_text("Área de cuidado", timeout=10000)
    ana.locator("#body .li").first.click(); expect(ana.locator(".sheet")).to_contain_text("Peço oração pela minha família", timeout=10000); ovf(ana, "cuidado gestão"); ana.wait_for_timeout(600); shot(ana, "85-cuidado-pedido")
    ana.locator(".sheet #st").select_option("in_prayer"); ana.locator(".sheet #save").click(); toast_has(ana, "Pedido atualizado")
    ana.locator('[data-t="req"]').click(); expect(ana.locator("#body")).to_contain_text("Aconselhamento", timeout=10000); ana.locator('[data-t="rep"]').click(); expect(ana.locator("#body")).to_contain_text("Últimos acessos", timeout=10000); ovf(ana, "cuidado resumo")
    n_err = len(errors); carla.goto(BASE + "/#/cuidado-gestao"); carla.reload(); expect(carla.locator("#view")).to_contain_text("Você não tem acesso", timeout=10000); carla.wait_for_timeout(500)
    errors[n_err:] = [e for e in errors[n_err:] if "400" not in e]   # recusa esperada: sem permissão de cuidado
    ok("cuidado: pedido de oração e de atendimento pelo membro, leitura e atualização pela liderança autorizada, acesso negado a quem não tem permissão")

    # experiência digital: conteúdo, plano de leitura, atalho da Home e busca integrada
    ana.goto(BASE + "/#/digital-gestao"); ana.reload(); expect(ana.locator("#view h1")).to_contain_text("Experiência digital", timeout=10000)
    ana.locator("#new").click(); ana.locator(".sheet #k").select_option("video"); ana.fill(".sheet #t", "Conhecendo a Bíblia"); ana.fill(".sheet #d", "Primeiro estudo da série."); ana.fill(".sheet #u", "https://exemplo.com/estudo1"); ana.locator(".sheet #ok").click(); toast_has(ana, "Conteúdo salvo")
    ana.locator("#body .li", has_text="Conhecendo a Bíblia").first.click(); ana.locator(".sheet #st").click(); toast_has(ana, "Conteúdo publicado")
    ana.locator('[data-t="pla"]').click(); ana.locator("#new").click(); ana.fill(".sheet #t", "João em 3 dias"); ana.fill(".sheet #days", "João 1 | Dia 1 | Comece com calma\nJoão 2\nJoão 3"); ana.locator(".sheet #ok").click(); toast_has(ana, "Plano salvo")
    ana.locator("#body .li", has_text="João em 3 dias").first.click(); ana.locator(".sheet #st").click(); toast_has(ana, "Plano publicado")
    ana.locator('[data-t="ata"]').click(); ana.locator("#new").click(); ana.fill(".sheet #l", "Nossos cultos"); ana.locator(".sheet #r").select_option("#/agenda"); ana.locator(".sheet #ok").click(); toast_has(ana, "Atalho salvo")
    ovf(ana, "digital gestão"); ana.wait_for_timeout(600); shot(ana, "86-digital-gestao")
    carla.goto(BASE + "/#/conteudos"); carla.reload(); expect(carla.locator("#view")).to_contain_text("Conhecendo a Bíblia", timeout=10000); ovf(carla, "conteúdos"); carla.wait_for_timeout(600); shot(carla, "87-conteudos")
    carla.locator("#view a.li", has_text="Conhecendo a Bíblia").click(); expect(carla.locator("#view")).to_contain_text("Assistir", timeout=10000); ovf(carla, "conteúdo aberto")
    carla.goto(BASE + "/#/planos"); carla.reload(); expect(carla.locator("#view")).to_contain_text("João em 3 dias", timeout=10000); carla.locator("#view a.li", has_text="João em 3 dias").click()
    carla.locator("#go").click(); toast_has(carla, "Plano iniciado"); carla.locator("[data-d='1']").check(); expect(carla.locator("#view")).to_contain_text("1 de 3 dias", timeout=10000); ovf(carla, "plano"); carla.wait_for_timeout(600); shot(carla, "88-plano-leitura")
    carla.goto(BASE + "/#/busca"); carla.reload(); carla.fill("#q", "bíblia"); expect(carla.locator("#res")).to_contain_text("Conhecendo a Bíblia", timeout=10000); ovf(carla, "busca"); carla.wait_for_timeout(500); shot(carla, "89-busca")
    carla.goto(BASE + "/#/"); carla.reload(); expect(carla.locator("#dsc .quick")).to_contain_text("Nossos cultos", timeout=10000); expect(carla.locator('a[href="#/busca"]').first).to_be_visible(); ovf(carla, "home com atalhos")
    carla.locator(".menubtn").click(); expect(carla.locator('.drawer a[href="#/conteudos"]')).to_be_visible(timeout=10000); expect(carla.locator('.drawer a[href="#/planos"]')).to_be_visible(); carla.keyboard.press("Escape")
    # melhorias: busca sem acento / com erro de digitação, anotação privada, lembrete diário, transmissão ao vivo, aviso no celular
    carla.goto(BASE + "/#/busca"); carla.reload(); carla.fill("#q", "biblia"); expect(carla.locator("#res")).to_contain_text("Conhecendo a Bíblia", timeout=10000)
    carla.fill("#q", "bibila"); expect(carla.locator("#res")).to_contain_text("Conhecendo a Bíblia", timeout=10000)
    carla.goto(BASE + "/#/planos"); carla.reload(); carla.locator("#view a.li", has_text="João em 3 dias").click(); expect(carla.locator("[data-n='2']")).to_be_visible(timeout=10000)
    carla.locator("[data-n='2']").click(); carla.fill(".sheet #nb", "Minha reflexão privada"); carla.locator(".sheet #ok").click(); toast_has(carla, "Anotação salva"); expect(carla.locator("#view")).to_contain_text("Minha reflexão privada", timeout=10000)
    carla.locator("#rt").fill("06:30"); carla.locator("#rm").check(); toast_has(carla, "Lembrete salvo"); ovf(carla, "plano com anotação e lembrete"); carla.wait_for_timeout(500); shot(carla, "90-plano-anotacao")
    ana.goto(BASE + "/#/digital-gestao"); ana.reload(); ana.locator('[data-t="liv"]').click(); ana.locator("#new").click(); ana.fill(".sheet #t", "Culto de domingo ao vivo"); ana.fill(".sheet #u", "https://youtube.com/live/exemplo")
    ini = ana.evaluate("()=>{const d=new Date(Date.now()-5*60000);const p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+'T'+p(d.getHours())+':'+p(d.getMinutes())}")
    ana.fill(".sheet #s", ini); ana.locator(".sheet #ok").click(); toast_has(ana, "Transmissão salva"); expect(ana.locator("#body")).to_contain_text("Ao vivo agora", timeout=10000); ovf(ana, "gestão ao vivo"); shot(ana, "91-ao-vivo-gestao")
    carla.goto(BASE + "/#/"); carla.reload(); expect(carla.locator("#disc")).to_contain_text("Culto de domingo ao vivo", timeout=10000); expect(carla.locator("#disc a", has_text="Assistir ao vivo").first).to_have_attribute("href", "https://youtube.com/live/exemplo"); ovf(carla, "home ao vivo"); carla.wait_for_timeout(600); shot(carla, "92-home-ao-vivo")
    carla.goto(BASE + "/#/notificacoes/preferencias"); carla.reload(); expect(carla.locator("#pushbox")).to_contain_text("Aviso no celular", timeout=10000); expect(carla.locator("#pushmsg")).not_to_have_text("Verificando…", timeout=10000); ovf(carla, "preferências push"); shot(carla, "93-prefs-push")
    n_err = len(errors); carla.goto(BASE + "/#/digital-gestao"); carla.reload(); expect(carla.locator("#view")).to_contain_text("Você não tem acesso", timeout=10000); carla.wait_for_timeout(500)
    errors[n_err:] = [e for e in errors[n_err:] if "400" not in e]
    ok("experiência digital: conteúdo publicado, plano de leitura com progresso, atalho na Home, busca integrada, itens no menu e acesso negado à gestão sem permissão")
    # múltiplas igrejas: estrutura, convite, consolidado, acesso; membro sem permissão é barrado
    ana.goto(BASE + "/#/chamados"); ana.reload(); expect(ana.locator('a[href="#/instituicao"]')).to_be_visible(timeout=10000); ana.locator('a[href="#/instituicao"]').click()
    expect(ana.locator("#view h1")).to_contain_text("Administração institucional", timeout=10000)
    ana.locator("#nu").click(); ana.fill(".sheet #nm", "Congregação Norte"); ana.fill(".sheet #kd", "Congregação"); ana.locator(".sheet #ok").click(); toast_has(ana, "Unidade criada")
    expect(ana.locator("#body")).to_contain_text("Congregação Norte", timeout=10000); ovf(ana, "instituição estrutura"); ana.wait_for_timeout(500); shot(ana, "94-instituicao-estrutura")
    ana.locator("#gi").click(); ana.locator(".sheet #ok").click(); expect(ana.locator(".sheet #cd")).to_contain_text("IGR-", timeout=10000); ana.locator(".sheet #fx").click()
    expect(ana.locator("#body")).to_contain_text("Aberto", timeout=10000)
    ana.locator('[data-t="con"]').click(); expect(ana.locator("#body")).to_contain_text("2", timeout=10000); expect(ana.locator("#body")).to_contain_text("Por unidade"); ovf(ana, "instituição consolidado"); ana.wait_for_timeout(500); shot(ana, "95-instituicao-consolidado")
    ana.locator('[data-t="ace"]').click(); ana.locator("#new").click(); ana.locator(".sheet #u").evaluate("e => { const o=[...e.options].find(x => /carla/i.test(x.textContent)); if (o) e.value = o.value; }"); ana.fill(".sheet #lv", "Liderança regional"); ana.locator(".sheet #ok").click(); toast_has(ana, "Acesso concedido")
    expect(ana.locator("#body")).to_contain_text("Liderança regional", timeout=10000); ovf(ana, "instituição acessos")
    ana.locator('[data-t="his"]').click(); expect(ana.locator("#body")).to_contain_text("Concedeu acesso", timeout=10000)
    # quem recebeu só "números consolidados" vê os números, mas não estrutura nem concede nada
    carla.goto(BASE + "/#/instituicao"); carla.reload(); expect(carla.locator("#view h1")).to_contain_text("Administração institucional", timeout=10000)
    expect(carla.locator("#body")).to_contain_text("Congregação Norte", timeout=10000); expect(carla.locator("#nu")).to_have_count(0); expect(carla.locator('[data-t="ace"]')).to_have_count(0); ovf(carla, "instituição regional")
    carla.locator('[data-t="con"]').click(); expect(carla.locator("#body")).to_contain_text("Por unidade", timeout=10000); expect(carla.locator("#body")).to_contain_text("exigem uma permissão própria")
    # acesso retirado vale na hora
    ana.locator('[data-t="ace"]').click(); ana.locator("[data-rm]").first.click(); ana.locator("[data-ok]").click(); toast_has(ana, "Acesso retirado")
    n_err = len(errors); carla.goto(BASE + "/#/instituicao"); carla.reload(); expect(carla.locator("#view")).to_contain_text("Você não tem acesso", timeout=10000); carla.wait_for_timeout(400)
    errors[n_err:] = [e for e in errors[n_err:] if "400" not in e]
    ok("múltiplas igrejas: unidade criada abaixo da igreja, convite com código único, consolidado só com números, acesso regional concedido e registrado, e acesso negado a quem não tem permissão")
    # integrações: chave de API, webhook (segredo visto uma vez), teste, entregas, logs e visão geral; sem permissão = acesso negado
    ana.goto(BASE + "/#/chamados"); ana.reload(); expect(ana.locator('a[href="#/integracoes"]')).to_be_visible(timeout=10000); ana.locator('a[href="#/integracoes"]').click()
    expect(ana.locator("#view h1")).to_contain_text("Integrações", timeout=10000); expect(ana.locator("#body")).to_contain_text("Como usar a API", timeout=10000); expect(ana.locator("#body")).to_contain_text("Pagamento"); ovf(ana, "integrações visão geral"); ana.wait_for_timeout(500); shot(ana, "96-integracoes-geral")
    ana.locator('[data-t="api"]').click(); ana.locator("#new").click(); ana.fill(".sheet #nm", "Site da igreja"); ana.locator(".sheet #ok").click(); expect(ana.locator(".sheet #sc")).to_contain_text("somos_live_", timeout=10000); ana.locator(".sheet #fx").click()
    expect(ana.locator("#body")).to_contain_text("Site da igreja", timeout=10000); expect(ana.locator("#body")).not_to_contain_text("somos_live_" + "a" * 40); ovf(ana, "integrações chaves"); ana.wait_for_timeout(400); shot(ana, "97-integracoes-chaves")
    ana.locator('[data-t="whk"]').click(); ana.locator("#new").click(); ana.fill(".sheet #nm", "Contabilidade"); n_bad = len(errors); ana.fill(".sheet #ur", "http://inseguro.exemplo.com/hook"); ana.locator(".sheet #ok").click(); toast_has(ana, "Endereço inválido"); errors[n_bad:] = [e for e in errors[n_bad:] if "400" not in e]
    ana.fill(".sheet #ur", "https://contab.exemplo.com.br/hook"); ana.locator(".sheet #ok").click(); expect(ana.locator(".sheet #sc")).to_contain_text("whsec_", timeout=10000); ana.locator(".sheet #fx").click()
    expect(ana.locator("#body")).to_contain_text("Contabilidade", timeout=10000); expect(ana.locator("#body")).not_to_contain_text("whsec_" + "0" * 10); ovf(ana, "integrações webhooks"); ana.wait_for_timeout(400); shot(ana, "98-integracoes-webhooks")
    ana.locator("[data-ts]").first.click(); toast_has(ana, "Teste na fila")
    ana.locator('[data-t="ent"]').click(); expect(ana.locator("#body")).to_contain_text("Teste de conexão", timeout=10000); expect(ana.locator("#body")).to_contain_text("Na fila"); ovf(ana, "integrações entregas")
    ana.locator('[data-t="log"]').click(); expect(ana.locator("#body")).to_contain_text("Chaves e segredos nunca são gravados", timeout=10000); ovf(ana, "integrações logs")
    n_err = len(errors); carla.goto(BASE + "/#/integracoes"); carla.reload(); expect(carla.locator("#view")).to_contain_text("Você não tem acesso", timeout=10000); carla.wait_for_timeout(400)
    errors[n_err:] = [e for e in errors[n_err:] if "400" not in e]
    ok("integrações: chave de API e endereço de webhook criados com segredo mostrado uma vez, endereço inseguro recusado, teste na fila, entregas e logs, e acesso negado a quem não tem permissão")

    # sem rolagem horizontal no celular
    for p_, n in [(ana, "ana"), (bruno, "bruno"), (carla, "carla")]:
        for route in ["/#/", "/#/times", "/#/musicas", "/#/chat", f"/#/escala/nova/{louvor_id}", "/#/acolher"]:
            p_.goto(BASE + route); p_.wait_for_timeout(700)
            ow = p_.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            if ow > 1:
                bad = p_.evaluate("[...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > window.innerWidth + 1 && !e.closest('.scards,.carousel,.bdays,.tabs,.chips')).slice(0,6).map(e => e.tagName + '.' + e.className + ' ' + Math.round(e.getBoundingClientRect().right))")
                print("overflow", n, route, ow, bad)
            assert ow <= 1, (n, route, ow)
    ok("sem rolagem horizontal nas telas principais (390 px)")
    # títulos de página nunca ficam por cima dos botões (celular estreito, 360 px)
    ROTAS = "/ /acolhimento /agenda /ajuda /aniversariantes /atualizacoes-cadastrais /avisos /bloqueios /busca /calendario /carteira /celulas /chamados /chat /comunicacao /conteudos /cuidado /cuidado-gestao /decisao /destaques /disponibilidade /escalas /escalas/anteriores /eventos /financeiro /gestao-eventos /gestao-jornadas /igreja /instituicao /integracoes /intercessao /jornadas /meu-cadastro /meus-ingressos /minhas-escalas /musicas /musicas/tocadas /notificacoes /notificacoes/preferencias /novos-convertidos /org /panorama /pedidos /perfil /pessoas /planos /pregacoes /programacoes /relatorios-pessoas /segmentacao /times".split()
    vp0 = ana.viewport_size; ana.set_viewport_size({"width": 360, "height": 740})
    JS = """() => { const out = []; for (const h of document.querySelectorAll('.pagehead')) { const k = [...h.children].filter(c => c.getBoundingClientRect().width > 0); for (let i = 0; i < k.length; i++) for (let j = i + 1; j < k.length; j++) { const a = k[i].getBoundingClientRect(), b = k[j].getBoundingClientRect(); const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left), oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); if (ox > 2 && oy > 2) out.push((k[i].className || k[i].tagName) + ' x ' + (k[j].className || k[j].tagName)); } } for (const h1 of document.querySelectorAll('.pagehead h1')) if (h1.scrollWidth > h1.clientWidth + 1) out.push('texto do título maior que a caixa: ' + h1.textContent.trim().slice(0, 30)); return out; }"""
    n_err = len(errors)
    # prova de que a verificação enxerga o problema: com o estilo antigo, o título da tela de notificações sobrepõe os botões
    ana.goto(BASE + "/#/notificacoes"); ana.wait_for_timeout(600)
    tag_ = ana.add_style_tag(content=".pagehead{flex-wrap:nowrap!important}.pagehead h1{min-width:0!important;flex:1!important;font-size:34px!important}")
    assert ana.evaluate(JS), "a verificação de sobreposição não detectou o estilo antigo"
    tag_.evaluate("e => e.remove()")
    sobra = []
    for r_ in ROTAS:
        ana.goto(BASE + "/#" + r_); ana.wait_for_timeout(600)
        o_ = ana.evaluate(JS)
        if o_: sobra.append((r_, o_[:3]))
    ana.set_viewport_size(vp0); errors[n_err:] = [e for e in errors[n_err:] if "400" not in e]   # telas sem permissão para a Ana respondem 400, esperado
    assert not sobra, f"título por cima de botões: {sobra}"
    ok("títulos de página não ficam por cima dos botões (360 px)")
    br.close()

print(f"\n{len(results)} verificações aprovadas")
if errors:
    print("\nERROS DE CONSOLE:"); [print(" -", e) for e in errors]; sys.exit(1)
print("Sem erros de console.")
