"""Photographs every page: python pictures.py <new folder> light,dark [1440x900]. Needs preview_bridge built and Playwright. study.csv is made up."""
import os,sys,subprocess,tempfile
from pathlib import Path
R=Path(__file__).resolve().parents[4]; sys.path.insert(0,str(R/"e2e"))
import shell
from two_languages import WINDOW
from data_analysis import wait
from playwright.sync_api import sync_playwright, expect
B,U=15731,15732
out=Path(sys.argv[1]); out.mkdir(parents=True,exist_ok=True)
themes=sys.argv[2].split(",") if len(sys.argv)>2 else ["light"]
W,H=(int(x) for x in (sys.argv[3] if len(sys.argv)>3 else "1440x900").split("x"))
work=Path(tempfile.mkdtemp())
env={**os.environ,"THESIS_STUDIO_BRIDGE_PORT":str(B),"THESIS_STUDIO_DB_PATH":str(work/"db.sqlite")}
ps=[subprocess.Popen([R/"src-tauri/target/debug/preview_bridge"],env=env,stderr=subprocess.DEVNULL),subprocess.Popen([R/"node_modules/.bin/vite","--port",str(U),"--strictPort","--host","127.0.0.1"],cwd=R,stdout=subprocess.DEVNULL)]
try:
    wait(f"http://127.0.0.1:{B}/health"); wait(f"http://127.0.0.1:{U}/")
    with sync_playwright() as p:
        c=p.chromium.launch(**({"executable_path":"/opt/pw-browsers/chromium"} if Path("/opt/pw-browsers/chromium").exists() else {})).new_context(viewport={"width":W,"height":H},device_scale_factor=1)
        c.add_init_script(f"({WINDOW})(['http://127.0.0.1:{B}'])")
        pg=c.new_page(); pg.set_default_timeout(15000); errs=[]; pg.on("pageerror",lambda e:errs.append(str(e)))
        pg.goto(f"http://127.0.0.1:{U}/?bridge=http://127.0.0.1:{B}",timeout=60000); pg.locator(".home").wait_for(); pg.wait_for_timeout(500)
        def sh(n):
            pg.wait_for_timeout(250)
            for t in themes:
                pg.evaluate("(t)=>{t==='dark'?document.documentElement.dataset.theme='dark':delete document.documentElement.dataset.theme}",t); pg.wait_for_timeout(250)
                pg.screenshot(path=out/f"{n}-{t}.png")
        sh("00-first")
        pg.evaluate("(f)=>window.dropped('drop',[f])",str(Path(__file__).parent/"study.csv"))
        pg.get_by_role("button",name="استخدم هذا الملف",exact=True).click(); pg.wait_for_timeout(800); sh("01-data")
        shell.go(pg,"analyse"); pg.locator(".cat").wait_for(); sh("02-catalogue")
        pg.locator(".cat-entry[data-kind=compare_groups]").click(); pg.locator(".question").wait_for(); sh("03-form0"); shell.choices(pg)
        pg.locator("#da-outcome").select_option(label="رضا الطلاب"); pg.locator("#da-group").select_option(label="نوع الدراسة")
        q=pg.locator("input[name=da-paired]")
        if q.count(): q.first.check()
        sh("03-form")
        pg.get_by_role("button",name="شغّل التحليل",exact=True).click()
        expect(pg.locator(".an-answer section[aria-busy]")).to_have_attribute("aria-busy","false",timeout=60000); pg.wait_for_timeout(600); sh("04-answer")
        shell.tables(pg); sh("05-details")
        a=pg.locator(".an-answer"); a.get_by_role("tab",name="الفحوص والأدلة").click(); sh("06-evidence")
        a.get_by_role("tab",name="معاينة النشر").click(); sh("07-publish"); shell.answer(pg)
        for i,m in enumerate(["home","map","plan","data","outputs","writing","scripts","study","checks","settings"]):
            shell.go(pg,m); sh(f"{10+i}-{m}")
        pg.locator("[data-language-switch]").first.click(); shell.go(pg,"analyse"); pg.wait_for_timeout(1500); sh("30-en-answer"); shell.go(pg,"home"); sh("31-en-home")
        print("errors",errs)
finally:
    for x in ps: x.terminate()
