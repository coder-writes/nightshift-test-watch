"""Generate the edited 68-second recovery replay from the saved console log.

Run from the repository root with Pillow, NumPy, FFmpeg and DejaVu installed.
"""
import json
import math
import random
import subprocess
import tempfile
import wave
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

W, H, FPS, SECONDS = 1920, 1080, 30, 68
WHITE, MUTED, VIOLET = "#f6f6ff", "#b2bbd8", "#b8acff"
TEAL, CORAL, GOLD = "#70f4d0", "#ff998d", "#ffd794"
CARD, LINE, DEEP = "#151b35", "#323959", "#0b1023"
log = Path("evidence/recovery.txt").read_text()
events = [json.loads(s) for s in log.splitlines() if s.startswith("{")]
by_name = {e["event"]: e for e in events}
first, second = [e for e in events if e["event"] == "shift.started"]
plan = by_name["planner.finished"]
resume = by_name["omega.resume"]
test = by_name["pytest.finished"]
out = by_name["tirion.finished"]
assert first["id"] == second["id"] and first["pid"] != second["pid"]
assert f'Killed PID {first["pid"]} during edit.' in log
assert [e["event"] for e in events].count("planner.finished") == 1
assert resume["done"] == ["input", "plan"] and resume["next"] == ["edit"]
assert plan["caseId"] == out["case"] == "empty-batch" and "Recovery verified." in log
assert by_name["sonar.finished"]["status"] == "NOT_CONFIGURED"
assert test["before"] == 52 and test["after"] == 60
assert "batch_count(0, 4) returns 0" in Path("src/cases.ts").read_text()
source = Path("sample/parcel.py").read_text().splitlines()
lineno = source.index("    if items == 0:")


def timecode(e):
    return e["time"][11:19]


def ease(t, start=0, duration=1):
    u = max(0, min(1, (t-start)/duration))
    return u*u*(3-2*u)


@lru_cache(None)
def font(size, face):
    return ImageFont.truetype("DejaVuSans" + face + ".ttf", size)


def label(x, y, s, size=34, color=WHITE, face="", anchor="lm"):
    f = font(size, face)
    length = f.getlength(s)
    left = x - length * {"l": 0, "m": .5, "r": 1}[anchor[0]]
    assert left >= 0 and left + length < W, (s, left, length)
    pen.text((round(x), round(y)), s, color, font=f, anchor=anchor)


def mono(x, y, s, size=27, color=MUTED, anchor="lm"):
    label(x, y, s, size, color, "Mono", anchor)


def box(x, y, w, h, fill=CARD, border=LINE, r=28):
    pen.rounded_rectangle((round(x), round(y), round(x+w), round(y+h)), r, fill, border, 2)


def dot(x, y, r, color):
    pen.ellipse((x-r, y-r, x+r, y+r), fill=color)


def check(x, y):
    dot(x, y, 21, TEAL)
    pen.line([(x-10, y), (x-3, y+7), (x+11, y-8)], DEEP, 5, "curve")


def typed(x, y, s, size, color, t, start, speed=18):
    k = max(0, int((t-start)*speed))
    mono(x, y, s[:k], size, color)
    if t >= start and k < len(s)+speed and int(3*t) % 2 == 0:
        offset = round(x + font(size, "Mono").getlength(s[:k]))
        pen.rectangle((offset+2, y-size//2, offset+5, y+size//2), fill=color)


def sky():
    # Low-contrast indigo light falls across the top of the canvas.
    y, x = np.mgrid[:H, :W]
    glow = np.exp(-((x-1540)/680)**2 - ((y-210)/550)**2)
    base = np.array([9, 13, 31]) + glow[..., None]*[28, 24, 61]
    rng = np.random.default_rng(8)
    base += rng.normal(0, .8, (H, W, 1))
    return Image.fromarray(base.astype("uint8"))


def landscape():
    # Oversampled cut-paper mountain layers and a luminous crescent.
    w, h = 742, 742
    y, x = np.mgrid[:h, :w]
    stops = [0, 210, 425, 535, 720]
    colors = [(22, 26, 77), (66, 57, 149), (144, 102, 212), (252, 170, 161), (56, 58, 111)]
    rgb = np.dstack([np.interp(y, stops, c) for c in zip(*colors)])
    rgb += np.exp(-((x-370)**2+(y-286)**2)/44000)[..., None]*[32, 36, 41]
    img = Image.fromarray(rgb.clip(0, 255).astype("uint8")).resize((w*2, h*2))
    d = ImageDraw.Draw(img)
    rng = random.Random(142)
    for _ in range(168):
        a, b, r = rng.randrange(w*2), rng.randrange(960), rng.choice([1, 2, 3])
        d.ellipse((a-r, b-r, a+r, b+r), fill=rng.choice([WHITE, VIOLET, "#9c92da"]))
    mask = Image.new("L", img.size)
    m = ImageDraw.Draw(mask)
    m.ellipse((466, 302, 997, 833), 255)
    m.ellipse((596, 197, 1082, 683), 0)
    img.paste("#fff9de", (0, 0, w*2, h*2), mask)
    for layer, shade in enumerate(["#7054ac", "#4c418d", "#332e68", "#211f4e", "#111632"]):
        pts = []
        for i in range(0, w*2+1, 4):
            z = i / (w*2)
            v = (995 + layer*103 - 350*abs(z-.5)
                 + 55*math.sin(z*13+layer*5) + 22*math.sin(z*32+layer)
                 + 7*math.cos(z*114+layer) + rng.uniform(-4, 4))
            pts.append((i, int(v)))
        d.polygon(pts + [(w*2, h*2), (0, h*2)], fill=shade)
        if layer >= 2:
            for a, b in pts[::2]:
                k = rng.randrange(7, 12+layer*10)
                d.polygon([(a-k//5, b+6), (a, b-k), (a+k//5, b+6)], fill=shade)
    mask = Image.new("L", img.size)
    ImageDraw.Draw(mask).ellipse((2, 2, w*2-2, h*2-2), fill=255)
    img.putalpha(mask)
    return img.resize((w, h), Image.Resampling.LANCZOS)


def sparkle(x, y, r, color):
    pen.polygon([(x, y-r), (x+r*.21, y-r*.2), (x+r*.78, y), (x+r*.21, y+r*.2),
                 (x, y+r), (x-r*.21, y+r*.2), (x-r*.78, y), (x-r*.21, y-r*.2)], color)


def hero(t, final):
    dx = round(60*(1-ease(t, 0, 1.2)))
    y = 166 + round(8*math.sin(.95*t))
    frame.paste(art, (1045+dx, y), art)
    for i, (x, v) in enumerate([(1130, 265), (1620, 394), (1450, 347), (1692, 213), (1230, 475)]):
        sparkle(x+dx, y+v-166, 14+8*math.sin(2*t+i), WHITE)
    x = 110
    mono(x, 283, "OMEGA   /   TIRION   /   GEMINI", 31, TEAL)
    label(x, 433, "One plan." if final else "Night Shift", 122 if final else 133, WHITE, "-Bold")
    label(x, 581, "One commit." if final else "Test Watch", 115 if final else 126, VIOLET, "-Bold")
    if final:
        label(x, 734, "The agent recovered and verified the test.", 38)
        mono(x, 822, "evidence/recovery.txt", 33, TEAL)
    else:
        label(x, 731, "Can a test agent finish its work", 45)
        label(x, 793, "after we kill the process?", 45)


def heading(k, title, sub, t):
    y = round(30*(1-ease(t, 0, .7)))
    mono(110, 194+y, k, 28, TEAL)
    label(106, 298+y, title, 76, WHITE, "-Bold")
    label(110, 398+y, sub, 37, MUTED)


def plan_scene(t):
    heading("01   /   COVERAGE PLANNER", "Find a missing test.",
            "The planner spots an uncovered branch. What happens with zero items?", t)
    box(110, 495, 815, 365)
    mono(155, 559, "sample/parcel.py", 31)
    pen.line((110, 620, 925, 620), LINE, 2)
    if t >= 1.2:
        box(137, 655, int(2+754*ease(t, 1.2, .75)), 74, "#282755", None, 8)
    for j in range(2):
        mono(158, 691+82*j, str(lineno+1+j), 32)
        mono(160, 691+82*j, source[lineno+j], 42, [VIOLET, WHITE][j])
    box(975, 495, 835, 365)
    mono(1020, 559, "Selected case", 31)
    mono(1760, 559, plan["caseId"], 30, TEAL, "rm")
    pen.line((975, 620, 1810, 620), LINE, 2)
    typed(1020, 698, "batch_count(0, 4)", 48, WHITE, t, 2.2, 10)
    if t >= 4.3:
        check(1045, 789)
        label(1090, 789, "Expected result", 36, MUTED)
        mono(1758, 789, "0", 47, TEAL, "rm")


def pipeline(t, interrupted):
    if interrupted:
        heading("02   /   RECOVERY TEST", "Stop the agent during an edit.",
                "Omega saves the plan before the executor starts writing the test.", t)
    else:
        heading("03   /   OMEGA RESUME", "Continue from the checkpoint.",
                "The new process picks up the edit. The planner runs only once.", t)
    status = t > 4.2 if interrupted else t < 1.4
    active = CORAL if status else VIOLET
    for i, title in enumerate(["Input", "Plan", "Edit", "Verify"]):
        x = 110+i*445
        if i:
            pen.line((x-84, 604, x, 604), LINE, 5)
            if i < 3:
                r = ease(t, (i-1)*1.15 if interrupted else .5+(i-1)*.95, 1)
                pen.line((x-84, 604, x-84+84*r, 604), TEAL, 5)
        done = i < 2 and (not interrupted or t >= i*1.15)
        edit = i == 2 and (not interrupted or t > 2.2)
        tone = TEAL if done else active if edit else MUTED
        box(x, 495, 365, 217, "#202442" if edit else CARD, tone if edit or done else LINE)
        label(x+34, 563, title, 46, WHITE if done or edit else MUTED, "-Bold")
        if done:
            check(x+307, 564)
        if edit:
            dot(x+306, 564, 12+int(3*math.sin(5*t)), active)
        mono(x+34, 650, "Saved" if done else ("Interrupted" if status else "Running") if edit else "Waiting", 31, tone)
    box(110, 768, 1700, 130, DEEP)
    if interrupted:
        if t < 4.2:
            s = f'{timecode(plan)} UTC    omega.checkpoint     input, plan saved'
            mono(162, 834, s, 34, TEAL)
        else:
            typed(162, 834, f'SIGKILL    Killed PID {first["pid"]} during edit.', 38, CORAL, t, 4.2, 33)
    else:
        typed(162, 834, f'{timecode(resume)} UTC    PID {second["pid"]}    omega.resume    next = edit', 36, TEAL, t, .25, 29)


def tirion(t):
    heading("04   /   TEST EXECUTOR", "Write the regression test.",
            "The executor asks Tirion to cover the empty batch with Gemini Flash-Lite.", t)
    box(110, 492, 1700, 391, DEEP)
    dot(161, 553, 9, TEAL)
    mono(191, 553, "Tirion", 32, WHITE)
    mono(1755, 553, second["model"], 30, VIOLET, "rm")
    pen.line((110, 611, 1810, 611), LINE, 2)
    a = by_name["tirion.started"]
    mono(160, 681, timecode(a)+" UTC", 31)
    mono(475, 681, a["event"], 33, WHITE)
    mono(1756, 681, "attempt 01", 31, VIOLET, "rm")
    box(160, 740, 1596, 9, LINE, None, 4)
    box(160, 740, max(9, 1596*ease(t, .55, 3.2)), 9, TEAL, None, 4)
    if t > 3.75:
        mono(160, 814, timecode(out)+" UTC", 31)
        typed(475, 814, out["file"], 37, TEAL, t, 3.75, 30)
        if t >= 4.9:
            check(1723, 814)


def results(t):
    heading("05   /   PYTEST", "Check the test and the coverage.",
            "The suite passes. Combined statement and branch coverage gains eight points.", t)
    box(110, 475, 1700, 430)
    x, y, r = 401, 691, 155
    pen.ellipse((x-r, y-r, x+r, y+r), outline=LINE, width=24)
    p = test["before"] + (test["after"]-test["before"])*ease(t, 1.6, 2)
    for n, c in [(p, TEAL), (test["before"], VIOLET)]:
        pen.arc((x-r, y-r, x+r, y+r), -90, -90+3.6*n, c, 24)
    label(x, y, f"{round(p)}%", 74, WHITE, "-Bold", "mm")
    for j, (k, v, col) in enumerate([("Baseline", f'{test["before"]}%', VIOLET),
                                      ("After edit", f'{test["after"]}%', TEAL),
                                      ("pytest", test["summary"], TEAL),
                                      ("Local commit", test["commit"][:12], WHITE)]):
        yy = 555+j*91
        label(711, yy, k, 36, MUTED)
        if t >= [0, 3.25, 1, 4.5][j]:
            mono(1710, yy, v, 39, col, "rm")
        if j < 3:
            pen.line((710, yy+48, 1710, yy+48), LINE, 2)


def audit(t):
    heading("06   /   RECOVERY LOG", "Trace the same job across two runs.",
            "One job was verified. The SonarQube gate was unconfigured.", t)
    box(110, 476, 1700, 445, DEEP)
    for i, e in enumerate([first, plan, second, resume, test, events[-1]]):
        if t < i*.76:
            continue
        v = [f'PID {first["pid"]}', plan["caseId"], f'PID {second["pid"]}',
             "next = edit", test["summary"], "1 verified, 0 failed"][i]
        yy = 541+i*63
        mono(157, yy, timecode(e)+" UTC", 31)
        mono(519, yy, e["event"], 33, VIOLET if i < 3 else TEAL)
        mono(1750, yy, v, 32, WHITE, "rm")


chapters = [0, 7, 16, 25, 34, 43, 53, 61, SECONDS]


def draw(t):
    global frame, pen
    frame = bg.copy()
    pen = ImageDraw.Draw(frame)
    i = sum(t >= s for s in chapters)-1
    a, b = chapters[i:i+2]
    q = t-a
    if i in [0, 7]:
        hero(q, i == 7)
    elif i == 1:
        plan_scene(q)
    elif i in [2, 3]:
        pipeline(q, i == 2)
    elif i == 4:
        tirion(q)
    elif i == 5:
        results(q)
    else:
        audit(q)
    alpha = min(ease(q, 0, .38) if i else 1, ease(b-t, 0, .32) if i != 7 else 1)
    if alpha < 1:
        frame = Image.blend(bg, frame, alpha)
        pen = ImageDraw.Draw(frame)
    dot(132, 81, 23, VIOLET)
    dot(142, 73, 20, "#0b0f22")
    label(181, 81, "Night Shift", 35, WHITE, "-Bold")
    mono(1810, 81, "RECOVERY REPLAY   /   EDITED TIMING", 26, MUTED, "rm")
    for left, right in zip(chapters, chapters[1:]):
        x = 110+left*25
        w = (right-left)*25-7
        box(x, 976, w, 7, LINE, None, 3)
        if t >= left:
            box(x, 976, max(6, min(w, (t-left)*25)), 7, TEAL, None, 3)
    return frame


def score(path):
    """A soft electric piano motif with a pause at the interruption."""
    rate = 48000
    mix = np.zeros((SECONDS * rate, 2))

    def note(at, pitch, length, level, pan, decay):
        n = round(at*rate)
        u = np.arange(min(len(mix)-n, round(length*rate)))/rate
        angle = 2*math.pi*u*440*2**((pitch-69)/12)
        env = np.minimum(1, u/.025) * np.exp(-u/decay) * np.minimum(1, (length-u)/.4)
        signal = np.sin(angle+.32*np.exp(-u*4)*np.sin(angle*2)) + .12*np.sin(angle*2.003)
        mix[n:n+len(u)] += (env*signal*level)[:, None]*np.array([1-pan, 1+pan])

    chords = [(38, 57, 61, 64, 66), (33, 52, 59, 61, 64),
              (35, 54, 57, 62, 66), (31, 50, 57, 59, 62)]
    for bar in range(17):
        chord = chords[bar % 4]
        start = bar*4
        if bar == 5:
            continue
        for i, key in enumerate(chord):
            note(start+.055*i, key, 4.8, .36 if not i else .14, (i-2)*.09, 1.9)
        for i, key in enumerate([3, 4, 2, 1, 3, 2]):
            note(start+[0, .75, 1.5, 2.5, 3, 3.5][i], chord[key]+12,
                 1.9, .105 if i % 3 == 0 else .06, .26*(-1)**i, .48)
    for t, key in [(20.2, 45), (26.5, 78), (37.8, 76), (46.5, 78), (46.8, 81), (61, 74)]:
        note(t, key, 2, .18, 0, .65)
    delay = int(rate*.375)
    mix[delay:] += .18*mix[:-delay, ::-1]
    mix[-3*rate:] *= np.linspace(1, 0, 3*rate)[:, None]
    with wave.open(str(path), "wb") as f:
        f.setparams((2, 2, rate, 0, "NONE", ""))
        f.writeframes((mix * (9000 / np.abs(mix).max())).astype("<i2").tobytes())


if __name__ == "__main__":
    bg, art = sky(), landscape()
    sheet = Image.new("RGB", (1120, 315*5))
    for i, t in enumerate([4, 13, 19, 23, 30, 40, 50, 58, 64, 66]):
        sheet.paste(draw(t).resize((560, 315), Image.Resampling.LANCZOS), (i%2*560, i//2*315))
    sheet.save("demo/preview.jpg", quality=95)
    draw(4).save("demo/cover.png")
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp)/"music.wav"
        score(wav)
        args = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
                "-r", str(FPS), "-i", "-", "-i", str(wav), "-c:v", "libx264",
                "-threads", "3", "-preset", "veryfast", "-crf", "16",
                "-vf", "scale=out_color_matrix=bt709", "-pix_fmt", "yuv420p",
                "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
                "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "demo/night-shift.mp4"]
        with subprocess.Popen(args, stdin=subprocess.PIPE) as process:
            for n in range(SECONDS*FPS):
                if n % (10*FPS) == 0:
                    print("Seconds rendered", n//FPS, flush=True)
                process.stdin.write(draw(n/FPS).tobytes())
        if process.returncode:
            raise SystemExit(process.returncode)
