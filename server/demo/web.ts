// The web of the demo. Nothing leaves this machine, and every text says where it comes from.
import type { WebParts } from '../src/plugins/web/plugin.ts'

export const demoWeb: WebParts = {
  search: async query => ({
    credits: 0,
    results: ['Website builders', 'Static sites', 'Pages inside an app'].map((title, i) => ({
      title: `${title} (demo)`, url: `https://demo.example/${i + 1}`, text: `This result comes from the Corpo demo. Nobody searched for ${JSON.stringify(query)}.`,
    })),
  }),
  fetchPage: async url => ({ url, kind: 'text', body: 'This page comes from the Corpo demo.', cut: false }),
}
