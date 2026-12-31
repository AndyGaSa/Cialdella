<script>
import Yearbook from "./Yearbook.vue";
import app from "./app.js";
import PasswordField from "./PasswordField.vue";

export default { ...app, components: { PasswordField, Yearbook } };
</script>
<template>
<div class="gate" v-if="!gateUnlocked">
  <div class="gate-orbit">
    <span class="gate-dot gate-dot--one"></span>
    <span class="gate-dot gate-dot--two"></span>
    <span class="gate-dot gate-dot--three"></span>
  </div>
  <div class="gate-card">
    <div class="gate-tag gate-tag--warning">aviso: desagradablemente intensos</div>

    <!-- NORMAL LOGIN -->
    <template v-if="!recoveryMode && !forgotPasswordMode">
      <h1 class="gate-title">HOLA {{ gateUser === 'andy' ? 'Andy' : 'Fiona' }}!</h1>
      <p class="gate-sub">ERES {{ gateUser === 'andy' ? 'ANDY' : 'FIONA' }} VERDAD? QUIEN ERES? CONTRASEÑA?!!</p>
      <form class="gate-form" @submit.prevent="submitGate">
        <PasswordField
          :key="gateUser"
          v-model="gateInput"
          placeholder="ejem si, codigo?"
          aria-label="Contraseña"
          autocomplete="current-password"
          required
          @input="gateError = ''"
        />
        <button class="primary" type="submit" :disabled="isRestoringSession">entrar</button>
      </form>
      <button class="gate-switch" type="button" @click="gateUser = gateUser === 'andy' ? 'fiona' : 'andy'">
        {{ gateUser === 'andy' ? 'Eres Fiona?' : 'Eres Andy?' }}
      </button>
      <!-- 🔧 NEW: Forgot Password Link -->
      <button
        class="gate-switch"
        type="button"
        @click="toggleForgotPassword"
        style="font-size: 12px; opacity: 0.7; margin-top: 8px;"
      >
        ¿Olvidaste la contraseña?
      </button>
      <p class="gate-error" v-if="gateError">{{ gateError }}</p>
      <p class="gate-sub" v-if="gateMessage" role="status" style="color: #4caf50; margin-top: 16px;">✅ {{ gateMessage }}</p>
    </template>

    <!-- 🔧 NEW: FORGOT PASSWORD FORM -->
    <template v-if="forgotPasswordMode && !recoveryMode">
      <h1 class="gate-title">Recuperar Contraseña</h1>
      <p class="gate-sub">Te enviaremos un email con un enlace para cambiar tu contraseña.</p>
      <form class="gate-form" @submit.prevent="sendPasswordResetEmail">
        <input
          v-model="forgotPasswordEmail"
          type="email"
          autocomplete="email"
          aria-label="Email"
          placeholder="tu email"
          required
          @input="forgotPasswordError = ''"
        />
        <button class="primary" type="submit" :disabled="isSendingReset">
          {{ isSendingReset ? 'Enviando...' : 'Enviar Email' }}
        </button>
      </form>
      <button
        class="gate-switch"
        type="button"
        @click="toggleForgotPassword"
        style="font-size: 12px; opacity: 0.7; margin-top: 8px;"
      >
        Volver al login
      </button>
      <p class="gate-error" v-if="forgotPasswordError">{{ forgotPasswordError }}</p>
      <p class="gate-sub" v-if="forgotPasswordMessage" role="status" style="color: #4caf50; margin-top: 16px;">
        ✅ {{ forgotPasswordMessage }}
      </p>
    </template>

    <!-- PASSWORD RECOVERY (from email link) -->
    <template v-if="recoveryMode">
      <h1 class="gate-title">Nueva contraseña</h1>
      <p class="gate-sub">vino un enlace de recovery y ahora toca cambiarla aqui.</p>
      <form class="gate-form" @submit.prevent="submitRecoveryPassword">
        <PasswordField
          v-model="recoveryPassword"
          autocomplete="new-password"
          aria-label="Nueva contraseña"
          placeholder="nueva contraseña"
          required
          minlength="8"
          @input="recoveryError = ''"
        />
        <PasswordField
          v-model="recoveryPasswordConfirm"
          autocomplete="new-password"
          aria-label="Repite la contraseña"
          placeholder="repite la contraseña"
          required
          minlength="8"
          @input="recoveryError = ''"
        />
        <button class="primary" type="submit" :disabled="!recoveryReady || isSavingRecovery">
          {{ isSavingRecovery ? 'guardando...' : 'guardar contraseña' }}
        </button>
      </form>
      <button class="gate-switch" type="button" :disabled="isSavingRecovery" @click="cancelRecovery">
        Volver al login
      </button>
      <p class="gate-sub" v-if="recoveryMessage" role="status">{{ recoveryMessage }}</p>
      <p class="gate-error" v-if="recoveryError" role="alert">{{ recoveryError }}</p>
    </template>
  </div>

  <div class="gate-flowers" aria-hidden="true">
    <span class="flower">🌸</span>
    <span class="flower">🌼</span>
    <span class="flower">💮</span>
    <span class="flower">🌺</span>
    <span class="flower">🌷</span>
    <span class="flower">🌸</span>
    <span class="flower">🌼</span>
    <span class="flower">💮</span>
    <span class="flower">🌺</span>
    <span class="flower">🌷</span>
  </div>
  <div class="gate-floats" aria-hidden="true">
    <span
      v-for="(item, idx) in gateFloatItems"
      :key="`float-${idx}`"
      class="float-img"
      :style="{
        left: item.left,
        backgroundImage: `url('${item.url}')`,
        animationDuration: item.duration,
        animationDelay: item.delay,
      }"
    ></span>
  </div>
</div>

      <div class="page" v-if="gateUnlocked" :class="{ 'page--wishes':fromWrapped, 'page--journal': view === 'list' || view === 'detail', 'page--detail': view === 'detail' }">
        <aside class="sidebar" v-if="!isMobile || view !== 'detail'">
        <a class="brand brand-link" :class="{ 'brand-compact': view !== 'list' && (isMobile || view !== 'detail') }" href="#" aria-label="Cialdella, volver al inicio" @click.prevent="view = 'list'; loadPosts(); scrollToTop()">
          <div class="brand-mark">
            <img v-if="view === 'list' || (!isMobile && view === 'detail')" class="brand-photo" :src="journalPhoto || 'assets/lirios.jpeg'" :alt="journalPhoto ? 'Una cena juntos' : 'Lirios'" :style="journalPhoto ? { objectPosition: '50% 66%' } : null" @error="journalPhoto=''" decoding="async" />
          </div>
          <div class="brand-text">
            <h1>CIALDELLA</h1>
            <p>¡Hola, buenas! Aquí Fiona.</p>
          </div>
        </a>

        <div class="sidebar-card main-cta">
          <h2>a darle al tucu tucu</h2>
          <button class="primary" @click="goSeed">contar tu vida</button>
        </div>

        <div class="sidebar-card likes-card" v-if="view === 'list' || (!isMobile && view === 'detail')" :style="{ background: likesTheme.fiona }" @click="goLikesList('fiona')">
          <div class="likes-header">
            <h2><span>cosas q le 💖</span><span>a Fiona</span></h2>
            <button class="ghost mini icon-only" type="button" @click.stop="goLikesList('fiona')" aria-label="bichear">
              <img src="assets/ojo.png" alt="" decoding="async" />
            </button>
          </div>
        </div>
        <div class="sidebar-card likes-card" v-if="view === 'list' || (!isMobile && view === 'detail')" :style="{ background: likesTheme.andy }" @click="goLikesList('andy')">
          <div class="likes-header">
            <h2><span>cosas q le 💖</span><span>a Andy</span></h2>
            <button class="ghost mini icon-only" type="button" @click.stop="goLikesList('andy')" aria-label="bichear">
              <img src="assets/spidy.png" alt="" decoding="async" />
            </button>
          </div>
        </div>
        <div class="sidebar-card restaurants-card" v-if="view === 'list' || (!isMobile && view === 'detail')" @click="goRestaurantsList">
          <div class="restaurants-card-copy">
            <h2><span>restaurantes</span><span>juntitos</span></h2>
            <p>letterboxd pero con comida y recuerdos</p>
          </div>
          <div class="restaurants-card-badge">📍 {{ restaurantCount ?? "…" }}</div>
        </div>
      </aside>

      <main class="content">
        <div class="mobile-card" v-if="view === 'list'">
          <canvas class="winter-cord" aria-hidden="true"></canvas>
          <h2>Diario de Fiona</h2>
          <p class="muted">cronicas de un no ligue</p>
          <button class="primary" @click="goSeed">a darle al tucu tucu</button>
        </div>

        <header class="topbar" v-if="view === 'list'">
          <canvas class="winter-cord" aria-hidden="true"></canvas>
          <div>
            <h2>Diario de Fiona</h2>
            <p class="muted">cronicas de un no ligue</p>
          </div>
          <div class="view-toggle">
            <button class="ghost" @click="goList">refrescar</button>
          </div>
        </header>

        <section v-show="view === 'list'" class="post-grid">
          <Yearbook ref="yearbook" :key="currentUserId" :user="currentUserId" :can-offer="view === 'list'" :first-page="postPage === 1" @wishlist="goWishlist" />
          <template v-if="view === 'list'">
          <article v-if="isLoading && !posts.length" v-for="n in postsPerPage" :key="`skeleton-${n}`" class="post-card skeleton-card">
            <div class="skeleton-line short"></div>
            <div class="skeleton-line title"></div>
            <div class="skeleton-line"></div>
            <div class="skeleton-line"></div>
          </article>

          <article v-for="post in posts" :key="post.id" class="post-card" :class="{ 'post-card--draft': post.status === 'draft' }" @click="openPost(post.id)">
            <div class="date">{{ friendlyDate(post.created_at) }}</div>
            <h3>{{ post.title }}</h3>
            <p class="excerpt">{{ excerpt(post.body) }}</p>
            <span v-if="post.status === 'draft'" class="draft-badge draft-badge--inline" aria-label="borrador">📝</span>
            <span
              v-if="sealLetter(post.body)"
              class="seal"
              :class="sealLetter(post.body) === 'F' ? 'seal--fiona seal--pink' : 'seal--andy seal--turquoise'"
              aria-hidden="true"
            >{{ sealLetter(post.body) }}</span>
          </article>

          <div v-if="!isLoading && !posts.length" class="post-card">
            <h3>✨ Todo listo</h3>
            <p class="excerpt">Aún no hay posts. Puedes crear el de hoy con el botón de la izquierda.</p>
            <button class="ghost" @click="goSeed">crear post de prueba</button>
          </div>

          <p v-if="!isLoading && errorMsg" class="muted">{{ errorMsg }}</p>
          </template>
        </section>

        <nav v-if="view === 'list' && totalPostPages > 1" class="post-pagination" aria-label="Paginación del diario">
          <button class="ghost" type="button" :disabled="postPage <= 1 || isLoading" @click="changePostPage(postPage - 1)" aria-label="Página anterior">←</button>
          <span aria-live="polite">{{ postPage }} de {{ totalPostPages }}</span>
          <button class="ghost" type="button" :disabled="postPage >= totalPostPages || isLoading" @click="changePostPage(postPage + 1)" aria-label="Página siguiente">→</button>
        </nav>

        <section v-if="view === 'list'" class="likes-mobile">
          <div class="likes-mobile-card" :style="{ background: likesTheme.fiona }" @click="goLikesList('fiona')">
            <div class="likes-mobile-header">
              <h3><span>cosas q le 💖</span><span>a Fiona</span></h3>
              <button class="ghost icon-only" type="button" @click.stop="goLikesList('fiona')" aria-label="bichear">
                <img src="assets/ojo.png" alt="" decoding="async" />
              </button>
            </div>
          </div>
          <div class="likes-mobile-card" :style="{ background: likesTheme.andy }" @click="goLikesList('andy')">
            <div class="likes-mobile-header">
              <h3><span>cosas q le 💖</span><span>a Andy</span></h3>
              <button class="ghost icon-only" type="button" @click.stop="goLikesList('andy')" aria-label="bichear">
                <img src="assets/spidy.png" alt="" decoding="async" />
              </button>
            </div>
          </div>
          <div class="likes-mobile-card restaurants-mobile-card" @click="goRestaurantsList">
            <div class="likes-mobile-header restaurants-mobile-header">
              <h3><span>restaurantes</span><span>juntitos</span></h3>
              <div class="restaurants-card-badge">📍 {{ restaurantCount ?? "…" }}</div>
            </div>
          </div>
        </section>

        <section v-if="view === 'restaurants'" class="restaurants-list">
          <button v-if="fromWrapped" class="wish-return" type="button" @click="returnToWrapped">← Volver al Wrapped</button>
          <header v-if="!fromWrapped" class="likes-topbar restaurants-topbar">
            <div>
              <h2><span>restaurantes</span><span>juntitos</span></h2>
              <p class="muted">{{restaurantTab==='wishlist'?'sitios que nos quedan por descubrir':'sitios a los que hemos ido juntitos jj'}}</p>
            </div>
            <div class="likes-actions">
              <button class="ghost back-btn" @click="goList">
                <span class="arrow">←</span><span class="back-text"> volver</span>
              </button>
              <button v-if="restaurantTab === 'visited'" class="primary" type="button" @click="goNewRestaurant">añadir</button>
            </div>
          </header>
          <nav v-if="!fromWrapped" class="restaurant-tabs" aria-label="Restaurantes">
            <button type="button" class="ghost" :aria-pressed="restaurantTab === 'visited'" @click="setRestaurantTab('visited')">Visitados</button>
            <button type="button" class="ghost" :aria-pressed="restaurantTab === 'wishlist'" @click="setRestaurantTab('wishlist')">Tenemos que ir ♡</button>
          </nav>
          <div v-if="restaurantTab === 'wishlist'" class="wishlist-panel">
            <div class="wish-heading">
              <div><small>FIO + ANDY &nbsp; ♡</small><h2>Tenemos que ir</h2>
                <p>Para cuando digamos «¿dónde cenamos?»</p>
              </div>
              <button v-if="wishlistAvailable" class="wish-plus" ref="wishPlus" type="button" :aria-expanded="wishEditor" :aria-label="wishEditor?'Cerrar formulario':'Añadir un sitio'" :disabled="wishlistSaving" @click="toggleWishEditor"><svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24"><path d="M12 3v18M3 12h18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
            </div>
            <p v-if="wishlistLoading && !wishlist.length" class="muted" role="status">Cargando sitios…</p>
            <p v-else-if="wishlistAvailable === false" class="muted">La lista aún no está disponible.</p>
            <form v-if="wishlistAvailable && wishEditor" class="wishlist-form" @keydown.esc.stop.prevent="toggleWishEditor" @submit.prevent="addWish">
              <h3>Un plan para los dos</h3>
              <label>Restaurante <input ref="wishName" v-model="wishlistForm.name" maxlength="160" required placeholder="Nombre del sitio" /></label>
              <label>Lugar <input v-model="wishlistForm.place" maxlength="240" placeholder="Ciudad o dirección" /></label>
              <label class="wish-note">Nota <textarea rows="2" v-model="wishlistForm.note" maxlength="500" placeholder="¿Qué tenemos que probar sí o sí?"></textarea></label>
              <button class="primary" type="submit" :disabled="wishlistSaving || !wishlistForm.name.trim()">{{wishlistSaving?'Guardando…':'Guardar sitio'}}</button>
            </form>
            <div class="wishlist-grid">
              <article v-for="item in wishlist" :key="item.id" class="wishlist-card">
                <span v-if="!fromWrapped" class="wishlist-owner" :class="'wishlist-owner--' + item.person">{{ item.person === 'fiona' ? '🌸 Fiona' : item.person === 'andy' ? '🤘 Andy' : 'Perfil' }}</span>
                <h3>{{ item.name }}</h3>
                <p v-if="item.place" class="muted wish-place"><svg aria-hidden="true" width="16" height="18" viewBox="0 0 20 22" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M10 20S2.5 13 2.5 9a7.5 7.5 0 0 1 15 0c0 4-7.5 11-7.5 11Z"/><circle cx="10" cy="9" r="2.5"/></svg>{{ item.place }}</p>
                <p v-if="item.note">{{ item.note }}</p>
                <div v-if="!fromWrapped && item.owner === currentUserId" class="wishlist-actions">
                  <button class="ghost mini" type="button" :disabled="wishlistSaving" @click="markWishVisited(item)">Ya hemos ido</button>
                  <button class="ghost mini" type="button" :disabled="wishlistSaving" @click="removeWish(item)">Quitar</button>
                </div>
              </article>
            </div>
            <p v-if="wishlistAvailable && !wishlist.length && !wishlistLoading" class="muted">¿Tienes un sitio en mente? Pulsa + para guardar el primero.</p>
            <p v-if="wishlistError" class="muted" role="alert">{{ wishlistError }} <button class="ghost mini" type="button" @click="loadWishlist">Reintentar</button></p>
          </div>
          <div v-else class="restaurants-grid">
            <template v-if="isRestaurantsLoading && !restaurants.length">
              <article v-for="n in 4" :key="`restaurant-skeleton-${n}`" class="restaurant-card skeleton-card">
                <div class="skeleton-line short"></div>
                <div class="skeleton-line title"></div>
                <div class="skeleton-line"></div>
              </article>
            </template>
            <template v-else>
              <article v-for="item in restaurants" :key="item.id" class="restaurant-card" @click="openRestaurant(item.id)">
                <div class="restaurant-card-media">
                  <img loading="lazy" v-if="item.photos?.[0]?.url" :src="item.photos[0].url" :alt="item.name" decoding="async" />
                  <div v-else class="restaurant-card-placeholder">🍝</div>
                  <div class="restaurant-score-badge">★ {{ scoreLabel(item.score) }}</div>
                </div>
                <div class="restaurant-card-copy">
                  <div class="date">{{ friendlyDate(item.visit_date || item.created_at) }}</div>
                  <h3>{{ item.name }}</h3>
                  <p class="muted" v-if="item.place">📍 {{ item.place }}</p>
                  <p class="excerpt">{{ restaurantExcerpt(item.description) }}</p>
                </div>
              </article>
            </template>
            <div v-if="!isRestaurantsLoading && !restaurants.length" class="restaurant-empty">
              <h3>ningun restaurante aun</h3>
              <p class="muted">agrega el primero y guardad ahi las memorias ricas.</p>
            </div>
          </div>
          <p v-if="!isRestaurantsLoading && restaurantsError" class="muted">{{ restaurantsError }}</p>
        </section>

        <section v-if="view === 'likes'" class="likes-list">
          <header class="likes-topbar" :style="{ background: likesTheme[likesOwner] }">
            <div>
              <h2><span>cosas q le 💖</span><span>a {{ likesOwnerName }}</span></h2>
              <p class="muted">{{ likesOwner === 'andy' ? 'fiona me ha pedido que ponga mi seccion....' : 'que no se me olviden!!!!!! (que tia + guay jjj)' }}</p>
            </div>
            <div class="likes-actions">
              <button class="ghost back-btn" @click="goList">
                <span class="arrow">←</span><span class="back-text"> volver</span>
              </button>
              <div class="likes-toggle">
                <button class="ghost" :class="{ active: likesOwner === 'fiona' }" @click="setLikesOwner('fiona')">{{ likesOwnerLabels.fiona }}</button>
                <button class="ghost" :class="{ active: likesOwner === 'andy' }" @click="setLikesOwner('andy')">{{ likesOwnerLabels.andy }}</button>
              </div>
              <button class="primary" type="button" @click="toggleLikesEditor">
                {{ likesEditorOpen ? 'cerrar' : 'añadir' }}
              </button>
            </div>
          </header>
          <div class="likes-grid" v-if="!likesEditorOpen">
            <div v-if="isLikesLoading && !likes.length" class="likes-skeleton">
              <div class="skeleton-line short"></div>
              <div class="skeleton-line title"></div>
              <div class="skeleton-line"></div>
            </div>
            <div v-else-if="!isLikesLoading && !likes.length" class="likes-empty">
              <p class="muted">todavía no hay gustos. agrega el primero 🤍</p>
            </div>
            <article v-for="item in likes" :key="item.id" class="likes-item" @click="openLike(item)">
              <img loading="lazy" v-if="item.image_url" :src="item.image_url" :alt="item.title" decoding="async" />
              <div>
                <h3>{{ item.title }}</h3>
                <p>{{ likesExcerpt(item.description) }}</p>
              </div>
            </article>
          </div>
          <form v-if="likesEditorOpen" class="likes-form card-form" @submit.prevent="saveLike">
            <div class="likes-owner-row">
              <span class="likes-owner-label">like para:</span>
              <div class="likes-owner-toggle">
                <button class="ghost" type="button" :class="{ active: likesOwner === 'fiona' }" @click="setLikesOwner('fiona')">{{ likesOwnerLabels.fiona }}</button>
                <button class="ghost" type="button" :class="{ active: likesOwner === 'andy' }" @click="setLikesOwner('andy')">{{ likesOwnerLabels.andy }}</button>
              </div>
            </div>
            <input v-model="likesEditor.title" type="text" placeholder="titulo del gusto" required />
            <div class="rich-toolbar">
              <button class="ghost mini" type="button" @click="applyFormat('bold', null, 'likes')"><strong>B</strong></button>
              <button class="ghost mini" type="button" @click="applyFormat('underline', null, 'likes')"><u>U</u></button>
              <button class="ghost mini" type="button" @click="adjustFontSize('down', 'likes')" aria-label="texto más pequeño">A-</button>
              <button class="ghost mini" type="button" @click="adjustFontSize('up', 'likes')" aria-label="texto más grande">A+</button>
              <div class="highlight-group" aria-label="subrayar">
                <span class="highlight-label">subrayar</span>
                <button class="ghost mini highlight-swatch yellow" type="button" @click="applyFormat('hiliteColor', '#ffe58a', 'likes')" aria-label="amarillo"></button>
                <button class="ghost mini highlight-swatch pink" type="button" @click="applyFormat('hiliteColor', '#ffc3da', 'likes')" aria-label="rosa"></button>
                <button class="ghost mini highlight-swatch turquoise" type="button" @click="applyFormat('hiliteColor', '#9be8e6', 'likes')" aria-label="turquesa"></button>
                <button class="ghost mini highlight-swatch clear" type="button" @click="applyFormat('hiliteColor', 'transparent', 'likes')" aria-label="quitar subrayado"></button>
              </div>
              <button class="ghost mini" type="button" @click="clearFormat('likes')">limpiar</button>
            </div>
            <div
              class="rich-editor"
              contenteditable="true"
              ref="likesBody"
              data-placeholder="descripcion cortita"
              @input="onLikesInput"
            ></div>
            <div class="likes-upload">
              <input type="file" accept="image/*" @change="handleLikeImage" />
              <div v-if="likesEditor.imagePreview" class="likes-preview">
                <img :src="likesEditor.imagePreview" alt="preview" />
                <button class="ghost mini" type="button" @click="clearLikeImage">quitar</button>
              </div>
            </div>
            <button class="primary" type="submit" :disabled="isSavingLike">
              {{ isSavingLike ? 'guardando...' : 'guardar gusto' }}
            </button>
          </form>
        </section>

        <section v-if="view === 'likes-detail'" class="post-detail likes-detail">
          <canvas class="winter-cord" aria-hidden="true"></canvas>
          <div class="actions">
            <div>
              <div class="date">{{ friendlyDate(currentLike?.created_at) }}</div>
            </div>
            <div class="detail-actions">
              <button class="ghost" @click="goLikesList">← volver</button>
              <button class="icon-btn" @click="openLikeEdit">✏️ editar</button>
              <button class="icon-btn danger" @click="deleteLike">🗑️ borrar</button>
            </div>
          </div>
          <h3>{{ currentLike?.title }}</h3>
          <div v-html="renderContent(currentLike?.description)"></div>
          <div class="media-grid" v-if="currentLike?.image_url">
            <div class="media-item media-item--image">
              <img class="media-photo" :src="currentLike.image_url" :alt="currentLike.title" decoding="async" @click="openImage(currentLike.image_url)" />
            </div>
          </div>
        </section>

        <section v-if="view === 'restaurants-detail'" class="post-detail restaurant-detail">
          <canvas class="winter-cord" aria-hidden="true"></canvas>
          <div class="actions">
            <div>
              <div class="date">{{ friendlyDate(currentRestaurant?.visit_date || currentRestaurant?.created_at) }}</div>
              <div class="muted edited-at" v-if="currentRestaurant?.updated_at">editado {{ friendlyDate(currentRestaurant.updated_at) }}</div>
            </div>
            <div class="detail-actions">
              <button class="ghost" @click="goRestaurantsList">← volver</button>
              <button class="icon-btn" @click="openRestaurantEdit">✏️ editar</button>
              <button class="icon-btn danger" @click="deleteRestaurant">🗑️ borrar</button>
            </div>
          </div>
          <div class="restaurant-detail-head">
            <div>
              <h3>{{ currentRestaurant?.name }}</h3>
              <p class="muted" v-if="currentRestaurant?.place">{{ currentRestaurant.place }}</p>
            </div>
            <div class="restaurant-detail-score">★ {{ scoreLabel(currentRestaurant?.score) }}</div>
          </div>
          <div v-html="renderContent(currentRestaurant?.description)"></div>
          <div class="media-grid restaurant-media-grid">
            <div v-for="(item, idx) in currentRestaurant?.photos || []" :key="idx" class="media-item media-item--image">
              <img
                class="media-photo"
                :loading="idx === 0 ? 'eager' : 'lazy'"
                :src="item.url"
                :alt="item.caption || currentRestaurant?.name || 'foto'"
                decoding="async"
                @click="openImage(item.url)"
              />
            </div>
          </div>
        </section>

        <section v-if="view === 'detail'" class="post-detail" :class="{ 'post-detail--draft': currentPost?.status === 'draft' }">
          <canvas class="winter-cord" aria-hidden="true"></canvas>
          <div class="actions">
            <div>
              <div v-if="currentPost?.status === 'draft'" class="draft-badge draft-badge--stack" aria-label="borrador">📝</div>
              <div class="date">{{ friendlyDate(currentPost?.created_at) }}</div>
              <div class="muted edited-at" v-if="currentPost?.updated_at">editado {{ friendlyDate(currentPost.updated_at) }}</div>
            </div>
            <div class="detail-actions">
              <button class="ghost" @click="goList">← volver</button>
              <button class="icon-btn" @click="openEdit">✏️ editar</button>
              <button v-if="currentPost?.status === 'draft'" class="icon-btn" @click="publishCurrentPost">✨ publicar</button>
              <button class="icon-btn danger" @click="deletePost">🗑️ borrar</button>
            </div>
          </div>
          <h3>{{ currentPost?.title }}</h3>
          <div v-html="renderContent(currentPost?.body)"></div>
          <div class="media-grid">
            <div v-for="(item, idx) in currentPost?.media || []" :key="idx" class="media-item" :class="{ 'media-item--image': item.type === 'image' }">
              <img
                v-if="item.type === 'image'"
                class="media-photo"
                :loading="idx === 0 ? 'eager' : 'lazy'"
                :src="item.url"
                :alt="item.caption || 'foto'"
                decoding="async"
                @click="openImage(item.url)"
              />
              <audio v-else-if="item.type === 'audio'" preload="none" controls :src="item.url"></audio>
              <video v-else-if="item.type === 'video'" controls preload="metadata" playsinline :src="item.url"></video>
              <div v-if="shouldShowCaption(item)" class="muted">{{ item.caption }}</div>
            </div>
          </div>
        </section>

        <section v-if="view === 'editor'" class="editor">
          <canvas class="winter-cord" aria-hidden="true"></canvas>
          <div class="editor-header">
            <button class="ghost back-btn" type="button" @click="goList">
              <span class="arrow">←</span><span class="back-text"> volver</span>
            </button>
            <div class="editor-title">{{ isEdit ? 'hagamos cambiios jj' : 'Nuevo post!!!!' }}</div>
          </div>
          <form @submit.prevent="savePost">
            <div class="hint">Que titulo le ponemos?</div>
            <input v-model="editor.title" type="text" placeholder="titulo cute" required />
            <div class="hint">Donde hablas:</div>
            <div class="rich-toolbar">
              <button class="ghost mini" type="button" @click="applyFormat('bold', null, 'post')"><strong>B</strong></button>
              <button class="ghost mini" type="button" @click="applyFormat('underline', null, 'post')"><u>U</u></button>
              <button class="ghost mini" type="button" @click="adjustFontSize('down', 'post')" aria-label="texto más pequeño">A-</button>
              <button class="ghost mini" type="button" @click="adjustFontSize('up', 'post')" aria-label="texto más grande">A+</button>
              <div class="highlight-group" aria-label="subrayar">
                <span class="highlight-label">subrayar</span>
                <button class="ghost mini highlight-swatch yellow" type="button" @click="applyFormat('hiliteColor', '#ffe58a', 'post')" aria-label="amarillo"></button>
                <button class="ghost mini highlight-swatch pink" type="button" @click="applyFormat('hiliteColor', '#ffc3da', 'post')" aria-label="rosa"></button>
                <button class="ghost mini highlight-swatch turquoise" type="button" @click="applyFormat('hiliteColor', '#9be8e6', 'post')" aria-label="turquesa"></button>
                <button class="ghost mini highlight-swatch clear" type="button" @click="applyFormat('hiliteColor', 'transparent', 'post')" aria-label="quitar subrayado"></button>
              </div>
              <button class="ghost mini" type="button" @click="clearFormat('post')">limpiar</button>
            </div>
            <div
              class="rich-editor"
              contenteditable="true"
              ref="editorBody"
              data-placeholder="escribe aqui"
              @input="onEditorInput"
            ></div>
            <div class="media-upload">
              <label class="hint">Adjuntar imagenes, audios o videos 🎨</label>
              <input type="file" multiple accept="image/*,audio/*,video/*" @change="handleFiles" />
            </div>
            <div class="media-list" v-if="pendingMedia.length">
              <div v-for="(item, idx) in pendingMedia" :key="idx" class="media-chip">
                <span>{{ item.type === 'image' ? '🖼️' : item.type === 'video' ? '🎥' : '🔊' }} {{ item.caption || item.name || 'archivo' }}</span>
                <button class="ghost" type="button" @click="removeMedia(idx)">x</button>
              </div>
            </div>
            <div class="editor-actions">
              <button class="ghost" type="button" :disabled="isSavingPost" @click="saveDraft">guardar borrador 📝</button>
              <button class="primary" type="submit" :disabled="isSavingPost" @click="publishPost">
                {{ isSavingPost ? 'guardando...' : 'publicar ✨' }}
              </button>
            </div>
          </form>
        </section>

        <section v-if="view === 'restaurants-editor'" class="editor restaurant-editor">
          <canvas class="winter-cord" aria-hidden="true"></canvas>
          <div class="editor-header">
            <button class="ghost back-btn" type="button" @click="goRestaurantsList">
              <span class="arrow">←</span><span class="back-text"> volver</span>
            </button>
            <div class="editor-title">{{ isRestaurantEdit ? 'editar restaurante' : 'Nuevo ristoranttee' }}</div>
          </div>
          <form @submit.prevent="saveRestaurant">
            <div class="hint">nombre del sitio</div>
            <input v-model="restaurantEditor.name" type="text" placeholder="Mr. Rabitss jjj" required />
            <div class="hint">donde estaba?</div>
            <input v-model="restaurantEditor.place" type="text" placeholder="alcala, la llagosta ..." />
            <div class="restaurant-editor-row">
              <div>
                <div class="hint">nota</div>
                <input v-model="restaurantEditor.score" type="range" min="0.5" max="5" step="0.5" />
                <div class="score-helper">★ {{ scoreLabel(restaurantEditor.score) }}</div>
              </div>
              <div>
                <div class="hint">cuando fuimos??</div>
                <input v-model="restaurantEditor.visitDate" type="date" />
              </div>
            </div>
            <div class="hint">que paso alli / por que os gusto</div>
            <div class="rich-toolbar">
              <button class="ghost mini" type="button" @click="applyFormat('bold', null, 'restaurant')"><strong>B</strong></button>
              <button class="ghost mini" type="button" @click="applyFormat('underline', null, 'restaurant')"><u>U</u></button>
              <button class="ghost mini" type="button" @click="adjustFontSize('down', 'restaurant')" aria-label="texto más pequeño">A-</button>
              <button class="ghost mini" type="button" @click="adjustFontSize('up', 'restaurant')" aria-label="texto más grande">A+</button>
              <div class="highlight-group" aria-label="subrayar">
                <span class="highlight-label">subrayar</span>
                <button class="ghost mini highlight-swatch yellow" type="button" @click="applyFormat('hiliteColor', '#ffe58a', 'restaurant')" aria-label="amarillo"></button>
                <button class="ghost mini highlight-swatch pink" type="button" @click="applyFormat('hiliteColor', '#ffc3da', 'restaurant')" aria-label="rosa"></button>
                <button class="ghost mini highlight-swatch turquoise" type="button" @click="applyFormat('hiliteColor', '#9be8e6', 'restaurant')" aria-label="turquesa"></button>
                <button class="ghost mini highlight-swatch clear" type="button" @click="applyFormat('hiliteColor', 'transparent', 'restaurant')" aria-label="quitar subrayado"></button>
              </div>
              <button class="ghost mini" type="button" @click="clearFormat('restaurant')">limpiar</button>
            </div>
            <div
              class="rich-editor"
              contenteditable="true"
              ref="restaurantBody"
              data-placeholder="cuentame cuentame que sintio el paladar de la famosa critica FIONA CIALDELLA? LE GUSTO??"
              @input="onRestaurantInput"
            ></div>
            <div class="media-upload">
              <label class="hint">fotitos?</label>
              <input type="file" multiple accept="image/*" @change="handleRestaurantPhotos" />
            </div>
            <div class="media-list" v-if="pendingRestaurantPhotos.length">
              <div v-for="(item, idx) in pendingRestaurantPhotos" :key="idx" class="media-chip">
                <span>🖼️ {{ item.caption || item.name || 'foto' }}</span>
                <button class="ghost" type="button" @click="removeRestaurantPhoto(idx)">x</button>
              </div>
            </div>
            <div class="editor-actions">
              <button class="primary" type="submit" :disabled="isSavingRestaurant">
                {{ isSavingRestaurant ? 'guardando...' : 'Subir chisme 🍳' }}
              </button>
            </div>
          </form>
        </section>
      </main>

        <div
          class="lightbox"
          @click="closeLightbox"
          style="display: none"
          :style="{ display: lightbox.open && !isLoading ? 'grid' : 'none' }"
        >
          <div class="lightbox-inner" @click.stop>
            <img :src="lightbox.url" alt="foto" decoding="async" />
            <div class="lightbox-actions">
              <button class="primary" type="button" @click="downloadImage">guardar</button>
              <button class="ghost" type="button" @click="closeLightbox">cerrar</button>
            </div>
          </div>
        </div>
      </div>
</template>
