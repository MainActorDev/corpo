<script setup lang="ts">
// Page miniatures. Their colours belong to the drawn pages, not to this interface.
defineProps<{ dir: 'a' | 'b', full?: boolean }>()
const bars = [92, 64, 78, 40]
const steps = ['Ask', 'Check', 'Approve', 'Ship']
</script>

<template>
  <svg :viewBox="full ? '0 0 320 600' : '0 0 320 200'" class="block w-full" aria-hidden="true" font-family="Geist, system-ui, sans-serif">
    <template v-if="dir === 'a'">
      <rect width="320" height="600" fill="#ffffff" />
      <circle cx="22" cy="17" r="4.5" fill="#1d4ed8" /><rect x="31" y="14.5" width="30" height="5" rx="2.5" fill="#0f172a" />
      <rect x="206" y="15" width="18" height="4" rx="2" fill="#cbd5e1" /><rect x="232" y="15" width="18" height="4" rx="2" fill="#cbd5e1" />
      <rect x="262" y="9" width="40" height="16" rx="4" fill="#0f172a" /><rect x="272" y="15.5" width="20" height="3" rx="1.5" fill="#ffffff" />
      <text x="18" y="70" font-size="19" font-weight="700" letter-spacing="-0.5" fill="#0f172a">See what your</text>
      <text x="18" y="92" font-size="19" font-weight="700" letter-spacing="-0.5" fill="#0f172a">agents do</text>
      <rect x="18" y="106" width="104" height="4" rx="2" fill="#94a3b8" /><rect x="18" y="115" width="84" height="4" rx="2" fill="#94a3b8" />
      <rect x="18" y="133" width="58" height="19" rx="5" fill="#1d4ed8" /><text x="47" y="145.5" font-size="8" font-weight="600" text-anchor="middle" fill="#ffffff">Get started</text>
      <rect x="82" y="133" width="42" height="19" rx="5" fill="#ffffff" stroke="#cbd5e1" /><text x="103" y="145.5" font-size="8" font-weight="600" text-anchor="middle" fill="#334155">Docs</text>
      <g transform="translate(16 0)">
      <rect x="156" y="44" width="180" height="132" rx="7" fill="#f8fafc" stroke="#cbd5e1" />
      <rect x="156" y="44" width="36" height="132" rx="7" fill="#e2e8f0" />
      <rect x="163" y="54" width="20" height="4" rx="2" fill="#1d4ed8" /><rect x="163" y="65" width="16" height="4" rx="2" fill="#94a3b8" /><rect x="163" y="76" width="18" height="4" rx="2" fill="#94a3b8" />
      <rect x="202" y="54" width="42" height="5" rx="2.5" fill="#0f172a" />
      <g v-for="(b, i) in bars" :key="i">
        <circle cx="207" :cy="76 + i * 24" r="3.5" :fill="i === 2 ? '#f59e0b' : '#16a34a'" />
        <rect x="216" :y="70 + i * 24" :width="b" height="5" rx="2.5" fill="#334155" />
        <rect x="216" :y="79 + i * 24" :width="b * 0.6" height="3" rx="1.5" fill="#cbd5e1" />
      </g>
      </g>
      <rect y="200" width="320" height="136" fill="#f1f5f9" />
      <text x="18" y="236" font-size="14" font-weight="700" letter-spacing="-0.3" fill="#0f172a">Set a limit.</text>
      <text x="18" y="254" font-size="14" font-weight="700" letter-spacing="-0.3" fill="#0f172a">Keep it.</text>
      <rect x="18" y="268" width="92" height="4" rx="2" fill="#94a3b8" /><rect x="18" y="277" width="70" height="4" rx="2" fill="#94a3b8" />
      <rect x="150" y="222" width="152" height="92" rx="7" fill="#ffffff" stroke="#cbd5e1" />
      <text x="164" y="246" font-size="15" font-weight="700" fill="#0f172a">6 of 15 min</text>
      <rect x="164" y="258" width="124" height="6" rx="3" fill="#dbeafe" /><rect x="164" y="258" width="50" height="6" rx="3" fill="#1d4ed8" />
      <rect x="164" y="282" width="52" height="17" rx="4" fill="#0f172a" /><text x="190" y="293.5" font-size="8" font-weight="600" text-anchor="middle" fill="#ffffff">Add time</text>
      <rect x="222" y="282" width="40" height="17" rx="4" fill="#ffffff" stroke="#cbd5e1" /><text x="242" y="293.5" font-size="8" font-weight="600" text-anchor="middle" fill="#334155">Stop</text>
      <text x="18" y="376" font-size="14" font-weight="700" letter-spacing="-0.3" fill="#0f172a">Running in five minutes</text>
      <rect x="18" y="390" width="284" height="62" rx="7" fill="#0f172a" />
      <rect x="32" y="406" width="92" height="4" rx="2" fill="#93c5fd" /><rect x="32" y="419" width="150" height="4" rx="2" fill="#e2e8f0" /><rect x="32" y="432" width="72" height="4" rx="2" fill="#86efac" />
      <rect y="482" width="320" height="82" fill="#1d4ed8" />
      <text x="18" y="528" font-size="15" font-weight="700" letter-spacing="-0.3" fill="#ffffff">Try it on one agent</text>
      <rect x="236" y="512" width="66" height="22" rx="5" fill="#ffffff" /><text x="269" y="526" font-size="8.5" font-weight="600" text-anchor="middle" fill="#1d4ed8">Get started</text>
      <rect x="18" y="580" width="40" height="4" rx="2" fill="#cbd5e1" /><rect x="66" y="580" width="28" height="4" rx="2" fill="#cbd5e1" /><rect x="102" y="580" width="28" height="4" rx="2" fill="#cbd5e1" />
    </template>
    <template v-else>
      <rect width="320" height="600" fill="#14231c" />
      <rect x="146" y="14" width="28" height="5" rx="2.5" fill="#f3ead7" />
      <text x="160" y="66" font-size="25" text-anchor="middle" font-family="Georgia, serif" fill="#f3ead7">It ran all night.</text>
      <text x="160" y="94" font-size="25" text-anchor="middle" font-family="Georgia, serif" font-style="italic" fill="#e9a15b">You slept.</text>
      <rect x="104" y="109" width="112" height="4" rx="2" fill="#7f9488" />
      <path d="M0 176 C 60 130 96 172 150 150 S 262 126 320 158 V 200 H 0Z" fill="#1f3a2d" />
      <circle cx="252" cy="140" r="13" fill="#e9a15b" />
      <path d="M0 190 C 70 158 128 192 196 172 S 288 164 320 182 V 200 H 0Z" fill="#2c5441" />
      <rect y="200" width="320" height="240" fill="#f3ead7" />
      <path d="M160 222 V 404" stroke="#14231c" stroke-opacity="0.3" />
      <g v-for="(s, i) in steps" :key="s" :transform="`translate(0 ${236 + i * 44})`">
        <circle cx="160" r="5" :fill="i === 2 ? '#c96f2b' : '#14231c'" />
        <text :x="i % 2 ? 176 : 144" y="4" font-size="13" :text-anchor="i % 2 ? 'start' : 'end'" font-family="Georgia, serif" fill="#14231c">{{ s }}</text>
        <rect :x="i % 2 ? 66 : 176" y="-5" width="78" height="3.5" rx="1.5" fill="#a9a28f" /><rect :x="i % 2 ? 86 : 176" y="3" width="58" height="3.5" rx="1.5" fill="#a9a28f" />
      </g>
      <rect y="440" width="320" height="160" fill="#1f3a2d" />
      <text x="160" y="488" font-size="19" text-anchor="middle" font-family="Georgia, serif" fill="#f3ead7">Wake up to finished work.</text>
      <rect x="116" y="508" width="88" height="24" rx="12" fill="#e9a15b" /><text x="160" y="523.5" font-size="9.5" text-anchor="middle" fill="#14231c">Read the story</text>
      <path d="M0 584 C 70 556 128 588 196 566 S 288 560 320 576 V 600 H 0Z" fill="#14231c" />
    </template>
  </svg>
</template>
