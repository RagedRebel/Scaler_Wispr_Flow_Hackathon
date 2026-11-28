import type { Day, RecordEntry } from "../api";
import { showDate } from "../api";
import { copy, type Language } from "../languages";
const notice = copy.en.notice;
export function cardLines(entry: RecordEntry, lang: Language) {
  const t = copy[lang],
    d = entry.structured_json;
  return [
    t.doctorCard,
    t.date +
      " · " +
      new Intl.DateTimeFormat(lang + "-IN", {
        dateStyle: "long",
        timeZone: "Asia/Kolkata",
      }).format(new Date(entry.created_at)),
    t.symptoms + " · " + (d.symptoms.join(", ") || t.none),
    t.duration + " · " + (d.duration_days ?? t.unavailable),
    t.medications + " · " + (d.medications.join(", ") || t.none),
    t.tier +
      " · " +
      { GREEN: "✓ " + t.green, AMBER: "△ " + t.amber, RED: "! " + t.red }[
        entry.tier
      ],
    t.risk + " · " + entry.risk_score.toFixed(2),
    ...(d.red_flags.length ? [t.flags + " · " + d.red_flags.join(", ")] : []),
  ];
}
export function whatsApp(entry: RecordEntry, days: Day[], lang: Language) {
  const t = copy[lang];
  const points = days.map(
    (d) => showDate(d.date, lang) + "  " + (d.risk?.toFixed(2) ?? "—"),
  );
  const graph = days
    .map((d) => (d.risk === null ? "·" : "▁▂▃▄▅▆▇█"[Math.round(d.risk * 7)]))
    .join("");
  return (
    "https://wa.me/?text=" +
    encodeURIComponent(
      [
        "Dhun",
        ...cardLines(entry, lang),
        t.chart,
        graph,
        ...points,
        t.notice,
        ...(lang === "en" ? [] : [notice]),
      ].join("\n"),
    )
  );
}
export async function downloadPDF(
  entry: RecordEntry,
  days: Day[],
  lang: Language,
) {
  const { jsPDF } = await import("jspdf");
  const t = copy[lang];
  // Browser font shaping preserves Indic scripts in the exported card.
  await document.fonts.ready;
  const mark = new Image();
  mark.src = "/dhun-mark.svg";
  await mark.decode();
  const canvas = document.createElement("canvas");
  canvas.width = 1060;
  const c = canvas.getContext("2d");
  if (!c) throw Error("PDF renderer unavailable");
  c.font = "28px sans-serif";
  const wrap = (line: string) => {
    const rows: string[] = [];
    let row = "";
    for (const ch of Array.from(line)) {
      if (c.measureText(row + ch).width > 928) {
        rows.push(row);
        row = "";
      }
      row += ch;
    }
    rows.push(row);
    return rows;
  };
  const lines = cardLines(entry, lang).flatMap(wrap),
    disclaimer = [t.notice, ...(lang === "en" ? [] : [notice])].flatMap(wrap);
  canvas.height = 320 + (lines.length + disclaimer.length) * 44 + 300;
  c.fillStyle = "#f8f8f1";
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = "#302838";
  c.font = "bold 56px sans-serif";
  c.drawImage(mark, 60, 38, 54, 54);
  c.fillText("dhun", 128, 85);
  let y = 148;
  c.font = "28px sans-serif";
  for (const line of lines) {
    c.fillText(line, 60, y);
    y += 44;
  }
  y += 30;
  c.fillText(t.chart, 60, y);
  y += 28;
  const top = y,
    h = 164,
    x0 = 105,
    w = 840;
  c.font = "22px sans-serif";
  for (const risk of [0, 0.35, 0.65, 1]) {
    const yp = top + (1 - risk) * h;
    c.strokeStyle = "#c7c6be";
    c.beginPath();
    c.moveTo(x0, yp);
    c.lineTo(x0 + w, yp);
    c.stroke();
    c.fillText(String(risk), 45, yp + 6);
  }
  c.strokeStyle = "#694778";
  c.lineWidth = 4;
  c.beginPath();
  let connected = false;
  days.forEach((d, i) => {
    if (d.risk === null) {
      connected = false;
      return;
    }
    const x = x0 + (i * w) / (days.length - 1),
      yp = top + h * (1 - d.risk);
    if (connected) c.lineTo(x, yp);
    else c.moveTo(x, yp);
    connected = true;
  });
  c.stroke();
  days.forEach((d, i) => {
    if (d.risk !== null) {
      c.beginPath();
      c.arc(
        x0 + (i * w) / (days.length - 1),
        top + h * (1 - d.risk),
        5,
        0,
        2 * Math.PI,
      );
      c.fill();
    }
  });
  y += h + 38;
  c.fillText(showDate(days[0].date, lang), x0, y);
  c.fillText(showDate(days.at(-1)!.date, lang), x0 + w - 65, y);
  y += 70;
  c.font = "26px sans-serif";
  for (const line of disclaimer) {
    c.fillText(line, 60, y);
    y += 44;
  }
  const pdf = new jsPDF();
  const scale = Math.min(190 / canvas.width, 277 / canvas.height);
  pdf.addImage(
    canvas.toDataURL("image/png"),
    "PNG",
    10,
    10,
    canvas.width * scale,
    canvas.height * scale,
  );
  pdf.save("Dhun-doctor-summary.pdf");
}
