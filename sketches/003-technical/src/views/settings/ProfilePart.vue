<script setup lang="ts">
import { LaptopIcon, SmartphoneIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { ref } from 'vue'
import Head from '../../parts/Head.vue'
import PairCode from '../../parts/PairCode.vue'
import SettingRow from '../../parts/SettingRow.vue'
import Toggle from '../../parts/Toggle.vue'
import { server, settings } from '../../state'
import Page from './Page.vue'

const pairing = ref(false)
const sent = ref(false)
const reset = ref(false)
const signOut = (id: string) => settings.devices.splice(settings.devices.findIndex(d => d.id === id), 1)
</script>

<template>
  <Page title="Profile and sign-in" note="Owner">
    <section class="divide-y divide-border/60 border-b" data-name="Sign-in">
      <SettingRow name="Email" :value="settings.email"><Button variant="outline" size="sm" :disabled="sent" @click="sent = true">{{ sent ? 'Check your email' : 'Change' }}</Button></SettingRow>
      <SettingRow name="Password" note="Changed 9 Dec"><Button variant="outline" size="sm" :disabled="reset" @click="reset = true">{{ reset ? 'Link sent' : 'Change' }}</Button></SettingRow>
      <SettingRow name="Two-step sign-in" :note="settings.twoStep ? 'You enter a code after the password' : 'Off. Anyone with the password can sign in'"><Toggle v-model="settings.twoStep" label="Two-step sign-in" /></SettingRow>
      <SettingRow name="Backup codes" value="8 of 10 left" note="For when your phone is gone" />
    </section>
    <section class="border-b" data-name="Signed-in devices">
      <Head title="Signed-in devices" as="h3" :count="settings.devices.length" />
      <table class="rows">
        <thead><tr><th>Device</th><th class="max-md:hidden">Where</th><th class="max-sm:hidden">Last seen</th><th class="w-24"><span class="sr-only">Sign out</span></th></tr></thead>
        <tbody><tr v-for="d in settings.devices" :key="d.id" class="h-11"><td class="w-1/3"><span class="flex items-center gap-2.5"><component :is="d.kind === 'phone' ? SmartphoneIcon : LaptopIcon" class="size-4 shrink-0 text-muted-foreground" />{{ d.name }}</span></td><td class="text-muted-foreground max-md:hidden">{{ d.where }}</td><td class="data text-muted-foreground max-sm:hidden">{{ d.seen }}</td><td class="num"><span v-if="d.here" class="text-muted-foreground text-xs">Active now</span><Button v-else size="sm" variant="outline" :aria-label="`Sign out ${d.name}`" @click="signOut(d.id)">Sign out</Button></td></tr></tbody>
      </table>
    </section>
    <section class="flex flex-wrap items-start gap-x-8 gap-y-4 border-b px-4 py-4" data-name="Connect a phone" data-pair>
      <div class="min-w-60 flex-1"><h3 class="font-medium text-[13px]">{{ pairing ? 'Scan this with your phone' : 'Connect a phone' }}</h3><p class="mt-0.5 max-w-md text-[13px] text-muted-foreground leading-5">{{ pairing ? 'Open the camera and point it here. The code works once, for 5 minutes.' : 'Answer questions and see work from your phone. It opens the same address.' }}</p><p v-if="pairing" class="mt-3 text-[13px]">No camera? Type <span class="data font-medium text-sm!">K7QF 29XM</span></p><p v-else class="data mt-1 text-muted-foreground">{{ server }}</p><Button class="mt-3" variant="outline" size="sm" @click="pairing = !pairing">{{ pairing ? 'Done' : 'Connect a phone' }}</Button></div>
      <div v-if="pairing" class="rounded-md border bg-white p-3"><PairCode class="size-36" /></div>
    </section>
  </Page>
</template>
