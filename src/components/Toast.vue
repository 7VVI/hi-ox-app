<script setup lang="ts">
import { useToast } from '@/utils/toast'

const toast = useToast()
</script>

<template>
  <div v-if="toast.show" class="app-toast">
    <div class="toast-pill">
      <img src="@/assets/icons/info.svg" alt="" style="width: 14px; height: 14px; opacity: 0.8" />
      <span>{{ toast.msg }}</span>
    </div>
  </div>
</template>
