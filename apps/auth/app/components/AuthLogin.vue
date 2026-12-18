<script setup lang="ts">
import type { WorkspaceRef } from '~~/../../layers/base/app/types/api'

// The single login (doc 16 "Login"): auth.ttklia.com/login?_subdomain={app's host label: bus, fleet, taxi, teeko, …}
// &location={lalaport, klia2, …} (user, 16 Dec 2026; the location only for apps with several), or the older
// auth.ttklia.com/{workspace}. Signs in with the shared form (OpsLoginForm), then sends the user on:
// 1. to `?return=` when it is a page of one of our apps (same parent domain as this host), which the apps set when
//    they send a signed-out user here;
// 2. else to the app of the workspace (`location`, the app's own one, or [workspace]): bus terminals →
//    bus.<domain>/<location path> (/lalaport, /klia), taxi → taxi.<domain>/<slug>, global → admin, fleet → fleet,
//    ride → teeko; with `_subdomain` and no workspace (bus without a location): that app's start page;
// 3. with no workspace: Admin (the global workspace) when they hold a global role (user, 3 Dec 2026: admin is the
//    default workspace after login), else their only workspace;
// 4. otherwise (several workspaces and no admin, or a workspace they hold no role in): the list of their workspaces,
//    as cards in the Bus CTS "Choose location" style (apps/bus/pages/choose-location.vue).
// Already signed in (the shared cookie is valid): straight on, without the form.
const props = defineProps<{ workspace?: string | null }>()

const route = useRoute()
const router = useRouter()
const { me } = useMe()
const { getToken, logout } = useAuth()
const { appAddress } = useAppAddress()

const checking = ref(true)
const signedIn = ref(false)
const pageError = ref('')

const queryText = (key: string) => (typeof route.query[key] === 'string' ? String(route.query[key]).toLowerCase() : '')
/** The app the user came from (`_subdomain`), e.g. `bus`, `ride` (teeko). */
const fromApp = computed(() => (queryText('_subdomain') ? appOfSubdomain(queryText('_subdomain')) : null))
const slug = computed(() => (props.workspace ?? '').toLowerCase() || queryText('location') || (fromApp.value ? (APP_WORKSPACE[fromApp.value] ?? null) : null))
const wanted = computed(() => (slug.value ? slug.value.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : null))

/** A workspace, or the operator portal (bus operators: one card per company they work for). */
type Place = Omit<WorkspaceRef, 'type'> & { type: WorkspaceRef['type'] | 'operator_portal' }

/** The workspaces the user can open, with the global one first when they hold a global role. */
const places = computed<Place[]>(() => {
    const list: Place[] = [...(me.value?.workspaces ?? [])]
    if (me.value?.global && !list.some((w) => w.type === 'global')) {
        list.unshift({ slug: 'global', code: 'GLOBAL', name: 'Global', type: 'global' })
    }
    // The operator portal shows every company the user works for, so one card is enough.
    const companies = me.value?.operator ?? []
    if (companies.length) {
        list.push({
            slug: 'operator',
            code: companies.length === 1 ? 'OPERATOR' : `${companies.length} COMPANIES`,
            name: companies.length === 1 ? (companies[0]!.name ?? 'Operator portal') : 'Operator portal',
            type: 'operator_portal',
        })
    }
    return list
})

function addressOf(w: Place): string | null {
    switch (w.type) {
        case 'global':
            return appAddress('admin', '/')
        case 'bus_terminal':
            return appAddress('bus', `/${encodeURIComponent(locationPathOf(w.slug))}/`)
        case 'taxi':
            return appAddress('taxi', `/${encodeURIComponent(w.slug)}`)
        case 'fleet':
            return appAddress('fleet', '/')
        case 'ride':
            return appAddress('ride', '/')
        case 'operator_portal':
            return appAddress('operator', '/transfers')
        default:
            return null
    }
}

/** The page to go back to (login_return cookie; `?return=` from older links) only when it is one of our apps: this
 *  host's parent domain (auth.ttklia.com → *.ttklia.com). */
function returnAddress(): string | null {
    const back = loginReturn()
    if (typeof back !== 'string' || !back) return null
    try {
        const url = new URL(back)
        const here = window.location.hostname
        if (here === 'localhost' || here === '127.0.0.1') return url.hostname === here ? url.href : null
        const parent = here.split('.').slice(1).join('.')
        const ok = (url.protocol === 'https:' || url.protocol === 'http:') && (url.hostname === parent || url.hostname.endsWith(`.${parent}`))
        return ok ? url.href : null
    } catch {
        return null
    }
}

function go(address: string) {
    window.location.assign(address)
}

/** After sign-in: back to the page they came from, or the workspace's app, else stay on the list. */
function continueOn() {
    signedIn.value = true
    const back = returnAddress()
    setLoginReturn(null)
    if (back) return go(back)
    const target = slug.value
        ? places.value.find((w) => w.slug === slug.value)
        : places.value.find((w) => w.type === 'global') ?? (places.value.length === 1 ? places.value[0] : null)
    const address = target ? addressOf(target) : !slug.value && fromApp.value && fromApp.value !== 'auth' ? appAddress(fromApp.value, '/') : null
    if (address) return go(address)
}

onMounted(async () => {
    // Older links carry ?return=: keep it in the cookie and take it out of the address (user, 18 Dec 2026).
    if (typeof route.query.return === 'string' && route.query.return) {
        setLoginReturn(route.query.return)
        const { return: _r, ...rest } = route.query
        await router.replace({ query: rest })
    }
    try {
        if (await getToken({ redirect: false })) continueOn()
    } catch {
        pageError.value = 'Unable to reach the sign-in service. Please try again.'
    } finally {
        checking.value = false
    }
})

async function signOut() {
    signedIn.value = false
    await logout(route.fullPath)
}

const typeLabel: Record<string, string> = { global: 'Admin', bus_terminal: 'Bus CTS Instance', taxi: 'Taxi', fleet: 'Fleet Management', ride: 'Teeko', operator_portal: 'Operator Portal' }
const typeIcon: Record<string, string> = { global: 'i-bx-cog', bus_terminal: 'i-bx-bus', taxi: 'i-bx-taxi', fleet: 'i-bx-car', ride: 'i-bx-map', operator_portal: 'i-bx-briefcase' }
</script>

<template>
    <div v-if="checking" class="flex min-h-screen items-center justify-center bg-(--ops-body)">
        <UIcon name="i-bx-loader-lines" class="size-8 animate-spin text-gray-400" />
    </div>

    <!-- Signed in but not sent on: several workspaces and no admin, or a workspace that is not theirs. Laid out as the
         Bus CTS "Choose location" page: header with logo and sign out, then a card per workspace. -->
    <div v-else-if="signedIn" class="min-h-screen bg-(--app-body)">
        <header class="flex items-center justify-between border-b border-(--app-border) bg-(--app-card) px-4 py-3 sm:px-6">
            <div class="flex items-center gap-3">
                <img src="/img/logo.png" alt="TTKLIA" class="size-8 object-contain">
                <span class="text-sm font-semibold">TTKLIA</span>
            </div>
            <div class="flex items-center gap-3">
                <span class="hidden text-sm text-gray-500 sm:inline">{{ me?.name || me?.email }}</span>
                <UButton label="Sign out" icon="i-bx-arrow-out-right-square-half" color="neutral" variant="ghost" size="sm" @click="signOut" />
            </div>
        </header>

        <main class="mx-auto max-w-6xl px-4 py-6 sm:px-6">
            <div class="mb-6">
                <h2 class="text-xl font-semibold text-gray-800 dark:text-white/90">Dashboard</h2>
                <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">Select a workspace to get started.</p>
            </div>

            <UAlert
                v-if="slug && !places.some((w) => w.slug === slug)"
                class="mb-6"
                color="warning"
                variant="soft"
                icon="i-bx-alert-circle"
                :title="`You have no access to ${wanted}.`"
                description="Ask an admin to give you a role there, or open one of your workspaces below."
            />

            <p v-if="!places.length" class="rounded-2xl border border-dashed border-(--app-border) p-6 text-center text-sm text-gray-500">
                No workspaces available. Ask an admin to give you a role.
            </p>

            <div class="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                <button
                    v-for="w in places"
                    :key="w.slug"
                    type="button"
                    class="group rounded-2xl border border-(--app-border) bg-(--app-card) p-5 text-left transition-all hover:border-blue-300 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50 dark:hover:border-blue-800"
                    :disabled="!addressOf(w)"
                    @click="go(addressOf(w)!)"
                >
                    <div class="mb-4 flex items-center gap-4">
                        <div class="flex size-12 items-center justify-center rounded-xl bg-blue-50 text-blue-500 transition-colors group-hover:bg-blue-500 group-hover:text-white dark:bg-blue-500/10 dark:text-blue-400">
                            <UIcon :name="typeIcon[w.type] ?? 'i-bx-buildings'" class="size-6" />
                        </div>
                        <div class="min-w-0">
                            <h3 class="truncate text-sm font-semibold text-gray-800 transition-colors group-hover:text-blue-500 dark:text-white/90">{{ w.name }}</h3>
                            <p class="text-xs text-gray-400 dark:text-gray-500">{{ typeLabel[w.type] ?? w.type }}</p>
                        </div>
                    </div>
                    <div class="flex items-center justify-between">
                        <span
                            v-if="w.type === 'global'"
                            class="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-1 text-xs font-medium text-blue-600 dark:bg-blue-500/10 dark:text-blue-400"
                        >
                            <span class="size-1.5 rounded-full bg-blue-500" />
                            Default · {{ w.code }}
                        </span>
                        <span
                            v-else
                            class="inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-1 text-xs font-medium text-green-600 dark:bg-green-500/10 dark:text-green-400"
                        >
                            <span class="size-1.5 rounded-full bg-green-500" />
                            Active · {{ w.code }}
                        </span>
                        <UIcon name="i-bx-chevron-right" class="size-5 text-gray-400 transition-colors group-hover:text-blue-500" />
                    </div>
                </button>
            </div>
        </main>
    </div>

    <OpsLoginForm v-else :subtitle="wanted ? `to ${wanted}` : undefined" @signed-in="continueOn">
        <UAlert v-if="pageError" class="mb-4" :description="pageError" color="error" variant="subtle" />
    </OpsLoginForm>
</template>
