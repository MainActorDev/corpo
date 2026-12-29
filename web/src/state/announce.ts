import { ref, watch } from 'vue'
import { session } from './session.ts'

/** Said once by a screen reader, when it is done with what it reads now. App.vue draws it out of sight. */
export const said = ref('')
/** Nothing is said without a session: an answer that comes late must not leave names of tasks or files in the page. */
export const announce = (text: string): void => { if (session.signedIn) said.value = text }
watch(() => session.signedIn, signedIn => { if (!signedIn) said.value = '' }, { flush: 'sync' })
