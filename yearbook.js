// Madrid is UTC+1 at both January boundaries.
const start = Date.parse("2026-12-31T23:00:00Z");
const end = Date.parse("2027-01-02T23:00:00Z");
export function available(now) {
  return now >= start && now < end;
}
// The automatic introduction expires, but the annual diary card stays.
export function canView(personKey, now, hash = "") {
  return (
    (["andy", "fiona"].includes(personKey) && now >= start) ||
    (personKey === "andy" && hash === "#wrapped-test")
  );
}

const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" });
const months =
  "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(" ");
const number = new Intl.NumberFormat("es-ES");
const day = (value) => {
  const t = Date.parse((value || "").replace(" ", "T"));
  return Number.isFinite(t) ? date.format(t) : "";
};
export function readerText(html) {
  const template = document.createElement("template");
  template.innerHTML = html.replace(/<br\s*\/?>|<\/(?:p|div|li|h[1-6])>/gi, "\n");
  template.content.querySelectorAll("script,style,iframe").forEach((el) => el.remove());
  return template.content.textContent.replace(/\n{3,}/g, "\n\n").trim();
}

function plain(html) {
  const template = document.createElement("template");
  template.innerHTML = html.replace(/<[^>]*>/g, " ");
  return template.content.textContent.replace(/\s+/g, " ").trim();
}

export function buildStories({ posts, visits, likes, wishlist = [] }, strip = plain) {
  const journal = posts.filter((p) => p.status === "published" && day(p.created_at).startsWith("2026-"));
  if (!journal.length) return [];
  const authors = {
    fiona: { name: "Fio", posts: 0, words: 0 },
    andy: { name: "Andy", posts: 0, words: 0 },
  };
  const series = months.map(() => 0);
  const days = new Set();
  const photos = [],
    movies = [],
    tracks = [];
  const wordFreq = new Map();
  const stop = new Set(
    "que los las una uno unos unas del con por para como pero más mas muy ya nos les esta este esto eso esa ese hay han has sido ser son era fue han tiene tener todo toda todos todas cuando donde quien también tambien porque pues así asi sin sobre entre hasta desde luego solo sola tan tanto mucha mucho muchas muchos otro otra otros otras mismo misma cada vez día dia días dias hoy ayer mañana manana noche casa".split(
      " ",
    ),
  );
  const phrases =
    /(?:^|[^\p{L}\p{N}])((?:(?:te|t) (?:quiero|amo|echo de menos|extraño|adoro)|tqm|tkm|mi (?:amor|vida|niñ[oa]|cielo)|me (?:encantas|gustas)|buenos d[ií]as|buenas noches|juntitos|tucu tucu|no ligue|hola buenas|j{2,}|(?:j[aei]){2,}j?|(?:❤️|💗|💕|💖|🥹|😭|🫶|😂)+))(?![\p{L}\p{N}])/giu;
  let biggestLaugh = "",
    laughPost,
    firstLine = "";
  const firstByAuthor = {};
  let words = 0,
    longest = 0,
    longestPost;
  for (const post of journal) {
    const d = day(post.created_at);
    days.add(d);
    series[Number(d.slice(5, 7)) - 1]++;
    const body = strip(post.body || "");
    const total = (body.match(/[\p{L}\p{N}]+/gu) || []).length;
    // Their convention: Andy signs with a final standalone "A" (title or body); no A means Fiona.
    const signedA =
      /(?:^|\s)A[.!?…]*$/.test((post.title || "").trim()) || /(?:^|\s)A[.!?…]*$/.test(body.trim());
    const author = signedA ? "andy" : "fiona";
    authors[author].posts++;
    firstByAuthor[author] ??= post;
    authors[author].words += total;
    words += total;
    for (const raw of body.toLocaleLowerCase("es").match(/[\p{L}][\p{L}'’-]*/gu) || []) {
      const w = raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      if (w.length < 3 || stop.has(w) || /^j[aei]+j?$/.test(w)) continue;
      const e = wordFreq.get(w) || { label: raw, n: 0 };
      e.n++;
      wordFreq.set(w, e);
    }
    if (total > longest) {
      longest = total;
      longestPost = post;
    }
    if (post === journal[0]) {
      const first = (body.match(/^.*?[.!?](?=\s|$)/)?.[0] || body).trim();
      firstLine = first.length > 104 ? first.slice(0, 104).replace(/\s+\S*$/, "") + "…" : first;
    }
    for (const [, literal] of body.matchAll(phrases)) {
      const key = literal.toLocaleLowerCase("es");
      if (/^j/i.test(key) && !key.startsWith("junt") && literal.length > biggestLaugh.length) {
        biggestLaugh = literal;
        laughPost = post;
      }
    }
    // Named songs only: the music slide is a Spotify-style card, never our photos.
    // Songs also arrive as links: YouTube and Spotify, not just named in text.
    const trackDate = Number(d.slice(8)) + " " + months[Number(d.slice(5, 7)) - 1];
    for (const [pattern, label] of [
      [/contigo de pablopablo/i, "contigo · pablopablo"],
      [/cuando sea grande de alleh/i, "cuando sea grande · alleh"],
      [/taranta de alicante de yerai/i, "taranta de alicante · yerai cortés"],
    ])
      if (pattern.test(body) && !tracks.some((t) => t[0] === label)) tracks.push([label, trackDate]);
    for (const match of (post.body || "").matchAll(
      /https:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com\/watch\?[^\s"'<>]*v=|youtu\.be\/)([\w-]{6,20})|https:\/\/open\.spotify\.com\/(?:track|album)\/([\w]+)/gi,
    )) {
      const label =
        match[1] === "-sgNoFqQRgo"
          ? "pena (no tengas) · cheb rubën ▶ youtube"
          : match[1]
            ? "una canción ▶ youtube"
            : "una canción ♫ spotify";
      if (!tracks.some((t) => t[0] === label && t[1] === trackDate)) tracks.push([label, trackDate]);
    }
    // TikTok links live in the body, not in media: they are videos too.
    for (const match of (post.body || "").matchAll(
      /https:\/\/(?:(?:www|m)\.)?tiktok\.com\/@[\w.-]+\/video\/(\d{15,21})\/?|https:\/\/(?:(?:vm|vt)\.tiktok\.com\/|(?:www\.)?tiktok\.com\/t\/)([\w-]+)\/?/gi,
    ))
      if (!movies.some((m) => m.tiktok === match[0]))
        movies.push({
          tiktok: match[0],
          sources: post.tiktokSources,
          postId: post.id,
          title: post.title,
          date: d.slice(8) + " " + months[Number(d.slice(5, 7)) - 1],
          caption: "",
        });
    for (const media of post.media || []) {
      const item = {
        url: media.url,
        sources: media.sources,
        postId: post.id,
        title: post.title,
        date: d.slice(8) + " " + months[Number(d.slice(5, 7)) - 1],
        caption: media.caption,
      };
      if (media.type === "image") photos.push(item);
      if (media.type === "video") movies.push(item);
    }
  }
  // Andy's order: start on photo 9, the 8 March photo second.
  const mar8 = photos.find((item) => item.date.endsWith("8 marzo"));
  const ninth = photos[8];
  const orderedPhotos = [
    ...[ninth, mar8].filter(Boolean),
    ...photos.filter((item) => item !== mar8 && item !== ninth),
  ];
  // The train-window portrait is the third image in its entry.
  const portrait = photos.filter((item) => item.postId === "fqu1or4n37rrfnz")[2];
  const max = Math.max(...series);
  const peak = months[series.indexOf(max)];
  const top = Array.from(wordFreq.values())
    .filter((r) => r.n >= 2 || journal.length === 1)
    .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, "es"))
    .slice(0, 5);
  const dinners = visits.filter((v) => day(v.visit_date || v.created).startsWith("2026-"));
  const loved = likes.filter((l) => day(l.created).startsWith("2026-"));
  const first = journal[0];
  const firstDate = day(first.created_at);
  const result = [
    {
      k: "diary",
      tag: "a darle al tucu tucu",
      title: String(journal.length),
      line: journal.length === 1 ? "vez q nos dio por escribir" : "veces q nos dio por escribir",
      copy:
        days.size === 1
          ? "todo el mismo día"
          : journal.length === days.size
            ? days.size + " días contando nuestra vida"
            : "en " + days.size + " días distintos",
    },
    firstLine && {
      k: "first",
      tag: "así empezó todo JJjJJjJJJ",
      title: "“" + firstLine + "”",
      copy:
        first.title + " · " + Number(firstDate.slice(8)) + " de " + months[Number(firstDate.slice(5, 7)) - 1],
      links: [
        firstByAuthor.fiona && { postId: firstByAuthor.fiona.id, label: "leer tu primer post" },
        firstByAuthor.andy && { postId: firstByAuthor.andy.id, label: "leer mi primer post" },
      ].filter(Boolean),
    },
    {
      k: "chart",
      tag: "cuándo nos dio más por escribir",
      title: peak,
      line: max + (max === 1 ? " post" : " posts"),
      series,
    },
    {
      k: "authors",
      tag: "quién ha escrito más??",
      title:
        (authors.fiona.words === authors.andy.words
          ? "empate"
          : authors.fiona.words > authors.andy.words
            ? "tú, Fio"
            : "yo, Andy") + " 😏",
      byline: Object.values(authors),
      copy: "contado por la A final · a veces a mi novia se le olvida firmar, así lo he tenido en cuenta, de nada 🙈 · los borradores no cuentan, a ver si los subimos",
    },
    words && {
      k: "words",
      tag: "entre tú y yo hemos escrito",
      title: number.format(words),
      line: words === 1 ? "palabra" : "palabras",
      copy: "solo en «" + longestPost.title + "» hay " + number.format(longest) + " chulita 😏",
      postId: longestPost.id,
      link: "a ver qué contamos",
    },
    top.length && {
      k: "mood",
      tag: "palabras que más hemos usado",
      title: "muy de nosotros",
      // Most used at the top (01) down to least used at the bottom;
      // typing starts at the bottom row and climbs up to 01.
      rows: top.map((t) => [t.label, t.n]),
    },
    {
      k: "cry",
      tag: "veces q Andy ha llorado leyéndote",
      title: "innumerables",
      line: "Andy no ha querido que lo sepas 🙈",
      copy: "ese número queda entre nosotros… más de las q me gustaría admitir 🙈",
    },
    biggestLaugh.length >= 10 && {
      k: "laugh",
      tag: "la risa más larga del blog",
      title: biggestLaugh.slice(0, 52) + (biggestLaugh.length > 52 ? "…" : ""),
      copy: "en «" + laughPost.title + "»",
      postId: laughPost.id,
      link: "q nos hizo tanta gracia??",
    },
    orderedPhotos.length && {
      k: "photo",
      tag: "nuestra galería",
      title: "nuestro museo del Prado personal",
      line: orderedPhotos.length === 1 ? "1 fotito" : orderedPhotos.length + " fotitos",
      items: orderedPhotos,
      startIndex: Math.max(0, orderedPhotos.indexOf(portrait)),
    },
    movies.length && {
      k: "video",
      tag: "espera q hay más",
      title: movies.length === 1 ? "1 vídeo" : movies.length + " vídeos",
      items: movies,
    },
    tracks.length && {
      k: "song",
      tag: "cuando hablábamos de música",
      title: "¿te suena?",
      rows: tracks,
    },
    dinners.length && {
      k: "food",
      tag: "restaurantes juntitos",
      title: "¿volvemos?",
      rows: dinners.slice(0, 3).map((d) => [d.name, d.score + " / 5"]),
      copy: "hay que añadir más 🙈",
      // Wishlist rides along small on the same slide, no slide of its own.
      wishRows: wishlist.map((w) => [w.name, w.place || w.note || "pendiente"]),
    },
    !dinners.length && {
      k: "wishlist",
      tag: "y en 2027…",
      title: "wishlist ♡",
      rows: wishlist.length
        ? wishlist.map((w) => [w.name, w.place || w.note || "pendiente"])
        : [["aún por añadir", "2027"]],
      copy: wishlist.length ? "he añadido uno q te va a encantar" : "sitios a los q tenemos q ir juntitos",
    },
    loved.length && {
      k: "likes",
      tag: "Fio y Andy",
      title: "cosas q nos 💖",
      rows: loved
        .slice(-4)
        .map((l) => [
          l.title,
          l.expand?.person?.person_key === "andy"
            ? "Andy"
            : l.expand?.person?.person_key === "fiona"
              ? "Fio"
              : "♥",
        ]),
    },
    {
      k: "end",
      tag: "y eso q era un no ligue",
      title: "me sigues gustando mucho, mucho, mucho",
      line: "infinito. te quiero mucho mi amor ❤️",
      copy: "pronto nos veremos, de hecho en horas. estoy deseando abrazarte. hay muchas cosas q podría escribirte por aquí, pero quiero decírtelas en persona. y otras muchas q tú y yo sabemos sin necesidad de decirnoslas. te quiero mi amor. espero q este sea el primer Wrapped y el primer año de muchos: estoy muy contento de haberte conocido. y q las crónicas de un no ligue sigan extendiéndose hasta…\nq se nos acabe el blog…\n(no va a pasar 🤞)",
    },
  ];
  return result.filter(Boolean);
}

// Top-words typing, driven by JS so every letter really appears (the old
// CSS-only animation left later rows with border/colour/count but no letters
// on iPhone). One word at a time, letter by letter, then a short pause.
export function typedRows(rows, elapsedMs) {
  // Bottom row (least used) types first, then upwards to 01 at the top.
  let t = elapsedMs - 450;
  const out = rows.map(() => ({ text: "", started: false, done: false }));
  for (let i = rows.length - 1; i >= 0; i--) {
    const [label] = rows[i];
    if (t < 0) break;
    const chars = Math.min(label.length, Math.floor(t / 160) + 1);
    out[i] = { text: label.slice(0, chars), started: true, done: chars >= label.length };
    t -= label.length * 160 + 550;
  }
  return out;
}
export function typedDuration(rows) {
  return 450 + rows.reduce((sum, [label]) => sum + label.length * 160 + 550, 0);
}
