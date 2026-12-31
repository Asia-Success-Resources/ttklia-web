import { fileURLToPath } from 'node:url'

// bus app: bus.ttklia.com/{location} (klia2, lalaport). Rendering: SPA, static files on S3 behind CloudFront (doc 09).
// Layers as doc 09 lists them. Settings: doc 16, "Front-end config at scale".
export default defineNuxtConfig({
    extends: ['../../layers/base', '../../layers/ops-shell', '../../layers/counter', '../../layers/bus-common'],
    compatibilityDate: '2025-07-15',
    ssr: false,
    devtools: { enabled: true },
    // The app's primary colour; loaded after the layers' CSS, so it wins.
    css: [fileURLToPath(new URL('./app/assets/css/theme.css', import.meta.url))],
    // Browser tab title, as fleet-management: each page sets useHead({ title }) and this adds the suffix.
    // Change the text after %s to whatever this app should show.
    app: {
        head: {
            title: 'Bus CTS',
            titleTemplate: '%s | TTKLIA Bus',
            // Tab icon: the TTKLIA one (v2/favicon.png, converted to .ico).
            link: [{ rel: 'icon', type: 'image/x-icon', href: '/favicon.ico' }],
        },
    },
    runtimeConfig: {
        public: {
            app: 'bus',
            // NUXT_PUBLIC_DISPLAY_URL, e.g. https://display.ttklia.com: the PIDS screens' own address, used by the links on
            // the Displays page. Blank: they open on this host at /pids/{code}.
            displayUrl: '',
        },
    },
})
