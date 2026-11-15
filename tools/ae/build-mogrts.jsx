/**
 * SUN Plugin — builds the bundled Motion Graphics templates in After Effects.
 *
 * Run by tools/build-mogrts.js:   AfterFX.exe -r build-mogrts.jsx
 * Output: assets/mogrt/*.mogrt + assets/mogrt/build.log
 *
 * Every template is a 1080x1920 comp with a "Controls" layer. Its sliders and
 * colours are published to the Essential Graphics panel, so in Premiere the
 * text, colours, size and the overshoot (amplitude / frequency / decay) are
 * all editable, both in Premiere and from the SUN panel's title editor.
 */
(function () {
    var OUT = new Folder(File($.fileName).parent.parent.parent.fsName + "/assets/mogrt");
    if (!OUT.exists) OUT.create();
    var log = new File(OUT.fsName + "/build.log");
    log.open("w");
    function say(s) { log.writeln(s); }

    var W = 1080, H = 1920, FPS = 30, DUR = 5;
    var built = [];

    /* ---------- expression snippets ---------- */
    var CTRL = 'var c = thisComp.layer("Controls");\n';
    // k goes 1 -> 0 over the in-animation with overshoot; same maths as the SUN panel.
    var KIN = CTRL +
        'var amp = c.effect("Overshoot Amplitude")("Slider"), freq = c.effect("Overshoot Frequency")("Slider"), dec = c.effect("Overshoot Decay")("Slider");\n' +
        'var d = Math.max(0.05, c.effect("In Duration")("Slider"));\n' +
        'var p = Math.min(1, Math.max(0, (time - inPoint - delay) / d)), w = 2 * Math.PI * freq;\n' +
        'function raw(x) { return 1 - Math.exp(-dec * x) * ((1 - amp) + amp * Math.cos(w * x)); }\n' +
        'var k = 1 - (raw(p) + (1 - raw(1)) * p);\n';
    var OPACITY = CTRL +
        'var d = Math.max(0.05, c.effect("In Duration")("Slider")), o = Math.max(0.01, c.effect("Out Duration")("Slider"));\n' +
        'var a = Math.min(1, Math.max(0, (time - inPoint - delay) / (d * 0.5)));\n' +
        'var b = Math.min(1, Math.max(0, (thisComp.duration - time) / o));\n' +
        'value * a * b;';

    function slider(ctrl, name, v) { var fx = ctrl.property("ADBE Effect Parade").addProperty("ADBE Slider Control"); fx.name = name; fx.property(1).setValue(v); return fx.property(1); }
    function color(ctrl, name, rgb) { var fx = ctrl.property("ADBE Effect Parade").addProperty("ADBE Color Control"); fx.name = name; fx.property(1).setValue(rgb); return fx.property(1); }

    function textLayer(comp, str, size, font, pos, name) {
        var l = comp.layers.addText(str);
        l.name = name || "Text";
        var sp = l.property("ADBE Text Properties").property("ADBE Text Document"), td = sp.value;
        td.resetCharStyle();
        td.fontSize = size; td.font = font; td.fillColor = [1, 1, 1]; td.applyFill = true; td.applyStroke = false;
        td.justification = ParagraphJustification.CENTER_JUSTIFY;
        td.tracking = 0;
        sp.setValue(td);
        l.property("ADBE Transform Group").property("ADBE Position").setValue(pos);
        // keep the anchor in the middle of the text so scale and rotation pivot there
        l.property("ADBE Transform Group").property("ADBE Anchor Point").expression = 'var r = sourceRectAtTime(time, false); [r.left + r.width / 2, r.top + r.height / 2];';
        return l;
    }
    function fill(layer, colorCtrlName) {
        var fx = layer.property("ADBE Effect Parade").addProperty("ADBE Fill");
        fx.property("ADBE Fill-0002").expression = 'thisComp.layer("Controls").effect("' + colorCtrlName + '")("Color");';
        return fx;
    }
    function shadow(layer) {
        var fx = layer.property("ADBE Effect Parade").addProperty("ADBE Drop Shadow");
        fx.property("ADBE Drop Shadow-0002").expression = 'thisComp.layer("Controls").effect("Shadow Opacity")("Slider") * 2.55;';
        fx.property("ADBE Drop Shadow-0004").setValue(10);
        fx.property("ADBE Drop Shadow-0005").setValue(24);
        return fx;
    }
    function animate(layer, kind, delay) {
        var tr = layer.property("ADBE Transform Group"), pre = 'var delay = ' + (delay || 0) + ';\n';
        var size = 'var s = thisComp.layer("Controls").effect("Size")("Slider") / 100;\n';
        if (kind === "pop") tr.property("ADBE Scale").expression = pre + KIN + size + 'value * s * (1 - k);';
        else tr.property("ADBE Scale").expression = size + 'value * s;';
        if (kind === "slideUp") tr.property("ADBE Position").expression = pre + KIN + 'value + [0, c.effect("Distance")("Slider") * k];';
        if (kind === "slideLeft") tr.property("ADBE Position").expression = pre + KIN + 'value + [c.effect("Distance")("Slider") * k, 0];';
        if (kind === "drop") tr.property("ADBE Position").expression = pre + KIN + 'value - [0, c.effect("Distance")("Slider") * k];';
        if (kind === "spin") { tr.property("ADBE Rotate Z").expression = pre + KIN + 'value - 180 * k;'; tr.property("ADBE Scale").expression = pre + KIN + size + 'value * s * (1 - k);'; }
        tr.property("ADBE Opacity").expression = pre + OPACITY;
    }

    /** Create a comp with the shared control set. */
    function make(name, opts) {
        var comp = app.project.items.addComp("SUN " + name, W, H, 1, DUR, FPS);
        var ctrl = comp.layers.addNull(DUR);
        ctrl.name = "Controls"; ctrl.enabled = false;
        var pub = [];
        pub.push([color(ctrl, "Text Color", opts.color || [1, 1, 1]), "Text Color"]);
        if (opts.accent) pub.push([color(ctrl, "Accent Color", opts.accent), "Accent Color"]);
        pub.push([slider(ctrl, "Size", 100), "Size %"]);
        pub.push([slider(ctrl, "In Duration", opts.inDur || 0.6), "In Duration (s)"]);
        pub.push([slider(ctrl, "Out Duration", 0.3), "Out Duration (s)"]);
        if (opts.distance) pub.push([slider(ctrl, "Distance", opts.distance), "Distance"]);
        pub.push([slider(ctrl, "Overshoot Amplitude", opts.amp === undefined ? 1 : opts.amp), "Overshoot Amplitude"]);
        pub.push([slider(ctrl, "Overshoot Frequency", opts.freq || 2), "Overshoot Frequency"]);
        pub.push([slider(ctrl, "Overshoot Decay", opts.decay || 6), "Overshoot Decay"]);
        pub.push([slider(ctrl, "Shadow Opacity", opts.shadow === undefined ? 50 : opts.shadow), "Shadow Opacity"]);
        return { comp: comp, ctrl: ctrl, pub: pub, name: name };
    }

    function publish(t, texts, cat, tags) {
        var comp = t.comp, i;
        try { comp.openInViewer(); } catch (e0) {}
        try { comp.openInEssentialGraphics(); } catch (e1) {}
        for (i = 0; i < texts.length; i++) {
            var sp = texts[i][0].property("ADBE Text Properties").property("ADBE Text Document");
            try { sp.addToMotionGraphicsTemplateAs(comp, texts[i][1]); } catch (e2) { say("  ! text publish " + e2); }
        }
        for (i = 0; i < t.pub.length; i++) {
            try { t.pub[i][0].addToMotionGraphicsTemplateAs(comp, t.pub[i][1]); } catch (e3) { say("  ! publish " + t.pub[i][1] + " " + e3); }
        }
        comp.motionGraphicsTemplateName = "SUN " + t.name;
        var file = new File(OUT.fsName + "/SUN " + t.name + ".mogrt");
        var ok = false;
        try { ok = comp.exportAsMotionGraphicsTemplate(true, file.fsName); } catch (e4) { say("  ! export " + e4); }
        say((file.exists ? "OK   " : "FAIL ") + t.name + " (" + ok + ")");
        if (file.exists) built.push('{"name":"' + t.name + '","file":"SUN ' + t.name + '.mogrt","cat":"' + cat + '","dur":' + DUR + ',"tags":["title","text","mogrt","' + tags.join('","') + '"]}');
    }

    var BOLD = "Arial-Black", SANS = "SegoeUI-Bold", SERIF = "Georgia-Bold";
    var MID = [W / 2, H / 2];

    try {
        app.beginSuppressDialogs();
        app.newProject();
        var t, a, b, box;

        /* 1-5: single-line titles with different entrances */
        var simple = [["Pop Title", "pop", {}], ["Slide Up Title", "slideUp", { distance: 220 }], ["Slide In Title", "slideLeft", { distance: 500, amp: 0.6 }],
            ["Drop Title", "drop", { distance: 700, amp: 1.2, freq: 2.5, decay: 5 }], ["Spin Title", "spin", { amp: 0.8, inDur: 0.8 }]];
        for (var i = 0; i < simple.length; i++) {
            t = make(simple[i][0], simple[i][2]);
            a = textLayer(t.comp, "YOUR TITLE", 130, BOLD, MID);
            fill(a, "Text Color"); shadow(a); animate(a, simple[i][1], 0);
            publish(t, [[a, "Text"]], "Titles", [simple[i][1]]);
        }

        /* 6: two lines, second one accent-coloured and delayed */
        t = make("Two Line Title", { accent: [1, 0.83, 0], distance: 160 });
        a = textLayer(t.comp, "BIG HEADLINE", 120, BOLD, [W / 2, H / 2 - 80], "Line 1");
        b = textLayer(t.comp, "second line", 84, SANS, [W / 2, H / 2 + 70], "Line 2");
        fill(a, "Text Color"); fill(b, "Accent Color"); shadow(a); shadow(b);
        animate(a, "slideUp", 0); animate(b, "slideUp", 0.15);
        publish(t, [[a, "Line 1"], [b, "Line 2"]], "Titles", ["two line", "headline"]);

        /* 7: caption with an auto-sizing box */
        t = make("Box Caption", { color: [1, 1, 1], accent: [0, 0, 0], shadow: 0, amp: 0.7 });
        a = textLayer(t.comp, "caption with a box", 76, SANS, [W / 2, H * 0.72]);
        fill(a, "Text Color");
        box = t.comp.layers.addShape(); box.name = "Box"; box.moveAfter(a);
        var g = box.property("ADBE Root Vectors Group").addProperty("ADBE Vector Group");
        var rect = g.property("ADBE Vectors Group").addProperty("ADBE Vector Shape - Rect");
        rect.property("ADBE Vector Rect Size").expression = 'var r = thisComp.layer("Text").sourceRectAtTime(time, false), s = thisComp.layer("Controls").effect("Size")("Slider") / 100; [(r.width + 90) * s, (r.height + 60) * s];';
        rect.property("ADBE Vector Rect Roundness").setValue(28);
        var fl = g.property("ADBE Vectors Group").addProperty("ADBE Vector Graphic - Fill");
        fl.property("ADBE Vector Fill Color").expression = 'thisComp.layer("Controls").effect("Accent Color")("Color");';
        box.property("ADBE Transform Group").property("ADBE Position").expression = 'thisComp.layer("Text").transform.position;';
        box.property("ADBE Transform Group").property("ADBE Scale").expression = 'var s = thisComp.layer("Text").transform.scale, z = thisComp.layer("Controls").effect("Size")("Slider") / 100; [s[0] / z, s[1] / z];';
        box.property("ADBE Transform Group").property("ADBE Opacity").expression = 'thisComp.layer("Text").transform.opacity * 0.8;';
        animate(a, "pop", 0);
        publish(t, [[a, "Text"]], "Captions", ["caption", "box", "subtitle"]);

        /* 8: lower third */
        t = make("Lower Third", { accent: [1, 0.7, 0.16], distance: 420, amp: 0.5, shadow: 30 });
        a = textLayer(t.comp, "Your Name", 72, SANS, [360, H * 0.8], "Name");
        b = textLayer(t.comp, "Creator", 46, SANS, [360, H * 0.8 + 72], "Role");
        fill(a, "Text Color"); fill(b, "Accent Color"); shadow(a); shadow(b);
        animate(a, "slideLeft", 0); animate(b, "slideLeft", 0.12);
        publish(t, [[a, "Name"], [b, "Role"]], "Lower Thirds", ["lower third", "name"]);

        /* 9: neon glow */
        t = make("Neon Glow", { color: [1, 0.2, 0.6], shadow: 0, amp: 0.4 });
        a = textLayer(t.comp, "NEON", 220, BOLD, MID);
        fill(a, "Text Color");
        var glow = a.property("ADBE Effect Parade").addProperty("ADBE Glo2");
        try { glow.property("ADBE Glo2-0003").setValue(60); glow.property("ADBE Glo2-0004").setValue(1.6); } catch (eg) {}
        animate(a, "pop", 0);
        publish(t, [[a, "Text"]], "Titles", ["neon", "glow"]);

        /* 10: elegant serif */
        t = make("Elegant Serif", { distance: 120, amp: 0, inDur: 1.2, shadow: 40 });
        a = textLayer(t.comp, "A Short Story", 110, SERIF, MID);
        fill(a, "Text Color"); shadow(a); animate(a, "slideUp", 0);
        publish(t, [[a, "Text"]], "Titles", ["serif", "elegant", "cinematic"]);

        var idx = new File(OUT.fsName + "/index.json");
        idx.encoding = "UTF-8"; idx.open("w"); idx.write("[\n" + built.join(",\n") + "\n]\n"); idx.close();
        say("DONE " + built.length);
    } catch (e) {
        say("ERROR line " + e.line + ": " + e.toString());
    }
    log.close();
    try { app.endSuppressDialogs(false); } catch (e9) {}
    try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (e8) {}
    app.quit();
})();
