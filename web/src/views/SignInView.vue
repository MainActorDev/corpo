<script setup lang="ts">
import { AlertCircleIcon, ArrowLeftIcon, EyeIcon, EyeOffIcon, ServerIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import { Label } from '@repo/shadcn-vue/components/ui/label'
import { PinInput, PinInputGroup, PinInputSlot } from '@repo/shadcn-vue/components/ui/pin-input'
import { useTitle } from '@vueuse/core'
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getText, problemOf } from '../state/api'
import { askWho, returnTo, session, signIn } from '../state/session'
import { LoaderIcon } from '../elements/loader'
import StatusLabel from '../parts/StatusLabel.vue'
import TextFile from '../parts/TextFile.vue'
import LogoMark from '../shell/LogoMark.vue'

useTitle('Sign in - Corpo')
const route = useRoute()
const router = useRouter()
const step = ref<'password' | 'code'>('password')
const name = ref('')
const password = ref('')
const show = ref(false)
const digits = ref<string[]>([])
const backup = ref('')
const useBackup = ref(false)
const problem = ref('')
const busy = ref(false)
const form = ref<HTMLElement | null>(null)
const server = location.host
const over = computed(() => route.query.over === '1' && !problem.value)

/** What the server says about itself before anybody signs in. Nothing in it is made up here. */
const health = ref<{ text: string, ms: number } | null>(null)
const silent = ref(false)
onMounted(async () => {
  focusFirst()
  const from = performance.now()
  try {
    const text = await getText('/api/health')
    health.value = { text: JSON.stringify(JSON.parse(text), null, 2), ms: Math.max(1, Math.round(performance.now() - from)) }
  }
  catch { silent.value = true }
})
function focusFirst() {
  void nextTick(() => {
    const inputs = [...form.value?.querySelectorAll<HTMLInputElement>('input') ?? []]
    ;(inputs.find(i => !i.value) ?? inputs[0])?.focus()
  })
}
function go(to: 'password' | 'code') {
  step.value = to
  problem.value = ''
  focusFirst()
}
function toCode() {
  if (!name.value.trim() || !password.value) {
    problem.value = name.value.trim() ? 'Enter your password.' : 'Enter your name.'
    return focusFirst()
  }
  go('code')
}
function swap() {
  useBackup.value = !useBackup.value
  digits.value = []
  backup.value = ''
  go('code')
}
async function send() {
  if (busy.value)
    return
  const code = useBackup.value ? backup.value.trim() : digits.value.join('')
  if (useBackup.value ? !code : code.length < 6)
    return void (problem.value = useBackup.value ? 'Enter a backup code.' : 'Enter all six digits.')
  busy.value = true
  problem.value = ''
  try {
    await signIn({ name: name.value.trim(), password: password.value, code })
    await router.replace(returnTo(route.query.to))
  }
  catch (e) {
    const p = problemOf(e)
    digits.value = []
    backup.value = ''
    // Without an answer nothing is known to be wrong, so only the code is asked for again.
    if (p.code !== 'unreachable') {
      password.value = ''
      show.value = false
      useBackup.value = false
      step.value = 'password'
      if (p.code === 'no_account')
        session.hasAccount = false
    }
    problem.value = p.message
    focusFirst()
  }
  finally { busy.value = false }
}
async function lookAgain() {
  busy.value = true
  await askWho().catch(e => problem.value = problemOf(e).message)
  busy.value = false
}
</script>

<template>
  <main class="flex h-dvh flex-col overflow-y-auto md:flex-row">
    <div class="flex flex-1 flex-col px-5 pt-5 pb-5 md:w-[26rem] md:flex-none md:border-r md:px-8 md:pt-6 lg:w-[30rem] lg:px-14">
      <p class="flex items-center gap-2.5 font-semibold text-sm"><span class="flex size-8 items-center justify-center rounded-md bg-foreground text-background"><LogoMark small class="size-5" /></span>Corpo</p>

      <div ref="form" class="my-auto w-full py-8">
        <div v-if="!session.hasAccount" data-no-account>
          <h1 class="font-semibold text-xl tracking-tight">No account yet</h1>
          <p class="mt-2 text-[13px] text-muted-foreground leading-5">Create it on the server, so that nobody else can. Stop the server, run this command, then start it again.</p>
          <TextFile path="On the server" text="pnpm account:create" language="md" class="mt-4" />
          <p role="alert" class="mt-1.5 flex min-h-5 items-center gap-1.5 text-[13px] text-bad"><template v-if="problem"><AlertCircleIcon class="size-3.5 shrink-0" />{{ problem }}</template></p>
          <Button size="lg" variant="outline" class="mt-2 w-full" :disabled="busy" @click="lookAgain">I created it</Button>
        </div>

        <form v-else-if="step === 'password'" novalidate @submit.prevent="toCode">
          <h1 class="font-semibold text-xl tracking-tight">Sign in</h1>
          <p v-if="over" role="status" class="mt-1 text-[13px] text-muted-foreground" data-over>Your session ended. Sign in to go on where you were.</p>
          <Label for="name" class="mt-6 text-[13px]">Name</Label>
          <Input id="name" v-model="name" autocomplete="username" autocapitalize="none" maxlength="200" class="mt-1.5 h-10 max-md:h-11 max-md:text-base" />
          <Label for="password" class="mt-4 text-[13px]">Password</Label>
          <div class="relative mt-1.5">
            <Input id="password" v-model="password" :type="show ? 'text' : 'password'" autocomplete="current-password" class="h-10 pr-11 max-md:h-11 max-md:text-base" :aria-invalid="!!problem || undefined" aria-describedby="problem" />
            <button type="button" class="absolute top-0 right-0 flex size-10 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:size-11" :aria-label="show ? 'Hide password' : 'Show password'" @click="show = !show"><EyeOffIcon v-if="show" class="size-4" /><EyeIcon v-else class="size-4" /></button>
          </div>
          <p id="problem" role="alert" class="mt-1.5 flex min-h-5 items-center gap-1.5 text-[13px] text-bad"><template v-if="problem"><AlertCircleIcon class="size-3.5 shrink-0" />{{ problem }}</template></p>
          <Button type="submit" size="lg" class="mt-2 w-full">Continue</Button>
          <p class="mt-5 text-muted-foreground text-xs leading-5">Forgot your password or lost your phone? Stop the server and run <span class="data text-foreground">pnpm account:reset</span> on it.</p>
        </form>

        <form v-else novalidate @submit.prevent="send">
          <Button type="button" variant="ghost" size="icon-sm" class="-ml-2 mb-2" aria-label="Back to name and password" @click="go('password')"><ArrowLeftIcon /></Button>
          <h1 class="font-semibold text-xl tracking-tight">Enter your code</h1>
          <p class="mt-1 text-[13px] text-muted-foreground">{{ useBackup ? 'One of the backup codes you saved. Each works once.' : 'Six digits from your authenticator app.' }} Name, password and code are checked together.</p>
          <Input v-if="useBackup" v-model="backup" aria-label="Backup code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="50" placeholder="ABCD-EFGH-IJKL-MNOP" class="mt-5 h-12 font-mono text-base md:text-base" />
          <PinInput v-else v-model="digits" otp type="text" class="mt-5" @complete="send">
            <PinInputGroup class="w-full"><PinInputSlot v-for="n in 6" :key="n" :index="n - 1" inputmode="numeric" :aria-label="`Digit ${n}`" :aria-invalid="!!problem || undefined" class="h-12 w-auto flex-1 font-medium font-mono text-lg" /></PinInputGroup>
          </PinInput>
          <p role="alert" class="mt-1.5 flex min-h-5 items-center gap-1.5 text-[13px] text-bad"><template v-if="problem"><AlertCircleIcon class="size-3.5 shrink-0" />{{ problem }}</template></p>
          <Button type="submit" size="lg" class="mt-2 w-full" :disabled="busy"><span v-if="busy" class="inline-flex animate-spin"><LoaderIcon /></span>Sign in</Button>
          <Button type="button" variant="ghost" class="mt-1.5 w-full text-muted-foreground" :disabled="busy" @click="swap">{{ useBackup ? 'Use the authenticator app' : 'Use a backup code' }}</Button>
        </form>
      </div>

      <p class="data flex items-center gap-2 text-muted-foreground"><ServerIcon class="size-3.5" /><span class="truncate">{{ server }}</span></p>
    </div>

    <!-- What the server says about itself before anybody signs in. Nothing about the company's work. -->
    <div class="flex flex-1 items-center justify-center bg-inset px-10 max-md:hidden">
      <div v-if="health" class="w-full max-w-md" data-health>
        <div class="flex items-center gap-3 pb-3"><div class="flex-1"><h2 class="font-medium text-sm">Your server answers</h2><p class="text-[13px] text-muted-foreground">Check the address before you type your password.</p></div><StatusLabel status="ok" word="Healthy" /></div>
        <TextFile path="GET /api/health" :text="health.text" language="json" />
        <dl class="data mt-3"><div v-for="[k, v] in [['address', server], ['answered in', `${health.ms} ms`]]" :key="k" class="flex min-h-7 items-center"><dt class="w-28 text-muted-foreground">{{ k }}</dt><dd>{{ v }}</dd></div></dl>
      </div>
      <div v-else-if="silent" class="w-full max-w-md"><div class="flex items-center gap-3"><div class="flex-1"><h2 class="font-medium text-sm">Your server does not answer</h2><p class="text-[13px] text-muted-foreground">Start it, then load this page again.</p></div><StatusLabel status="off" /></div></div>
    </div>
  </main>
</template>
