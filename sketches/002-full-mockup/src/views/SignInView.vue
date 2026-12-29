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
import AgentPortrait from '../parts/AgentPortrait.vue'
import { phone } from '../size'
import { agents, company, server, team, ui } from '../state'

const router = useRouter()
const step = ref<'password' | 'code' | 'reset' | 'sent'>('password')
const password = ref('')
const show = ref(false)
const code = ref<string[]>([])
const problem = ref('')
const busy = ref(false)
const form = ref<HTMLElement | null>(null)
let tries = 5

// Portrait colours, one column each. They match the portraits, not the interface.
const columns = [['#a7e3d6', 'h-[58%]'], ['#f8c9d4', 'h-[76%]'], ['#ffd0a1', 'h-[92%]'], ['#d3c6fa', 'h-[70%]'], ['#f5e08c', 'h-[84%]']] as const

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
  <main class="flex h-dvh flex-col overflow-y-auto md:flex-row">
    <div class="flex h-40 shrink-0 items-end overflow-hidden bg-muted md:order-2 md:h-full md:flex-1" aria-hidden="true">
      <div v-for="(a, i) in team.slice(0, 5)" :key="a" :class="['relative flex-1 self-end overflow-hidden', columns[i]![1]]" :style="{ background: columns[i]![0] }">
        <p class="p-4 font-semibold text-[#1c1714] text-base leading-tight max-lg:hidden xl:text-lg">{{ agents[a].name }}</p>
        <AgentPortrait :agent="a" bust class="-left-[8%] absolute bottom-0 h-auto w-[116%] max-w-none" />
      </div>
    </div>

    <div class="flex flex-1 flex-col px-6 pt-6 pb-6 md:w-[27rem] md:flex-none md:px-12 md:pt-10 lg:w-[33rem] lg:px-20">
      <p class="flex items-center gap-3 font-semibold text-lg tracking-tight"><span class="flex size-9 items-center justify-center rounded-lg bg-foreground text-background"><LogoMark small class="size-5" /></span>{{ company }}</p>

      <div ref="form" class="my-auto w-full max-w-sm py-8">
        <form v-if="step === 'password'" novalidate @submit.prevent="checkPassword">
          <h1 class="font-semibold text-3xl tracking-tight">Sign in</h1>
          <Label for="password" class="mt-8">Password</Label>
          <div class="relative mt-2">
            <Input id="password" v-model="password" :type="show ? 'text' : 'password'" autocomplete="current-password" autofocus class="h-11 pr-12 text-base md:text-base" :aria-invalid="!!problem || undefined" aria-describedby="problem" />
            <button type="button" class="absolute top-0 right-0 flex size-11 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50" :aria-label="show ? 'Hide password' : 'Show password'" @click="show = !show"><EyeOffIcon v-if="show" class="size-5" /><EyeIcon v-else class="size-5" /></button>
          </div>
          <p id="problem" role="alert" class="mt-2 flex min-h-5 items-center gap-1.5 text-red-600 text-sm dark:text-red-400"><template v-if="problem"><AlertCircleIcon class="size-4 shrink-0" />{{ problem }}</template></p>
          <Button type="submit" size="lg" class="mt-3 h-11 w-full" :data-go="phone ? 'home-phone' : 'home'" :disabled="busy"><span v-if="busy" class="inline-flex animate-spin"><LoaderIcon /></span>Continue</Button>
          <Button type="button" variant="ghost" class="mt-2 w-full text-muted-foreground" @click="step = 'reset'">Reset password</Button>
          <p class="mt-6 text-muted-foreground text-xs">Sample password: steward</p>
        </form>

        <form v-else-if="step === 'code'" @submit.prevent="checkCode">
          <Button type="button" variant="ghost" size="icon-sm" class="-ml-2 mb-3" aria-label="Back to password" @click="step = 'password'"><ArrowLeftIcon /></Button>
          <h1 class="font-semibold text-3xl tracking-tight">Enter your code</h1>
          <p class="mt-2 text-muted-foreground">Six digits from your authenticator app.</p>
          <PinInput v-model="code" otp type="text" class="mt-7" @complete="checkCode">
            <PinInputGroup class="w-full"><PinInputSlot v-for="n in 6" :key="n" :index="n - 1" inputmode="numeric" :aria-label="`Digit ${n}`" :aria-invalid="!!problem || undefined" class="h-14 w-auto flex-1 font-medium text-xl tabular-nums" /></PinInputGroup>
          </PinInput>
          <p role="alert" class="mt-2 flex min-h-5 items-center gap-1.5 text-red-600 text-sm dark:text-red-400"><template v-if="problem"><AlertCircleIcon class="size-4 shrink-0" />{{ problem }}</template></p>
          <Button type="submit" size="lg" class="mt-3 h-11 w-full" :data-go="phone ? 'home-phone' : 'home'" :disabled="busy"><span v-if="busy" class="inline-flex animate-spin"><LoaderIcon /></span>Sign in</Button>
          <p class="mt-6 text-muted-foreground text-xs">Sample code: 246810</p>
        </form>

        <div v-else-if="step === 'reset'">
          <h1 class="font-semibold text-3xl tracking-tight">Reset your password</h1>
          <p class="mt-3 text-muted-foreground">Your server sends a link to the owner's email. You still need your code after that.</p>
          <Button data-first size="lg" class="mt-7 h-11 w-full" @click="step = 'sent'">Send the link</Button>
          <Button variant="ghost" class="mt-2 w-full text-muted-foreground" @click="step = 'password'">Back to sign in</Button>
        </div>

        <div v-else>
          <MailCheckIcon class="size-8 text-green-600 dark:text-green-400" />
          <h1 class="mt-4 font-semibold text-3xl tracking-tight">Check your email</h1>
          <p class="mt-3 text-muted-foreground">The link works for 15 minutes.</p>
          <Button data-first variant="outline" size="lg" class="mt-7 h-11 w-full" @click="step = 'password'">Back to sign in</Button>
        </div>
      </div>

      <p class="flex items-center gap-2 text-muted-foreground text-sm"><ServerIcon class="size-4" /><span class="truncate">{{ server }}</span></p>
    </div>
  </main>
</template>
