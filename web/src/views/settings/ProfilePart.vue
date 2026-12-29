<script setup lang="ts">
import type { EndedAnswer, Me, Read, SessionInfo, SessionsAnswer } from '../../../../server/src/api-types.ts'
import { LaptopIcon, SmartphoneIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@repo/shadcn-vue/components/ui/dialog'
import { computed, nextTick, onMounted, ref } from 'vue'
import { announce } from '../../state/announce'
import { post, problemOf, type Problem } from '../../state/api'
import { when } from '../../state/format'
import { useAnswer } from '../../state/live'
import { session } from '../../state/session'
import Failed from '../../parts/Failed.vue'
import Head from '../../parts/Head.vue'
import Loading from '../../parts/Loading.vue'
import SettingRow from '../../parts/SettingRow.vue'
import Page from './Page.vue'

const me = useAnswer<Me & { signedIn: true } & Read>('/api/me')
const answer = useAnswer<SessionsAnswer>('/api/sessions')
// No event tells about these two, so they are asked for each time the page opens.
onMounted(() => { me.reload(); answer.reload() })
const devices = computed(() => answer.data?.sessions ?? [])
const others = computed(() => devices.value.filter(d => !d.current).length)
const list = ref<HTMLElement | null>(null)
const asking = ref(false)
const busy = ref(false)
const problem = ref<Problem | null>(null)
let last: () => Promise<void> = async () => {}

async function run(work: () => Promise<string>) {
  if (busy.value)
    return
  last = () => run(work)
  busy.value = true
  problem.value = null
  try {
    announce(await work())
    asking.value = false
    answer.reload()
    // The button that was pressed goes away with its row.
    await nextTick()
    list.value?.focus({ preventScroll: true })
  }
  catch (e) { problem.value = problemOf(e) }
  finally { busy.value = false }
}
const end = (d: SessionInfo) => run(async () => {
  // Gone already means that it is signed out, which is what was asked for.
  await post<EndedAnswer>(`/api/sessions/${d.id}/end`).catch(e => { if (problemOf(e).code !== 'not_found') throw e })
  return `${d.device} is signed out`
})
const endOthers = () => run(async () => {
  await post<EndedAnswer>('/api/sessions/end-others')
  return 'All other devices are signed out'
})
const isPhone = (d: SessionInfo) => /iPhone|iPad|Android/.test(d.device)
</script>

<template>
  <Page title="Profile and sign-in" note="Owner">
    <section class="divide-y divide-border/60 border-b" data-name="Sign-in">
      <SettingRow name="Name" :value="session.name" note="Also in your authenticator app" />
      <SettingRow name="Two-step sign-in" note="You enter a code after the password" />
      <SettingRow name="Backup codes" :value="me.data ? `${me.data.backupCodesLeft} left` : ''" note="For when your phone is gone. Each works once" />
      <SettingRow name="Password and authenticator"><template #value><span class="text-muted-foreground">To change them, stop the server and run <span class="data text-foreground">pnpm account:reset</span> on it. That also makes new backup codes</span></template></SettingRow>
    </section>
    <section class="border-b" data-name="Signed-in devices">
      <h3 ref="list" tabindex="-1" class="sr-only">Signed-in devices</h3>
      <Head title="Signed-in devices" as="p" :count="answer.data ? devices.length : undefined"><Button v-if="others" size="sm" variant="ghost" class="text-muted-foreground" @click="problem = null; asking = true">Sign out all others</Button></Head>
      <Failed v-if="!asking" :problem="problem" :busy="busy" what="Not signed out." class="px-4 pb-2" @again="last()" />
      <Loading v-if="!answer.data" :problem="answer.problem" @retry="answer.reload" />
      <table v-else class="rows">
        <thead><tr><th>Device</th><th class="max-md:hidden">Signed in</th><th class="max-sm:hidden">Last seen</th><th class="w-24"><span class="sr-only">Sign out</span></th></tr></thead>
        <tbody>
          <tr v-for="d in devices" :key="d.id" class="h-11" :data-device="d.id">
            <td class="w-1/3"><span class="flex items-center gap-2.5"><component :is="isPhone(d) ? SmartphoneIcon : LaptopIcon" class="size-4 shrink-0 text-muted-foreground" /><span>{{ d.device }}<span v-if="!d.current" class="data block text-muted-foreground sm:hidden">seen {{ when(d.lastSeenAt) }}</span></span></span></td>
            <td class="data text-muted-foreground max-md:hidden">{{ when(d.createdAt) }}</td><td class="data text-muted-foreground max-sm:hidden">{{ d.current ? 'now' : when(d.lastSeenAt) }}</td>
            <td class="num"><span v-if="d.current" class="text-muted-foreground text-xs">This device</span><Button v-else size="sm" variant="outline" :aria-label="`Sign out ${d.device}, signed in ${when(d.createdAt)}`" @click="end(d)">Sign out</Button></td>
          </tr>
        </tbody>
      </table>
    </section>
    <Dialog v-model:open="asking">
      <DialogContent class="sm:max-w-md">
        <DialogHeader><DialogTitle>Sign out all other devices?</DialogTitle><DialogDescription>{{ others === 1 ? 'One device is' : `${others} devices are` }} signed out at once. This one stays signed in. The work of the agents goes on.</DialogDescription></DialogHeader>
        <Failed :problem="problem" :busy="busy" what="Not signed out." @again="last()" />
        <DialogFooter><DialogClose as-child><Button variant="outline">Cancel</Button></DialogClose><Button variant="destructive" :disabled="busy" @click="endOthers">Sign out all others</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </Page>
</template>
