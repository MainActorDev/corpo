<script setup lang="ts">
/** A sample picture of a pairing code. It looks like one, but holds no address. */
const n = 25
const eye = (x: number, y: number) => [[0, 0], [n - 7, 0], [0, n - 7]].some(([a, b]) => x >= a! - 1 && x <= a! + 7 && y >= b! - 1 && y <= b! + 7)
let seed = 20261229
const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
let path = ''
for (let y = 0; y < n; y++) {
  for (let x = 0; x < n; x++) {
    const on = next() > 0.52
    if (on && !eye(x, y))
      path += `M${x} ${y}h1v1h-1z`
  }
}
for (const [x, y] of [[0, 0], [n - 7, 0], [0, n - 7]])
  path += `M${x} ${y}h7v7h-7zM${x! + 1} ${y! + 1}v5h5v-5zM${x! + 2} ${y! + 2}h3v3h-3z`
</script>

<template>
  <svg :viewBox="`0 0 ${n} ${n}`" data-art="pairing-code" role="img" aria-label="Pairing code"><path :d="path" fill="#0f172a" fill-rule="evenodd" /></svg>
</template>
