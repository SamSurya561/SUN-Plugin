/**
 * SUN Plugin — ExtendScript host functions for Premiere Pro.
 *
 * Loaded once by CEP (manifest <ScriptPath>). The panel calls these through
 * CSInterface.evalScript(). Every public function is named sun* and returns a
 * JSON string: { ok: true, ... } or { ok: false, error: "..." }.
 *
 * ExtendScript is ES3: no let/const, arrow functions, Array.map/indexOf or
 * native JSON — hence the small helpers below.
 */

/* ───────────────────────────── JSON (ES3) ───────────────────────────── */

var SUNJSON = (function () {
    function esc(s) {
        return '"' + String(s).replace(/[\\"\u0000-\u001f]/g, function (c) {
            var m = { '"': '\\"', "\\": "\\\\", "\n": "\\n", "\r": "\\r", "\t": "\\t" };
            return m[c] || "\\u" + ("0000" + c.charCodeAt(0).toString(16)).slice(-4);
        }) + '"';
    }
    function str(v) {
        var i, out, k;
        if (v === null || v === undefined) return "null";
        if (typeof v === "number") return isFinite(v) ? String(v) : "null";
        if (typeof v === "boolean") return String(v);
        if (typeof v === "string") return esc(v);
        if (v instanceof Array) {
            out = [];
            for (i = 0; i < v.length; i++) out.push(str(v[i]));
            return "[" + out.join(",") + "]";
        }
        if (typeof v === "object") {
            out = [];
            for (k in v) if (v.hasOwnProperty(k) && typeof v[k] !== "function" && v[k] !== undefined) out.push(esc(k) + ":" + str(v[k]));
            return "{" + out.join(",") + "}";
        }
        return "null";
    }
    return { stringify: str, parse: function (s) { return eval("(" + s + ")"); } };
})();

function _ok(o) { o = o || {}; o.ok = true; return SUNJSON.stringify(o); }
function _err(m) { return SUNJSON.stringify({ ok: false, error: String(m) }); }

/* ───────────────────────────── basics ───────────────────────────── */

var SUN_TICKS = 254016000000;
var SUN_BIN = "SUN Plugin";
var SUN_EPS = 0.0005;

function _seq() { return app.project ? app.project.activeSequence : null; }
function _time(sec) { var t = new Time(); t.seconds = sec; return t; }
function _fps(seq) { var tb = Number(seq.timebase); return tb > 0 ? SUN_TICKS / tb : 30; }
function _frame(seq) { return 1 / _fps(seq); }
function _snap(seq, sec) { var f = _fps(seq); return Math.round(sec * f) / f; }
function _seqEnd(seq) { return Number(seq.end) / SUN_TICKS; }
function _isVideo(clip) { return String(clip.mediaType) === "Video"; }
function _lower(s) { return String(s).toLowerCase().replace(/\\/g, "/"); }

function _each(coll, fn) {
    var n = coll.numItems !== undefined ? coll.numItems : (coll.numTracks !== undefined ? coll.numTracks : coll.length);
    for (var i = 0; i < n; i++) if (fn(coll[i], i) === false) return;
}

function _qeSeq() {
    try { app.enableQE(); return qe.project.getActiveSequence(); } catch (e) { return null; }
}

/** Selected track items, optionally only video. */
function _selection(seq, videoOnly) {
    var sel = seq.getSelection(), out = [];
    if (!sel) return out;
    for (var i = 0; i < sel.length; i++) {
        if (!sel[i] || !sel[i].start) continue;
        if (videoOnly && !_isVideo(sel[i])) continue;
        out.push(sel[i]);
    }
    return out;
}

/** Where a track item lives: { kind: "v"|"a", track: index } or null. */
function _locate(seq, clip) {
    var found = null, id = clip.nodeId;
    _each(seq.videoTracks, function (t, ti) {
        _each(t.clips, function (c) { if (c.nodeId === id) { found = { kind: "v", track: ti }; return false; } });
        if (found) return false;
    });
    if (found) return found;
    _each(seq.audioTracks, function (t, ti) {
        _each(t.clips, function (c) { if (c.nodeId === id) { found = { kind: "a", track: ti }; return false; } });
        if (found) return false;
    });
    return found;
}

/* ───────────────────────── tracks & free space ───────────────────────── */

function _trackFree(track, s, e) {
    var free = true;
    _each(track.clips, function (c) {
        if (c.start.seconds < e - SUN_EPS && c.end.seconds > s + SUN_EPS) { free = false; return false; }
    });
    return free;
}
function _locked(track) { try { return track.isLocked(); } catch (e) { return false; } }

function _addVideoTrack(seq) {
    var before = seq.videoTracks.numTracks, q = _qeSeq();
    if (!q) return false;
    try { q.addTracks(1, before, 0); } catch (e) {}
    return seq.videoTracks.numTracks > before;
}
function _addAudioTrack(seq) {
    var before = seq.audioTracks.numTracks, q = _qeSeq();
    if (!q) return false;
    try { q.addTracks(0, 0, 1, 1, before); } catch (e) {}
    return seq.audioTracks.numTracks > before;
}

/**
 * Pick a video track where [s, e) is empty. With onTop the track is above
 * everything that already occupies the range, so the new clip is visible and
 * never overwrites anything. Adds a track when none qualifies.
 */
function _freeVideoTrack(seq, s, e, onTop, minIndex) {
    var n = seq.videoTracks.numTracks, i, top = -1, idx = -1;
    minIndex = minIndex || 0;
    if (onTop) {
        for (i = 0; i < n; i++) if (!_trackFree(seq.videoTracks[i], s, e)) top = i;
        idx = Math.max(top + 1, minIndex);
        while (idx < n && _locked(seq.videoTracks[idx])) idx++;
    } else {
        for (i = minIndex; i < n; i++) if (!_locked(seq.videoTracks[i]) && _trackFree(seq.videoTracks[i], s, e)) { idx = i; break; }
        if (idx < 0) idx = n;
    }
    while (idx >= seq.videoTracks.numTracks) { if (!_addVideoTrack(seq)) return -1; }
    return idx;
}
function _freeAudioTrack(seq, s, e, minIndex) {
    var n = seq.audioTracks.numTracks, i, idx = -1;
    for (i = minIndex || 0; i < n; i++) if (!_locked(seq.audioTracks[i]) && _trackFree(seq.audioTracks[i], s, e)) { idx = i; break; }
    if (idx < 0) idx = n;
    while (idx >= seq.audioTracks.numTracks) { if (!_addAudioTrack(seq)) return -1; }
    return idx;
}

function _clipAt(track, start) {
    var hit = null;
    _each(track.clips, function (c) { if (Math.abs(c.start.seconds - start) < 0.02) { hit = c; return false; } });
    return hit;
}

/* ───────────────────────────── project items ───────────────────────────── */

function _walkItems(root, fn) {
    var stop = false;
    function walk(item) {
        if (stop || !item.children) return;
        for (var i = 0; i < item.children.numItems && !stop; i++) {
            var c = item.children[i];
            if (fn(c) === false) { stop = true; return; }
            if (c.type === 2 /* BIN */) walk(c);
        }
    }
    walk(root);
}
function _bin(name, parent) {
    parent = parent || app.project.rootItem;
    for (var i = 0; i < parent.children.numItems; i++) {
        var c = parent.children[i];
        if (c.type === 2 && c.name === name) return c;
    }
    return parent.createBin(name);
}
function _sunBin(sub) { var b = _bin(SUN_BIN); return sub ? _bin(sub, b) : b; }

function _findByPath(path) {
    var want = _lower(path), hit = null;
    _walkItems(app.project.rootItem, function (it) {
        if (it.type === 2) return;
        var p = "";
        try { p = it.getMediaPath(); } catch (e) {}
        if (p && _lower(p) === want) { hit = it; return false; }
    });
    return hit;
}
/** Import a file once; later calls reuse the existing project item. */
function _importItem(path, sub) {
    var f = new File(path);
    if (!f.exists) throw new Error("File not found: " + path);
    var it = _findByPath(f.fsName);
    if (it) return it;
    app.project.importFiles([f.fsName], true, _sunBin(sub), false);
    it = _findByPath(f.fsName);
    if (!it) throw new Error("Premiere could not import " + f.name);
    return it;
}
function _itemDuration(item) {
    try { return item.getOutPoint().seconds - item.getInPoint().seconds; } catch (e) { return 0; }
}
/** Source frame size from project metadata ("1920 x 1080 (1.0)"). */
function _itemSize(item) {
    try {
        var m = /VideoInfo>\s*(\d+)\s*x\s*(\d+)/.exec(item.getProjectMetadata());
        if (m) return { w: Number(m[1]), h: Number(m[2]) };
    } catch (e) {}
    return null;
}

/* ───────────────────────────── components ───────────────────────────── */

function _component(clip, matchName) {
    var hit = null;
    _each(clip.components, function (c) { if (c.matchName === matchName) { hit = c; return false; } });
    return hit;
}
function _motion(clip) { return _component(clip, "AE.ADBE Motion"); }
function _opacity(clip) { return _component(clip, "AE.ADBE Opacity"); }

function _setScale(clip, pct) {
    var m = _motion(clip);
    if (m) m.properties[1].setValue(pct, true);
}
function _fitClip(seq, clip, size, mode) {
    if (!size || !size.w || !size.h) return false;
    var sx = seq.frameSizeHorizontal / size.w, sy = seq.frameSizeVertical / size.h;
    _setScale(clip, (mode === "fit" ? Math.min(sx, sy) : Math.max(sx, sy)) * 100);
    return true;
}
/**
 * Blend Mode values. Premiere numbers its modes alphabetically (0-27); these
 * were confirmed in Premiere Pro 27 by exporting a test strip and matching
 * each result against the blend formulas. 18 is Normal.
 */
var SUN_BLEND = { darken: 3, hardlight: 8, lighten: 11, add: 14, multiply: 17, normal: 18, overlay: 19, screen: 22, softlight: 23 };
function _setBlend(clip, name) {
    var o = _opacity(clip);
    if (!o || SUN_BLEND[name] === undefined) return false;
    try { o.properties[1].setValue(SUN_BLEND[name], true); return true; } catch (e) { return false; }
}

/* ═══════════════════════════ STATUS ═══════════════════════════ */

function sunStatus() {
    try {
        if (!app.project) return _ok({ project: null });
        var s = _seq(), out = { project: app.project.name, sequence: null };
        if (s) {
            var sel = _selection(s, false), v = 0;
            for (var i = 0; i < sel.length; i++) if (_isVideo(sel[i])) v++;
            out.sequence = {
                name: s.name, id: s.sequenceID,
                width: s.frameSizeHorizontal, height: s.frameSizeVertical,
                fps: Math.round(_fps(s) * 1000) / 1000,
                duration: _seqEnd(s), playhead: s.getPlayerPosition().seconds,
                videoTracks: s.videoTracks.numTracks, audioTracks: s.audioTracks.numTracks,
                selected: sel.length, selectedVideo: v
            };
        }
        return _ok(out);
    } catch (e) { return _err(e); }
}

/* ═══════════════════════════ SMART PLACEMENT ═══════════════════════════ */

/**
 * Import a file and put it on the timeline in EMPTY space: a track that has
 * nothing in the clip's time range (a new track is added if needed). Existing
 * clips and audio are never overwritten.
 *
 * opts: { kind: "video"|"audio"|"mogrt", dur, w, h, fit, blend, center, span,
 *         start, onTop (default true), bin, opacity }
 */
function sunPlace(path, optsJson) {
    try {
        var seq = _seq();
        if (!seq) return _err("Open a sequence first.");
        var o = optsJson ? SUNJSON.parse(optsJson) : {};
        var play = seq.getPlayerPosition().seconds;
        var f = new File(path);
        if (!f.exists) return _err("File not found: " + path);
        var start, dur, idx, clip, track;

        if (o.kind === "mogrt") {
            dur = o.dur || 6;
            start = _snap(seq, o.start !== undefined && o.start !== null ? o.start : play);
            idx = _freeVideoTrack(seq, start, start + dur, true);
            if (idx < 0) return _err("No free video track and a new one could not be added.");
            var aIdx = _freeAudioTrack(seq, start, start + dur);
            clip = seq.importMGT(f.fsName, _time(start).ticks, idx, Math.max(0, aIdx));
            if (!clip) return _err("Premiere rejected this Motion Graphics template.");
            return _ok({ track: "V" + (idx + 1), start: start });
        }

        var item = _importItem(f.fsName, o.bin);
        dur = o.dur || _itemDuration(item) || 5;
        start = o.start !== undefined && o.start !== null ? o.start : play;
        if (o.center) start = Math.max(0, start - dur / 2);
        if (o.span) { start = 0; dur = Math.max(_seqEnd(seq), 10); }
        start = _snap(seq, start);

        if (o.kind === "audio") {
            idx = _freeAudioTrack(seq, start, start + dur);
            if (idx < 0) return _err("No free audio track and a new one could not be added.");
            seq.audioTracks[idx].overwriteClip(item, _time(start));
            return _ok({ track: "A" + (idx + 1), start: start });
        }

        // Video with embedded audio lands on V[n] + A[n]; require both free.
        var hasAudio = o.kind === "av";
        idx = _freeVideoTrack(seq, start, start + dur, o.onTop !== false);
        if (hasAudio) {
            var guard = 0;
            while (idx >= 0 && guard++ < 24 && idx < seq.audioTracks.numTracks && !_trackFree(seq.audioTracks[idx], start, start + dur)) {
                idx = _freeVideoTrack(seq, start, start + dur, false, idx + 1);
            }
            while (idx >= seq.audioTracks.numTracks) { if (!_addAudioTrack(seq)) break; }
        }
        if (idx < 0) return _err("No free video track and a new one could not be added.");
        track = seq.videoTracks[idx];
        track.overwriteClip(item, _time(start));
        clip = _clipAt(track, start);
        if (clip) {
            if (o.span || (o.dur && Math.abs((clip.end.seconds - clip.start.seconds) - dur) > 0.02)) {
                try { clip.end = _time(start + dur); } catch (e1) {}
            }
            if (o.fit) _fitClip(seq, clip, (o.w && o.h) ? { w: o.w, h: o.h } : _itemSize(item), o.fit);
            if (o.blend) _setBlend(clip, o.blend);
            if (o.opacity !== undefined && o.opacity !== null) { var op = _opacity(clip); if (op) op.properties[0].setValue(o.opacity, true); }
            if (o.name) { try { clip.name = o.name; } catch (e2) {} }
        }
        return _ok({ track: "V" + (idx + 1), start: start });
    } catch (e) { return _err(e); }
}

/** Import files into the project (no timeline placement). */
function sunImport(pathsJson, sub) {
    try {
        var paths = SUNJSON.parse(pathsJson), n = 0;
        for (var i = 0; i < paths.length; i++) { _importItem(paths[i], sub || "Downloads"); n++; }
        return _ok({ imported: n });
    } catch (e) { return _err(e); }
}

/* ═══════════════════════════ ADJUSTMENT LAYERS ═══════════════════════════ */

function _findAdjustmentItem() {
    var hit = null;
    _walkItems(app.project.rootItem, function (it) {
        if (it.type === 2) return;
        if (/adjustment layer|einstellungsebene|calque d'effets|capa de ajuste|livello di regolazione|調整レイヤー/i.test(it.name)) {
            var seqItem = false;
            try { seqItem = it.isSequence(); } catch (e) {}
            if (!seqItem) { hit = it; return false; }
        }
    });
    return hit;
}

var SUN_ADJ_TEMPLATE = "SUN Adjustment Layer Template";

/**
 * Write a tiny project that contains just an adjustment layer, so SUN can
 * bring one into any future project without the File > New menu.
 */
function _saveAdjTemplate(seq, s, e, savePath) {
    try {
        var seqId = seq.sequenceID, oldIn = seq.getInPoint(), oldOut = seq.getOutPoint();
        seq.setInPoint(s); seq.setOutPoint(e);
        var sub = seq.createSubsequence(true);
        try { seq.setInPoint(Number(oldIn)); seq.setOutPoint(Number(oldOut)); } catch (e0) {}
        if (!sub) return false;
        function prune(tracks, keepAdj) {
            _each(tracks, function (t) {
                var drop = [];
                _each(t.clips, function (c) { var a = false; try { a = keepAdj && c.isAdjustmentLayer(); } catch (e1) {} if (!a) drop.push(c); });
                for (var d = 0; d < drop.length; d++) { try { drop[d].remove(false, false); } catch (e2) {} }
            });
        }
        prune(sub.videoTracks, true); prune(sub.audioTracks, false);
        sub.name = SUN_ADJ_TEMPLATE;
        var f = new File(savePath);
        if (!f.parent.exists) f.parent.create();
        sub.exportAsProject(f.fsName);
        try { if (app.project.activeSequence.sequenceID !== seqId) app.project.openSequence(seqId); } catch (e3) {}
        try { app.project.deleteSequence(sub); } catch (e4) {}
        return f.exists;
    } catch (e) { return false; }
}

/** Merge touching/overlapping [s,e] ranges. */
function _mergeRanges(ranges, gap) {
    ranges.sort(function (a, b) { return a[0] - b[0]; });
    var out = [];
    for (var i = 0; i < ranges.length; i++) {
        var r = ranges[i], last = out.length ? out[out.length - 1] : null;
        if (last && r[0] <= last[1] + gap) last[1] = Math.max(last[1], r[1]);
        else out.push([r[0], r[1]]);
    }
    return out;
}

/**
 * mode: "selection" one layer covering each run of selected clips
 *       "each"      one layer per selected clip
 *       "sequence"  whole sequence
 *       "inout"     sequence in/out range
 *       "playhead"  5 seconds from the playhead
 * templatePath: a small project holding an adjustment layer, imported when
 * the open project has none. savePath: where to write that template the
 * first time a real adjustment layer is seen, so the user only ever has to
 * create one by hand once.
 */
function sunAdjustmentLayer(mode, templatePath, savePath) {
    try {
        var seq = _seq();
        if (!seq) return _err("Open a sequence first.");
        var ranges = [], i, sel;

        if (mode === "selection" || mode === "each") {
            sel = _selection(seq, true);
            if (!sel.length) return _err("Select one or more clips on the timeline first.");
            for (i = 0; i < sel.length; i++) ranges.push([sel[i].start.seconds, sel[i].end.seconds]);
            if (mode === "selection") ranges = _mergeRanges(ranges, _frame(seq) * 1.5);
        } else if (mode === "sequence") {
            if (_seqEnd(seq) <= 0) return _err("The sequence is empty.");
            ranges.push([0, _seqEnd(seq)]);
        } else if (mode === "inout") {
            var a = Number(seq.getInPoint()), b = Number(seq.getOutPoint());
            if (!(b > a) || b > 86000) return _err("Set an In and Out point on the sequence first.");
            ranges.push([a, b]);
        } else {
            var p = seq.getPlayerPosition().seconds;
            ranges.push([p, p + 5]);
        }

        var adj = _findAdjustmentItem();
        if (!adj && templatePath) {
            var tf = new File(templatePath);
            if (tf.exists) {
                try { app.project.importFiles([tf.fsName], true, _sunBin(), false); } catch (e0) {}
                adj = _findAdjustmentItem();
                _each(app.project.sequences, function (sq) { if (sq.name === SUN_ADJ_TEMPLATE) { try { app.project.deleteSequence(sq); } catch (e9) {} return false; } });
            }
        }
        if (!adj) return SUNJSON.stringify({ ok: false, code: "NO_ADJ", error: "This project has no adjustment layer yet. Create one once with File > New > Adjustment Layer; SUN reuses it from then on." });

        var size = _itemSize(adj), made = 0, tracks = [];
        for (i = 0; i < ranges.length; i++) {
            var s = _snap(seq, ranges[i][0]), e = _snap(seq, ranges[i][1]);
            if (e - s < _frame(seq)) continue;
            var idx = _freeVideoTrack(seq, s, e, true);
            if (idx < 0) return _err("No free video track and a new one could not be added.");
            var track = seq.videoTracks[idx];
            try { adj.setInPoint(0, 4); adj.setOutPoint(e - s, 4); } catch (e1) {}
            track.overwriteClip(adj, _time(s));
            var clip = _clipAt(track, s);
            if (clip) {
                var real = false;
                try { real = clip.isAdjustmentLayer(); } catch (e8) {}
                if (!real) {
                    // An item that is only named like one. Take it back off the timeline.
                    try { clip.remove(false, false); } catch (e7) {}
                    try { adj.clearInPoint(4); adj.clearOutPoint(4); } catch (e6) {}
                    return SUNJSON.stringify({ ok: false, code: "NO_ADJ", error: "This project has no adjustment layer yet. Create one once with File > New > Adjustment Layer; SUN reuses it from then on." });
                }
                if (Math.abs(clip.end.seconds - e) > _frame(seq) / 2) { try { clip.end = _time(e); } catch (e2) {} }
                if (size && (size.w !== seq.frameSizeHorizontal || size.h !== seq.frameSizeVertical)) _fitClip(seq, clip, size, "fill");
                try { clip.setSelected(false, true); } catch (e3) {}
            }
            made++;
            tracks.push("V" + (idx + 1));
        }
        try { adj.clearInPoint(4); adj.clearOutPoint(4); } catch (e4) {}
        var saved = false;
        if (made && savePath && !(new File(savePath)).exists) saved = _saveAdjTemplate(seq, ranges[0][0], Math.min(ranges[0][1], ranges[0][0] + 5), savePath);
        return _ok({ created: made, tracks: tracks, templateSaved: saved });
    } catch (e) { return _err(e); }
}

/* ═══════════════════════════ NEST / UNNEST ═══════════════════════════ */

function _sequenceForItem(item) {
    var hit = null, id = item.nodeId;
    _each(app.project.sequences, function (s) { if (s.projectItem && s.projectItem.nodeId === id) { hit = s; return false; } });
    return hit;
}

/** Nest the selected clips into a new sequence, in place. */
function sunNest(name) {
    try {
        var seq = _seq();
        if (!seq) return _err("Open a sequence first.");
        var sel = _selection(seq, false);
        if (!sel.length) return _err("Select the clips you want to nest.");

        var minS = 1e12, maxE = 0, keys = [], i, lowV = 1e9, hasVideo = false;
        for (i = 0; i < sel.length; i++) {
            var loc = _locate(seq, sel[i]);
            if (!loc) continue;
            minS = Math.min(minS, sel[i].start.seconds); maxE = Math.max(maxE, sel[i].end.seconds);
            keys.push({ kind: loc.kind, track: loc.track, start: sel[i].start.seconds });
            if (loc.kind === "v") { lowV = Math.min(lowV, loc.track); hasVideo = true; }
        }
        if (!hasVideo) return _err("Select at least one video clip to nest.");

        var seqId = seq.sequenceID;
        var oldIn = seq.getInPoint(), oldOut = seq.getOutPoint();
        seq.setInPoint(minS); seq.setOutPoint(maxE);
        var sub = seq.createSubsequence(true);
        try { seq.setInPoint(Number(oldIn)); seq.setOutPoint(Number(oldOut)); } catch (e0) {}
        if (!sub) return _err("Premiere could not create the nested sequence.");
        if (name) { try { sub.name = name; } catch (e1) {} }

        // Keep only the clips that were selected; drop everything else that
        // happened to sit inside the same time range.
        function keep(kind, track, relStart) {
            for (var k = 0; k < keys.length; k++) if (keys[k].kind === kind && keys[k].track === track && Math.abs((keys[k].start - minS) - relStart) < 0.02) return true;
            return false;
        }
        function prune(tracks, kind) {
            _each(tracks, function (t, ti) {
                var drop = [];
                _each(t.clips, function (c) { if (!keep(kind, ti, c.start.seconds)) drop.push(c); });
                for (var d = 0; d < drop.length; d++) { try { drop[d].remove(false, false); } catch (e2) {} }
            });
        }
        prune(sub.videoTracks, "v"); prune(sub.audioTracks, "a");

        // createSubsequence may switch the active sequence; go back.
        try { if (app.project.activeSequence.sequenceID !== seqId) app.project.openSequence(seqId); } catch (e3) {}
        seq = _seq();

        // Remove the originals, then drop the nest where the lowest one was.
        sel = _selection(seq, false);
        for (i = 0; i < sel.length; i++) { try { sel[i].remove(false, false); } catch (e4) {} }

        var idx = lowV;
        if (idx >= seq.videoTracks.numTracks || !_trackFree(seq.videoTracks[idx], minS, maxE)) idx = _freeVideoTrack(seq, minS, maxE, true);
        var guard = 0;
        while (idx >= 0 && guard++ < 24 && idx < seq.audioTracks.numTracks && !_trackFree(seq.audioTracks[idx], minS, maxE)) idx = _freeVideoTrack(seq, minS, maxE, false, idx + 1);
        while (idx >= seq.audioTracks.numTracks) { if (!_addAudioTrack(seq)) break; }
        if (idx < 0) return _err("No free track for the nested sequence.");
        seq.videoTracks[idx].overwriteClip(sub.projectItem, _time(minS));
        return _ok({ name: sub.name, track: "V" + (idx + 1), clips: keys.length });
    } catch (e) { return _err(e); }
}

/** Carry the fixed Motion and Opacity settings (position, scale, rotation, anchor, opacity, blend mode) across. */
function _copyBasics(from, to) {
    if (!from || !to) return;
    try {
        var fm = _motion(from), tm = _motion(to), fo = _opacity(from), top = _opacity(to), idx = [0, 1, 4, 5], i;
        if (fm && tm) for (i = 0; i < idx.length; i++) { try { if (!fm.properties[idx[i]].isTimeVarying()) tm.properties[idx[i]].setValue(fm.properties[idx[i]].getValue(), true); } catch (e1) {} }
        if (fo && top) for (i = 0; i < 2; i++) { try { if (!fo.properties[i].isTimeVarying()) top.properties[i].setValue(fo.properties[i].getValue(), true); } catch (e2) {} }
    } catch (e) {}
}

/** Replace selected nested-sequence clips with the clips inside them. */
function sunUnnest() {
    try {
        var seq = _seq();
        if (!seq) return _err("Open a sequence first.");
        var sel = _selection(seq, true), done = 0, placed = 0, i;
        if (!sel.length) return _err("Select a nested sequence clip.");

        for (i = 0; i < sel.length; i++) {
            var nestClip = sel[i], item = nestClip.projectItem, isSeq = false;
            try { isSeq = item.isSequence(); } catch (e0) {}
            if (!isSeq) continue;
            var inner = _sequenceForItem(item);
            if (!inner) continue;
            var loc = _locate(seq, nestClip);
            var cs = nestClip.start.seconds, cin = nestClip.inPoint.seconds, cout = nestClip.outPoint.seconds;

            // Gather the inner clips that fall inside the visible part of the nest.
            var jobs = [];
            function gather(tracks, kind) {
                _each(tracks, function (t, ti) {
                    _each(t.clips, function (c) {
                        var s2 = Math.max(c.start.seconds, cin), e2 = Math.min(c.end.seconds, cout);
                        if (e2 - s2 < _frame(seq) / 2) return;
                        var srcIn = c.inPoint.seconds + (s2 - c.start.seconds);
                        jobs.push({ kind: kind, track: ti, src: c, item: c.projectItem, srcIn: srcIn, srcOut: srcIn + (e2 - s2), at: cs + (s2 - cin), len: e2 - s2, node: c.projectItem ? c.projectItem.nodeId : "" });
                    });
                });
            }
            gather(inner.videoTracks, "v"); gather(inner.audioTracks, "a");
            if (!jobs.length) continue;

            // Inner track numbers become offsets from the nest's own track (lowest used = 0).
            var rank = { v: [], a: [] }, jj, rr;
            for (jj = 0; jj < jobs.length; jj++) { var list = rank[jobs[jj].kind], seen = false; for (rr = 0; rr < list.length; rr++) if (list[rr] === jobs[jj].track) seen = true; if (!seen) list.push(jobs[jj].track); }
            rank.v.sort(function (a, b) { return a - b; }); rank.a.sort(function (a, b) { return a - b; });
            for (jj = 0; jj < jobs.length; jj++) { var l2 = rank[jobs[jj].kind]; for (rr = 0; rr < l2.length; rr++) if (l2[rr] === jobs[jj].track) jobs[jj].offset = rr; }

            // Remove the nest (and its linked audio) to free the space.
            var linked = null;
            try { linked = nestClip.getLinkedItems(); } catch (e1) {}
            if (linked) { for (var l = linked.numItems - 1; l >= 0; l--) { try { if (linked[l].nodeId !== nestClip.nodeId) linked[l].remove(false, false); } catch (e2) {} } }
            try { nestClip.remove(false, false); } catch (e3) {}

            var videoPlaced = [];
            for (var j = 0; j < jobs.length; j++) {
                var job = jobs[j];
                if (!job.item) continue;
                var s = _snap(seq, job.at), e = s + job.len, idx;
                if (job.kind === "a") {
                    // Audio that came along with its video clip is already there.
                    var dup = false;
                    for (var v = 0; v < videoPlaced.length; v++) if (videoPlaced[v].node === job.node && Math.abs(videoPlaced[v].at - job.at) < 0.02) dup = true;
                    if (dup) continue;
                    idx = _freeAudioTrack(seq, s, e, job.offset);
                    if (idx < 0) continue;
                } else {
                    idx = _freeVideoTrack(seq, s, e, false, (loc ? loc.track : 0) + job.offset);
                    if (idx < 0) continue;
                }
                try {
                    job.item.setInPoint(job.srcIn, 4); job.item.setOutPoint(job.srcOut, 4);
                    if (job.kind === "a") seq.audioTracks[idx].overwriteClip(job.item, _time(s));
                    else {
                        seq.videoTracks[idx].overwriteClip(job.item, _time(s));
                        videoPlaced.push(job);
                        _copyBasics(job.src, _clipAt(seq.videoTracks[idx], s));
                    }
                    placed++;
                } catch (e4) {}
                try { job.item.clearInPoint(4); job.item.clearOutPoint(4); } catch (e5) {}
            }
            done++;
        }
        if (!done) return _err("The selection is not a nested sequence.");
        return _ok({ unnested: done, clips: placed });
    } catch (e) { return _err(e); }
}

/* ═══════════════════════════ MOTION (KEYFRAMES) ═══════════════════════════ */

/** k may be a number or one value per component (e.g. [kx, ky] for Position). */
function _valAt(base, mul, add, k) {
    var i, kk;
    if (base instanceof Array) {
        var out = [];
        for (i = 0; i < base.length; i++) {
            kk = (k instanceof Array) ? (k[i] || 0) : k;
            out.push(base[i] * (1 + mul * kk) + ((add instanceof Array ? add[i] : add) || 0) * kk);
        }
        return out;
    }
    kk = (k instanceof Array) ? k[0] : k;
    return base * (1 + mul * kk) + ((add instanceof Array ? add[0] : add) || 0) * kk;
}
function _restValue(prop, clip) {
    try {
        if (prop.isTimeVarying()) {
            var mid = _time(clip.inPoint.seconds + (clip.end.seconds - clip.start.seconds) / 2);
            var v = prop.getValueAtTime(mid);
            prop.setTimeVarying(false);
            prop.setValue(v, true);
            return v;
        }
    } catch (e) {}
    return prop.getValue();
}

/**
 * Bake an animation onto the selected clips as keyframes.
 * json: { props: [ { c: "motion"|"opacity", i: propIndex, mul, add,
 *                    in:  [[t, k], ...]   seconds from clip start
 *                    out: [[t, k], ...]   seconds from (clip end - outDur)
 *                    abs: [[t, k], ...]   seconds from clip start, cut at clip end
 *                    outDur } ] }
 * value = rest * (1 + mul * k) + add * k   (k = 0 means "at rest")
 */
function sunApplyMotion(json) {
    try {
        var seq = _seq();
        if (!seq) return _err("Open a sequence first.");
        var sel = _selection(seq, true);
        if (!sel.length) return _err("Select one or more clips on the timeline first.");
        var data = SUNJSON.parse(json), n = 0, c, p, k;

        for (c = 0; c < sel.length; c++) {
            var clip = sel[c], cin = clip.inPoint.seconds, dur = clip.end.seconds - clip.start.seconds;
            for (p = 0; p < data.props.length; p++) {
                var d = data.props[p];
                var comp = d.c === "opacity" ? _opacity(clip) : _motion(clip);
                if (!comp) continue;
                var prop = comp.properties[d.i];
                if (!prop) continue;
                var rest = _restValue(prop, clip), mul = d.mul || 0, add = d.add || 0, keys = [];

                if (d.rel) for (k = 0; k < d.rel.length; k++) keys.push([cin + d.rel[k][0] * Math.max(0, dur - _frame(seq)), d.rel[k][1]]);   // fractions of the clip length
                if (d["in"]) for (k = 0; k < d["in"].length; k++) if (d["in"][k][0] <= dur) keys.push([cin + d["in"][k][0], d["in"][k][1]]);
                if (d.abs) for (k = 0; k < d.abs.length; k++) if (d.abs[k][0] <= dur) keys.push([cin + d.abs[k][0], d.abs[k][1]]);
                if (d.out) { var o0 = Math.max(0, dur - d.outDur); for (k = 0; k < d.out.length; k++) keys.push([cin + o0 + d.out[k][0], d.out[k][1]]); }
                if (!keys.length) continue;

                prop.setTimeVarying(true);
                for (k = 0; k < keys.length; k++) {
                    var t = _time(keys[k][0]);
                    prop.addKey(t);
                    prop.setValueAtKey(t, _valAt(rest, mul, add, keys[k][1]), k === keys.length - 1);
                }
            }
            n++;
        }
        return _ok({ clips: n });
    } catch (e) { return _err(e); }
}

/** Remove SUN/any keyframes from Position, Scale, Rotation and Opacity. */
function sunClearMotion() {
    try {
        var seq = _seq();
        if (!seq) return _err("Open a sequence first.");
        var sel = _selection(seq, true);
        if (!sel.length) return _err("Select one or more clips on the timeline first.");
        for (var c = 0; c < sel.length; c++) {
            var m = _motion(sel[c]), o = _opacity(sel[c]), idx = [0, 1, 4];
            if (m) for (var i = 0; i < idx.length; i++) _restValue(m.properties[idx[i]], sel[c]);
            if (o) _restValue(o.properties[0], sel[c]);
        }
        return _ok({ clips: sel.length });
    } catch (e) { return _err(e); }
}

/**
 * Re-time the keyframes that already exist on the selected clips so every
 * segment follows a custom curve. samples[i] is the eased progress at i/N.
 */
function sunEaseKeys(json) {
    try {
        var seq = _seq();
        if (!seq) return _err("Open a sequence first.");
        var sel = _selection(seq, true);
        if (!sel.length) return _err("Select a clip that has keyframes.");
        var samples = SUNJSON.parse(json).samples, N = samples.length - 1, fps = _fps(seq), segs = 0;

        function ease(u) { var x = u * N, i = Math.floor(x), f = x - i; if (i >= N) return samples[N]; return samples[i] + (samples[i + 1] - samples[i]) * f; }
        function mixv(a, b, e) { if (a instanceof Array) { var o = []; for (var i = 0; i < a.length; i++) o.push(a[i] + (b[i] - a[i]) * e); return o; } return a + (b - a) * e; }
        function numeric(v) { if (typeof v === "number") return true; if (v instanceof Array) { for (var i = 0; i < v.length; i++) if (typeof v[i] !== "number") return false; return v.length > 0; } return false; }

        for (var c = 0; c < sel.length; c++) {
            var comps = sel[c].components;
            for (var ci = 0; ci < comps.numItems; ci++) {
                var props = comps[ci].properties;
                for (var pi = 0; pi < props.numItems; pi++) {
                    var prop = props[pi], keys = null;
                    try { if (!prop.isTimeVarying()) continue; keys = prop.getKeys(); } catch (e0) { continue; }
                    if (!keys || keys.length < 2) continue;
                    var plan = [];
                    for (var k = 0; k < keys.length - 1; k++) {
                        var ta = keys[k].seconds, tb = keys[k + 1].seconds, steps = Math.round((tb - ta) * fps);
                        if (steps < 2) continue;   // already frame-dense (baked) or too short
                        var va = prop.getValueAtKey(keys[k]), vb = prop.getValueAtKey(keys[k + 1]);
                        if (!numeric(va) || !numeric(vb)) continue;
                        for (var s = 1; s < steps; s++) plan.push([ta + (tb - ta) * (s / steps), mixv(va, vb, ease(s / steps))]);
                        segs++;
                    }
                    for (var q = 0; q < plan.length; q++) { var t = _time(plan[q][0]); prop.addKey(t); prop.setValueAtKey(t, plan[q][1], q === plan.length - 1); }
                }
            }
        }
        if (!segs) return _err("No keyframe pairs found on the selected clips. Add at least two keyframes to a property first.");
        return _ok({ segments: segs });
    } catch (e) { return _err(e); }
}

/* ═══════════════════════════ GUIDES ═══════════════════════════ */

function _isGuide(clip) { return /^SUN Guide/i.test(clip.name) || (clip.projectItem && /^SUN Guide/i.test(clip.projectItem.name)); }
function _guideClips(seq) {
    var out = [];
    _each(seq.videoTracks, function (t, ti) { _each(t.clips, function (c) { if (_isGuide(c)) out.push({ clip: c, track: ti }); }); });
    return out;
}

function sunGuideApply(path, replace, opacity) {
    try {
        var seq = _seq();
        if (!seq) return _err("Open a sequence first.");
        var removed = 0, i;
        if (replace) { var old = _guideClips(seq); for (i = old.length - 1; i >= 0; i--) { try { old[i].clip.remove(false, false); removed++; } catch (e0) {} } }
        var item = _importItem(path, "Guides");
        var end = Math.max(_seqEnd(seq), 10);
        var idx = _freeVideoTrack(seq, 0, end, true);
        if (idx < 0) return _err("No free video track and a new one could not be added.");
        var track = seq.videoTracks[idx];
        try { item.setInPoint(0, 4); item.setOutPoint(end, 4); } catch (e1) {}
        track.overwriteClip(item, _time(0));
        var clip = _clipAt(track, 0);
        if (clip) {
            if (Math.abs(clip.end.seconds - end) > _frame(seq)) { try { clip.end = _time(end); } catch (e2) {} }
            var size = _itemSize(item);
            if (size) _fitClip(seq, clip, size, "fit");
            if (opacity !== undefined && opacity !== null) { var op = _opacity(clip); if (op) op.properties[0].setValue(opacity, true); }
            try { clip.setSelected(false, true); } catch (e3) {}
        }
        try { item.clearInPoint(4); item.clearOutPoint(4); } catch (e4) {}
        return _ok({ track: "V" + (idx + 1), replaced: removed });
    } catch (e) { return _err(e); }
}
function sunGuideList() {
    try {
        var seq = _seq();
        if (!seq) return _ok({ guides: [] });
        var g = _guideClips(seq), out = [];
        for (var i = 0; i < g.length; i++) {
            var dis = false; try { dis = g[i].clip.disabled === true; } catch (e0) {}
            out.push({ name: String(g[i].clip.name).replace(/^SUN Guide\s*-?\s*/i, "").replace(/\.png$/i, ""), track: "V" + (g[i].track + 1), hidden: dis });
        }
        return _ok({ guides: out });
    } catch (e) { return _err(e); }
}
function sunGuideRemove() {
    try {
        var seq = _seq();
        if (!seq) return _err("Open a sequence first.");
        var g = _guideClips(seq), n = 0;
        for (var i = g.length - 1; i >= 0; i--) { try { g[i].clip.remove(false, false); n++; } catch (e0) {} }
        return _ok({ removed: n });
    } catch (e) { return _err(e); }
}
/** Hide or show guide clips (hide them before exporting). */
function sunGuideToggle() {
    try {
        var seq = _seq();
        if (!seq) return _err("Open a sequence first.");
        var g = _guideClips(seq);
        if (!g.length) return _err("No guides on the timeline.");
        var hide = true;
        try { hide = g[0].clip.disabled !== true; } catch (e0) {}
        for (var i = 0; i < g.length; i++) { try { g[i].clip.disabled = hide; } catch (e1) {} }
        return _ok({ hidden: hide, count: g.length });
    } catch (e) { return _err(e); }
}

/* ═══════════════════════════ CLIP SHORTCUTS ═══════════════════════════ */

function sunClipOp(op) {
    try {
        var seq = _seq();
        if (!seq) return _err("Open a sequence first.");
        var i, n = 0, sel;

        if (op === "razor") {
            var q = _qeSeq();
            if (!q) return _err("Could not reach the timeline (QE).");
            var tc = q.CTI.timecode;
            for (i = 0; i < q.numVideoTracks; i++) { try { q.getVideoTrackAt(i).razor(tc); n++; } catch (e0) {} }
            for (i = 0; i < q.numAudioTracks; i++) { try { q.getAudioTrackAt(i).razor(tc); } catch (e1) {} }
            return _ok({ count: n });
        }
        if (op === "marker") {
            var mk = seq.markers.createMarker(seq.getPlayerPosition().seconds);
            mk.name = "SUN";
            return _ok({ count: 1 });
        }
        if (op === "selectAtPlayhead") {
            var p = seq.getPlayerPosition().seconds;
            function pick(tracks) { _each(tracks, function (t) { _each(t.clips, function (c) { var on = c.start.seconds <= p + SUN_EPS && c.end.seconds > p + SUN_EPS; try { c.setSelected(on, true); } catch (e2) {} if (on) n++; }); }); }
            pick(seq.videoTracks); pick(seq.audioTracks);
            return _ok({ count: n });
        }

        sel = _selection(seq, op !== "delete" && op !== "rippleDelete" && op !== "toggle");
        if (!sel.length) return _err("Select one or more clips on the timeline first.");

        for (i = 0; i < sel.length; i++) {
            var clip = sel[i], m = _motion(clip);
            if (op === "toggle") { clip.disabled = !clip.disabled; n++; }
            else if (op === "fill" || op === "fit") { if (_fitClip(seq, clip, _itemSize(clip.projectItem), op)) n++; }
            else if (op === "center") { if (m) { _restValue(m.properties[0], clip); m.properties[0].setValue([0.5, 0.5], true); n++; } }
            else if (op === "reset") {
                if (m) { _restValue(m.properties[0], clip); _restValue(m.properties[1], clip); _restValue(m.properties[4], clip); m.properties[0].setValue([0.5, 0.5], true); m.properties[1].setValue(100, true); m.properties[4].setValue(0, true); }
                var o = _opacity(clip); if (o) { _restValue(o.properties[0], clip); o.properties[0].setValue(100, true); }
                n++;
            }
            else if (op === "flipH" || op === "rotate90") {
                if (m && op === "rotate90") { var r = Number(m.properties[4].getValue()) || 0; m.properties[4].setValue((r + 90) % 360, true); n++; }
            }
            else if (op === "duplicateUp") {
                var s = clip.start.seconds, e = clip.end.seconds, loc = _locate(seq, clip), item = clip.projectItem;
                var idx = _freeVideoTrack(seq, s, e, false, (loc ? loc.track : 0) + 1);
                if (idx < 0 || !item) continue;
                try {
                    item.setInPoint(clip.inPoint.seconds, 1); item.setOutPoint(clip.outPoint.seconds, 1);
                    // Video only: a duplicate must never stamp audio over the timeline.
                    seq.videoTracks[idx].overwriteClip(item, _time(s));
                    n++;
                } catch (e3) {}
                try { item.clearInPoint(1); item.clearOutPoint(1); } catch (e4) {}
            }
            else if (op === "delete") { clip.remove(false, false); n++; }
            else if (op === "rippleDelete") { clip.remove(true, true); n++; }
        }
        return _ok({ count: n });
    } catch (e) { return _err(e); }
}

/* ═══════════════════════════ RENDERED TEXT CLIPS ═══════════════════════════ */

/** Media path of the first selected clip (to find its saved text design). */
function sunSelectedMedia() {
    try {
        var seq = _seq();
        if (!seq) return _ok({ path: null });
        var sel = _selection(seq, true);
        if (!sel.length || !sel[0].projectItem) return _ok({ path: null });
        var p = "";
        try { p = sel[0].projectItem.getMediaPath(); } catch (e0) {}
        return _ok({ path: p || null, name: sel[0].name, duration: sel[0].end.seconds - sel[0].start.seconds });
    } catch (e) { return _err(e); }
}
/** Point an existing project item at a re-rendered file (updates every use). */
function sunReplaceMedia(oldPath, newPath, newDur) {
    try {
        var it = _findByPath(oldPath);
        if (!it) return _err("The original clip is no longer in the project.");
        if (!it.canChangeMediaPath()) return _err("Premiere will not relink this clip.");
        var oldKey = _lower(oldPath);
        it.changeMediaPath(new File(newPath).fsName, true);
        try { it.name = new File(newPath).displayName.replace(/\.[^.]+$/, ""); } catch (e0) {}
        // a longer or shorter design: make every use of the clip match its new length
        var resized = 0;
        newDur = Number(newDur) || 0;
        var seq = _seq();
        if (seq && newDur > 0) {
            for (var t = 0; t < seq.videoTracks.numTracks; t++) {
                _each(seq.videoTracks[t].clips, function (c) {
                    var p = "";
                    try { p = c.projectItem ? _lower(c.projectItem.getMediaPath()) : ""; } catch (e1) {}
                    if (p && (p === _lower(new File(newPath).fsName) || p === oldKey)) {
                        try { c.end = _time(c.start.seconds + newDur - c.inPoint.seconds); resized++; } catch (e2) {}
                    }
                });
            }
        }
        return _ok({ resized: resized });
    } catch (e) { return _err(e); }
}

/* ═══════════════════════════ LIVE TEXT ═══════════════════════════ */

/*
 * Live text is a native Premiere text graphic, editable afterwards in the
 * Properties panel. The panel writes one small template per title (see
 * buildLiveMogrt in host-bridge.js) with the text and its style already set;
 * here each is inserted, placed, and given its entrance as keyframes on the
 * clip's Motion and Opacity.
 */
function _propNamed(comp, re) {
    var hit = null;
    _each(comp.properties, function (p) { if (re.test(p.displayName)) { hit = p; return false; } });
    return hit;
}

function _key(prop, t, v) { try { prop.addKey(t); prop.setValueAtKey(t, v, true); try { prop.setInterpolationTypeAtKey(t, 5, true); } catch (e1) {} } catch (e) {} }

/** Keyframe the entrance (and an optional fade out) on the clip itself. */
function _liveEntrance(seq, clip, p) {
    var t0 = clip.inPoint.seconds, d = p.inDur || 0.4, dur = clip.end.seconds - clip.start.seconds;
    var motion = _motion(clip), opacity = _opacity(clip);
    var op = opacity ? opacity.properties[0] : null;
    var kind = p.entrance;
    if (op && (kind || p.outFade)) {
        op.setTimeVarying(true);
        if (kind) { _key(op, t0, 0); _key(op, t0 + Math.min(d, 0.35), 100); }
        if (p.outFade && dur > d + p.outFade) { _key(op, t0 + dur - p.outFade, 100); _key(op, t0 + dur, 0); }
    }
    if (!kind || kind === "fade" || !motion) return;
    var pos = _propNamed(motion, /^Position$/i), scale = _propNamed(motion, /^Scale$/i), rot = _propNamed(motion, /^Rotation$/i);
    var W = seq.frameSizeHorizontal, H = seq.frameSizeVertical, dist = p.distance || 120;
    var base = pos ? pos.getValue() : [0.5, 0.5];
    var off = { slideUp: [0, dist / H], slideDown: [0, -dist / H], slideLeft: [dist / W, 0], slideRight: [-dist / W, 0], drop: [0, -2.6 * dist / H] }[kind];
    if (off && pos) { pos.setTimeVarying(true); _key(pos, t0, [base[0] + off[0], base[1] + off[1]]); _key(pos, t0 + d, base); }
    var s0 = { pop: 0, zoomIn: 40, zoomOut: 240, rotate: 60, spin: 20 }[kind];
    if (s0 !== undefined && scale) { var s1 = scale.getValue(); scale.setTimeVarying(true); _key(scale, t0, s0 * s1 / 100); _key(scale, t0 + d, s1); }
    var r0 = { rotate: -24, spin: -200 }[kind];
    if (r0 !== undefined && rot) { var r1 = rot.getValue(); rot.setTimeVarying(true); _key(rot, t0, r1 + r0); _key(rot, t0 + d, r1); }
}

/** Insert one live text graphic from its template file. Returns the clip or throws. */
function _placeOneLive(seq, p, start, idx) {
    var f = new File(p.file);
    if (!f.exists) throw new Error("The live text template was not written.");
    var aIdx = _freeAudioTrack(seq, start, start + p.dur);
    var clip = seq.importMGT(f.fsName, _time(start).ticks, idx, Math.max(0, aIdx));
    if (!clip) throw new Error("Premiere would not insert the text graphic.");
    try { clip.end = _time(start + p.dur); } catch (e0) {}
    var text = null;
    _each(clip.components, function (c) { if (c.matchName === "AE.ADBE Text") { text = c; return false; } });
    if (text) {
        // layer position inside the graphic (0..1 of the frame), scale and angle
        var lp = _propNamed(text, /^Position$/i);
        if (lp && p.x !== undefined) { try { lp.setValue([p.x, p.y], true); } catch (e1) {} }
        var ls = _propNamed(text, /^Scale$/i);
        if (ls && p.scale && p.scale !== 100) { try { ls.setValue(p.scale, true); } catch (e2) {} }
        var lr = _propNamed(text, /^Rotation$/i);
        if (lr && p.rotation) { try { lr.setValue(p.rotation, true); } catch (e3) {} }
    }
    try { clip.name = String(p.text).replace(/[\r\n]+/g, " ").substr(0, 60); } catch (e4) {}
    _liveEntrance(seq, clip, p);
    return clip;
}

/**
 * paramsJson: one item or a list (captions). Each item: the fields from
 * liveParams() plus start (seconds, optional) and dur.
 * optsJson: { start, offset } — offset shifts every item's start.
 */
function sunPlaceLive(paramsJson, optsJson) {
    try {
        var seq = _seq();
        if (!seq) return _err("Open a sequence first.");
        var list = SUNJSON.parse(paramsJson), o = optsJson ? SUNJSON.parse(optsJson) : {};
        if (!(list instanceof Array)) list = [list];
        var play = seq.getPlayerPosition().seconds, offset = Number(o.offset) || 0;
        var lo = 1e9, hi = 0, i;
        for (i = 0; i < list.length; i++) {
            var st = list[i].start !== undefined && list[i].start !== null ? list[i].start + offset : (o.start !== undefined && o.start !== null ? o.start : play);
            list[i]._s = _snap(seq, st);
            list[i].dur = Math.max(_frame(seq) * 2, Number(list[i].dur) || 3);
            lo = Math.min(lo, list[i]._s); hi = Math.max(hi, list[i]._s + list[i].dur);
        }
        // one track for the whole set, free over the full span
        var idx = _freeVideoTrack(seq, lo, hi, true);
        if (idx < 0) return _err("No free video track and a new one could not be added.");
        var placed = 0, firstErr = "";
        for (i = 0; i < list.length; i++) {
            try { _placeOneLive(seq, list[i], list[i]._s, idx); placed++; }
            catch (e1) { if (!firstErr) firstErr = String(e1.message || e1); }
        }
        if (!placed) return _err(firstErr || "Nothing was placed.");
        return _ok({ track: "V" + (idx + 1), placed: placed, failed: list.length - placed, error: firstErr });
    } catch (e) { return _err(e); }
}

/* ═══════════════════════════ LUTs ═══════════════════════════ */

function _qeClip(trackIndex, startSec) {
    var q = _qeSeq();
    if (!q) return null;
    try {
        var t = q.getVideoTrackAt(trackIndex);
        for (var i = 0; i < t.numItems; i++) {
            var it = t.getItemAt(i);
            if (it && it.type === "Clip" && Math.abs(it.start.secs - startSec) < 0.02) return it;
        }
    } catch (e) {}
    return null;
}
function _lumetri(clip) {
    var hit = null;
    _each(clip.components, function (c) { if (c.matchName === "AE.ADBE Lumetri") { hit = c; return false; } });
    return hit;
}

function sunApplyLut(lutPath) {
    try {
        var seq = _seq();
        if (!seq) return _err("Open a sequence first.");
        var sel = _selection(seq, true);
        if (!sel.length) return _err("Select a clip (or an adjustment layer) first.");
        var applied = 0, f = new File(lutPath);
        if (!f.exists) return _err("LUT file not found.");

        for (var i = 0; i < sel.length; i++) {
            var clip = sel[i], lum = _lumetri(clip);
            if (!lum) {
                var loc = _locate(seq, clip), qc = loc ? _qeClip(loc.track, clip.start.seconds) : null;
                if (qc) { try { qc.addVideoEffect(qe.project.getVideoEffectByName("Lumetri Color")); } catch (e0) {} }
                lum = _lumetri(clip);
            }
            if (!lum) continue;
            var done = false;
            _each(lum.properties, function (p) {
                if (done) return false;
                if (/input lut/i.test(p.displayName)) { try { p.setValue(f.fsName, true); done = true; } catch (e1) {} }
            });
            if (done) applied++;
        }
        if (!applied) return SUNJSON.stringify({ ok: false, code: "LUT_MANUAL", error: "Premiere would not accept the LUT by script. In Lumetri Color > Basic Correction > Input LUT choose Browse and pick this file." });
        return _ok({ applied: applied });
    } catch (e) { return _err(e); }
}

/* ═══════════════════════════ MOGRT PARAMETERS ═══════════════════════════ */

function _mgt(clip) {
    var mgt = null;
    try { if (typeof clip.getMGTComponent === "function") mgt = clip.getMGTComponent(); } catch (e) {}
    return mgt;
}

function sunGetMogrtParams() {
    try {
        var seq = _seq();
        if (!seq) return _err("Open a sequence first.");
        var sel = _selection(seq, true);
        if (!sel.length) return _err("Select a title on the timeline.");
        var mgt = _mgt(sel[0]);
        if (!mgt) return _err("The selected clip is not a Motion Graphics template.");
        var params = [];
        _each(mgt.properties, function (p, j) {
            var type = "unknown", val = null;
            try { val = p.getValue(); } catch (e0) {}
            if (typeof val === "boolean") type = "checkbox";
            else if (typeof val === "number") type = "slider";
            else if (typeof val === "string") {
                type = "text";
                // Text parameters arrive as JSON: { textEditValue, fontTextRunLength, ... }
                if (val.charAt(0) === "{") { try { var tv = SUNJSON.parse(val); if (tv.textEditValue !== undefined) val = tv.textEditValue; } catch (e1) {} }
            }
            if (/colou?r/i.test(p.displayName) && typeof p.getColorValue === "function") {
                try { var cv = p.getColorValue(); if (cv) { val = [cv[1], cv[2], cv[3], cv[0]]; type = "color"; } } catch (e2) {}
            }
            if (type !== "unknown") params.push({ index: j, name: p.displayName, type: type, value: val });
        });
        return _ok({ name: sel[0].name, params: params });
    } catch (e) { return _err(e); }
}

function sunSetMogrtParam(index, valueJson) {
    try {
        var seq = _seq();
        if (!seq) return _err("Open a sequence first.");
        var sel = _selection(seq, true);
        if (!sel.length) return _err("Select a title on the timeline.");
        var mgt = _mgt(sel[0]);
        if (!mgt) return _err("Not a Motion Graphics template.");
        var prop = mgt.properties[index], value = SUNJSON.parse(valueJson);
        if (!prop) return _err("Parameter not found.");
        if (value instanceof Array) {
            prop.setColorValue(value[3] === undefined ? 255 : value[3], value[0], value[1], value[2], true);
        } else if (typeof value === "string") {
            var raw = null;
            try { raw = prop.getValue(); } catch (e0) {}
            if (typeof raw === "string" && raw.charAt(0) === "{") {
                var obj = SUNJSON.parse(raw);
                obj.textEditValue = value;
                if (obj.fontTextRunLength) obj.fontTextRunLength = [value.length];
                prop.setValue(SUNJSON.stringify(obj), true);
            } else prop.setValue(value, true);
        } else prop.setValue(value, true);
        return _ok({});
    } catch (e) { return _err(e); }
}

/** Run a short script for diagnostics (used by tools/ppro-eval.js only). */
/* ═══════════════════════════ TRANSITIONS ═══════════════════════════ */

/**
 * The cut to transition: two selected neighbours, else the cut under the
 * playhead on the topmost unlocked video track that has one.
 */
function _findCut(seq) {
    var f = _frame(seq), p = seq.getPlayerPosition().seconds, ti, i, cl, a, b;
    var sel = _selection(seq, true);
    if (sel.length === 2) {
        a = sel[0].start.seconds < sel[1].start.seconds ? sel[0] : sel[1];
        b = a === sel[0] ? sel[1] : sel[0];
        var la = _locate(seq, a), lb = _locate(seq, b);
        if (la && lb && la.track === lb.track && Math.abs(a.end.seconds - b.start.seconds) < f * 1.5) return { a: a, b: b, track: la.track };
    }
    for (ti = seq.videoTracks.numTracks - 1; ti >= 0; ti--) {
        var tr = seq.videoTracks[ti];
        if (_locked(tr)) continue;
        cl = tr.clips;
        for (i = 0; i < cl.numItems - 1; i++) {
            a = cl[i]; b = cl[i + 1];
            if (Math.abs(a.end.seconds - b.start.seconds) < f * 1.5 && Math.abs(a.end.seconds - p) < f * 3) return { a: a, b: b, track: ti };
        }
    }
    return null;
}

function _tc(seq, sec) {
    var fps = Math.round(_fps(seq)), fr = Math.max(1, Math.round(sec * _fps(seq)));
    var s = Math.floor(fr / fps), ff = fr % fps;
    function p2(n) { return (n < 10 ? "0" : "") + n; }
    return "00:00:" + p2(s) + ":" + p2(ff);
}

/** A clip's component by display name, adding the effect through QE when it is missing. */
function _effect(seq, clip, track, name, add) {
    var hit = null;
    _each(clip.components, function (c) { if (c.displayName === name) hit = c; });
    if (hit || !add) return hit;
    var q = _qeClip(track, clip.start.seconds), fx = null;
    try { fx = qe.project.getVideoEffectByName(name); } catch (e0) {}
    if (!q || !fx) return null;
    q.addVideoEffect(fx);
    _each(clip.components, function (c) { if (c.displayName === name) hit = c; });
    return hit;
}
/** A property by display name; `name` may be a list of alternatives (effects get renamed between versions). */
function _propByName(comp, name) {
    var names = name instanceof Array ? name : [name], hit = null;
    for (var n = 0; n < names.length && !hit; n++) {
        _each(comp.properties, function (p) { if (p.displayName === names[n]) { hit = p; return false; } });
    }
    return hit;
}
/** Value of a property at a time without disturbing keyframes already on it. */
function _valueAt(prop, sec) {
    try { if (prop.isTimeVarying()) return prop.getValueAtTime(_time(sec)); } catch (e) {}
    return prop.getValue();
}

/**
 * json: { kind: "native", name, dur }  or
 *       { kind: "keys", half, a: [spec], b: [spec] } where spec is
 *       { c: "motion"|"opacity", i } or { fx: "Gaussian Blur", p: "Blurriness", set: { "Repeat Edge Pixels": true } }
 *       plus mul, add and keys: [[u, k]] (u = 0..1 across the half on that side).
 */
function sunTransition(json) {
    try {
        var seq = _seq();
        if (!seq) return _err("Open a sequence first.");
        var d = SUNJSON.parse(json), cut = _findCut(seq);
        if (!cut) return _err("Put the playhead on a cut between two clips (or select the two clips).");

        if (d.kind === "native") {
            app.enableQE();
            var tr = null;
            try { tr = qe.project.getVideoTransitionByName(d.name); } catch (e0) {}
            if (!tr) return _err("Premiere has no transition called " + d.name + ".");
            var qb = _qeClip(cut.track, cut.b.start.seconds);
            if (!qb) return _err("Could not reach the clip after the cut.");
            qb.addTransition(tr, true, _tc(seq, d.dur || 0.5), "00:00:00:00", 0.5, false, true);
            return _ok({ track: "V" + (cut.track + 1), at: cut.b.start.seconds });
        }

        var half = Math.max(_frame(seq) * 2, d.half || 0.25), sides = [["a", cut.a], ["b", cut.b]], n = 0;
        for (var s = 0; s < 2; s++) {
            var clip = sides[s][1], specs = d[sides[s][0]] || [];
            var len = clip.end.seconds - clip.start.seconds, h = Math.min(half, len / 2);
            var t0 = sides[s][0] === "a" ? clip.inPoint.seconds + len - h : clip.inPoint.seconds;
            // the clip's resting look is taken just outside the transition window
            var restAt = sides[s][0] === "a" ? t0 : t0 + h;
            for (var k = 0; k < specs.length; k++) {
                var sp = specs[k], prop = null, rest;
                if (sp.fx) {
                    var had = !!_effect(seq, clip, cut.track, sp.fx, false);
                    var comp = _effect(seq, clip, cut.track, sp.fx, true);
                    if (!comp) continue;
                    if (sp.set) for (var nm in sp.set) {
                        var sx = _propByName(comp, nm.split("|"));
                        if (sx) try { if (!sx.isTimeVarying()) sx.setValue(sp.set[nm], true); } catch (e1) {}
                    }
                    prop = _propByName(comp, sp.p);
                    if (!prop) continue;
                    // a freshly added blur starts switched off (newer versions default to a visible amount)
                    if (!had) { try { prop.setTimeVarying(false); prop.setValue(0, true); } catch (e2) {} }
                    rest = _valueAt(prop, restAt);
                } else {
                    var c2 = sp.c === "opacity" ? _opacity(clip) : _motion(clip);
                    prop = c2 ? c2.properties[sp.i] : null;
                    if (!prop) continue;
                    rest = _valueAt(prop, restAt);
                }
                prop.setTimeVarying(true);
                for (var q = 0; q < sp.keys.length; q++) {
                    var t = _time(t0 + sp.keys[q][0] * h);
                    prop.addKey(t);
                    prop.setValueAtKey(t, _valAt(rest, sp.mul || 0, sp.add || 0, sp.keys[q][1]), q === sp.keys.length - 1);
                }
                n++;
            }
        }
        return _ok({ track: "V" + (cut.track + 1), at: cut.b.start.seconds, props: n });
    } catch (e) { return _err(e); }
}

/* ═══════════════════════════ CAPTIONS ═══════════════════════════ */

/**
 * The selected clip's source media and timing, for transcription.
 * Prefers an audio clip, then a video clip, so a linked A/V pair works too.
 */
function sunCaptionSource() {
    try {
        var seq = _seq();
        if (!seq) return _err("Open a sequence first.");
        var sel = _selection(seq, false);
        if (!sel.length) return _err("Select the clip with the speech on the timeline first.");
        var pickClip = null, i;
        for (i = 0; i < sel.length && !pickClip; i++) if (!_isVideo(sel[i])) pickClip = sel[i];
        if (!pickClip) pickClip = sel[0];
        var item = pickClip.projectItem, p = "";
        try { p = item ? item.getMediaPath() : ""; } catch (e0) {}
        if (!p) return _err("That clip has no media file (a nested sequence or a graphic). Select the clip that holds the audio.");
        var speed = 1;
        try { speed = pickClip.getSpeed(); } catch (e1) {}
        return _ok({
            path: p, name: pickClip.name,
            inPoint: pickClip.inPoint.seconds,
            start: pickClip.start.seconds,
            duration: pickClip.end.seconds - pickClip.start.seconds,
            speed: speed || 1,
            fps: _fps(seq), width: seq.frameSizeHorizontal, height: seq.frameSizeVertical,
        });
    } catch (e) { return _err(e); }
}

/** Import an .srt and lay it on a new captions track starting at `start` seconds. */
function sunImportCaptions(path, start) {
    try {
        var seq = _seq();
        if (!seq) return _err("Open a sequence first.");
        var item = _importItem(path, "Captions");
        if (typeof seq.createCaptionTrack !== "function") return _err("This version of Premiere cannot create caption tracks from scripts. Drag the .srt from the SUN > Captions bin onto the timeline instead.");
        var fmt = (typeof Sequence !== "undefined" && Sequence.CAPTION_FORMAT_SUBTITLE) ? Sequence.CAPTION_FORMAT_SUBTITLE : undefined;
        var ok = fmt !== undefined ? seq.createCaptionTrack(item, Number(start) || 0, fmt) : seq.createCaptionTrack(item, Number(start) || 0);
        if (ok === false) return _err("Premiere did not create the caption track.");
        return _ok({});
    } catch (e) { return _err(e); }
}

function sunPing() { return _ok({ version: app.version, build: app.build }); }
