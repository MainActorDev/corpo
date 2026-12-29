<script setup lang="ts">
import { LaptopIcon, SmartphoneIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { ref } from 'vue'
import AgentPortrait from '../../parts/AgentPortrait.vue'
import PairCode from '../../parts/PairCode.vue'
import SettingRow from '../../parts/SettingRow.vue'
import Toggle from '../../parts/Toggle.vue'
import { server, settings, team } from '../../state'

const pairing = ref(false)
const sent = ref(false)
const reset = ref(false)
const signOut = (id: string) => settings.devices.splice(settings.devices.findIndex(d => d.id === id), 1)
</script>

<template>
  <div>
    <h2 class="font-semibold text-3xl tracking-tight">Profile and sign-in</h2>

    <!-- The phone comes first: it is what most people come here for -->
    <section class="mt-7 flex items-stretch gap-8 overflow-hidden rounded-2xl bg-muted max-sm:flex-col max-sm:gap-0" data-name="Connect a phone" data-pair>
      <div class="flex-1 self-center py-7 pl-7 max-sm:p-5">
        <h3 class="font-semibold text-xl tracking-tight">{{ pairing ? 'Scan this with your phone' : 'Take the company with you' }}</h3>
        <p class="mt-1.5 text-balance text-muted-foreground">{{ pairing ? 'Open the camera and point it here. The code works once, for 5 minutes.' : 'Answer questions and see work from your phone.' }}</p>
        <p v-if="pairing" class="mt-4 text-sm">No camera? Type <span class="font-medium font-mono text-base tracking-wider">K7QF 29XM</span></p>
        <Button :variant="pairing ? 'outline' : 'default'" class="mt-5" @click="pairing = !pairing">{{ pairing ? 'Done' : 'Connect a phone' }}</Button>
      </div>
      <div class="flex w-64 shrink-0 items-end justify-center max-sm:w-full">
        <div v-if="pairing" class="m-7 rounded-xl bg-white p-4 shadow-md"><PairCode class="size-40" /></div>
        <div v-else class="mt-7 h-46 w-44 overflow-hidden rounded-t-[1.6rem] border-6 border-foreground border-b-0 bg-background px-3 pt-5" aria-hidden="true">
          <p class="font-semibold text-sm leading-tight">2 questions for you</p>
          <div v-for="a in team.slice(0, 3)" :key="a" class="mt-3 flex items-center gap-2"><AgentPortrait :agent="a" class="size-8" /><span class="flex-1 space-y-1.5"><span class="block h-1.5 rounded-full bg-foreground/60" /><span class="block h-1.5 w-2/3 rounded-full bg-foreground/20" /></span></div>
        </div>
      </div>
    </section>

    <section class="mt-6" data-name="Sign-in">
      <SettingRow name="Email" :note="settings.email"><Button variant="outline" size="sm" :disabled="sent" @click="sent = true">{{ sent ? 'Check your email' : 'Change' }}</Button></SettingRow>
      <SettingRow name="Password" note="Changed 3 weeks ago"><Button variant="outline" size="sm" :disabled="reset" @click="reset = true">{{ reset ? 'Link sent' : 'Change' }}</Button></SettingRow>
      <SettingRow name="Two-step sign-in" :note="settings.twoStep ? 'You enter a code after the password' : 'Off. Anyone with the password can sign in'"><Toggle v-model="settings.twoStep" label="Two-step sign-in" /></SettingRow>
    </section>

    <section class="mt-8" data-name="Signed-in devices">
      <h3 class="font-semibold text-xl tracking-tight">Signed-in devices</h3>
      <ul class="mt-2">
        <li v-for="d in settings.devices" :key="d.id" class="flex min-h-18 items-center gap-4 border-b py-3 last:border-0"><component :is="d.kind === 'phone' ? SmartphoneIcon : LaptopIcon" class="size-6 shrink-0 text-muted-foreground" :stroke-width="1.5" /><span class="flex-1"><span class="block font-medium">{{ d.name }}</span><span class="block text-muted-foreground text-sm">{{ d.where }}<template v-if="!d.here">, {{ d.seen.toLowerCase() }}</template></span></span><span v-if="d.here" class="text-muted-foreground text-sm">Active now</span><Button v-else size="sm" variant="ghost" :aria-label="`Sign out ${d.name}`" @click="signOut(d.id)">Sign out</Button></li>
      </ul>
      <p class="mt-2 text-muted-foreground text-sm">All of them reach {{ server }}</p>
    </section>
  </div>
</template>
