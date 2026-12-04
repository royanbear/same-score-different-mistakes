#!/usr/bin/env python3
"""Validate the Boxer integration against the frozen exports.

    python3 tools/boxer/validate_boxer.py              # data checks (Python only, ~10 s)
    python3 tools/boxer/validate_boxer.py --browser    # + run the evaluation tasks in the real Boxer UI
    python3 tools/boxer/validate_boxer.py --browser --screenshots DIR

Data checks (per dataset): 10,000 records in the original order; unique stable sample IDs;
recorded labels, both models' predictions and confidences equal to predictions.json; image
tiles pixel-identical to sprite.png; matching IDs in results.csv and features.csv; manifest
schema; no correctness-group, audit or training-manipulation fields; set results computed from
the converted CSVs equal to those computed from the JSON; the pinned Boxer build is intact.

Browser checks drive headless Chrome/Chromium through the Chrome DevTools Protocol (no extra
packages): real clicks in Boxer's own controls, counts read from Boxer's Selection History table,
and every resulting set mapped back to sample IDs and compared with the JSON.

The EXPECTED numbers below are test fixtures (the project's frozen results); they are never
used by the dashboard or by Boxer.
"""
from __future__ import annotations

import argparse
import base64
import csv
import json
import os
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from boxer_common import (BUILD_FILES, CLASSIFIER_COLUMNS, DATASETS, DEFAULT_HOST, DEFAULT_PORT,  # noqa: E402
                          EXPORTS_DIR, SITE_DIR, UPSTREAM, boxer_installed, dataset_url, read_json)

# Test fixtures: frozen results (README "Current Results"). Keys: A wrong, B wrong, both wrong,
# only A correct (= B wrong − A wrong), only B correct (= A wrong − B wrong), union, xor.
EXPECTED = {
    "fmnist_natural": {"a_wrong": 984, "b_wrong": 1095, "both_wrong": 631, "only_a_correct": 464,
                       "only_b_correct": 353, "at_least_one_wrong": 1448, "exactly_one_wrong": 817},
    "mnist_diagnostic": {"a_wrong": 116, "b_wrong": 388, "both_wrong": 57, "only_a_correct": 331,
                         "only_b_correct": 59, "at_least_one_wrong": 447, "exactly_one_wrong": 390,
                         "class7_a_wrong_b_right": 31},
}
LEAK_TERMS = ("group", "both_wrong", "both_correct", "only_a", "only_b", "audit", "manipul",
              "flip", "removed", "weak", "planted", "diagnostic_note")
RESULTS_HEADER = ["id", "actual", *CLASSIFIER_COLUMNS.values()]
FEATURES_HEADER = ["id", "sample_id", "test_index", "confidence_A", "confidence_B", "image"]


class Report:
    def __init__(self, verbose=True):
        self.rows, self.verbose = [], verbose

    def check(self, name, ok, detail=""):
        self.rows.append((name, bool(ok), detail))
        if self.verbose or not ok:
            print(f"  {'✓' if ok else '✗'} {name}{(': ' + detail) if detail else ''}")
        return ok

    @property
    def ok(self):
        return all(r[1] for r in self.rows)


def json_sets(records):
    a = {r["id"] for r in records if r["predA"] != r["label"]}
    b = {r["id"] for r in records if r["predB"] != r["label"]}
    return {"a_wrong": a, "b_wrong": b, "both_wrong": a & b, "only_a_correct": b - a,
            "only_b_correct": a - b, "at_least_one_wrong": a | b, "exactly_one_wrong": a ^ b,
            "class7_a_wrong_b_right": {r["id"] for r in records if r["label"] == 7 and r["predA"] != 7 and r["predB"] == 7}}


# ---------------------------------------------------------------------------------------------
# Data validation (no browser)
# ---------------------------------------------------------------------------------------------
def validate_dataset(ds: str, rep: Report):
    from PIL import Image
    payload = read_json(EXPORTS_DIR / ds / "predictions.json")
    names = [str(c) for c in payload["meta"]["class_names"]]
    recs = payload["records"]
    out = SITE_DIR / "data" / ds
    rep.check(f"{ds}: converted files exist", all((out / f).is_file() for f in ("results.csv", "features.csv", "manifest.json")))
    with open(out / "results.csv", newline="", encoding="utf-8") as f:
        res = list(csv.reader(f))
    with open(out / "features.csv", newline="", encoding="utf-8") as f:
        feat = list(csv.reader(f))
    manifest = read_json(out / "manifest.json")

    rep.check(f"{ds}: results.csv header", res[0] == RESULTS_HEADER, ",".join(res[0]))
    rep.check(f"{ds}: features.csv header", feat[0] == FEATURES_HEADER, ",".join(feat[0]))
    res, feat = res[1:], feat[1:]
    rep.check(f"{ds}: exactly 10,000 records", len(res) == 10000 == len(feat) == len(recs), f"{len(res):,} / {len(feat):,}")
    ids = [r[0] for r in res]
    rep.check(f"{ds}: unique stable sample IDs", len(set(ids)) == len(ids))
    rep.check(f"{ds}: original record order and IDs", ids == [r["id"] for r in recs])
    rep.check(f"{ds}: same IDs in results.csv and features.csv (row by row)", ids == [r[0] for r in feat])
    rep.check(f"{ds}: recorded labels", all(row[1] == names[r["label"]] for row, r in zip(res, recs)))
    rep.check(f"{ds}: Model A predictions", all(row[2] == names[r["predA"]] for row, r in zip(res, recs)))
    rep.check(f"{ds}: Model B predictions", all(row[3] == names[r["predB"]] for row, r in zip(res, recs)))
    rep.check(f"{ds}: sample_id and test_index", all(row[1] == r["id"] and int(row[2]) == r["index"] for row, r in zip(feat, recs)))
    rep.check(f"{ds}: confidence_A / confidence_B equal cA / cB",
              all(float(row[3]) == float(r["cA"]) and float(row[4]) == float(r["cB"]) for row, r in zip(feat, recs)))
    rep.check(f"{ds}: confidences within [0, 1]", all(0 <= float(row[3]) <= 1 and 0 <= float(row[4]) <= 1 for row in feat))

    # Images: each referenced file exists and equals the sprite tile at index.
    bad = 0
    with Image.open(EXPORTS_DIR / ds / "sprite.png") as sprite:
        sprite.load()
        for row, r in zip(feat, recs):
            rel = row[5]
            i = r["index"]
            if rel != f"img/{ds}/{i:05d}.png" or not (SITE_DIR / rel).is_file():
                bad += 1
                continue
            with Image.open(SITE_DIR / rel) as tile:
                ref = sprite.crop(((i % 100) * 28, (i // 100) * 28, (i % 100) * 28 + 28, (i // 100) * 28 + 28))
                if tile.size != (28, 28) or tile.convert(ref.mode).tobytes() != ref.tobytes():
                    bad += 1
    rep.check(f"{ds}: 10,000 images map to the correct sprite tiles (pixel-identical)", bad == 0, f"{bad} mismatches" if bad else "")

    m_ok = (manifest.get("classes") == names and manifest.get("classifiers") == list(CLASSIFIER_COLUMNS.values())
            and set(manifest.get("features", {})) == set(FEATURES_HEADER[1:])
            and all(manifest["features"][k].get("type") == "ratio" and manifest["features"][k].get("bounds") == [0.0, 1.0]
                    for k in ("confidence_A", "confidence_B")))
    rep.check(f"{ds}: manifest (classes, two classifiers, features, confidence bounds)", m_ok)
    text = (json.dumps(manifest) + ",".join(RESULTS_HEADER + FEATURES_HEADER)).lower()
    leaks = [t for t in LEAK_TERMS if t in text]
    rep.check(f"{ds}: no correctness-group, audit or manipulation fields", not leaks, ",".join(leaks))
    rep.check(f"{ds}: audit file not converted", not any("audit" in p.name for p in out.iterdir()))

    # Sets as Boxer will compute them (from the converted CSV) vs. from the JSON.
    lab = {row[0]: row[1] for row in res}
    a = {row[0] for row in res if row[2] != row[1]}
    b = {row[0] for row in res if row[3] != row[1]}
    seven = names[7]
    from_csv = {"a_wrong": a, "b_wrong": b, "both_wrong": a & b, "only_a_correct": b - a, "only_b_correct": a - b,
                "at_least_one_wrong": a | b, "exactly_one_wrong": a ^ b,
                "class7_a_wrong_b_right": {i for i in a - b if lab[i] == seven}}
    truth = json_sets(recs)
    for key, exp in EXPECTED[ds].items():
        got = from_csv[key]
        rep.check(f"{ds}: {key.replace('_', ' ')} = {exp:,}", len(got) == exp and got == truth[key],
                  f"converted {len(got):,}, JSON {len(truth[key]):,}")


def validate_all(verbose=True) -> bool:
    rep = Report(verbose)
    rep.check(f"Boxer build {UPSTREAM['build_commit'][:7]} installed and unmodified ({len(BUILD_FILES)} files)", boxer_installed())
    for ds in DATASETS:
        validate_dataset(ds, rep)
    n_ok = sum(r[1] for r in rep.rows)
    print(f"  {'✓' if rep.ok else '✗'} data validation: {n_ok}/{len(rep.rows)} checks passed")
    return rep.ok


# ---------------------------------------------------------------------------------------------
# Browser validation: minimal Chrome DevTools Protocol client (stdlib only)
# ---------------------------------------------------------------------------------------------
class WebSocket:
    """Just enough RFC 6455 for CDP: masked text frames out, (fragmented) frames in."""

    def __init__(self, url):
        assert url.startswith("ws://")
        hostport, path = url[5:].split("/", 1)
        host, port = hostport.split(":")
        self.sock = socket.create_connection((host, int(port)), timeout=120)
        key = base64.b64encode(os.urandom(16)).decode()
        self.sock.sendall((f"GET /{path} HTTP/1.1\r\nHost: {hostport}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                           f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode())
        resp = b""
        while b"\r\n\r\n" not in resp:
            resp += self.sock.recv(4096)
        if b" 101 " not in resp.split(b"\r\n")[0]:
            raise RuntimeError(f"WebSocket handshake failed: {resp[:200]!r}")
        self.buf = resp.split(b"\r\n\r\n", 1)[1]

    def _read(self, n):
        while len(self.buf) < n:
            chunk = self.sock.recv(1 << 16)
            if not chunk:
                raise ConnectionError("WebSocket closed")
            self.buf += chunk
        out, self.buf = self.buf[:n], self.buf[n:]
        return out

    def send(self, text):
        data = text.encode()
        head = bytes([0x81])
        n = len(data)
        head += bytes([0x80 | n]) if n < 126 else (bytes([0x80 | 126]) + struct.pack(">H", n) if n < 65536
                                                   else bytes([0x80 | 127]) + struct.pack(">Q", n))
        mask = os.urandom(4)
        self.sock.sendall(head + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))

    def recv(self):
        parts = []
        while True:
            b0, b1 = self._read(2)
            op, n = b0 & 0x0F, b1 & 0x7F
            n = struct.unpack(">H", self._read(2))[0] if n == 126 else struct.unpack(">Q", self._read(8))[0] if n == 127 else n
            payload = self._read(n)
            if op == 0x9:      # ping → pong
                self.sock.sendall(bytes([0x8A, 0x80]) + os.urandom(4))
                continue
            if op == 0x8:
                raise ConnectionError("WebSocket closed by browser")
            parts.append(payload)
            if b0 & 0x80:
                return b"".join(parts).decode()


class Page:
    def __init__(self, ws_url):
        self.ws, self.next_id, self.exceptions, self.dialogs = WebSocket(ws_url), 0, [], []
        for m in ("Runtime.enable", "Page.enable"):
            self.send(m)
        self.send("Emulation.setDeviceMetricsOverride", {"width": 1600, "height": 1000, "deviceScaleFactor": 1, "mobile": False})

    def send(self, method, params=None):
        self.next_id += 1
        my = self.next_id
        self.ws.send(json.dumps({"id": my, "method": method, "params": params or {}}))
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get("method") == "Page.javascriptDialogOpening":   # e.g. Focus Item's alert("no selection")
                self.dialogs.append(msg["params"].get("message"))
                self.next_id += 1
                self.ws.send(json.dumps({"id": self.next_id, "method": "Page.handleJavaScriptDialog", "params": {"accept": True}}))
            if msg.get("method") == "Runtime.exceptionThrown":
                d = msg["params"]["exceptionDetails"]
                self.exceptions.append((d.get("exception") or {}).get("description", d.get("text")))
            if msg.get("id") == my:
                if "error" in msg:
                    raise RuntimeError(f"{method}: {msg['error']}")
                return msg.get("result", {})

    def js(self, expr):
        r = self.send("Runtime.evaluate", {"expression": expr, "awaitPromise": True, "returnByValue": True})
        if "exceptionDetails" in r:
            d = r["exceptionDetails"]
            raise RuntimeError(f"JS error in {expr[:90]}…: {(d.get('exception') or {}).get('description', d.get('text'))}")
        return r["result"].get("value")

    def wait(self, ms):
        time.sleep(ms / 1000)

    def mouse(self, type_, x, y, button="left", buttons=0):
        p = {"type": type_, "x": x, "y": y}
        if type_ != "mouseMoved":
            p.update(button=button, clickCount=1, buttons=buttons)
        self.send("Input.dispatchMouseEvent", p)

    def click_at(self, x, y, button="left"):
        self.mouse("mouseMoved", x, y)
        self.mouse("mousePressed", x, y, button, 1 if button == "left" else 2)
        self.mouse("mouseReleased", x, y, button)
        self.wait(250)

    def click(self, element_expr, button="left"):
        """Real mouse click at the center of the element returned by a JS expression."""
        pt = self.js(f"(()=>{{const e=({element_expr}); if(!e) return null; e.scrollIntoView({{block:'center',inline:'center'}});"
                     f"const r=e.getBoundingClientRect(); return [r.left+r.width/2, r.top+r.height/2];}})()")
        if not pt:
            raise RuntimeError(f"Element not found: {element_expr[:120]}")
        self.click_at(pt[0], pt[1], button)

    def key(self, key, code, vk):
        for t in ("keyDown", "keyUp"):
            self.send("Input.dispatchKeyEvent", {"type": t, "key": key, "code": code, "windowsVirtualKeyCode": vk})
        self.wait(200)

    def screenshot(self, path):
        data = self.send("Page.captureScreenshot", {"format": "png"})["data"]
        Path(path).write_bytes(base64.b64decode(data))


def native_prefix():
    """On Apple silicon, an x86_64 Python (Rosetta) would start Chrome under Rosetta too, which is
    very slow; start it natively instead."""
    if sys.platform == "darwin" and shutil.which("arch"):
        try:
            out = subprocess.run(["sysctl", "-n", "sysctl.proc_translated"], capture_output=True, text=True, timeout=5).stdout
            if out.strip() == "1":
                return ["arch", "-arm64"]
        except (OSError, subprocess.SubprocessError):
            pass
    return []


def find_chrome(explicit=None):
    cands = [explicit, os.environ.get("CHROME"),
             "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
             "/Applications/Chromium.app/Contents/MacOS/Chromium",
             "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
             r"C:\Program Files\Google\Chrome\Application\chrome.exe",
             r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
             r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"]
    cands += [shutil.which(n) for n in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome", "msedge")]
    return next((c for c in cands if c and Path(c).exists()), None)


# JS helpers injected into the Boxer page. They only locate elements and read Boxer's state.
HELPERS = r"""
window.__bx = {
  S: () => document.getElementById('app').__vue__.$store,
  card: (t) => [...document.querySelectorAll('.card')].find(c => c.innerText.includes(t)),
  btn: (t) => [...document.querySelectorAll('button, .v-btn')].find(b => b.innerText.trim() === t),
  history: () => [...document.querySelectorAll('.table-container tbody tr')].map(tr => [...tr.cells].map(c => c.innerText.trim()))
                  .filter(r => r.length >= 3).map(r => ({id: +r[0], size: +r[1].replace(/,/g, ''), description: r[2]})),
  row: (id) => [...document.querySelectorAll('.table-container tbody tr')].find(tr => tr.cells[0]?.innerText.trim() === String(id))?.cells[2],
  perfHandle: (clf, wrong) => [...__bx.card('Performance (Overall)').querySelectorAll('circle')].find(e => e.__data__ === clf &&
                  e.__on?.some(o => o.type === 'click') && getComputedStyle(e).fill === (wrong ? 'rgb(253, 219, 199)' : 'rgb(209, 229, 240)')),
  classBar: (name) => [...__bx.card('Histogram (ClassDistribution)').querySelectorAll('rect')].find(e => e.__data__ === name && e.__on?.some(o => o.type === 'click')),
  ids: (hid) => { const s = __bx.S().state; const sel = s.selectionHistory.find(h => h.id === hid);
                  return [...sel.instances].map(k => s.chosenDataset.instances[k].features.sample_id); },
  menuItem: (t) => [...document.querySelectorAll('.menuable__content__active .v-list-item')].find(i => i.innerText.trim() === t),
};
"""


def run_browser(chrome, base, shots: Path | None) -> Report:
    rep = Report()
    tmp = tempfile.mkdtemp(prefix="boxer-validate-")
    proc = subprocess.Popen([*native_prefix(), chrome, "--headless=new", "--remote-debugging-port=0", f"--user-data-dir={tmp}",
                             "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "about:blank"],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        port_file = Path(tmp) / "DevToolsActivePort"
        for _ in range(600):   # up to 60 s (first start of a fresh profile can be slow)
            if port_file.is_file() and port_file.read_text().strip():
                break
            if proc.poll() is not None:
                raise RuntimeError("Chrome exited during start-up; try --chrome with another browser.")
            time.sleep(0.1)
        else:
            raise RuntimeError("Chrome did not open its DevTools port within 60 s.")
        dport = int(port_file.read_text().split()[0])
        req = urllib.request.Request(f"http://127.0.0.1:{dport}/json/new?about:blank", method="PUT")
        target = json.loads(urllib.request.urlopen(req, timeout=10).read())
        p = Page(target["webSocketDebuggerUrl"])
        _browser_tasks(p, base, rep, shots)
        rep.check("no uncaught exceptions in Boxer during the tasks", not p.exceptions, "; ".join(map(str, p.exceptions[:2])))
        rep.check("no native alert dialogs during the documented workflow", not p.dialogs, "; ".join(map(str, p.dialogs[:3])))
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()
        shutil.rmtree(tmp, ignore_errors=True)
    return rep


def _browser_tasks(p: Page, base: str, rep: Report, shots):
    p.send("Page.navigate", {"url": base})
    up = p.js("(async()=>{for(let i=0;i<300;i++){if(document.getElementById('app')?.__vue__?.$store) return true;"
              "await new Promise(r=>setTimeout(r,100));} return false;})()")
    rep.check("Boxer application starts", up)
    p.wait(2500)
    p.js(HELPERS)
    if p.js("!!document.querySelector('.swal2-confirm')"):   # default example dataset could not be fetched (offline)
        p.click("document.querySelector('.swal2-confirm')")
        print("  · Boxer's default example dataset could not be fetched (no internet); dismissed its alert")

    for n, ds in enumerate(DATASETS):
        recs = read_json(EXPORTS_DIR / ds / "predictions.json")["records"]
        names = [str(c) for c in read_json(EXPORTS_DIR / ds / "predictions.json")["meta"]["class_names"]]
        truth = json_sets(recs)
        url = base + f"data/{ds}/"
        # Load through Boxer's own dialog.
        p.click("__bx.btn('add')")
        p.wait(500)
        p.click("[...document.querySelectorAll('label')].find(l=>l.textContent.includes('Enter Custom Dataset URL')).parentElement.querySelector('input')")
        p.send("Input.insertText", {"text": url})
        p.click("[...document.querySelectorAll('.v-dialog button')].find(b=>b.innerText.trim().toUpperCase()==='LOAD')")
        ok = p.js(f"(async()=>{{for(let i=0;i<300;i++){{const s=__bx.S().state; if(s.chosenDataset?.name==='{ds}' && "
                  f"Object.keys(s.chosenDataset.instances).length===10000) return true; await new Promise(r=>setTimeout(r,100));}} return false;}})()")
        p.key("Escape", "Escape", 27)
        p.wait(1200)
        info = p.js("(()=>{const s=__bx.S().state; return {type:s.datasetType, classes:s.chosenDataset.classes}})()")
        rep.check(f"{ds}: loads via 'Enter Custom Dataset URL' ({url})", ok and info["type"] == "discrete" and info["classes"] == names,
                  f"{info['type']}, {len(info['classes'])} classes")
        if n == 0:   # hide Boxer's automatic baseline classifiers (persists for later datasets in the tab)
            for name in ("Oracle", "Majority Classifier", "Random Classifier"):
                p.click("document.querySelector('.select_classifiers .multiselect__tags')")
                p.click(f"[...document.querySelectorAll('.select_classifiers .multiselect__option')].find(i=>i.innerText.trim()==={json.dumps(name)})")
            p.key("Escape", "Escape", 27)
        clfs = p.js("[...__bx.S().getters.filteredClassifiers]")
        rep.check(f"{ds}: 'Excluded classifiers' leaves only our two models", clfs == list(CLASSIFIER_COLUMNS.values()), ",".join(clfs))
        p.js("window.scrollTo(0,0)")

        def newest():
            return p.js("__bx.history()")[0]

        def same(hid, key):
            return set(p.js(f"__bx.ids({hid})")) == truth[key]

        def ensure_row(hid):
            if not p.js(f"!!__bx.row({hid})"):   # Boxer's history table pages 10 rows; show all
                p.click("document.querySelector('.table-container .v-data-footer .v-select .v-select__slot')")
                p.click("__bx.menuItem('All')")

        def first(hid):
            ensure_row(hid); p.click(f"__bx.row({hid})")

        def second(hid):
            ensure_row(hid); p.click(f"__bx.row({hid})", button="right")

        def op(sym):
            p.click(f"__bx.btn({json.dumps(sym)})"); p.wait(400)
            return newest()

        p.click("__bx.perfHandle('ModelA_CNN', true)"); hA = newest()
        rep.check(f"{ds}: Model A incorrect (click A's misclassified handle)", hA["size"] == len(truth["a_wrong"]) and same(hA["id"], "a_wrong"),
                  f"{hA['size']:,} \"{hA['description']}\"")
        p.click("__bx.perfHandle('ModelB_MLP', true)"); hB = newest()
        rep.check(f"{ds}: Model B incorrect", hB["size"] == len(truth["b_wrong"]) and same(hB["id"], "b_wrong"), f"{hB['size']:,}")
        for sym, f_, s_, key in (("∩", hA, hB, "both_wrong"), ("−", hA, hB, "only_b_correct"), ("−", hB, hA, "only_a_correct"),
                                 ("∪", hA, hB, "at_least_one_wrong"), ("⊕", hA, hB, "exactly_one_wrong")):
            first(f_["id"]); second(s_["id"])
            h = op(sym)
            exp = EXPECTED[ds][key]
            rep.check(f"{ds}: {sym} (s{f_['id']} first, s{s_['id']} second) → {key.replace('_', ' ')}",
                      h["size"] == exp and same(h["id"], key), f"{h['size']:,} \"{h['description']}\" (expected {exp:,})")
        if shots and n == 0:
            p.js("window.scrollTo(0,0)"); p.screenshot(shots / f"boxer_{ds}_set_operations.png")

        # Recorded class 7, then ∩ A wrong, then − B wrong.
        p.click(f"__bx.classBar({json.dumps(names[7])})"); hC = newest()
        cls = {r["id"] for r in recs if r["label"] == 7}
        rep.check(f"{ds}: recorded class '{names[7]}' (click its class bar)", hC["size"] == len(cls) and set(p.js(f"__bx.ids({hC['id']})")) == cls, f"{hC['size']:,}")
        first(hC["id"]); second(hA["id"]); hCA = op("∩")
        first(hCA["id"]); second(hB["id"]); hD = op("−")
        exp = len(truth["class7_a_wrong_b_right"])
        rep.check(f"{ds}: (class {names[7]} ∩ A wrong) − B wrong", hD["size"] == exp and same(hD["id"], "class7_a_wrong_b_right")
                  and (ds != "mnist_diagnostic" or hD["size"] == EXPECTED[ds]["class7_a_wrong_b_right"]), f"{hD['size']:,}")

        # Instance List and Focus Item through the Views menu, restricted to the selection.
        first(hD["id"])
        if n == 0:
            for view in ("Instance List", "Focus Item"):
                p.click("__bx.btn('Views')"); p.wait(400)
                p.click(f"[...document.querySelectorAll('.menuable__content__active .v-btn')].find(b=>b.innerText.trim().toLowerCase()==={json.dumps(view.lower())})")
                p.wait(1200)
        sel = truth["class7_a_wrong_b_right"]
        il = "__bx.card('InstanceList')"
        p.click(f"{il}.querySelector('.v-expansion-panel-header')") if not p.js(f"!!{il}.querySelector('.v-expansion-panel--active')") else None
        p.click(f"[...{il}.querySelectorAll('.v-radio')].find(r=>r.innerText.trim()==='first').querySelector('input')")
        p.wait(600)
        top = p.js(f"(()=>{{const c={il}; const th=[...c.querySelectorAll('thead th')].map(t=>t.innerText.trim()); const i=th.indexOf('sample_id');"
                   f"return [...c.querySelectorAll('tbody tr')].map(tr=>tr.cells[i].getAttribute('title'));}})()")
        rows_ok = bool(top) and all(t in sel for t in top[:min(len(sel), len(top))])
        rep.check(f"{ds}: Instance List 'sort by selection: first' puts selected sample_ids on top", rows_ok, ", ".join(top[:3]))
        fi = "__bx.card('Focus Item')"
        p.click(f"{fi}.querySelector('.v-expansion-panel-header')") if not p.js(f"!!{fi}.querySelector('#first-instance')") else None
        p.click(f"{fi}.querySelector('#first-instance')")
        seen = []
        for _ in range(len(sel) + 3):
            sid = p.js(f"({fi}.innerText.match(/(fmnist|mnist)-test-\\d{{5}}/)||[])[0]")
            if sid:
                seen.append(sid)
            p.click(f"[...{fi}.querySelectorAll('button')].find(b=>b.innerText.trim().toUpperCase()==='NEXT')")
        seen_set = set(seen)
        rep.check(f"{ds}: Focus Item 'Selection 1' steps through exactly the selected instances",
                  seen_set == sel, f"{len(seen_set)} visited of {len(sel)}")
        p.js(f"{fi}.scrollIntoView({{block:'start'}})"); p.wait(800)
        img = p.js(f"(async()=>{{let u=null; for(let k=0;k<40&&!(u&&u!=='none');k++){{const b={fi}.querySelector('.v-image__image');"
                   f"u=b?getComputedStyle(b).backgroundImage:null; await new Promise(r=>setTimeout(r,150));}}"
                   f"const m=u&&u.match(/url\\(\"?(.*?)\"?\\)/); if(!m) return null; const ok=await new Promise(r=>{{const i=new Image();"
                   f"i.onload=()=>r(i.naturalWidth===28&&i.naturalHeight===28); i.onerror=()=>r(false); i.src=m[1];}});"
                   f"return {{url:m[1], ok, sid:({fi}.innerText.match(/(fmnist|mnist)-test-\\d{{5}}/)||[])[0]}};}})()")
        idx = {r["id"]: r["index"] for r in recs}
        rep.check(f"{ds}: Focus Item shows the instance's original 28×28 image",
                  bool(img) and img["ok"] and img["url"].endswith(f"img/{ds}/{idx.get(img['sid'], -1):05d}.png"),
                  f"{img['sid']} → {img['url'].rsplit('/', 2)[-2:] if img else None}")
        if shots:
            p.screenshot(shots / f"boxer_{ds}_focus_item.png")

        # Confidence metadata: Feature Histogram (the default Histogram card) → Numeric → confidence_A.
        hc = "__bx.card('Histogram (')"
        if not p.js(f"!!{hc}.querySelector('.v-expansion-panel--active')"):
            p.click(f"{hc}.querySelector('.v-expansion-panel-header')")
        p.click(f"[...{hc}.querySelectorAll('.v-select')].find(s=>s.innerText.includes('Numeric')).querySelector('.v-select__slot')")
        p.click("__bx.menuItem('confidence_A')"); p.wait(1200)
        top_bin = p.js(f"(()=>{{const bins=[...{hc}.querySelectorAll('svg *')].filter(e=>e.__on?.some(o=>o.type==='click')&&Array.isArray(e.__data__)&&'x0' in e.__data__);"
                       f"const t=bins.reduce((a,b)=>(!a||b.__data__.x0>a.__data__.x0)?b:a,null); return t?[t.__data__.x0,t.__data__.x1]:null;}})()")
        p.click(f"[...{hc}.querySelectorAll('svg *')].filter(e=>e.__on?.some(o=>o.type==='click')&&Array.isArray(e.__data__)&&e.__data__.x0==={top_bin[0]})[0].querySelector('rect')")
        hBin = newest()
        in_bin = {r["id"] for r in recs if top_bin[0] <= r["cA"] <= top_bin[1]}   # top bin includes the maximum
        rep.check(f"{ds}: confidence_A bin [{top_bin[0]:.2f}, {top_bin[1]:.2f}] (click histogram bin)",
                  hBin["size"] == len(in_bin) and set(p.js(f"__bx.ids({hBin['id']})")) == in_bin, f"{hBin['size']:,}")
        first(hA["id"]); second(hBin["id"]); hX = op("∩")
        rep.check(f"{ds}: A wrong ∩ high confidence_A (confident Model A mistakes)",
                  set(p.js(f"__bx.ids({hX['id']})")) == truth["a_wrong"] & in_bin, f"{hX['size']:,}")
        # Neutral reset for the next dataset. Focus Item goes back to "All" first: in a Selection mode,
        # clearing the selection makes Boxer show a native alert("no selection").
        p.click(f"{fi}.querySelector('#all-instance')")
        p.click("__bx.btn('CLEAR BOTH')")
        p.click("__bx.btn('RESET HISTORY') || __bx.btn('Reset history')")
        rep.check(f"{ds}: Reset history returns to the original dataset only", [h["id"] for h in p.js("__bx.history()")] == [0])
        p.js("window.scrollTo(0,0)")
        # Collapse the histogram back to the class distribution for the next dataset.
        if not p.js(f"!!{hc}.querySelector('.v-expansion-panel--active')"):
            p.click(f"{hc}.querySelector('.v-expansion-panel-header')")
        p.click(f"[...{hc}.querySelectorAll('.v-radio')].find(r=>r.innerText.includes('ClassDistribution')).querySelector('input')")
        p.click(f"{hc}.querySelector('.v-expansion-panel-header')")
        p.wait(500)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--browser", action="store_true", help="also run the evaluation tasks in headless Chrome")
    ap.add_argument("--port", type=int, default=DEFAULT_PORT, help="Boxer server port (started temporarily if not running)")
    ap.add_argument("--chrome", help="path to Chrome/Chromium/Edge (default: auto-detect, or $CHROME)")
    ap.add_argument("--screenshots", type=Path, help="directory for screenshots of the browser run")
    args = ap.parse_args()

    print("Data validation")
    ok = validate_all(verbose=True)
    if args.browser:
        print("\nBrowser validation (original Boxer UI)")
        chrome = find_chrome(args.chrome)
        if not chrome:
            print("  ✗ Chrome/Chromium not found; pass --chrome PATH or set CHROME.")
            sys.exit(1)
        import serve_boxer
        server = None
        if not serve_boxer.probe(DEFAULT_HOST, args.port):
            if serve_boxer.port_in_use(DEFAULT_HOST, args.port):
                print(f"  ✗ Port {args.port} is used by another program; pass --port."); sys.exit(1)
            import functools
            server = serve_boxer.ThreadingHTTPServer((DEFAULT_HOST, args.port),
                                                     functools.partial(serve_boxer.BoxerHandler, directory=str(SITE_DIR)))
            server.verbose = False
            threading.Thread(target=server.serve_forever, daemon=True).start()
            print(f"  · started a temporary Boxer server on port {args.port}")
        if args.screenshots:
            args.screenshots.mkdir(parents=True, exist_ok=True)
        try:
            rep = run_browser(chrome, f"http://{DEFAULT_HOST}:{args.port}/", args.screenshots)
        finally:
            if server:
                server.shutdown()
        n_ok = sum(r[1] for r in rep.rows)
        print(f"  {'✓' if rep.ok else '✗'} browser validation: {n_ok}/{len(rep.rows)} checks passed")
        ok = ok and rep.ok
    print("\n" + ("✓ All checks passed." if ok else "✗ Some checks failed."))
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
