"""Rebuild a deterministic source or Pages archive without installing packages."""
import argparse
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parent
WEB = """.nojekyll LICENSE index.html style.css app.mjs solve.mjs timeline.mjs examples/matinee.json""".split()
FILES = WEB + """README.md
REPORT.md
examples/equal.json
a11y.py
qa/package.json
qa/package-lock.json
evidence/axe.txt
benchmark.mjs
browser.py
cli.mjs
evidence/report.json
evidence/benchmark.json
evidence/browser.txt
evidence/reference.json
evidence/damaged.json
reference.py
release.py
requirements.txt
runtime.lock
test.mjs""".split()


def get(name):
    path = ROOT/name
    if not path.is_file() or path.is_symlink() or not path.resolve().is_relative_to(ROOT):
        raise ValueError(name)
    return path.read_bytes()


def build(out, site=False):
    data = {x:get(x) for x in sorted(WEB if site else FILES)}
    if not site:
        data['MANIFEST.sha256'] = ''.join(
            f'{sha256(b).hexdigest()}  {x}\n' for x,b in data.items()).encode()
    with ZipFile(out,'x') as z:
        for x,b in data.items():
            h=ZipInfo(('' if site else 'WingRelay/')+x)
            h.external_attr=0o100644 << 16
            z.writestr(h,b,compress_type=ZIP_DEFLATED,compresslevel=9)
    print(sha256(out.read_bytes()).hexdigest(),out.name)


if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('output',type=Path)
    ap.add_argument('--site',action='store_true')
    opts=ap.parse_args()
    build(opts.output,opts.site)
