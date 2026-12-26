"""Rekam arti dan tafsir surat 2-66 dengan suara pendongeng (Supertonic 3, speaker 9), lalu periksa tiap rekaman dengan Whisper.
usage: narasi.py <model dir> <out dir> <worker> <workers> [surah:ayah ...]"""
import difflib, json, os, re, subprocess, sys, time
import numpy as np
import sherpa_onnx as so

M, OUT, W, N = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
ONLY = sys.argv[5:]
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.makedirs(OUT, exist_ok=True)

SATUAN = ['nol', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas']


def angka(n):
    if n < 12: return SATUAN[n]
    if n < 20: return angka(n - 10) + ' belas'
    if n < 100: return angka(n // 10) + ' puluh' + (' ' + angka(n % 10) if n % 10 else '')
    if n < 200: return 'seratus' + (' ' + angka(n - 100) if n > 100 else '')
    return angka(n // 100) + ' ratus' + (' ' + angka(n % 100) if n % 100 else '')


HURUF = str.maketrans(dict(zip('ṣṢḥḤṭṬẓẒḍḌṡṠāĀīĪūŪżŻ', 'sShHtTzZdDsSaAiIuUzZ')) | {'–': '-', '\xad': None, '³': None, '/': ' atau '})


def norm(x):
    """Teks yang dibacakan. Teks di layar tetap apa adanya."""
    x = re.sub(r'[\u0600-\u06ff]', '', x.translate(HURUF))
    x = re.sub(r'\s+\((-?)(nya|mu|ku|lah|kah)\)', r'\1\2', x, flags=re.I)          # hati (nya) -> hatinya
    x = re.sub(r'QS\. ([\w`\'’-]+): ?(\d+)', r'Quran surah \1 ayat \2', x)
    x = re.sub(r'[()\[\]{}"“”«»*]', '', x)
    x = re.sub(r"[`’‘']", '', x)
    x = re.sub(r'(?<!\w)-(?=\w)|(?<=\w)-(?!\w)', ', ', x)
    for a, b in (('1. ', 'pertama, '), ('2. ', 'kedua, '), ('3. ', 'ketiga, ')):
        x = re.sub(r'(?<![\w:] )(?<!\w)' + re.escape(a) + r'(?=[a-z])', b, x)
    x = re.sub(r'\d+', lambda m: angka(int(m[0])), x)
    x = re.sub(r'\s+', ' ', x); x = re.sub(r'\s+([,.;:?!])', r'\1', x)
    x = re.sub(r'([,;:.])(?:\s*,)+', r'\1', x); x = re.sub(r'^[,;: ]+', '', x).strip()
    x = re.sub(r'[,;:]+\s*(?=[.!?])', '', x)
    x = x[:1].upper() + x[1:]
    return x if re.search(r'[.?!]$', x) else x.rstrip(',;: ') + '.'


def parts(x):
    out = []
    for s in re.split(r'(?<=[.?!])\s+', x):
        while len(s) > 230:                                   # long sentence: break at a comma near the middle
            k = [m.end() for m in re.finditer(r'[,;:]\s', s) if 50 < m.end() < len(s) - 40]
            if not k: break
            j = min(k, key=lambda q: abs(q - min(len(s) / 2, 180)))
            out.append((s[:j].rstrip(' ,;:') + ',', .35)); s = s[j:]
        out.append((s, .6))
    return out


S = f'{M}/sherpa-onnx-supertonic-3-tts-int8-2026-05-11/'
tts = so.OfflineTts(so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(num_threads=1, supertonic=so.OfflineTtsSupertonicModelConfig(
    S + 'duration_predictor.int8.onnx', S + 'text_encoder.int8.onnx', S + 'vector_estimator.int8.onnx', S + 'vocoder.int8.onnx',
    S + 'tts.json', S + 'unicode_indexer.bin', S + 'voice.bin'))))
Q = f'{M}/sherpa-onnx-whisper-small/small-'
CHECK = os.environ.get('CHECK', '1') == '1'
asr = CHECK and so.OfflineRecognizer.from_whisper(Q + 'encoder.int8.onnx', Q + 'decoder.int8.onnx', Q + 'tokens.txt', language='id', num_threads=1)


def tell(x):
    o, P = [], parts(x)
    for k, (s, gap) in enumerate(P):
        g = so.GenerationConfig(); g.sid = 9; g.speed = .88; g.num_steps = 12; g.extra = {'lang': 'id'}
        a = tts.generate(s, g); y, sr = np.array(a.samples, dtype=np.float32), a.sample_rate
        i = np.where(np.abs(y) > .01)[0]
        if len(i): y = y[max(0, i[0] - int(.03 * sr)):i[-1] + int(.12 * sr)]
        o += [y, np.zeros(int(sr * (gap if k < len(P) - 1 else .15)), np.float32)]
    return np.concatenate(o), sr


plain = lambda x: re.sub(r'(.)\1+', r'\1', re.sub(r'[^a-z]', '', x.lower()))


def score(p, x):
    y = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-ar', '16000', '-ac', '1', '-f', 'f32le', '-'],
                                     capture_output=True, check=True).stdout, dtype=np.float32)
    h, c = '', 16000 * 28
    for i in range(0, len(y), c):
        if len(y) - i < 4800: break
        s = asr.create_stream(); s.accept_waveform(16000, y[i:i + c]); asr.decode_stream(s); h += ' ' + s.result.text
    h = re.sub(r'\d+', lambda m: angka(int(m[0])) if int(m[0]) < 1000 else '', h).strip()
    return difflib.SequenceMatcher(None, plain(x), plain(h), autojunk=False).ratio(), len(y) / 16000, h


# short surahs near Juz 'Amma and the most read ones first, so that finished surahs can be released early
ORDER = [36, 55, 56, 18, *range(58, 67), 57, *range(54, 36, -1), *range(35, 18, -1), *range(17, 1, -1)]
jobs = [(k, n, a, v[2] if k == 'a' else v) for n in ORDER for k, d in (('a', 'data'), ('t', 'tafsir'))
        for a, v in enumerate(json.load(open(f'{ROOT}/{d}/{n:03d}.json', encoding='utf-8')), 1)]
if ONLY: jobs = [j for j in jobs if f'{j[1]}:{j[2]}' in ONLY]
log = open(f'{OUT}/log-{W:03d}.jsonl', 'a', encoding='utf-8')
for k, n, a, raw in jobs[W::N]:
    p = f'{OUT}/{k}{n:03d}{a:03d}.mp3'
    if os.path.exists(p): continue
    x, best, t0 = norm(raw), None, time.time()
    for attempt in range(3):                                   # a clip that Whisper cannot follow is recorded again; the best one stays
        y, sr = tell(x); tmp = f'{p}.{attempt}'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', '-', '-af', 'loudnorm=I=-18:TP=-2,aresample=24000',
                        '-c:a', 'libmp3lame', '-b:a', '24k', '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', tmp], input=y.astype('<f4').tobytes(), check=True)
        q, sec, heard = score(tmp, x) if CHECK else (1, len(y) / sr, '')
        if best is None or q > best[0]:
            if best: os.remove(best[3])
            best = (q, sec, heard, tmp)
        else: os.remove(tmp)
        if q >= .8: break
    os.rename(best[3], p)
    print(json.dumps([round(best[0], 3), k, n, a, round(best[1], 1), round(len(x) / best[1], 1), attempt + 1, round(time.time() - t0, 1), x, best[2]], ensure_ascii=False), file=log, flush=True)
