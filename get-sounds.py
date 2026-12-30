#!/usr/bin/env python3
"""Fetches the sound behind each project link and prepares it for the radio.

   python3 get-sounds.py            fetch everything that is missing
   python3 get-sounds.py --again    fetch everything again
   python3 get-sounds.py --login    also use the Vimeo/SoundCloud login saved in your Firefox

Vimeo refuses scripts since July 2026: download those videos from your own Vimeo page.
If a link refuses, put the original in a folder called "originals" beside this file,
named after the station (ajamola.mp3, push.mov, walk-talk.mp4), and run it again.
It writes only inside the "radio" folder. Your originals are never changed."""
import glob, json, os, shutil, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SND, ORIG = os.path.join(HERE, 'radio', 'snd'), os.path.join(HERE, 'originals')
SOURCES = {
    '973':       'IV.ARCI',      # not a link: looked for on your disk, see find_arci below
    'ajamola':   'https://soundcloud.com/aldoesse/ajamola',
    'push':      'https://player.vimeo.com/video/245680322',
    'walk-talk': 'https://player.vimeo.com/video/880167817',
}
PROFILE = 'https://soundcloud.com/aldoesse/tracks'
MAX_MB = 23.0          # GitHub's upload page refuses files over 25 MB
LOUDNESS = -21.0       # every file is moved to this average level (dB), with one fixed gain: dynamics stay as they are

def prepare_tools():
    """A private toolbox, so nothing is installed into your system."""
    box = os.path.expanduser('~/.cache/aldoweb-sounds'); py = os.path.join(box, 'bin', 'python')
    if os.environ.get('ALDOWEB_READY') or '--here' in sys.argv: return
    if not os.path.exists(os.path.join(box, 'ready')):
        best = next((p for p in (shutil.which(f'python3.{v}') for v in (14, 13, 12, 11, 10)) if p), None) or (sys.executable if sys.version_info >= (3, 10) else None)
        if not best: sys.exit('This needs Python 3.10 or newer. Install it with:  brew install python   then run this again.')
        print('First time: preparing the tools (a minute or two)...')
        shutil.rmtree(box, ignore_errors=True); subprocess.run([best, '-m', 'venv', box], check=True)
        subprocess.run([py, '-m', 'pip', 'install', '-q', '-U', 'pip'], check=True)
        subprocess.run([py, '-m', 'pip', 'install', '-q', '-U', 'yt-dlp[default,curl-cffi]', 'imageio-ffmpeg', 'numpy'], check=True)
        open(os.path.join(box, 'ready'), 'w').close()
    os.environ['ALDOWEB_READY'] = '1'; os.execv(py, [py, os.path.abspath(__file__)] + sys.argv[1:])

def ffmpeg():
    p = shutil.which('ffmpeg')
    if p: return p
    import imageio_ffmpeg; return imageio_ffmpeg.get_ffmpeg_exe()

def samples(path, rate, channels):
    import numpy as np
    r = subprocess.run([ffmpeg(), '-v', 'error', '-i', path, '-vn', '-ac', str(channels), '-ar', str(rate), '-f', 'f32le', '-'], capture_output=True)
    if r.returncode or not r.stdout: raise RuntimeError(r.stderr.decode(errors='replace').strip().splitlines()[-1:] or 'no sound inside')
    return np.frombuffer(r.stdout, np.float32)

def convert(src, name):
    import numpy as np
    x = samples(src, 24000, 2); secs = len(x) / 2 / 24000
    level, peak = 20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-9), 20 * np.log10(np.abs(x).max() + 1e-9)
    gain = min(LOUDNESS - level, -1.5 - peak); kb = int(min(128, MAX_MB * 8000 / secs)); kb = max(b for b in (32, 40, 48, 56, 64, 80, 96, 112, 128) if b <= max(kb, 32))
    out = os.path.join(SND, name + '.mp3'); tmp = out + '.part.mp3'
    subprocess.run([ffmpeg(), '-v', 'error', '-y', '-i', src, '-vn', '-map_metadata', '-1', '-af', f'volume={gain:.2f}dB', '-ac', '2', '-ar', '44100', '-b:a', f'{kb}k', tmp], check=True)
    os.replace(tmp, out); return secs, kb

def draw(path, frames=600):
    """The sound as numbers: up to 600 moments, 16 bands from low to high, one hex digit each."""
    import numpy as np
    sr, N = 22050, 2048; x = samples(path, sr, 1); secs = len(x) / sr; n = int(max(20, min(frames, secs * 20)))
    f = np.fft.rfftfreq(N, 1 / sr); e = np.geomspace(40, 9000, 17); w = np.hanning(N); M = np.zeros((n, 16)); hop = len(x) / n; x = np.concatenate([x, np.zeros(N)])
    for i in range(n):
        for j in range(3):
            a = int((i + j / 3) * hop); P = np.abs(np.fft.rfft(x[a:a + N] * w))
            for b in range(16):
                m = (f >= e[b]) & (f < e[b + 1]); M[i, b] = max(M[i, b], P[m].max() if m.any() else P[np.argmin(abs(f - e[b]))])
    M = np.log10(M + 1e-3); lo, hi = np.percentile(M, 10), np.percentile(M, 99.3); M = np.clip((M - lo) / max(hi - lo, .1), 0, 1)
    return {'d': round(secs, 2), 's': ''.join(format(int(v * 15), 'x') for v in M.ravel())}

def signals():
    p = os.path.join(HERE, 'radio', 'signals.js'); old = {}
    if os.path.exists(p):
        t = open(p, encoding='utf-8').read(); old = json.loads(t[t.index('{'):t.rindex('}') + 1])
    return p, old

def save_signals(p, d):
    open(p, 'w', encoding='utf-8').write('/* made by get-sounds.py: each sound drawn as numbers (d = seconds, s = 16 bands per moment) */\nwindow.SIGNALS = {\n' + ',\n'.join(f'{json.dumps(k)}: {json.dumps(v)}' for k, v in sorted(d.items())) + '\n};\n')

def fetch(name, url, login):
    d = os.path.join(HERE, 'originals'); os.makedirs(d, exist_ok=True)
    c = [sys.executable, '-m', 'yt_dlp', '--no-warnings', '-q', '--progress', '-f', 'bestaudio/best', '--referer', 'https://aldoweb.xyz/', '-o', os.path.join(d, name + '.%(ext)s')]
    if login: c += ['--cookies-from-browser', 'firefox']
    c += ['--no-playlist']
    r = subprocess.run(c + [url], stderr=subprocess.PIPE, text=True); return (r.stderr or '').strip().splitlines()[-1:] or ['nothing arrived']

ARCI = ['/Volumes/Music&Theatre/Radio Amiata', '~/Radio973/seismic-data', '~/Radio973', '~/Music', '~/Desktop', '~/Documents', '~/Downloads']

def seconds(path):
    import re
    t = subprocess.run([ffmpeg(), '-hide_banner', '-i', path], capture_output=True).stderr.decode(errors='replace'); m = re.search(r'Duration: (\d+):(\d+):([\d.]+)', t)
    return int(m[1]) * 3600 + int(m[2]) * 60 + float(m[3]) if m else 0

def find_arci():
    """The 15-minute render of IV.ARCI: an audio file with ARCI in its name or folder, 13 to 17 minutes long."""
    seen = {}
    for root in ARCI:
        for d, sub, files in os.walk(os.path.expanduser(root)):
            sub[:] = [x for x in sub if not x.startswith('.') and x != 'Library']
            for f in files:
                p = os.path.join(d, f); e = f.lower().rsplit('.', 1)[-1]
                if e not in ('wav', 'mp3', 'flac', 'aif', 'aiff', 'm4a') or 'arci' not in p.lower().replace('arcidosso', ''): continue
                try: size = os.path.getsize(p)
                except OSError: continue
                if size < (4e6 if e in ('mp3', 'm4a') else 5e7) or p in seen: continue
                if 780 <= seconds(p) <= 1020: seen[p] = os.path.getmtime(p)
        if seen: break
    found = sorted(seen, key=seen.get, reverse=True)
    if len(found) > 1: print('                 more than one render found, using the newest:'); [print('                  ', x) for x in found[:8]]
    return found[0] if found else None

def original(name):
    l = [f for f in glob.glob(os.path.join(ORIG, name + '.*')) if not f.endswith(('.part', '.ytdl'))]; return l[0] if l else None

def main():
    prepare_tools(); login, again = '--login' in sys.argv, '--again' in sys.argv
    if not os.path.isdir(os.path.join(HERE, 'radio')): sys.exit('Keep this file beside the "radio" folder.')
    os.makedirs(SND, exist_ok=True); os.makedirs(ORIG, exist_ok=True); path, sig = signals(); done_file = os.path.join(ORIG, '.done.json'); done = json.load(open(done_file)) if os.path.exists(done_file) else []; bad = []
    for name, url in SOURCES.items():
        src = original(name)
        if name in done and (src or name == '973') and not again: print(f'  {name:14} already done'); continue
        why = ''
        if name == '973' and not src:
            print('  973            looking for the IV.ARCI render...', flush=True); src = find_arci(); why = 'not found. Put it in the "originals" folder as 973.wav'
            if src: print('                 using', src)
        elif not src or (again and name in done):
            print(f'  {name:14} fetching...', flush=True); why = fetch(name, url, login)[0]; src = original(name)
        if not src and 'vimeo.com' in url: why = f'Vimeo no longer lets scripts in. Download the video from your own Vimeo page and save it as originals/{name}.mp4'
        if not src: bad.append((name, why)); print(f'  {name:14} FAILED  {why}'); continue
        try:
            secs, kb = convert(src, name); sig[name] = draw(os.path.join(SND, name + '.mp3')); save_signals(path, sig); done = sorted(set(done + [name])); json.dump(done, open(done_file, 'w'))
            print(f'  {name:14} ok      {int(secs // 60)}:{int(secs % 60):02d}  {kb} kbit/s')
        except Exception as e: bad.append((name, str(e))); print(f'  {name:14} FAILED  {e}')
    r = subprocess.run([sys.executable, '-m', 'yt_dlp', '--flat-playlist', '--no-warnings', '--print', '%(title)s | %(duration_string)s | %(url)s', PROFILE], capture_output=True, text=True)
    if r.stdout.strip(): open(os.path.join(HERE, 'my-soundcloud-tracks.txt'), 'w').write(r.stdout); print('\nYour SoundCloud tracks are listed in my-soundcloud-tracks.txt')
    print('\nReady: upload the "radio" folder to GitHub.' if not bad else '\nMissing: ' + ', '.join(n for n, _ in bad) + '. Those stations stay silent. Copy the FAILED lines to Claude.')

if __name__ == '__main__': main()
