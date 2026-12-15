"""Package the web-only 6.4.1 patch with the unchanged unsigned iOS shell."""
import copy
import hashlib
import json
from pathlib import Path
import plistlib
import zipfile

source = Path('BreachPoint-unsigned-6.4.0.ipa')
assert hashlib.sha256(source.read_bytes()).hexdigest() == '6e6a99e4f716e92341e92d43bba68872cc3658059b12f9ba32bb3dd755231b35'
metadata = json.loads(Path('www/version.json').read_text())
assert metadata['version'] == '6.4.1'
prefix = 'Payload/App.app/'
plist = prefix + 'Info.plist'
web = prefix + 'public/'
target = Path('dist/BreachPoint-unsigned-6.4.1.ipa')
with zipfile.ZipFile(source) as base, zipfile.ZipFile(target,'w') as package:
    info = plistlib.loads(base.read(plist))
    assert info['CFBundleIdentifier'] == 'com.robrun.mobile'
    info.update(CFBundleShortVersionString='6.4.1', CFBundleVersion=str(metadata['build']))
    files = {web + f.relative_to('www').as_posix():f.read_bytes() for f in Path('www').rglob('*') if f.is_file()}
    assert files.keys() <= set(base.namelist())
    files[plist] = plistlib.dumps(info, fmt=plistlib.FMT_BINARY)
    for entry in base.infolist():
        name = entry.filename
        package.writestr(copy.copy(entry),files[name] if name in files else base.read(entry))
with zipfile.ZipFile(target) as package:
    assert package.testzip() is None
    assert all(package.read(name)==data for name,data in files.items())
