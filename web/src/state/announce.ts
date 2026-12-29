import { ref } from 'vue'

/** Said once by a screen reader, when it is done with what it reads now. App.vue draws it out of sight. */
export const said = ref('')
export const announce = (text: string): void => { said.value = text }
