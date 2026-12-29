<script setup lang="ts">
import { AlertCircleIcon, ArrowLeftIcon, EyeIcon, EyeOffIcon, MailCheckIcon, ServerIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import { Label } from '@repo/shadcn-vue/components/ui/label'
import { PinInput, PinInputGroup, PinInputSlot } from '@repo/shadcn-vue/components/ui/pin-input'
import { nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import LogoMark from '../docs/LogoMark.vue'
import { LoaderIcon } from '../elements/loader'
import TextFile from '../parts/TextFile.vue'
import StatusLabel from '../parts/StatusLabel.vue'
import { phone } from '../size'
import { company, server, settings, ui } from '../state'

const router = useRouter()
const step = ref<'password' | 'code' | 'reset' | 'sent'>('password')
const password = ref('')
const show = ref(false)
const code = ref<string[]>([])
const problem = ref('')
const busy = ref(false)
const form = ref<HTMLElement | null>(null)
let tries = 5

/** The public health answer of the server. It holds no data of the company. */
const health = JSON.stringify({ status: 'ok', version: settings.server.version, build: settings.server.build, since: `2026-12-30T${settings.server.since}+01:00`, signIn: ['password', 'code'] }, null, 2)

watch(step, () => {
  problem.value = ''
  nextTick(() => form.value?.querySelector<HTMLElement>('input, [data-first]')?.focus())
})
function wait(then: () => void) {
  problem.value = ''
  busy.value = true
  setTimeout(() => {
    busy.value = false
    then()
  }, 600)
}
function checkPassword() {
  if (!password.value)
    return void (problem.value = 'Enter your password.')
  wait(() => {
    if (password.value === 'steward')
      return void (step.value = 'code')
    tries = Math.max(1, tries - 1)
    problem.value = `Wrong password. ${tries} ${tries === 1 ? 'try' : 'tries'} left.`
    nextTick(() => form.value?.querySelector('input')?.focus())
  })
}
function checkCode() {
  if (busy.value)
    return
  if (code.value.join('').length < 6)
    return void (problem.value = 'Enter all six digits.')
  wait(() => {
    if (code.value.join('') !== '246810') {
      code.value = []
      problem.value = 'Wrong code. Codes change every 30 seconds.'
      return void nextTick(() => form.value?.querySelector('input')?.focus())
    }
    ui.signedIn = true
    router.push('/home')
  })
}
</script>

<template>
  <main class="flex h-dvh flex-col overflow-y-auto md:flex-row" data-name="Sign in">
    <div class="flex flex-1 flex-col px-5 pt-5 pb-5 md:w-[26rem] md:flex-none md:border-r md:px-8 md:pt-6 lg:w-[30rem] lg:px-14">
      <p class="flex items-center gap-2.5 font-semibold text-sm"><span class="flex size-8 items-center justify-center rounded-md bg-foreground text-background"><LogoMark small class="size-5" /></span>{{ company }}</p>

      <div ref="form" class="my-auto w-full py-8">
        <form v-if="step === 'password'" novalidate @submit.prevent="checkPassword">
          <h1 class="font-semibold text-xl tracking-tight">Sign in</h1>
          <Label for="password" class="mt-6 text-[13px]">Password</Label>
          <div class="relative mt-1.5">
            <Input id="password" v-model="password" :type="show ? 'text' : 'password'" autocomplete="current-password" autofocus class="h-10 pr-11 max-md:h-11 max-md:text-base" :aria-invalid="!!problem || undefined" aria-describedby="problem" />
            <button type="button" class="absolute top-0 right-0 flex size-10 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:size-11" :aria-label="show ? 'Hide password' : 'Show password'" @click="show = !show"><EyeOffIcon v-if="show" class="size-4" /><EyeIcon v-else class="size-4" /></button>
          </div>
          <p id="problem" role="alert" class="mt-1.5 flex min-h-5 items-center gap-1.5 text-[13px] text-bad"><template v-if="problem"><AlertCircleIcon class="size-3.5 shrink-0" />{{ problem }}</template></p>
          <Button type="submit" size="lg" class="mt-2 w-full" :data-go="phone ? 'home-phone' : 'home'" :disabled="busy"><span v-if="busy" class="inline-flex animate-spin"><LoaderIcon /></span>Continue</Button>
          <Button type="button" variant="ghost" class="mt-1.5 w-full text-muted-foreground" @click="step = 'reset'">Reset password</Button>
          <p class="mt-5 text-muted-foreground text-xs">Sample password: <span class="data">steward</span></p>
        </form>

        <form v-else-if="step === 'code'" @submit.prevent="checkCode">
          <Button type="button" variant="ghost" size="icon-sm" class="-ml-2 mb-2" aria-label="Back to password" @click="step = 'password'"><ArrowLeftIcon /></Button>
          <h1 class="font-semibold text-xl tracking-tight">Enter your code</h1>
          <p class="mt-1 text-[13px] text-muted-foreground">Six digits from your authenticator app.</p>
          <PinInput v-model="code" otp type="text" class="mt-5" @complete="checkCode">
            <PinInputGroup class="w-full"><PinInputSlot v-for="n in 6" :key="n" :index="n - 1" inputmode="numeric" :aria-label="`Digit ${n}`" :aria-invalid="!!problem || undefined" class="h-12 w-auto flex-1 font-medium font-mono text-lg" /></PinInputGroup>
          </PinInput>
          <p role="alert" class="mt-1.5 flex min-h-5 items-center gap-1.5 text-[13px] text-bad"><template v-if="problem"><AlertCircleIcon class="size-3.5 shrink-0" />{{ problem }}</template></p>
          <Button type="submit" size="lg" class="mt-2 w-full" :data-go="phone ? 'home-phone' : 'home'" :disabled="busy"><span v-if="busy" class="inline-flex animate-spin"><LoaderIcon /></span>Sign in</Button>
          <p class="mt-5 text-muted-foreground text-xs">Sample code: <span class="data">246810</span></p>
        </form>

        <div v-else-if="step === 'reset'">
          <h1 class="font-semibold text-xl tracking-tight">Reset your password</h1>
          <p class="mt-2 text-[13px] text-muted-foreground leading-5">Your server sends a link to the owner's email. You still need your code after that.</p>
          <Button data-first size="lg" class="mt-5 w-full" @click="step = 'sent'">Send the link</Button>
          <Button variant="ghost" class="mt-1.5 w-full text-muted-foreground" @click="step = 'password'">Back to sign in</Button>
        </div>

        <div v-else>
          <h1 class="flex items-center gap-2 font-semibold text-xl tracking-tight"><MailCheckIcon class="size-5 text-ok" />Check your email</h1>
          <p class="mt-2 text-[13px] text-muted-foreground">The link works for 15 minutes.</p>
          <Button data-first variant="outline" size="lg" class="mt-5 w-full" @click="step = 'password'">Back to sign in</Button>
        </div>
      </div>

      <p class="data flex items-center gap-2 text-muted-foreground"><ServerIcon class="size-3.5" /><span class="truncate">{{ server }}</span></p>
    </div>

    <!-- What the server says about itself before anybody signs in. Nothing about the company's work. -->
    <div class="flex flex-1 items-center justify-center bg-inset px-10 max-md:hidden" data-name="Server">
      <div class="w-full max-w-md">
        <div class="flex items-center gap-3 pb-3"><div class="flex-1"><h2 class="font-medium text-sm">Your server answers</h2><p class="text-[13px] text-muted-foreground">Check the address before you type your password.</p></div><StatusLabel status="ok" word="Healthy" /></div>
        <TextFile path="GET /health" :text="health" />
        <dl class="data mt-3"><div v-for="[k, v] in [['address', `https://${server}`], ['certificate', 'valid until 14 Mar'], ['answered in', '41 ms']]" :key="k" class="flex min-h-7 items-center"><dt class="w-28 text-muted-foreground">{{ k }}</dt><dd>{{ v }}</dd></div></dl>
      </div>
    </div>
  </main>
</template>
