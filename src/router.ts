import { createRouter, createWebHashHistory } from "vue-router";

const routes = [
    {
        path: "/",
        component: () => import("./layouts/Main.vue"),
        children: [
            { path: "", component: () => import("./pages/Home.vue") },
            { path: "home", component: () => import("./pages/Home.vue") },
            {
                path: "video",
                component: () => import("./pages/Studio.vue"),
            },
            { path: "server", component: () => import("./pages/Server.vue") },
            { path: "tool", component: () => import("./pages/Apps.vue") },
            { path: "live", component: () => import("./pages/Live.vue") },
            {
                path: "workflow",
                component: () => import("./pages/Workflow.vue"),
            },
            
            { path: "setting", component: () => import("./pages/Setting.vue") },
        ],
    },
];

const router = createRouter({
    history: createWebHashHistory(),
    routes,
});

// Generation tools used to live under /tool. They now live in the Studio
// (/video) page; keep old links, screenshots and tests working by forwarding
// them before the route renders.
const LEGACY_STUDIO_TABS = [
    "TextToImage",
    "ImageToImage",
    "TextToVideo",
    "ImageToVideo",
    "GeneralModel",
    "GeneralComfyUI",
    "SoundAsr",
];

// watch router change
router.beforeEach((to, from, next) => {
    if (
        to.path === "/tool" &&
        LEGACY_STUDIO_TABS.includes(to.query.tab as string)
    ) {
        next({ path: "/video", query: { ...to.query } });
        return;
    }
    window.$mapi?.statistics?.tick("visit", {
        path: to.path,
    });
    next();
});

export default router;
