<template>
  <!-- A month of a space's calendar, Monday first: each day lists what takes it, and the
       days that can be chosen are buttons. Shared by the public page and Reservas. -->
  <div class="reservation-month">
    <div class="d-flex align-center justify-space-between mb-2">
      <v-btn icon="mdi-chevron-left" variant="text" :disabled="!canGoBack" :aria-label="`Mes anterior a ${title}`" @click="$emit('update:month', shift(-1))" />
      <h3 class="text-subtitle-1 font-weight-bold">{{ title }}</h3>
      <v-btn icon="mdi-chevron-right" variant="text" :aria-label="`Mes siguiente a ${title}`" @click="$emit('update:month', shift(1))" />
    </div>
    <div class="grid text-caption text-medium-emphasis mb-1" aria-hidden="true">
      <div v-for="day in WEEK" :key="day" class="text-center">{{ day }}</div>
    </div>
    <div class="grid" role="grid" :aria-label="`Calendario de ${title}`">
      <div v-for="blank in leading" :key="`blank-${blank}`" />
      <component
        :is="isSelectable(day.iso) ? 'button' : 'div'"
        v-for="day in days"
        :key="day.iso"
        type="button"
        class="day rounded border pa-1 text-left"
        :class="{
          'day--selectable': isSelectable(day.iso),
          'day--selected': day.iso === selected,
          'day--muted': !isSelectable(day.iso) && selectableOnly,
        }"
        :aria-label="dayLabel(day.iso)"
        :aria-pressed="isSelectable(day.iso) ? day.iso === selected : undefined"
        @click="isSelectable(day.iso) && $emit('select', day.iso)"
      >
        <div class="text-body-2 font-weight-medium">{{ day.number }}</div>
        <div v-for="item in itemsOn(day.iso).slice(0, maxPerDay)" :key="item.key" class="mt-1">
          <!-- Inside a day that is a button (the public page) the chip only reads; in Reservas it opens the booking. -->
          <v-chip
            v-if="selectableOnly"
            size="x-small"
            :color="item.color"
            variant="flat"
            class="w-100 justify-start"
            aria-hidden="true"
          >
            <span class="text-truncate">{{ item.text }}</span>
          </v-chip>
          <v-chip
            v-else
            size="x-small"
            :color="item.color"
            variant="flat"
            class="w-100 justify-start"
            role="button"
            tabindex="0"
            :aria-label="item.ariaLabel"
            @click.stop="$emit('open', item.key)"
            @keydown.enter.prevent="$emit('open', item.key)"
          >
            <span class="text-truncate">{{ item.text }}</span>
          </v-chip>
        </div>
        <div v-if="itemsOn(day.iso).length > maxPerDay" class="text-caption mt-1">+{{ itemsOn(day.iso).length - maxPerDay }} más</div>
      </component>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { spokenDay, spokenMonth, upperFirst } from '@/services/reservationsService'

export interface MonthItem {
  key: string | number
  /** "2026-12-20T14:00" */
  starts_at: string
  ends_at: string
  text: string
  color: string
  ariaLabel?: string
}

const props = withDefaults(
  defineProps<{
    /** "2026-12" */
    month: string
    items: MonthItem[]
    selected?: string | null
    /** Days that can be chosen (the public page: within the space's days ahead). */
    selectable?: (iso: string) => boolean
    /** The month before the current one is not offered (the public page). */
    fromMonth?: string | null
    maxPerDay?: number
  }>(),
  { selected: null, selectable: undefined, fromMonth: null, maxPerDay: 3 },
)

defineEmits<{
  'update:month': [month: string]
  select: [iso: string]
  open: [key: string | number]
}>()

const WEEK = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom']
const pad = (n: number) => String(n).padStart(2, '0')

// "Diciembre de 2026": only the first letter up (text-capitalize would write "De").
const title = computed(() => upperFirst(spokenMonth(props.month)))
const selectableOnly = computed(() => !!props.selectable)
const canGoBack = computed(() => !props.fromMonth || props.month > props.fromMonth)

const shift = (delta: number): string => {
  const [year = 0, month = 0] = props.month.split('-').map(Number)
  const date = new Date(year, month - 1 + delta, 1)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`
}

const days = computed(() => {
  const [year = 0, month = 0] = props.month.split('-').map(Number)
  const count = new Date(year, month, 0).getDate()
  return Array.from({ length: count }, (_, i) => ({ number: i + 1, iso: `${props.month}-${pad(i + 1)}` }))
})
const leading = computed(() => {
  const [year = 0, month = 0] = props.month.split('-').map(Number)
  return (new Date(year, month - 1, 1).getDay() + 6) % 7
})

const isSelectable = (iso: string): boolean => (props.selectable ? props.selectable(iso) : false)

/** What overlaps the day: starts before its end and ends after its start. */
const itemsOn = (iso: string): MonthItem[] =>
  props.items.filter(item => item.starts_at < `${iso}T24:00` && item.ends_at > `${iso}T00:00`)

/** The day and what takes it, as the chips say it: "lunes 14 de diciembre, Solicitado: 2:00 p. m. a 6:00 p. m.". */
const dayLabel = (iso: string): string => {
  const items = itemsOn(iso)
  return `${spokenDay(iso)}, ${items.length ? items.map(item => item.ariaLabel ?? item.text).join('; ') : 'libre'}`
}
</script>

<style scoped>
.grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 4px;
}
.day {
  min-height: 72px;
  background: rgb(var(--v-theme-surface));
  font: inherit;
  color: inherit;
  min-width: 0;
}
.day--selectable {
  cursor: pointer;
  box-shadow: inset 0 0 0 1px rgb(var(--v-theme-primary));
}
.day--selectable:hover {
  background: rgba(var(--v-theme-primary), 0.08);
}
.day--selected {
  background: rgba(var(--v-theme-primary), 0.16);
  outline: 2px solid rgb(var(--v-theme-primary));
}
.day--muted {
  opacity: 0.45;
}
</style>
