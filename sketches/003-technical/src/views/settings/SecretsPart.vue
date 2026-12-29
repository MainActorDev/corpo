<script setup lang="ts">
import { PlusIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import { Label } from '@repo/shadcn-vue/components/ui/label'
import { ref } from 'vue'
import RoleMark from '../../parts/RoleMark.vue'
import { agents, settings } from '../../state'
import Page from './Page.vue'

const adding = ref(false)
const name = ref('')
const value = ref('')
const removing = ref('')
function save() {
  if (!name.value.trim() || !value.value)
    return
  settings.secrets.unshift({ name: name.value.trim().toUpperCase().replace(/\W+/g, '_'), used: [], scope: 'No agent yet', added: 'just now', last: 'Never' })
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
  <Page title="Secrets" note="Agents use them without seeing them. Nobody can read a value again, not even you.">
    <template #action><Button v-if="!adding" size="sm" @click="adding = true"><PlusIcon class="size-3.5" />Add a secret</Button></template>
    <form v-if="adding" class="flex flex-wrap items-end gap-3 border-b bg-inset px-4 py-3" data-name="New secret" @submit.prevent="save">
      <div class="w-60 max-sm:w-full"><Label for="sname" class="text-[13px]">Name</Label><Input id="sname" v-model="name" class="mt-1.5 font-mono" placeholder="SHOP_KEY" /></div>
      <div class="w-72 max-sm:w-full"><Label for="svalue" class="text-[13px]">Value</Label><Input id="svalue" v-model="value" type="password" autocomplete="off" class="mt-1.5" /></div>
      <Button type="submit" :disabled="!name.trim() || !value">Save</Button><Button type="button" variant="ghost" @click="adding = false">Cancel</Button>
    </form>
    <table class="rows border-b" data-name="Secrets">
      <thead><tr class="border-t-0!"><th>Name</th><th class="max-lg:hidden">Scope</th><th class="max-sm:hidden">Agents</th><th class="max-md:hidden">Added</th><th class="max-sm:hidden">Last used</th><th class="w-24"><span class="sr-only">Remove</span></th></tr></thead>
      <tbody><tr v-for="s in settings.secrets" :key="s.name" class="h-11" :data-secret="s.name">
        <td class="data font-medium">{{ s.name }}</td><td class="text-muted-foreground max-lg:hidden">{{ s.scope }}</td>
        <td class="max-sm:hidden"><span v-if="s.used.length" class="flex gap-1" role="img" :aria-label="`Used by ${s.used.map(a => agents[a]!.name).join(', ')}`"><RoleMark v-for="a in s.used" :key="a" :agent="a" class="size-4.5" /></span><span v-else class="text-muted-foreground">None</span></td>
        <td class="data text-muted-foreground max-md:hidden">{{ s.added }}</td><td class="data text-muted-foreground max-sm:hidden">{{ s.last }}</td>
        <td class="num"><span v-if="removing === s.name" class="flex justify-end gap-1.5"><Button size="sm" variant="destructive" @click="remove(s.name)">Remove</Button><Button size="sm" variant="ghost" @click="removing = ''">Cancel</Button></span><Button v-else size="sm" variant="ghost" class="text-muted-foreground" :aria-label="`Remove ${s.name}`" @click="removing = s.name">Remove</Button></td>
      </tr></tbody>
    </table>
    <p class="px-4 py-3 text-muted-foreground text-xs">Values are encrypted on the server and in every backup. Each use is written to Activity with the run that asked for it.</p>
  </Page>
</template>
