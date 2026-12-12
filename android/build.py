from pathlib import Path
from datetime import datetime, timezone
from zipfile import ZipFile, ZIP_DEFLATED
import hashlib
import os
import secrets
import shutil
import subprocess

ROOT = Path(__file__).resolve().parent.parent
ANDROID = ROOT / "android"
TOOLROOT = Path("D:/visual stdio")
sdk = Path(os.environ["ANDROID_HOME"]) if os.environ.get("ANDROID_HOME") else next(TOOLROOT.glob("*/*/android-sdk"))
jdk = Path(os.environ["JAVA_HOME"]) if os.environ.get("JAVA_HOME") else sorted(TOOLROOT.glob("*/*/openjdk/jdk-*"))[-1]
tools = sdk / "build-tools" / "35.0.0"
platform = sdk / "platforms" / "android-35" / "android.jar"
bin = jdk / "bin"
work = ANDROID / "build" / datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
classes = work / "classes"
dex = work / "dex"
classes.mkdir(parents=True)
dex.mkdir()
local_platform = work / "android.jar"
shutil.copyfile(platform, local_platform)
platform = local_platform
def run(*args, **kwargs):
    subprocess.run([str(arg) for arg in args], check=True, **kwargs)
def java(*args, **kwargs):
    run(bin / "java.exe", *args, **kwargs)

assets = {name:(ROOT / name).read_bytes() for name in ("index.html", "app.js", "style.css", "mark.svg")}
assets["compass-art.png"] = (ROOT / "reference" / "37311.png").read_bytes()
js = assets["app.js"].decode("utf-8")
def inject(marker, code):
    global js
    assert js.count(marker) == 1, marker
    js = js.replace(marker, marker + "\n" + code)
inject('  a.href=url;a.download="MARGIN-"+label+"-"+exportedAt.slice(0,19).replace(/:/g,"")+"Z.json";',
       '  if(window.MarginFiles){ URL.revokeObjectURL(url); blob.text().then(t=>window.MarginFiles.save(a.download,"application/json",t)).catch(()=>{backupStatus.textContent="未能发起导出。";}); return; }')
inject('  download.href=url;download.download="MARGIN-"+label+"-纯正文.txt";',
       '  if(window.MarginFiles){ URL.revokeObjectURL(url); new Blob([plainManuscript(w)]).text().then(t=>window.MarginFiles.save(download.download,"text/plain","\\uFEFF"+t)).catch(()=>{byId("reader-status").textContent="未能发起导出。";}); return; }')
# Web contents are deliberately allowlisted; no draft, snapshot, key, or unrelated file is copied.
assets["app.js"] = js.encode("utf-8")
compiled = work / "compiled.zip"
base = work / "base.apk"
combined = work / "combined.apk"
aligned = work / "aligned.apk"
staged = work / "verified.apk"
run(tools / "aapt2.exe", "compile", "--dir", ANDROID / "res", "-o", compiled)
run(tools / "aapt2.exe", "link", "-o", base, "-I", platform, "--manifest", ANDROID / "AndroidManifest.xml", "--auto-add-overlay", "-R", compiled)
run(bin / "javac.exe", "-encoding", "UTF-8", "--release", "8", "-classpath", platform, "-d", classes,
    ANDROID / "src" / "com" / "margin" / "writer" / "MainActivity.java")
java("-cp", tools / "lib" / "d8.jar", "com.android.tools.r8.D8", "--lib", platform,
     "--min-api", "26", "--output", dex, *sorted(classes.rglob("*.class")))
shutil.copyfile(base, combined)
with ZipFile(combined, "a", ZIP_DEFLATED) as z:
    z.write(dex / "classes.dex", "classes.dex")
    for name, data in assets.items():
        z.writestr("assets/www/" + name, data)
run(tools / "zipalign.exe", "-f", "4", combined, aligned)
signing = ANDROID / "signing"
signing.mkdir(exist_ok=True)
keystore = signing / "margin-install.p12"
password = signing / "password"
if keystore.exists() and not password.exists():
    raise RuntimeError("Existing MARGIN signing key is missing its password; refusing to replace it.")
if not password.exists():
    with password.open("x", encoding="ascii") as f:
        f.write(secrets.token_hex(24))
if not keystore.exists():
    run(bin / "keytool.exe", "-genkeypair", "-storetype", "PKCS12", "-keystore", keystore,
        "-storepass:file", password, "-alias", "margin", "-keyalg", "RSA", "-keysize", "2048",
        "-validity", "10000", "-dname", "CN=MARGIN Local Install")
signer = tools / "lib" / "apksigner.jar"
java("-jar", signer, "sign", "--ks", keystore, "--ks-key-alias", "margin",
     "--ks-pass", "file:" + str(password), "--out", staged, aligned)
java("-jar", signer, "verify", "--verbose", staged)
run(tools / "zipalign.exe", "-c", "4", staged)
with ZipFile(staged) as z:
    assert z.testzip() is None
    assert {p for p in z.namelist() if p.startswith("assets/")} == {"assets/www/" + a for a in assets}
    assert z.read("assets/www/compass-art.png") == assets["compass-art.png"]
    assert "classes.dex" in z.namelist()
apk = ROOT / "MARGIN-0.1.4.apk"
shutil.copyfile(staged, apk)
with ZipFile(ROOT / "MARGIN-Android-0.1.4.zip", "w", ZIP_DEFLATED) as z:
    z.write(apk, apk.name)
print(apk.name, apk.stat().st_size, hashlib.sha256(apk.read_bytes()).hexdigest())
run(tools / "aapt2.exe", "dump", "badging", apk)
