// בונה דף קבוע לכל עיר (למשל tel-aviv.html) מתוך marker.json, כדי שגוגל ימצא גם חיפושים כמו "חניונים בתל אביב".
// בדף יש שמות וטווחי מחירים בלבד. המחיר המדויק, ההנחות והמצב עכשיו נמצאים במפה.
// רץ מ-.github/workflows/price-history.yml בכל שינוי ב-marker.json. הרצה ידנית: node scripts/build-city-pages.js
const fs = require("node:fs");
const path = require("node:path");
const ROOT = path.join(__dirname, "..");
const T = require(path.join(ROOT, "tariff.js"));
const BORDERS = JSON.parse(fs.readFileSync(path.join(__dirname, "city-borders.json"), "utf8"));
const LOTS = JSON.parse(fs.readFileSync(path.join(ROOT, "marker.json"), "utf8"));
const SITE = "https://bambiker.github.io/parkinfo/";

const CITIES = [
    { file: "tel-aviv.html", border: "tel-aviv", name: "תל אביב", resident: "resident:תל אביב-יפו" }
];
// טווחי המחיר בדף. הגבול העליון כלול
const BANDS = [[36, "עד 36 ₪"], [60, "37–60 ₪"], [75, "61–75 ₪"], [Infinity, "מעל 75 ₪"]];
const HOURS = 3;

const esc = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const band = v => BANDS.findIndex(b => Math.ceil(v - 1e-9) <= b[0]);
const median = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const byName = (a, b) => a.name.localeCompare(b.name, "he");

function inside(lng, lat, ring) {
    let c = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [x1, y1] = ring[i], [x2, y2] = ring[j];
        if ((y1 > lat) !== (y2 > lat) && lng < (x2 - x1) * (lat - y1) / (y2 - y1) + x1) c = !c;
    }
    return c;
}
// יום שלישי הראשון אחרי העדכון האחרון במפה: יום חול רגיל, ואותו קלט נותן תמיד אותו דף
const updated = LOTS.map(m => m.dateTime || "").sort().at(-1).slice(0, 10);
const day = new Date(updated + "T00:00:00");
do day.setDate(day.getDate() + 1); while (day.getDay() !== 2);
function cost(lot, hour) {
    const start = new Date(day); start.setHours(hour);
    const r = T.bestCost(lot, start, HOURS * 60, {});
    return r.error ? null : r.total;
}

function row(l, extra) {
    return `<li><a href="./#lot=${l.lat.toFixed(6)},${l.lng.toFixed(6)}"><span class="n">${esc(l.name)}${l.info ? `<small>${esc(l.info)}</small>` : ""}</span>${extra}</a></li>`;
}

function page(city) {
    const lots = LOTS.filter(m => inside(m.lng, m.lat, BORDERS[city.border])).map(m => ({ ...m, name: (m.note || "חניון").trim() }));
    const free = lots.filter(m => m.color === "black").sort(byName);
    const paid = lots.filter(m => m.color === "violet").map(m => ({ ...m, day: cost(m, 10), eve: cost(m, 19) })).filter(m => m.day !== null).sort(byName);
    const eves = paid.filter(m => m.eve !== null);
    const medDay = Math.round(median(paid.map(m => m.day))), medEve = Math.round(median(eves.map(m => m.eve)));
    const cheaper = eves.filter(m => m.eve < m.day).length;
    const municipal = lots.filter(m => m.municipal).length;
    const res = lots.flatMap(m => (m.discounts || []).filter(d => d.who === city.resident && d.percent).slice(0, 1).map(d => d.percent));
    const pct = [...new Set(res)].sort((a, b) => a - b).map(p => p + "%").join(" או ");
    const total = free.length + paid.length;
    const [y, mo, d] = updated.split("-");
    const title = `חניונים ב${city.name}: מחירים וחניה חינם`;
    const desc = `${total} חניונים ב${city.name} לפי טווח מחיר. ${HOURS} שעות ביום חול עולות בדרך כלל ${medDay} ₪ בבוקר ו-${medEve} ₪ בערב. כולל חניונים עירוניים וחניה חינם.`;
    const groups = BANDS.map(([, label], i) => ({ label, i, items: paid.filter(m => band(m.day) === i) })).filter(g => g.items.length);
    return `<!DOCTYPE html>
<!-- נבנה אוטומטית מ-scripts/build-city-pages.js. לא לערוך כאן -->
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | חנה'לה</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE}${city.file}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${SITE}og.png">
<meta name="theme-color" content="#17224d">
<link rel="icon" href="favicon.png?v=2">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Karantina:wght@700&family=Rubik:wght@400;500;700&display=swap">
<link rel="stylesheet" href="brand.css">
<link rel="stylesheet" href="city.css">
</head>
<body>
<div class="brand-bar"><div class="in"><a class="plate" href="./" aria-label="חנה'לה, חזרה למפה"><b>חנה'לה</b><i>IL</i></a><span class="say">לפני שחונים, שואלים.</span></div></div>
<div class="curb" aria-hidden="true"></div>
<main>
<h1>חניונים ב${city.name}</h1>
<p class="lead">כמה עולה לחנות ${HOURS} שעות ביום חול? אותו חניון יכול לעלות הרבה פחות בערב.</p>
<div class="prices">
  <div><span>כניסה ב-10:00</span><b>${medDay} ₪</b></div>
  <div><span>כניסה ב-19:00</span><b>${medEve} ₪</b></div>
</div>
<p class="fine">מחיר חציוני של ${paid.length} חניונים בתשלום: חצי מהם זולים יותר וחצי יקרים יותר. בלי הנחות.</p>
<a class="cta" href="./">לאן נוסעים? חפשו במפה</a>

<h2>כדאי לדעת</h2>
<ul class="facts">
  <li>ב-${cheaper} מתוך ${eves.length} חניונים, כניסה ב-19:00 זולה יותר מכניסה ב-10:00.</li>
  <li>${municipal} מהחניונים ברשימה עירוניים.${res.length ? ` ב-${res.length} חניונים יש לתושבי ${city.name} עם תו חניה הנחה של ${pct}.` : ""}</li>
  <li>במפה אפשר לבחור שעה ומשך חניה, לסמן הנחות ולראות מחיר מחושב לכל חניון.</li>
</ul>

<h2>חניה חינם ב${city.name}</h2>
<ul class="lots">
${free.map(l => row(l, `<span class="p">חינם</span>`)).join("\n")}
</ul>

<h2>חניונים בתשלום לפי מחיר</h2>
<p class="fine">הטווחים הם ל-${HOURS} שעות ביום חול, בכניסה ב-10:00. ליד כל חניון מופיע הטווח בכניסה ב-19:00. לחיצה פותחת אותו במפה, עם המחיר המלא, תמונת השלט וניווט.</p>
<nav class="jump" aria-label="טווחי מחיר">${groups.map(g => `<a href="#p${g.i}">${g.label}</a>`).join("")}</nav>
${groups.map(g => `<section id="p${g.i}"><h3>${g.label} <small>${g.items.length} חניונים</small></h3>
<ul class="lots">
${g.items.map(l => row(l, `<span class="p">${l.eve === null ? "" : `<small>בערב</small>${BANDS[band(l.eve)][1]}`}</span>`)).join("\n")}
</ul></section>`).join("\n")}

<p class="fine">העדכון האחרון במפה: ${d}.${mo}.${y}. חלק מהמחירים הם הערכה, והמחיר הקובע הוא זה שבכניסה לחניון.</p>
<p><a href="./">למפת החניונים</a> · <a href="laws.html">חוקי חניה</a> · <a href="stats.html">מתי יש מקום בחניונים</a> · <a href="terms.html">תנאי שימוש</a></p>
</main>
</body>
</html>
`;
}

for (const city of CITIES) fs.writeFileSync(path.join(ROOT, city.file), page(city));
