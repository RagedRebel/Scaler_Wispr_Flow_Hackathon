import { indianDay } from "../api";
import { languages, copy } from "../languages";

export function parseCommand(text: string) {
  const phrase = text
    .trim()
    .toLocaleLowerCase()
    .replace(/[.!?।]+$/u, "");
  if (
    Object.values(copy).some((t) => phrase === t.confirm.toLocaleLowerCase()) ||
    phrase === "confirm"
  )
    return { confirm: true };
  const now = new Date(indianDay() + "T12:00:00+05:30");
  let last = -1,
    weekday = -1;
  for (let i = 0; i < 7; i++) {
    const ref = new Date(Date.UTC(2024, 0, 7 + i, 12));
    for (const language of languages) {
      const name = new Intl.DateTimeFormat(language.locale, {
        weekday: "long",
        timeZone: "Asia/Kolkata",
      })
        .format(ref)
        .toLocaleLowerCase();
      const pos = phrase.lastIndexOf(name);
      if (pos > last) {
        last = pos;
        weekday = i;
      }
    }
  }
  if (weekday >= 0) {
    const current = new Date(indianDay(now) + "T12:00:00Z").getUTCDay();
    return {
      onset_date: indianDay(
        new Date(now.getTime() - ((current - weekday + 7) % 7) * 86400000),
      ),
    };
  }
  const days = phrase.match(/(\d{1,4})\s*(days?|दिन|ದಿನ|நாட்|రోజు|दिवस|দিন)/u);
  if (days)
    return {
      onset_date: indianDay(
        new Date(now.getTime() - Number(days[1]) * 86400000),
      ),
    };
  return {};
}
