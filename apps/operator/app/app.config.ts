// The bus operator portal (bus-operator.ttklia.com): what ttklia-v2's bo.ttklia.com gave operators (user, 15 Dec
// 2026: "covers all from v2"), plus Transfer Trip. The sitemap's other pages (manifests, waybills, drivers, sales,
// statements, charges, invoices, users, system) come back when they are built.
// Menu groups and order follow the sitemap, which copies today's admin menu (doc 09).
// Permissions follow doc 27's `<module>.<resource>.<action>` convention; doc 27 has no full
// catalogue yet, so resource names are derived from the path. TODO(api): check them against the seeder.
export default defineAppConfig({
    ops: {
    "app": "operator",
    "title": "TTKLIA (Operator)",
    "badgeIcon": "i-bx-buildings",
    "locationInPath": false,
    "menu": [
        {
            "title": "Today",
            "items": [
                {
                    "label": "Dashboard",
                    "to": "/",
                    "icon": "i-bx-calendar-event",
                    "permission": "operator.dashboard.read"
                }
            ]
        },
        {
            "title": "Trips",
            "items": [
                {
                    "label": "Trips",
                    "to": "/trips",
                    "icon": "i-bx-bus",
                    "permission": "operator.trips.read"
                },
                {
                    "label": "Transfer Trip",
                    "to": "/transfers",
                    "icon": "i-bx-arrow-right-left",
                    "permission": "operator.transfers.read"
                }
            ]
        },
        {
            "title": "Bus",
            "items": [
                {
                    "label": "Bus Registration",
                    "to": "/buses",
                    "icon": "i-bx-school-bus",
                    "permission": "operator.buses.read"
                },
                {
                    "label": "Permits",
                    "to": "/permits",
                    "icon": "i-bx-file",
                    "permission": "operator.permits.read"
                },
                {
                    "label": "Drop-off Declaration",
                    "to": "/drop-offs",
                    "icon": "i-bx-calendar-check",
                    "permission": "operator.drop_offs.read"
                }
            ]
        },
        {
            "title": "Credit",
            "items": [
                {
                    "label": "Credit & Top-up",
                    "to": "/credit",
                    "icon": "i-bx-coin",
                    "permission": "operator.credit.read"
                },
                {
                    "label": "Credit Logs",
                    "to": "/credit-logs",
                    "icon": "i-bx-history",
                    "permission": "operator.credit.read"
                }
            ]
        }
    ]
},
})
