<template>
  <div>
    <p v-if="label" class="text-subtitle-2 mb-1">{{ label }}</p>

    <div class="d-flex align-center ga-3">
      <!-- Vista previa -->
      <v-avatar
        v-if="preview"
        :size="size"
        rounded="lg"
        class="border"
      >
        <v-img :src="preview" :alt="label || 'Imagen'" :cover="!contain" />
      </v-avatar>
      <v-sheet
        v-else
        :width="size"
        :height="size"
        rounded="lg"
        color="surface-light"
        class="d-flex align-center justify-center"
      >
        <v-icon class="text-medium-emphasis">mdi-image-outline</v-icon>
      </v-sheet>

      <div class="flex-grow-1">
        <v-file-input
          v-model="file"
          :label="modelValue ? 'Cambiar imagen' : 'Subir imagen'"
          accept="image/jpeg,image/png,image/webp"
          prepend-icon=""
          prepend-inner-icon="mdi-camera"
          density="compact"
          hide-details="auto"
          :loading="uploading"
          :disabled="uploading"
          :error-messages="error"
          @update:model-value="onSelect"
        />
        <div class="d-flex align-center ga-2 mt-1">
          <span class="text-caption text-medium-emphasis">JPG, PNG o WEBP · máximo 8 MB</span>
          <v-spacer />
          <v-btn
            v-if="modelValue"
            size="x-small"
            variant="text"
            color="error"
            :disabled="uploading"
            @click="clear"
          >
            Quitar
          </v-btn>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { errorMessage } from '@/utils/errors'
import { computed, ref } from 'vue'
import { imagesService, type ImageFolder } from '@/services/imagesService'
import { resolveImageUrl } from '@/utils/images'

const props = withDefaults(defineProps<{
  modelValue: string | null | undefined
  folder: ImageFolder
  label?: string
  size?: number
  /** Shows the whole image (a logo) instead of filling the square. */
  contain?: boolean
  /**
   * Leaves the previous file in place on upload: the form that owns it deletes
   * it when saved, so leaving without saving never breaks the saved image.
   */
  keepPrevious?: boolean
  /** Another endpoint for the file (Servify's logo is no company's); returns the path to save */
  upload?: (file: File) => Promise<string>
}>(), { size: 72 })

const emit = defineEmits<{ 'update:modelValue': [value: string | null] }>()

const file = ref<File | File[] | null>(null)
const uploading = ref(false)
const error = ref<string>('')

const preview = computed(() => resolveImageUrl(props.modelValue))

const onSelect = async (selected: File | File[] | null) => {
  const chosen = Array.isArray(selected) ? selected[0] : selected
  if (!chosen) return

  uploading.value = true
  error.value = ''
  try {
    const url = props.upload
      ? await props.upload(chosen)
      : await imagesService.upload(chosen, props.folder, props.keepPrevious ? null : props.modelValue)
    emit('update:modelValue', url)
  } catch (e: any) {
    error.value = errorMessage(e, 'No se pudo subir la imagen')
  } finally {
    uploading.value = false
    file.value = null
  }
}

const clear = () => {
  emit('update:modelValue', null)
  file.value = null
}
</script>
