"""Build a standard-zip (forward-slash entry names) from a directory.
Usage: python pack.py <src_dir> <out_file>
Firefox's jar reader requires '/' separators; PowerShell Compress-Archive uses '\\'.
"""
import sys, os, zipfile

src, out = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    for root, dirs, files in os.walk(src):
        for f in files:
            full = os.path.join(root, f)
            rel = os.path.relpath(full, src).replace(os.sep, '/')
            z.write(full, rel)
print(out)
