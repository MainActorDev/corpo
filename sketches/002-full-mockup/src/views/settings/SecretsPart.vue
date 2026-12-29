<script setup lang="ts">
import { KeyRoundIcon, LockIcon, PlusIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import { Label } from '@repo/shadcn-vue/components/ui/label'
import { ref } from 'vue'
import AgentPortrait from '../../parts/AgentPortrait.vue'
import { agents, settings } from '../../state'

const adding = ref(false)
const name = ref('')
const value = ref('')
const removing = ref('')
function save() {
  if (!name.value.trim() || !value.value)
    return
  settings.secrets.unshift({ name: name.value.trim().toUpperCase().replace(/\W+/g, '_'), used: [], added: 'just now', last: 'Never used' })
  name.value = ''
  value.value = ''
  adding.value = false
}
function remove(n: string) {
  settings.secrets.splice(settings.secrets.findIndex(s => s.name === n), 1)
  removing.value = ''
}
</script>

<template>
  <div>
    <div class="flex flex-wrap items-center justify-between gap-3"><h2 class="font-semibold text-3xl tracking-tight">Secrets</h2><Button v-if="!adding" size="sm" @click="adding = true"><PlusIcon />Add a secret</Button></div>
    <p class="mt-3 flex gap-2 text-muted-foreground"><LockIcon class="mt-1 size-4 shrink-0" />Agents use them without seeing them. Nobody can read a value again, not even you.</p>
    <form v-if="adding" class="mt-6 grid gap-4 rounded-2xl bg-muted p-6 sm:grid-cols-2 max-sm:p-5" data-name="New secret" @submit.prevent="save">
      <div><Label for="sname">Name</Label><Input id="sname" v-model="name" class="mt-2 h-10 bg-background font-mono max-md:h-11" placeholder="SHOP_KEY" /></div>
      <div><Label for="svalue">Value</Label><Input id="svalue" v-model="value" type="password" autocomplete="off" class="mt-2 h-10 bg-background max-md:h-11" /></div>
      <div class="flex gap-2 sm:col-span-2"><Button type="submit" :disabled="!name.trim() || !value">Save</Button><Button type="button" variant="ghost" @click="adding = false">Cancel</Button></div>
    </form>
    <ul class="mt-7 divide-y border-t" data-name="Secrets">
      <li v-for="s in settings.secrets" :key="s.name" class="flex min-h-20 items-center gap-4 py-3 max-sm:flex-wrap" :data-secret="s.name">
        <span class="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted"><KeyRoundIcon class="size-4.5" /></span>
        <span class="min-w-44 flex-1"><span class="block truncate font-medium font-mono text-sm">{{ s.name }}</span><span class="mt-0.5 block text-muted-foreground text-sm">Added {{ s.added }}. {{ s.last }}</span></span>
        <span v-if="s.used.length" class="-space-x-2 flex" role="img" :aria-label="`Used by ${s.used.map(a => agents[a]!.name).join(', ')}`"><AgentPortrait v-for="a in s.used" :key="a" :agent="a" class="size-8 ring-2 ring-background" /></span>
        <template v-if="removing === s.name"><Button size="sm" variant="destructive" @click="remove(s.name)">Remove</Button><Button size="sm" variant="ghost" @click="removing = ''">Cancel</Button></template>
        <Button v-else size="sm" variant="ghost" class="text-muted-foreground" :aria-label="`Remove ${s.name}`" @click="removing = s.name">Remove</Button>
      </li>
    </ul>
  </div>
</template>
