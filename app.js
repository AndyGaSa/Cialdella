import { backend, POCKETBASE_URL, parseResetToken } from "./backend.js";

// Cache entries hold protected-file URLs with a short-lived file token, so
// namespace them by backend host and version: after a backend move, entries
// minted by the previous backend are never served.
const CACHE_PREFIX = `cialdella:v4:${new URL(POCKETBASE_URL).host}:`;
const DATE_FORMATTER = new Intl.DateTimeFormat("es-ES", {
  day: "2-digit",
  month: "long",
  year: "numeric",
});
const LEGACY_CACHE_KEYS = ["cialdella_posts", "cialdella_likes", "cialdella_restaurants"];
const GATE_EMAILS = {
  fiona: "andybdn@hotmail.es",
  andy: "iam@andygarcia.dev",
};

export default {
  data() {
    return {
      gateUnlocked: false,
      isRestoringSession: false,
      gateInput: "",
      gateError: "",
      gateMessage: "",
      forgotPasswordMode: false,
      forgotPasswordEmail: "",
      forgotPasswordError: "",
      forgotPasswordMessage: "",
      isSendingReset: false,
      recoveryMode: false,
      recoveryReady: false,
      recoveryToken: "",
      recoveryPassword: "",
      recoveryPasswordConfirm: "",
      recoveryError: "",
      recoveryMessage: "",
      isSavingRecovery: false,
      gateUser: "fiona",
      gateFloatItems: [],
      hasInitialized: false,
      initialPosts: null,
      postsRequest: 0,
      nextPostPage: null,
      postPage: 1,
      totalPostPages: 1,
      likesRequest: 0,
      restaurantsRequest: 0,
      isMobile: window.matchMedia("(max-width: 960px)").matches,
      posts: [],
      likes: [],
      restaurants: [],
      restaurantCount: null,
      restaurantCountRequest: 0,
      restaurantTab: "visited",
      wishToVisit: null,
      wishlist: [],
      wishEditor: false,
      fromWrapped: false,
      wishlistRequest: 0,
      wishlistLoading: false,
      wishlistAvailable: null,
      wishlistError: "",
      wishlistSaving: false,
      wishlistForm: { name: "", place: "", note: "" },
      currentLike: null,
      currentRestaurant: null,
      likesOwner: "fiona",
      likesEmojis: {
        fiona: "🌸",
        andy: "🤘",
      },
      likesTheme: {
        fiona: "",
        andy: "",
      },
      view: "list",
      currentPost: null,
      currentUserId: "",
      journalPhoto: "",
      editor: {
        title: "",
        body: "",
        status: "draft",
      },
      likesEditor: {
        id: "",
        title: "",
        description: "",
        imageFile: null,
        imagePreview: "",
        imageUrl: "",
        imagePath: "",
        externalUrl: "",
        isObjectUrl: false,
      },
      restaurantEditor: {
        id: "",
        name: "",
        place: "",
        description: "",
        score: 3,
        visitDate: "",
      },
      likesEditorOpen: false,
      pendingMedia: [],
      pendingRestaurantPhotos: [],
      isEdit: false,
      isRestaurantEdit: false,
      isSavingLike: false,
      isSavingRestaurant: false,
      isLikesLoading: false,
      isRestaurantsLoading: false,
      likesError: "",
      restaurantsError: "",
      errorMsg: "",
      isSavingPost: false,
      lightbox: {
        open: false,
        url: "",
      },
      isLoading: false,
    };
  },
  computed: {
    postsPerPage() {
      return this.isMobile ? 5 : 15;
    },
    likesOwnerName() {
      return this.likesOwner === "andy" ? "Andy" : "Fiona";
    },
    likesOwnerLabels() {
      return {
        fiona: `Fio ${this.likesEmojis.fiona}`,
        andy: `Andy ${this.likesEmojis.andy}`,
      };
    },
  },
  mounted() {
    const appRoot = document.getElementById("app");
    if (appRoot) {
      appRoot.classList.add("vue-ready");
    }
    this.purgeStaleCaches();
    const knownUser = backend.currentUser();
    const knownPerson = knownUser?.person_key;
    if (!knownUser) this.buildGateFloats();
    if (knownPerson === "andy" || knownPerson === "fiona") {
      this.gateUser = knownPerson;
    }
    this.startRecoveryFromUrl();
    // A reset link opened in an already-loaded tab only changes the hash,
    // so also listen for it (fresh-page load is handled above).
    window.addEventListener("popstate", this.onWishBack);
    window.addEventListener("hashchange", this.startRecoveryFromUrl);
    if (!this.recoveryMode) {
      this.isRestoringSession = Boolean(knownUser);
      backend.initialSession(this.postsPerPage).then(({ record, posts }) => {
        this.isRestoringSession = false;
        if (record && !this.recoveryMode && !this.gateUnlocked) {
          this.initialPosts = posts;
          this.currentUserId = record.id || "";
          if (record.person_key === "andy" || record.person_key === "fiona") {
            this.gateUser = record.person_key;
          }
          this.gateUnlocked = true;
        } else if (!this.gateUnlocked && !this.gateFloatItems.length) {
          this.buildGateFloats();
        }
      });
    } else if (knownUser) {
      this.buildGateFloats();
    }
  },
  watch: {
    async currentUserId(id) {
      this.journalPhoto = "";
      if (!id) return;
      try {
        const entry = await backend.getPost("vv9ynwdp9rl22at");
        const dinner = entry.media.filter((item) => item.type === "image")[1];
        if (
          this.currentUserId === id &&
          entry.status === "published" &&
          dinner?.path &&
          dinner.url !== dinner.external_url
        )
          this.journalPhoto = dinner.url;
      } catch {
        // Keep the lilies when the protected photo is unavailable.
      }
    },
    gateUnlocked(next) {
      if (next) {
        this.initializeApp();
      }
    },
    view(next) {
      if (next !== "restaurants") {
        this.wishEditor = false;
        this.fromWrapped = false;
      }
      this.scrollToTop();
    },
  },
  beforeUnmount() {
    if (this.mediaQuery && this.handleMediaChange) {
      this.mediaQuery.removeEventListener("change", this.handleMediaChange);
    }
    window.removeEventListener("keydown", this.handleKeydown);
    window.removeEventListener("popstate", this.onWishBack);
    window.removeEventListener("hashchange", this.startRecoveryFromUrl);
  },
  methods: {
    toggleForgotPassword() {
      this.forgotPasswordMode = !this.forgotPasswordMode;
      this.gateInput = "";
      this.gateError = "";
      if (!this.forgotPasswordMode) {
        this.forgotPasswordEmail = "";
        this.forgotPasswordError = "";
        this.forgotPasswordMessage = "";
      }
    },

    async sendPasswordResetEmail() {
      if (this.isSendingReset) return;

      const email = this.forgotPasswordEmail.trim();

      if (!email) {
        this.forgotPasswordError = "Pon tu email.";
        return;
      }

      this.isSendingReset = true;
      this.forgotPasswordError = "";
      this.forgotPasswordMessage = "";

      try {
        await backend.requestPasswordReset(email);
        // PocketBase answers the same whether or not the account exists.
        this.forgotPasswordMessage = `Si ${email} tiene cuenta, te llegará un enlace. Revisa tu bandeja.`;
        this.forgotPasswordEmail = "";
      } catch (error) {
        this.forgotPasswordError = error.message || "No pude enviar el email.";
      } finally {
        this.isSendingReset = false;
      }
    },
    buildGateFloats() {
      const assets = ["assets/limon.png", "assets/argentina.png", "assets/alaca.png", "assets/agz.jpg"];
      const shuffle = (list) => [...list].sort(() => Math.random() - 0.5);
      const rand = (min, max) => Math.random() * (max - min) + min;
      const baseLeft = [8, 42, 76, 90];
      const items = shuffle(assets).map((url, idx) => {
        const jitter = rand(-3, 3);
        return {
          url,
          left: `${Math.max(6, Math.min(92, baseLeft[idx] + jitter))}%`,
          duration: `${rand(16, 22).toFixed(1)}s`,
          delay: `${rand(0, 2.8).toFixed(1)}s`,
        };
      });
      this.gateFloatItems = items;
    },
    startRecoveryFromUrl() {
      const token = parseResetToken(window.location.hash, window.location.search);
      if (!token) return;
      this.gateUnlocked = false;
      this.gateInput = "";
      this.gateError = "";
      this.gateMessage = "";
      this.forgotPasswordMode = false;
      this.recoveryPassword = "";
      this.recoveryPasswordConfirm = "";
      if (this.hasInitialized) {
        this.mediaQuery?.removeEventListener("change", this.handleMediaChange);
        window.removeEventListener("keydown", this.handleKeydown);
        this.hasInitialized = false;
        this.posts = [];
        this.nextPostPage = null;
        this.postPage = 1;
        this.totalPostPages = 1;
        this.postsRequest++;
        this.isLoading = false;
        this.likes = [];
        this.restaurants = [];
        this.restaurantCount = null;
        this.restaurantCountRequest++;
        this.restaurantsRequest++;
        this.wishlistRequest++;
        this.fromWrapped = false;
        this.wishEditor = false;
        this.wishlist = [];
        this.wishlistAvailable = null;
        this.wishlistForm = { name: "", place: "", note: "" };
        this.restaurantTab = "visited";
        this.wishToVisit = null;
        this.currentPost = null;
        this.currentLike = null;
        this.currentRestaurant = null;
        this.view = "list";
      }
      this.recoveryMode = true;
      this.recoveryReady = true;
      this.recoveryToken = token;
      this.recoveryMessage = "Enlace recibido. Ahora pon la nueva contraseña.";
      this.recoveryError = "";
      this.clearRecoveryUrl();
    },
    cancelRecovery() {
      this.recoveryPassword = "";
      this.recoveryPasswordConfirm = "";
      this.recoveryToken = "";
      this.recoveryMode = false;
      this.recoveryReady = false;
      this.recoveryError = "";
      this.recoveryMessage = "";
    },
    clearRecoveryUrl() {
      const params = new URLSearchParams(window.location.search);
      params.delete("reset_token");
      const query = params.toString();
      const cleanUrl = `${window.location.pathname}${query ? `?${query}` : ""}`;
      window.history.replaceState({}, document.title, cleanUrl);
    },
    initializeApp() {
      if (this.hasInitialized) return;
      this.hasInitialized = true;
      this.lightbox = { open: false, url: "" };
      this.mediaQuery = window.matchMedia("(max-width: 960px)");
      this.handleMediaChange = (event) => {
        if (this.isMobile === event.matches) return;
        const offset = (this.postPage - 1) * this.postsPerPage;
        this.isMobile = event.matches;
        const page = Math.floor(offset / this.postsPerPage) + 1;
        this.posts = [];
        this.postPage = page;
        this.totalPostPages = 1;
        this.loadPosts(null, page);
      };
      this.isMobile = this.mediaQuery.matches;
      this.mediaQuery.addEventListener("change", this.handleMediaChange);
      window.addEventListener("keydown", this.handleKeydown);
      this.setLikesTheme();
      this.setLikesEmojis();
      this.loadCachedData();
      const pending = this.initialPosts;
      this.initialPosts = null;
      this.loadPosts(pending);
      this.loadRestaurantCount();
    },
    storageAvailable() {
      try {
        const testKey = "__cialdella_test__";
        localStorage.setItem(testKey, "1");
        localStorage.removeItem(testKey);
        return true;
      } catch {
        return false;
      }
    },
    readCache(key) {
      if (!this.storageAvailable()) return null;
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || !parsed.ts) return null;
        const age = Date.now() - parsed.ts;
        const ttl = 5 * 60 * 1000;
        if (age > ttl) return null;
        return parsed.data;
      } catch {
        return null;
      }
    },
    writeCache(key, data) {
      if (!this.storageAvailable()) return;
      try {
        localStorage.setItem(key, JSON.stringify({ ts: Date.now(), data }));
      } catch {
        // ignore storage failures
      }
    },
    clearCache(key) {
      if (!this.storageAvailable()) return;
      try {
        localStorage.removeItem(key);
      } catch {
        // ignore storage failures
      }
    },
    clearPostCaches() {
      for (const name of ["posts", "posts:5", "posts:15"]) this.clearCache(this.cacheKey(name));
    },
    cacheKey(name) {
      return `${CACHE_PREFIX}${this.currentUserId || "anonymous"}:${name}`;
    },
    // Drop pre-namespace and previous-backend entries, without touching
    // other apps' keys or the PocketBase auth session (pocketbase_auth).
    purgeStaleCaches() {
      if (!this.storageAvailable()) return;
      try {
        const stale = [];
        for (let i = 0; i < localStorage.length; i += 1) {
          const key = localStorage.key(i);
          if (!key) continue;
          if (LEGACY_CACHE_KEYS.includes(key)) stale.push(key);
          else if (key.startsWith("cialdella:v2:")) stale.push(key);
          else if (key.startsWith("cialdella:v3:")) stale.push(key);
          else if (key.startsWith("cialdella:v4:") && !key.startsWith(CACHE_PREFIX)) stale.push(key);
        }
        stale.forEach((key) => localStorage.removeItem(key));
      } catch {
        // ignore storage failures
      }
    },
    loadCachedData() {
      this.purgeStaleCaches();
      const cachedPosts =
        this.readCache(this.cacheKey("posts:" + this.postsPerPage)) || this.readCache(this.cacheKey("posts"));
      if (cachedPosts?.length) {
        this.posts = cachedPosts.slice(0, this.postsPerPage);
      }
      const cachedLikes = this.readCache(this.cacheKey("likes"));
      if (cachedLikes) {
        if (cachedLikes.fiona?.length) {
          this.likes = cachedLikes.fiona;
          this.likesOwner = "fiona";
        } else if (cachedLikes.andy?.length) {
          this.likes = cachedLikes.andy;
          this.likesOwner = "andy";
        }
      }
      const cachedRestaurants = this.readCache(this.cacheKey("restaurants"));
      if (Array.isArray(cachedRestaurants)) {
        this.restaurants = cachedRestaurants;
        this.restaurantCount = cachedRestaurants.length;
      }
      const cachedCount = this.readCache(this.cacheKey("restaurant-count"));
      if (Number.isInteger(cachedCount)) this.restaurantCount = cachedCount;
    },
    hasHtml(value = "") {
      return /<\/?[a-z][\s\S]*>/i.test(value);
    },
    plainTextLines(html = "") {
      if (!html) return "";
      const holder = document.createElement("div");
      const withBreaks = html
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/p>/gi, "\n")
        .replace(/<\/div>/gi, "\n");
      holder.innerHTML = withBreaks;
      return (holder.innerText || holder.textContent || "")
        .replace(/\r/g, "")
        .replace(/\n\s*\n+/g, "\n")
        .trim();
    },
    plainTextInline(html = "") {
      if (!html) return "";
      const holder = document.createElement("div");
      const withSpaces = html.replace(/<br\s*\/?>/gi, " ").replace(/<\/(p|div|li|h[1-6])>/gi, " ");
      holder.innerHTML = withSpaces;
      return (holder.innerText || holder.textContent || "").replace(/\s+/g, " ").trim();
    },
    sealLetter(html = "") {
      const text = this.plainTextLines(html);
      if (!text) return "";
      const lines = text
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      if (!lines.length) return "";
      const lastLine = lines[lines.length - 1];
      const cleaned = lastLine.replace(/[^a-zA-Z]+$/g, "");
      if (!cleaned) return "";
      const lastChar = cleaned.slice(-1).toLowerCase();
      if (lastChar === "a" || lastChar === "f") return lastChar.toUpperCase();
      return "";
    },
    renderContent(value = "") {
      if (!value) return "";
      if (this.hasHtml(value)) return value;
      const holder = document.createElement("div");
      holder.textContent = value;
      return holder.innerHTML.replace(/\n/g, "<br />");
    },
    normalizeFontTags(value = "") {
      if (!value || !this.hasHtml(value)) return value || "";
      const sizeMap = {
        1: 12,
        2: 14,
        3: 16,
        4: 18,
        5: 20,
        6: 24,
        7: 28,
      };
      const holder = document.createElement("div");
      holder.innerHTML = value;
      holder.querySelectorAll("font[size]").forEach((node) => {
        const sizeAttr = node.getAttribute("size");
        const px = sizeMap[sizeAttr] || 16;
        const span = document.createElement("span");
        Array.from(node.attributes).forEach((attr) => {
          if (attr.name !== "size") span.setAttribute(attr.name, attr.value);
        });
        const existingStyle = span.getAttribute("style") || "";
        const mergedStyle = existingStyle ? `${existingStyle}; font-size: ${px}px;` : `font-size: ${px}px;`;
        span.setAttribute("style", mergedStyle);
        span.innerHTML = node.innerHTML;
        node.replaceWith(span);
      });
      return holder.innerHTML;
    },
    setEditorContent(target, html) {
      const el =
        target === "likes"
          ? this.$refs.likesBody
          : target === "restaurant"
            ? this.$refs.restaurantBody
            : this.$refs.editorBody;
      if (!el) return;
      el.innerHTML = this.renderContent(html || "");
    },
    syncEditorHtml(target) {
      const el =
        target === "likes"
          ? this.$refs.likesBody
          : target === "restaurant"
            ? this.$refs.restaurantBody
            : this.$refs.editorBody;
      if (!el) return;
      const html = el.innerHTML || "";
      if (target === "likes") {
        this.likesEditor.description = html;
      } else if (target === "restaurant") {
        this.restaurantEditor.description = html;
      } else {
        this.editor.body = html;
      }
    },
    applyFormat(command, value, target) {
      const el =
        target === "likes"
          ? this.$refs.likesBody
          : target === "restaurant"
            ? this.$refs.restaurantBody
            : this.$refs.editorBody;
      if (!el) return;
      const selection = window.getSelection();
      if (!selection || selection.rangeCount === 0) return;
      el.focus();
      if (command === "hiliteColor") {
        const next = value;
        document.execCommand("hiliteColor", false, next);
        document.execCommand("backColor", false, next);
      } else {
        document.execCommand(command, false, value);
      }
      this.syncEditorHtml(target);
    },
    clearFormat(target) {
      const el =
        target === "likes"
          ? this.$refs.likesBody
          : target === "restaurant"
            ? this.$refs.restaurantBody
            : this.$refs.editorBody;
      if (!el) return;
      const selection = window.getSelection();
      if (!selection || selection.rangeCount === 0) return;
      el.focus();
      document.execCommand("removeFormat", false, null);
      document.execCommand("unlink", false, null);
      // Reset to base font size to avoid tiny defaults after clear.
      document.execCommand("fontSize", false, "3");
      this.syncEditorHtml(target);
    },
    getSelectionFontIndex() {
      const sizes = [12, 14, 16, 18, 20, 24, 28];
      const selection = window.getSelection();
      if (!selection || selection.rangeCount === 0) return 2;
      const node = selection.focusNode;
      const el = node?.nodeType === 1 ? node : node?.parentElement;
      if (!el) return 2;
      const raw = window.getComputedStyle(el).fontSize;
      const current = parseFloat(raw);
      if (!current || Number.isNaN(current)) return 2;
      let closest = 0;
      let best = Infinity;
      sizes.forEach((size, idx) => {
        const diff = Math.abs(size - current);
        if (diff < best) {
          best = diff;
          closest = idx;
        }
      });
      return closest;
    },
    adjustFontSize(direction, target) {
      const el =
        target === "likes"
          ? this.$refs.likesBody
          : target === "restaurant"
            ? this.$refs.restaurantBody
            : this.$refs.editorBody;
      if (!el) return;
      const selection = window.getSelection();
      if (!selection || selection.rangeCount === 0) return;
      el.focus();
      const sizes = [12, 14, 16, 18, 20, 24, 28];
      const currentIdx = this.getSelectionFontIndex();
      const nextIdx =
        direction === "up" ? Math.min(sizes.length - 1, currentIdx + 1) : Math.max(0, currentIdx - 1);
      const fontSizeValue = String(nextIdx + 1);
      document.execCommand("fontSize", false, fontSizeValue);
      this.syncEditorHtml(target);
    },
    normalizeColor(value = "") {
      if (!value) return "";
      const lower = value.toLowerCase().trim();
      if (lower === "transparent") return "transparent";
      if (lower.startsWith("#")) {
        const hex = lower.slice(1);
        const full =
          hex.length === 3
            ? hex
                .split("")
                .map((c) => c + c)
                .join("")
            : hex;
        const r = parseInt(full.slice(0, 2), 16);
        const g = parseInt(full.slice(2, 4), 16);
        const b = parseInt(full.slice(4, 6), 16);
        return `rgb(${r}, ${g}, ${b})`;
      }
      return lower.replace(/\s+/g, "");
    },
    onEditorInput() {
      this.syncEditorHtml("post");
    },
    onLikesInput() {
      this.syncEditorHtml("likes");
    },
    onRestaurantInput() {
      this.syncEditorHtml("restaurant");
    },
    scrollToTop() {
      document.querySelector(".content")?.scrollTo({ top: 0, left: 0, behavior: "auto" });
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    },
    async submitGate() {
      if (this.isRestoringSession) return;
      const trimmed = this.gateInput.trim();
      if (!trimmed) return;
      this.gateError = "";
      this.gateMessage = "";
      const email = GATE_EMAILS[this.gateUser] || GATE_EMAILS.fiona;
      try {
        const record = await backend.signIn(email, trimmed);
        this.currentUserId = record.id || "";
        this.gateInput = "";
        this.gateUnlocked = true;
      } catch (error) {
        this.gateError = error.status === 400 ? "contraseña incorrecta" : "No puedo validar sin internet.";
      }
    },
    async submitRecoveryPassword() {
      if (this.isSavingRecovery) return;
      const password = this.recoveryPassword.trim();
      const confirmPassword = this.recoveryPasswordConfirm.trim();

      if (!password || password.length < 8) {
        this.recoveryError = "Pon una contraseña de al menos 8 caracteres.";
        return;
      }
      if (password !== confirmPassword) {
        this.recoveryError = "Las contraseñas no coinciden.";
        return;
      }
      if (!this.recoveryToken) {
        this.recoveryError = "El enlace ya no vale. Pide otro email.";
        return;
      }

      this.isSavingRecovery = true;
      this.recoveryError = "";
      try {
        await backend.confirmPasswordReset(this.recoveryToken, password);
        this.cancelRecovery();
        this.gateMessage = "Contraseña cambiada. Ya puedes entrar.";
      } catch (error) {
        this.recoveryError =
          error.status === 400
            ? "El enlace no es válido o ha caducado. Pide otro email."
            : "No pude cambiar la contraseña. Inténtalo de nuevo.";
      } finally {
        this.isSavingRecovery = false;
      }
    },
    friendlyDate(dateString) {
      if (!dateString) return "";
      return DATE_FORMATTER.format(new Date(dateString));
    },
    setLikesTheme() {
      const palette = [
        "linear-gradient(140deg, #f7ede2 0%, #f5cac3 100%)",
        "linear-gradient(140deg, #f7ede2 0%, #f6bd60 100%)",
        "linear-gradient(140deg, #f7ede2 0%, #f28482 100%)",
        "linear-gradient(140deg, #f7ede2 0%, #84a59d 100%)",
        "linear-gradient(140deg, #f5cac3 0%, #f28482 100%)",
      ];
      const pick = (exclude) => {
        const options = palette.filter((item) => item !== exclude);
        return options[Math.floor(Math.random() * options.length)];
      };
      const fiona = pick();
      this.likesTheme = {
        fiona,
        andy: pick(fiona),
      };
    },
    setLikesEmojis() {
      const fiona = ["🌸", "🌺", "🌷"];
      const andy = ["🤘", "🤠", "😇"];
      this.likesEmojis = {
        fiona: fiona[Math.floor(Math.random() * fiona.length)],
        andy: andy[Math.floor(Math.random() * andy.length)],
      };
    },
    excerpt(text = "") {
      const clean = this.plainTextLines(text).trim();
      return clean.length > 120 ? `${clean.slice(0, 117)}...` : clean;
    },
    likesExcerpt(text = "") {
      const clean = this.plainTextInline(text);
      if (!clean) return "";
      const words = clean.split(" ");
      return words.length > 4 ? `${words.slice(0, 4).join(" ")}...` : clean;
    },
    restaurantExcerpt(text = "") {
      const clean = this.plainTextInline(text);
      return clean.length > 84 ? `${clean.slice(0, 81)}...` : clean;
    },
    scoreLabel(value) {
      const num = Number(value || 0);
      if (!num) return "sin nota";
      return num.toFixed(1);
    },
    isFileName(value = "") {
      return /\.(png|jpe?g|gif|webp|mp3|wav|m4a|mp4|mov|m4v)$/i.test(value.trim());
    },
    shouldShowCaption(item) {
      if (!item?.caption) return false;
      return !this.isFileName(item.caption);
    },
    async changePostPage(page) {
      if (this.isLoading || page < 1 || page > this.totalPostPages || page === this.postPage) return;
      await this.loadPosts(null, page);
      if (this.postPage === page) {
        await this.$nextTick();
        this.scrollToTop();
      }
    },
    async loadPosts(pending = null, page = 1) {
      if (!Number.isInteger(page) || page < 1) return;
      this.lightbox = { open: false, url: "" };
      this.errorMsg = "";
      this.isLoading = true;
      const userId = this.currentUserId;
      const request = ++this.postsRequest;
      try {
        let result = pending ? await pending : await backend.listPosts(page, this.postsPerPage);
        if (result.error) throw result.error;
        if (!this.gateUnlocked || this.currentUserId !== userId || request !== this.postsRequest) return;
        if (result.perPage !== this.postsPerPage || page > result.totalPages) {
          result = await backend.listPosts(Math.min(page, result.totalPages || 1), this.postsPerPage);
        }
        if (result.error) throw result.error;
        if (!this.gateUnlocked || this.currentUserId !== userId || request !== this.postsRequest) return;
        this.nextPostPage = result.nextPage;
        this.postPage = result.page;
        this.totalPostPages = result.totalPages;
        this.posts = result.items;
        if (page === 1) this.writeCache(this.cacheKey("posts:" + this.postsPerPage), this.posts);
      } catch (error) {
        if (request === this.postsRequest) this.errorMsg = `No pude cargar los posts. ${error.message}`;
      } finally {
        if (request === this.postsRequest) this.isLoading = false;
      }
    },
    async loadLikes(owner = this.likesOwner) {
      const cachedLikes = this.readCache(this.cacheKey("likes")) || {};
      if (this.likesOwner !== owner) this.likes = cachedLikes[owner] || [];
      this.likesOwner = owner;
      this.currentLike = null;
      this.likesError = "";
      this.isLikesLoading = true;
      const userId = this.currentUserId;
      const request = ++this.likesRequest;
      try {
        const items = await backend.listLikes(owner);
        if (!this.gateUnlocked || this.currentUserId !== userId || request !== this.likesRequest) return;
        this.likes = items;
        const latestCache = this.readCache(this.cacheKey("likes")) || {};
        latestCache[owner] = items;
        this.writeCache(this.cacheKey("likes"), latestCache);
      } catch (error) {
        if (request === this.likesRequest) this.likesError = `No pude cargar los gustos. ${error.message}`;
      } finally {
        if (request === this.likesRequest) this.isLikesLoading = false;
      }
    },
    async loadRestaurantCount() {
      const userId = this.currentUserId;
      const request = ++this.restaurantCountRequest;
      try {
        const count = await backend.countRestaurants();
        if (
          !this.gateUnlocked ||
          this.currentUserId !== userId ||
          request !== this.restaurantCountRequest ||
          !Number.isInteger(count)
        )
          return;
        this.restaurantCount = count;
        this.writeCache(this.cacheKey("restaurant-count"), count);
      } catch {
        // Count is unknown, not zero; full collection fetch remains independent.
      }
    },
    async loadWishlist() {
      const userId = this.currentUserId;
      const request = ++this.wishlistRequest;
      this.wishlistLoading = true;
      this.wishlistError = "";
      try {
        const wishes = await backend.listRestaurantWishlist();
        if (!this.gateUnlocked || this.currentUserId !== userId || request !== this.wishlistRequest) return;
        this.wishlist = wishes;
        this.wishlistAvailable = true;
      } catch (error) {
        if (request !== this.wishlistRequest || this.currentUserId !== userId) return;
        if (error.status === 404) {
          this.wishlistAvailable = false;
          this.wishlist = [];
        } else {
          this.wishlistError = "No pude cargar la wishlist. Inténtalo otra vez.";
        }
      } finally {
        if (request === this.wishlistRequest) this.wishlistLoading = false;
      }
    },
    toggleWishEditor() {
      if (this.wishlistSaving) return;
      this.wishEditor = !this.wishEditor;
      this.$nextTick(() => (this.wishEditor ? this.$refs.wishName : this.$refs.wishPlus)?.focus());
    },
    async setRestaurantTab(tab) {
      this.wishEditor = false;
      this.restaurantTab = tab;
      if (tab === "wishlist") await this.loadWishlist();
      else await this.loadRestaurants();
    },
    async addWish() {
      if (!this.wishlistAvailable || this.wishlistSaving || !this.wishlistForm.name.trim()) return;
      this.wishlistSaving = true;
      this.wishlistError = "";
      const userId = this.currentUserId;
      try {
        await backend.addRestaurantWish(this.wishlistForm);
        if (!this.gateUnlocked || this.currentUserId !== userId) return;
        this.wishlistForm = { name: "", place: "", note: "" };
        this.wishEditor = false;
        await this.loadWishlist();
      } catch (error) {
        if (this.currentUserId === userId) this.wishlistError = "No pude guardar el sitio. " + error.message;
      } finally {
        this.wishlistSaving = false;
      }
    },
    async removeWish(item) {
      if (
        item.owner !== this.currentUserId ||
        this.wishlistSaving ||
        !confirm("¿Quitar este sitio de la wishlist?")
      )
        return;
      const userId = this.currentUserId;
      this.wishlistSaving = true;
      this.wishlistError = "";
      try {
        await backend.removeRestaurantWish(item.id);
        if (this.gateUnlocked && this.currentUserId === userId) await this.loadWishlist();
      } catch (error) {
        if (this.currentUserId === userId) this.wishlistError = "No pude quitar el sitio. " + error.message;
      } finally {
        this.wishlistSaving = false;
      }
    },
    async loadRestaurants() {
      this.currentRestaurant = null;
      this.isRestaurantsLoading = true;
      this.restaurantsError = "";
      const userId = this.currentUserId;
      const request = ++this.restaurantsRequest;
      try {
        const items = await backend.listRestaurants();
        if (!this.gateUnlocked || this.currentUserId !== userId || request !== this.restaurantsRequest)
          return;
        this.restaurants = items;
        this.restaurantCountRequest++;
        this.restaurantCount = items.length;
        this.writeCache(this.cacheKey("restaurant-count"), items.length);
        this.writeCache(this.cacheKey("restaurants"), items);
      } catch (error) {
        if (request === this.restaurantsRequest)
          this.restaurantsError = `No pude cargar los restaurantes. ${error.message}`;
      } finally {
        if (request === this.restaurantsRequest) this.isRestaurantsLoading = false;
      }
    },
    async openPost(id) {
      try {
        this.currentPost = await backend.getPost(id);
        this.view = "detail";
        this.scrollToTop();
      } catch {
        this.errorMsg = "No encontré ese post.";
      }
    },
    async openRestaurant(id) {
      this.restaurantsError = "";
      try {
        this.currentRestaurant = await backend.getRestaurant(id);
        this.view = "restaurants-detail";
        this.scrollToTop();
      } catch {
        this.restaurantsError = "No encontré ese restaurante.";
      }
    },
    async goList() {
      this.view = "list";
      await this.loadPosts(null, this.postPage);
    },
    async goLikesList(owner = this.likesOwner) {
      const person = owner === "andy" || owner === "fiona" ? owner : this.likesOwner;
      this.likesEditorOpen = false;
      this.view = "likes";
      await this.loadLikes(person);
    },
    onWishBack() {
      if (this.fromWrapped) this.returnToWrapped();
    },
    returnToWrapped() {
      if (!this.fromWrapped) return;
      this.fromWrapped = false;
      this.wishEditor = false;
      this.view = "list";
      this.$refs.yearbook?.open();
      if (window.history.state?.wrappedWishlist) window.history.back();
    },
    async goWishlist() {
      if (!window.history.state?.wrappedWishlist) window.history.pushState({ wrappedWishlist: true }, "");
      this.fromWrapped = true;
      this.wishEditor = false;
      this.view = "restaurants";
      this.restaurantTab = "wishlist";
      await this.loadWishlist();
    },
    async goRestaurantsList() {
      this.view = "restaurants";
      this.restaurantTab = "visited";
      await this.loadRestaurants();
    },
    async setLikesOwner(owner) {
      if (this.likesOwner === owner) return;
      await this.loadLikes(owner);
    },
    openLike(item) {
      this.currentLike = item;
      this.view = "likes-detail";
    },
    goNew() {
      this.isEdit = false;
      this.currentPost = null;
      this.editor = { title: "", body: "", status: "draft" };
      this.pendingMedia = [];
      this.view = "editor";
      this.$nextTick(() => this.setEditorContent("post", this.editor.body));
    },
    goSeed() {
      this.isEdit = false;
      this.currentPost = null;
      this.editor = {
        title: "✨ hola fiona soy tu blog",
        body: "tucu tuc tucu tucu habla de ti de helado de chicles de sara de que te hace feliz.",
        status: "draft",
      };
      this.pendingMedia = [];
      this.view = "editor";
      this.$nextTick(() => this.setEditorContent("post", this.editor.body));
    },
    markWishVisited(item) {
      if (item.owner !== this.currentUserId) return;
      this.goNewRestaurant();
      this.wishToVisit = item.id;
      this.restaurantEditor.name = item.name;
      this.restaurantEditor.place = item.place;
    },
    goNewRestaurant() {
      this.wishToVisit = null;
      this.isRestaurantEdit = false;
      this.currentRestaurant = null;
      this.restaurantEditor = {
        id: "",
        name: "",
        place: "",
        description: "",
        score: 3,
        visitDate: "",
      };
      this.pendingRestaurantPhotos = [];
      this.view = "restaurants-editor";
      this.$nextTick(() => this.setEditorContent("restaurant", this.restaurantEditor.description));
    },
    openEdit() {
      if (!this.currentPost) return;
      this.isEdit = true;
      this.editor = {
        title: this.currentPost.title,
        body: this.currentPost.body,
        status: this.currentPost.status || "published",
      };
      this.pendingMedia = Array.isArray(this.currentPost.media) ? [...this.currentPost.media] : [];
      this.view = "editor";
      this.$nextTick(() => this.setEditorContent("post", this.editor.body));
    },
    openRestaurantEdit() {
      this.wishToVisit = null;
      if (!this.currentRestaurant) return;
      this.isRestaurantEdit = true;
      this.restaurantEditor = {
        id: this.currentRestaurant.id,
        name: this.currentRestaurant.name || "",
        place: this.currentRestaurant.place || "",
        description: this.currentRestaurant.description || "",
        score: Number(this.currentRestaurant.score || 0),
        visitDate: this.currentRestaurant.visit_date
          ? String(this.currentRestaurant.visit_date).slice(0, 10)
          : "",
      };
      this.pendingRestaurantPhotos = Array.isArray(this.currentRestaurant.photos)
        ? [...this.currentRestaurant.photos]
        : [];
      this.view = "restaurants-editor";
      this.$nextTick(() => this.setEditorContent("restaurant", this.restaurantEditor.description));
    },
    handleFiles(event) {
      const files = Array.from(event.target.files || []);
      files.forEach((file) => {
        if (file.type.startsWith("image/")) {
          this.pendingMedia.push({ type: "image", file, name: file.name });
        } else if (file.type.startsWith("audio/")) {
          this.pendingMedia.push({ type: "audio", file, name: file.name });
        } else if (file.type.startsWith("video/")) {
          this.pendingMedia.push({ type: "video", file, name: file.name });
        }
      });
      event.target.value = "";
    },
    handleLikeImage(event) {
      const file = event.target.files?.[0];
      if (!file) return;
      if (this.likesEditor.imagePreview) {
        if (this.likesEditor.isObjectUrl) {
          URL.revokeObjectURL(this.likesEditor.imagePreview);
        }
      }
      this.likesEditor.imageFile = file;
      this.likesEditor.imagePreview = URL.createObjectURL(file);
      this.likesEditor.isObjectUrl = true;
      event.target.value = "";
    },
    handleRestaurantPhotos(event) {
      const files = Array.from(event.target.files || []);
      files.forEach((file) => {
        if (file.type.startsWith("image/")) {
          this.pendingRestaurantPhotos.push({
            type: "image",
            file,
            name: file.name,
            caption: "",
          });
        }
      });
      event.target.value = "";
    },
    clearLikeImage() {
      if (this.likesEditor.imagePreview) {
        if (this.likesEditor.isObjectUrl) {
          URL.revokeObjectURL(this.likesEditor.imagePreview);
        }
      }
      this.likesEditor.imageFile = null;
      this.likesEditor.imagePreview = "";
      this.likesEditor.imageUrl = "";
      this.likesEditor.imagePath = "";
      this.likesEditor.externalUrl = "";
      this.likesEditor.isObjectUrl = false;
    },
    removeMedia(index) {
      this.pendingMedia.splice(index, 1);
    },
    removeRestaurantPhoto(index) {
      this.pendingRestaurantPhotos.splice(index, 1);
    },
    openImage(url) {
      if (!url) return;
      this.lightbox = { open: true, url };
      document.body.classList.add("no-scroll");
    },
    closeLightbox() {
      this.lightbox = { open: false, url: "" };
      document.body.classList.remove("no-scroll");
    },
    async downloadImage() {
      if (!this.lightbox.url) return;

      const url = this.lightbox.url;

      if (navigator.share && navigator.canShare) {
        try {
          const response = await fetch(url);
          const blob = await response.blob();
          const ext = blob.type.split("/")[1] || "jpg";
          const file = new File([blob], `foto.${ext}`, { type: blob.type });
          if (navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file], title: "foto" });
            return;
          }
        } catch {
          // fallback below
        }
      }

      const link = document.createElement("a");
      link.href = url;
      link.download = "foto";
      link.target = "_blank";
      link.rel = "noopener";
      document.body.appendChild(link);
      link.click();
      link.remove();
    },
    handleKeydown(event) {
      if (event.key === "Escape" && this.fromWrapped && !this.lightbox.open) {
        event.preventDefault();
        if (this.wishEditor) this.toggleWishEditor();
        else this.returnToWrapped();
        return;
      }
      if (event.key === "Escape" && this.lightbox.open) {
        this.closeLightbox();
      }
    },
    toggleLikesEditor() {
      this.likesEditorOpen = !this.likesEditorOpen;
      if (this.likesEditorOpen) {
        this.$nextTick(() => this.setEditorContent("likes", this.likesEditor.description));
      }
    },
    openLikeEdit() {
      if (!this.currentLike) return;
      this.likesOwner = this.currentLike.person || this.likesOwner;
      this.likesEditorOpen = true;
      this.view = "likes";
      this.likesEditor = {
        id: this.currentLike.id,
        title: this.currentLike.title,
        description: this.currentLike.description,
        imageFile: null,
        imagePreview: this.currentLike.image_url || "",
        imageUrl: this.currentLike.image_url || "",
        imagePath: this.currentLike.image_path || "",
        externalUrl: this.currentLike.external_image_url || "",
        isObjectUrl: false,
      };
      this.$nextTick(() => this.setEditorContent("likes", this.likesEditor.description));
    },
    async deleteLike() {
      if (!this.currentLike) return;
      const ok = confirm("¿Seguro que quieres borrar este gusto?");
      if (!ok) return;
      try {
        await backend.deleteLike(this.currentLike.id);
      } catch (error) {
        alert(error.message);
        return;
      }
      this.currentLike = null;
      await this.loadLikes(this.likesOwner);
      this.view = "likes";
    },
    async saveLike() {
      if (this.isSavingLike) return;
      this.isSavingLike = true;
      try {
        const title = this.likesEditor.title.trim();
        const description = this.normalizeFontTags(this.likesEditor.description.trim());
        const descriptionText = this.plainTextInline(description);
        if (!title || !descriptionText) return;

        await backend.saveLike({
          id: this.likesEditor.id || null,
          title,
          description,
          personKey: this.likesOwner,
          imageFile: this.likesEditor.imageFile,
          keepImage: Boolean(this.likesEditor.imagePath),
          externalUrl: this.likesEditor.externalUrl || "",
        });

        this.likesEditor = {
          id: "",
          title: "",
          description: "",
          imageFile: null,
          imagePreview: "",
          imageUrl: "",
          imagePath: "",
          externalUrl: "",
          isObjectUrl: false,
        };
        this.likesEditorOpen = false;
        this.clearCache(this.cacheKey("likes"));
        await this.loadLikes();
      } catch (error) {
        alert(error.message);
      } finally {
        this.isSavingLike = false;
      }
    },
    async saveRestaurant() {
      if (this.isSavingRestaurant) return;
      this.isSavingRestaurant = true;
      try {
        const name = this.restaurantEditor.name.trim();
        const place = this.restaurantEditor.place.trim();
        const description = this.normalizeFontTags(this.restaurantEditor.description.trim());
        const descriptionText = this.plainTextInline(description);
        const score = Number(this.restaurantEditor.score || 0);
        const visitDate = this.restaurantEditor.visitDate || null;

        if (!name || !descriptionText) return;

        const saved = await backend.saveRestaurant({
          id: this.currentRestaurant?.id || this.restaurantEditor.id || null,
          name,
          place,
          description,
          score,
          visitDate,
          pendingPhotos: this.pendingRestaurantPhotos,
        });

        if (this.wishToVisit) {
          const wishId = this.wishToVisit;
          this.wishToVisit = null;
          try {
            await backend.removeRestaurantWish(wishId);
          } catch {
            alert("La visita se ha guardado, pero no se pudo quitar el sitio de la wishlist.");
          }
        }
        this.restaurantEditor = {
          id: "",
          name: "",
          place: "",
          description: "",
          score: 3,
          visitDate: "",
        };
        this.pendingRestaurantPhotos = [];
        this.clearCache(this.cacheKey("restaurants"));
        await this.loadRestaurants();
        await this.openRestaurant(saved.id);
      } catch (error) {
        alert(error.message);
      } finally {
        this.isSavingRestaurant = false;
      }
    },
    async savePost() {
      if (this.isSavingPost) return;
      this.isSavingPost = true;
      try {
        const title = this.editor.title.trim();
        const body = this.normalizeFontTags(this.editor.body.trim());
        const bodyText = this.plainTextInline(body);
        if (!title || !bodyText) return;

        const saved = await backend.savePost({
          id: this.currentPost?.id || null,
          title,
          body,
          status: this.editor.status || "published",
          pendingMedia: this.pendingMedia,
        });

        await this.loadPosts();
        await this.openPost(saved.id);
        this.clearPostCaches();
      } catch (error) {
        alert(error.message);
      } finally {
        this.isSavingPost = false;
      }
    },
    async saveDraft() {
      this.editor.status = "draft";
      await this.savePost();
    },
    async publishPost() {
      this.editor.status = "published";
      await this.savePost();
    },
    async deletePost() {
      if (!this.currentPost) return;
      const ok = confirm("¿Seguro que quieres borrar este post?");
      if (!ok) return;
      try {
        await backend.deletePost(this.currentPost.id);
      } catch (error) {
        alert(error.message);
        return;
      }
      this.currentPost = null;
      this.clearPostCaches();
      await this.loadPosts();
      this.view = "list";
    },
    async publishCurrentPost() {
      if (!this.currentPost) return;
      try {
        await backend.publishPost(this.currentPost.id);
      } catch (error) {
        alert(error.message);
        return;
      }
      await this.openPost(this.currentPost.id);
      this.clearPostCaches();
      this.view = "list";
      await this.loadPosts();
    },
    async deleteRestaurant() {
      if (!this.currentRestaurant) return;
      const ok = confirm("¿Seguro que quieres borrar este restaurante?");
      if (!ok) return;
      try {
        await backend.deleteRestaurant(this.currentRestaurant.id);
      } catch (error) {
        alert(error.message);
        return;
      }
      this.currentRestaurant = null;
      this.clearCache(this.cacheKey("restaurants"));
      await this.loadRestaurants();
      this.view = "restaurants";
    },
  },
};
