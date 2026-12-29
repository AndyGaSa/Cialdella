<script setup>
import { ref } from "vue";

defineOptions({ inheritAttrs: false });
const password = defineModel({ type: String, required: true });
const visible = ref(false);
</script>

<template>
  <div class="password-field">
    <input v-bind="$attrs" v-model="password" :type="visible ? 'text' : 'password'" />
    <button
      class="password-toggle"
      type="button"
      aria-label="Mostrar contraseña"
      :aria-pressed="visible"
      @click="visible = !visible"
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
        <circle cx="12" cy="12" r="3" />
        <path v-if="visible" d="M3 3l18 18" />
      </svg>
    </button>
  </div>
</template>
