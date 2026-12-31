// Madrid is UTC+1 at both January boundaries.
const start = Date.parse("2026-12-31T23:00:00Z");
const end = Date.parse("2027-01-02T23:00:00Z");
export function available(now) {
  return now >= start && now < end;
}

const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" });
const months =
  "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(" ");
const number = new Intl.NumberFormat("es-ES");
const day = (value) => {
  const t = Date.parse((value || "").replace(" ", "T"));
  return Number.isFinite(t) ? date.format(t) : "";
};
function plain(html) {
  const template = document.createElement("template");
  template.innerHTML = html.replace(/<[^>]*>/g, " ");
  return template.content.textContent.replace(/\s+/g, " ").trim();
}

export function buildStories({ posts, visits, likes }, strip = plain) {
  const journal = posts.filter((p) => p.status === "published" && day(p.created_at).startsWith("2026-"));
  if (!journal.length) return [];
  const series = months.map(() => 0);
  const days = new Set();
  const photos = [],
    movies = [],
    songs = [];
  const counts = [
    ["cariño", /\b(?:amor|cariño|besos?|abrazos?|quiero mucho|te quiero|te amo)\b/iu],
    ["risas", /j[aei]j[aei]|\b(?:risas?|reír|reímos)\b|😂|🤣/iu],
    ["nostalgia", /\b(?:extraño|nostalgia|echo de menos|añoro|echar de menos)\b/iu],
    ["ilusión", /\b(?:ilusión|ganas de|feliz|felicidad|emocionad[oa]|alegría)\b/iu],
    ["días difíciles", /\b(?:triste|lloré|llorar|agobiad[ao]|ansiedad|miedo)\b/iu],
  ].map(([label, re]) => ({ label, re, n: 0 }));
  let words = 0,
    longest = 0,
    longTitle = "";
  for (const post of journal) {
    const d = day(post.created_at);
    days.add(d);
    series[Number(d.slice(5, 7)) - 1]++;
    const body = strip(post.body || "");
    const total = (body.match(/[\p{L}\p{N}]+/gu) || []).length;
    words += total;
    if (total > longest) {
      longest = total;
      longTitle = post.title;
    }
    for (const row of counts) if (row.re.test(body)) row.n++;
    const track = /spotify|canci[oó]n|canciones|playlist|m[uú]sica|escuchando|banda sonora|open\.spotify/i;
    for (const media of post.media || []) {
      const item = {
        url: media.url,
        title: post.title,
        date: d.slice(8) + " " + months[Number(d.slice(5, 7)) - 1],
        caption: media.caption,
      };
      if (media.type === "image") {
        photos.push(item);
        if (track.test([post.title, media.caption, body].join(" "))) songs.push(item);
      }
      if (media.type === "video") movies.push(item);
    }
  }
  const max = Math.max(...series);
  const peak = months[series.indexOf(max)];
  const top = counts
    .filter((r) => r.n)
    .sort((a, b) => b.n - a.n)
    .slice(0, 4);
  const dinners = visits.filter((v) => day(v.visit_date || v.created).startsWith("2026-"));
  const loved = likes.filter((l) => day(l.created).startsWith("2026-"));
  const result = [
    {
      k: "diary",
      tag: "El diario de Fiona",
      title: String(journal.length),
      line: journal.length === 1 ? "entrada publicada" : "entradas publicadas",
      copy:
        (days.size === 1 ? "Un día para recordar. " : "Escribimos en " + days.size + " días distintos. ") +
        "Todo empezó con «" +
        journal[0].title +
        "».",
    },
    {
      k: "chart",
      tag: "El ritmo del diario",
      title: peak,
      line: max + " " + (max === 1 ? "entrada" : "entradas"),
      series,
      copy: "Así se repartieron nuestras historias, mes a mes.",
    },
    words && {
      k: "words",
      tag: "A darle al tucu tucu",
      title: number.format(words),
      line: "palabras",
      copy: "La entrada más larga fue «" + longTitle + "», con " + number.format(longest) + " palabras.",
    },
    top.length && {
      k: "mood",
      tag: "Entre líneas",
      title: "Cómo sonamos",
      rows: top.map((t) => [t.label, t.n]),
      copy: "Entradas con expresiones de cada tema. Una misma historia puede contar en varios.",
    },
    photos.length && {
      k: "photo",
      tag: "Carrete compartido",
      title: photos.length === 1 ? "1 foto" : photos.length + " fotos",
      items: photos,
    },
    movies.length && {
      k: "video",
      tag: "Con movimiento",
      title: movies.length === 1 ? "1 vídeo" : movies.length + " vídeos",
      items: movies,
    },
    songs.length && {
      k: "song",
      tag: "Banda sonora",
      title: "Lo que sonaba",
      items: songs,
      copy: "Imágenes de entradas que hablan de música.",
    },
    dinners.length && {
      k: "food",
      tag: "Restaurantes juntitos",
      title: "Mesa para dos",
      rows: dinners.slice(0, 3).map((d) => [d.name, d.score + " / 5"]),
      copy:
        dinners.length === 1
          ? "Nuestra primera mesa del año."
          : dinners.length + " visitas en el diario. Estas se llevaron las mejores notas.",
    },
    loved.length && {
      k: "likes",
      tag: "Pequeñas obsesiones",
      title: "Nos flipa",
      rows: loved.slice(-3).map((l) => [l.title, "♥"]),
      copy:
        loved.length === 1
          ? "Guardado este año."
          : "De las " + loved.length + " cosas que guardamos este año.",
    },
    {
      k: "end",
      tag: "Fin de la cara A",
      title: "¿Otro año juntitos?",
      line: "Feliz 2027, mi amor.",
      copy: "Que nos sigan faltando páginas.",
    },
  ];
  return result.filter(Boolean);
}
