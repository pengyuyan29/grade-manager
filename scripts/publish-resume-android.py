"""Publish a signed APK first, then atomically switch the resume site's update manifest."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import shlex
import subprocess


REMOTE = """
import fcntl, hashlib, json, os, sys, tempfile
from pathlib import Path
root = Path(sys.argv[1])
if not (root / 'index.html').is_file():
    raise SystemExit('Missing resume site index')
directory = root / 'android'
directory.mkdir(mode=0o755, exist_ok=True)
release = json.loads(sys.argv[2])
manifest = directory / 'latest.json'
apk = directory / release['file']
with (directory / '.publish.lock').open('a') as lock:
    fcntl.flock(lock, fcntl.LOCK_EX)
    if manifest.exists():
        latest = json.loads(manifest.read_bytes())
        if latest['versionCode'] > release['versionCode'] or (
                latest['versionCode'] == release['versionCode'] and latest != release):
            raise SystemExit('Version code already published or superseded')
    with tempfile.NamedTemporaryFile(dir=directory, prefix='.upload-', delete=False) as tmp:
        staged = Path(tmp.name)
        try:
            digest = hashlib.sha256()
            count = 0
            while block := sys.stdin.buffer.read(65536):
                count += len(block)
                if count > release['size']:
                    raise ValueError('Oversized APK')
                tmp.write(block)
                digest.update(block)
            if count != release['size'] or digest.hexdigest() != release['sha256']:
                raise ValueError('Incomplete APK')
            tmp.flush()
            os.fsync(tmp.fileno())
            if apk.exists() and hashlib.sha256(apk.read_bytes()).hexdigest() != release['sha256']:
                raise ValueError('APK filename is already in use')
            staged.chmod(0o644)
            os.replace(staged, apk)
        finally:
            staged.unlink(missing_ok=True)
    with tempfile.NamedTemporaryFile(dir=directory, prefix='.manifest-', delete=False) as tmp:
        staged = Path(tmp.name)
        try:
            tmp.write((json.dumps(release, ensure_ascii=False, indent=2) + '\\n').encode())
            tmp.flush()
            os.fsync(tmp.fileno())
            staged.chmod(0o644)
            os.replace(staged, manifest)
        finally:
            staged.unlink(missing_ok=True)
print('Published', apk.name, release['sha256'])
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--host', required=True, help='SSH host or configured SSH alias')
    parser.add_argument('--identity', type=Path)
    parser.add_argument('--web-root', default='/var/www/resume.660304.xyz')
    args = parser.parse_args()
    delivery = Path(__file__).resolve().parents[1] / 'dist' / 'android'
    release = json.loads((delivery / 'resume-latest.json').read_text(encoding='utf-8'))
    if not re.fullmatch(r'resume-studio-pad-\d+\.\d+\.\d+\.apk', release['file']):
        raise ValueError('Unexpected release filename')
    apk = delivery / release['file']
    if apk.stat().st_size != release['size'] or hashlib.sha256(apk.read_bytes()).hexdigest() != release['sha256']:
        raise ValueError('APK differs from the release manifest')
    ssh = ['ssh', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=10']
    if args.identity:
        ssh.extend(['-o', 'IdentitiesOnly=yes', '-i', str(args.identity.expanduser())])
    cmd = shlex.join(['python3', '-c', REMOTE, args.web_root, json.dumps(release)])
    with apk.open('rb') as source:
        subprocess.run([*ssh, '--', args.host, cmd], stdin=source, check=True, timeout=300)


if __name__ == '__main__':
    main()
