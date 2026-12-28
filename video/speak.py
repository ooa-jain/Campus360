"""Reads guides.json aloud with the voice of the BoS portal videos (Microsoft's Neerja, Indian English).
The words are sent to Microsoft's online voice service; nothing else is. Lines that have not changed are not sent again."""
import asyncio, hashlib, json, os, re, sys
import edge_tts
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'voices'); os.makedirs(OUT, exist_ok=True)
VOICE, RATE = 'en-IN-NeerjaExpressiveNeural', '-8%'
SAY = [(r'\bEAA\b', 'E.A.A.'), (r'\bAoL\b', 'A.O.L.'), (r'\bBBA\b', 'B.B.A.'), (r'\bJAIN, Deemed', 'Jain, Deemed'), (r'\bJAIN\b', 'Jain'), (r'\bID\b', 'I.D.')]


def spoken(t):
    for a, b in SAY: t = re.sub(a, b, t)
    return t


async def main():
    names = {}
    for who, g in json.load(open(f'{HERE}/guides.json', encoding='utf-8')).items():
        for i, l in enumerate(g['lines']):
            t = spoken(l['text']); n = hashlib.sha1(f'{VOICE}{RATE}{t}'.encode()).hexdigest()[:12] + '.mp3'; names[f'{who}{i}'] = n
            if not os.path.exists(f'{OUT}/{n}'): await edge_tts.Communicate(t, VOICE, rate=RATE).save(f'{OUT}/{n}')
    for f in os.listdir(OUT):
        if f not in names.values(): os.remove(f'{OUT}/{f}')
    json.dump(names, open(f'{OUT}/names.json', 'w'))
asyncio.run(main())
