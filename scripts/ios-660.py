"""Repackage the unchanged, verified 6.5.2 iOS shell with the 6.6.0 web update."""
import copy
import hashlib
import json
from pathlib import Path
import plistlib
import zipfile

source = Path("BreachPoint-unsigned-6.5.2.ipa")
assert hashlib.sha256(source.read_bytes()).hexdigest() == "5f83a52798e8d8e0f54f10cc2a6eb308ae3fdc164234b95d2ed4603fbb86e463"
metadata = json.loads(Path("www/version.json").read_text())
assert metadata["version"] == "6.6.0"
web = "Payload/App.app/public/"
plist = "Payload/App.app/Info.plist"
target = Path("dist/BreachPoint-unsigned-6.6.0.ipa")
files = {web + p.relative_to("www").as_posix(): p.read_bytes() for p in Path("www").rglob("*") if p.is_file()}
assert all(web + name in files for name in ("js/hub.js", "assets/fps/hub.css", "js/profiles.js", "vendor/profile-kdf.js", "js/rooms.js", "js/game.js", "index.html"))
with zipfile.ZipFile(source) as old, zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as out:
    info = plistlib.loads(old.read(plist))
    assert info["CFBundleIdentifier"] == "com.robrun.mobile"
    assert info["CFBundleShortVersionString"] == "6.5.2"
    info.update(CFBundleShortVersionString=metadata["version"], CFBundleVersion=str(metadata["build"]))
    files[plist] = plistlib.dumps(info, fmt=plistlib.FMT_BINARY)
    for entry in old.infolist():
        if entry.filename not in files:
            out.writestr(copy.copy(entry), old.read(entry))
    for name, data in files.items():
        out.writestr(name, data)
with zipfile.ZipFile(target) as app:
    assert app.testzip() is None
    assert all(app.read(k) == v for k,v in files.items())
