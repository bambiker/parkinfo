// בונה את price-history.json: איך השתנו המחירים של כל חניון לאורך הזמן, לפי כל הגרסאות של marker.json ב-git.
// רץ מ-GitHub Actions (.github/workflows/price-history.yml) בכל שינוי ב-marker.json.
// הרצה ידנית (צריך היסטוריה מלאה של git): node scripts/build-price-history.js
// הקובץ משמש את price-history.html.
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

const SAME_NAME_MAX_M = 300; // אותו שם: אותו חניון גם אם הנקודה זזה עד 300 מ'
const MOVED_MAX_M = 40;      // שם אחר: אותו חניון רק אם הנקודה כמעט לא זזה

function dist(a, b) {
    const dy = (a.lat - b.lat) * 111000, dx = (a.lng - b.lng) * 111000 * Math.cos(a.lat * Math.PI / 180);
    return Math.hypot(dx, dy);
}
const num = v => { const n = parseFloat(String(v ?? "").replace(/[^\d.]/g, "")); return isFinite(n) && n > 0 ? n : null; };
const hasUrl = m => typeof m.url === "string" && /^https?:\/\//.test(m.url.trim());

function versions() {
    const log = git("log", "--reverse", "--format=%H%x09%cI", "--", "marker.json").trim().split("\n").filter(Boolean);
    const out = [];
    for (const line of log) {
        const [sha, date] = line.split("\t");
        let data;
        try { data = JSON.parse(git("show", `${sha}:marker.json`)); } catch (e) { continue; } // גרסה עם JSON שבור
        if (!Array.isArray(data)) continue;
        out.push({ sha, date: date.slice(0, 10), data: data.filter(m => m && isFinite(m.lat) && isFinite(m.lng)) });
    }
    // כמה שינויים באותו יום: נשארת הגרסה האחרונה של היום
    return out.filter((v, i) => i === out.length - 1 || out[i + 1].date !== v.date);
}

function build() {
    const vers = versions();
    const tracked = []; // { id, last: lot, history: [{d, h, dl}], present }
    const average = [];
    // מדד מחירים: שינוי ממוצע במחיר של אותם חניונים בין גרסה לגרסה (בלי השפעה של חניונים שנוספו או הוסרו)
    let prevVals = new Map(), idxH = 100, idxD = 100;
    for (const v of vers) {
        const free = new Set(tracked.map((t, i) => i));
        const matchOf = new Map();
        // 1. אותו שם, קרוב
        v.data.forEach((m, k) => {
            let best = null, bd = Infinity;
            for (const i of free) {
                const t = tracked[i];
                if ((t.last.note || "").trim() !== (m.note || "").trim()) continue;
                const d = dist(t.last, m);
                if (d < bd && d <= SAME_NAME_MAX_M) { bd = d; best = i; }
            }
            if (best !== null) { matchOf.set(k, best); free.delete(best); }
        });
        // 2. שם אחר (השם עודכן), כמעט אותו מקום
        v.data.forEach((m, k) => {
            if (matchOf.has(k)) return;
            let best = null, bd = Infinity;
            for (const i of free) {
                const d = dist(tracked[i].last, m);
                if (d < bd && d <= MOVED_MAX_M) { bd = d; best = i; }
            }
            if (best !== null) { matchOf.set(k, best); free.delete(best); }
        });
        tracked.forEach(t => { t.present = false; });
        const vals = new Map();
        let sumH = 0, nH = 0, sumD = 0, nD = 0;
        v.data.forEach((m, k) => {
            let i = matchOf.get(k);
            if (i === undefined) { i = tracked.length; tracked.push({ id: i, history: [] }); }
            const t = tracked[i];
            t.last = m; t.present = true;
            const h = String(m.hourly ?? "").trim(), dl = String(m.daily ?? "").trim();
            const prev = t.history[t.history.length - 1];
            // שינוי = המספר השתנה (לא רק כוכבית או רווח)
            if (hasUrl(m) && (!prev || num(prev.h) !== num(h) || num(prev.dl) !== num(dl))) t.history.push({ d: v.date, h, dl });
            if (hasUrl(m)) {
                vals.set(i, { h: num(h), dl: num(dl) });
                if (num(h) !== null) { sumH += num(h); nH++; }
                if (num(dl) !== null) { sumD += num(dl); nD++; }
            }
        });
        let rH = 0, cH = 0, rD = 0, cD = 0;
        vals.forEach((x, i) => {
            const p = prevVals.get(i);
            if (!p) return;
            // שינוי של יותר מפי 3 (למעלה או למטה) הוא בדרך כלל שינוי באופן הרישום, לא במחיר, ולא נכנס למדד
            const ok = r => r >= 1 / 3 && r <= 3;
            if (x.h && p.h && ok(x.h / p.h)) { rH += x.h / p.h; cH++; }
            if (x.dl && p.dl && ok(x.dl / p.dl)) { rD += x.dl / p.dl; cD++; }
        });
        if (cH) idxH *= rH / cH;
        if (cD) idxD *= rD / cD;
        prevVals = vals;
        if (nH || nD) average.push({
            d: v.date, h: nH ? +(sumH / nH).toFixed(2) : null, nh: nH, dl: nD ? +(sumD / nD).toFixed(2) : null, nd: nD,
            ih: +idxH.toFixed(2), id: +idxD.toFixed(2)
        });
    }
    const lots = tracked
        .filter(t => t.present && hasUrl(t.last) && t.history.length)
        .map(t => ({ name: (t.last.note || "").trim(), url: t.last.url.trim(), color: t.last.color, lat: t.last.lat, lng: t.last.lng, history: t.history }));
    return { generated: vers.length ? vers[vers.length - 1].date : null, versions: vers.length, lots, average };
}

const out = build();
fs.writeFileSync(path.join(ROOT, "price-history.json"), JSON.stringify(out) + "\n");
console.log(`price-history.json: ${out.lots.length} חניונים, ${out.versions} גרסאות, ${out.average.length} נקודות ממוצע`);
