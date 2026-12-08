import { defineStore } from "pinia";
import { computed } from "vue";
import { t } from "../../lang";
import { Dialog } from "../../lib/dialog";
import { mapError } from "../../lib/error";
import { ObjectUtil } from "../../lib/util";
import { LiveAvatarService } from "../../service/LiveAvatarService";
import {
    liveVoiceProviderName,
    LiveVoiceService,
} from "../../service/VoiceService";
import { voiceContentFingerprint } from "../../lib/voiceFingerprint";
import { StorageService } from "../../service/StorageService";
import { LiveStatusType } from "../../types/Live";
import type { LiveMaterialProblemType } from "../../types/Live";
import { EnumServerStatus, ServerRecord } from "../../types/Server";
import store from "../index";
import { useServerStore } from "./server";

const serverStore = useServerStore();

export const liveModels = [
    { value: "wav2lip", title: t("live.wav2lipStandard") },
    { value: "wav2lip384", title: t("live.wav2lipHQ") },
];

const SCENE_ID = "live";
const EMPTY_LIVE_STATUS = {
    id: SCENE_ID,
    status: "stopped",
    statusMsg: "",
    avatar: {
        enable: false,
        width: 0,
        height: 0,
    },
    video: {
        enable: false,
        width: 0,
        height: 0,
    },
    audio: {
        enable: false,
    },
    avatars: [] as {
        id: string;
        title: string;
        url: string;
        status: "init";
        statusMsg: "";
    }[],
    videoTitle: "",
    talkTitle: "",
    talkContent: "",
    /** 手动输入（动态打字）播报的队列，由直播服务返回 */
    talkQueue: [] as {
        id: string;
        content: string;
        status: "synthesizing" | "waiting" | "playing" | "failed";
        /** 失败或重试中的说明，成功时为空 */
        message?: string;
        createdAt?: number;
    }[],
    /** 最近的语音合成错误（手动播报、循环口播、用户/系统事件都会记录） */
    errors: [] as {
        id: string;
        source: string;
        title: string;
        content: string;
        message: string;
        retryable: boolean;
        time: number;
    }[],
    lastError: null as {
        id: string;
        source: string;
        title: string;
        content: string;
        message: string;
        retryable: boolean;
        time: number;
    } | null,
    avatarRtmp: "",
    avatarHls: "",
    videoRtmp: "",
    videoHls: "",
    audioRtmp: "",
    audioHls: "",
    runtime: {
        avatarStatus: "",
        avatarVideoFps: 0,
        avatarAudioFps: 0,
        videoStatus: "",
        videoVideoFps: 0,
        videoAudioFps: 0,
        audioStatus: "",
        audioFps: 0,
    },
};

const EMPTY_PREHEAT = {
    running: false,
    /** 已点「开始预热」、等待服务端响应（首次启动要加载语音模型，可能几十秒） */
    starting: false,
    total: 0,
    done: 0,
    cached: 0,
    synthesized: 0,
    failed: 0,
    current: "",
    avgSeconds: 0,
    etaSeconds: 0,
    lastError: "",
    message: "",
    startedAt: 0,
    finishedAt: 0,
    fingerprint: "",
};

export const liveStore = defineStore("live", {
    state: () => ({
        server: computed(() => {
            return serverStore.records.find((item) =>
                item.functions.includes("live"),
            ) as ServerRecord | undefined;
        }) as any,
        available: computed(() => {
            const server = serverStore.records.find((item) =>
                item.functions.includes("live"),
            ) as ServerRecord | undefined;
            return server && server.status === EnumServerStatus.RUNNING;
        }),
        serverConfig: {
            ttsProviders: [] as {
                name: string;
                title: string;
                param: {
                    name: string;
                    type: string;
                    title: string;
                    [key: string]: any;
                }[];
                setting: {
                    [key: string]: any;
                };
            }[],
            /** 直播端是否提供语音预热接口；旧版本为 undefined */
            preheat: undefined as boolean | undefined,
        },
        localConfig: {
            model: "wav2lip" as (typeof liveModels)[number]["value"],
            mode: "avatar" as "avatar" | "audio",
            avatar: {
                width: 720,
                height: 720,
                avatarId: 0,
            },
            audio: {},
            video: {
                enable: false,
                width: 1280,
                height: 800,
            },
            config: {
                flowVideoMode: "order" as "order" | "random",
                flowTalkMode: "order" as "order" | "random",
                // Continuous talk by default: the idle (silent) presentation is the
                // source clip's own motion, so any gap reads as "moving without
                // talking". Users can still raise it in the monitor config.
                flowTalkDelayMin: 0,
                flowTalkDelayMax: 0,
                ttsProvider: "",
                ttsProviderParam: {} as {
                    [key: string]: any;
                },
                ttsProviderSetting: {} as {
                    [key: string]: any;
                },
                /** 直播音色 id（音色管理中选择），为空时回退 ttsProvider */
                voiceId: 0,
                eventDefaultUsername: "宝子",
                eventEnterIgnoreSecond: 120,
                liveMonitorType: "douyin",
                liveMonitorUrl: "",
            },
        },
        status: "stopped" as LiveStatusType,
        statusMsg: "",
        /** 用户已关闭的最近错误 id，避免同一条错误反复弹出 */
        dismissedErrorId: "",
        liveStatusTimer: undefined as any,
        liveStatus: ObjectUtil.clone(EMPTY_LIVE_STATUS),
        preheat: ObjectUtil.clone(EMPTY_PREHEAT),
        preheatTimer: undefined as any,
        liveRuntime: {
            liveMonitorEvent: null as any,
            /** 监控窗口回传的监听状态（未登录、平台不提供聊天等） */
            liveMonitorStatus: null as any,
            /** 已弹过错误提示的 code+msg，避免同一原因反复弹 */
            liveMonitorStatusTipKey: "",
        },
        liveDataUpdateTimer: undefined as any,
    }),
    getters: {
        // 直播服务使用的 TTS provider：优先使用音色管理中选择的音色，
        // 未选择音色时回退到旧的声音驱动配置
        activeTtsProvider(state): string {
            if (state.localConfig.config.voiceId) {
                return liveVoiceProviderName(state.localConfig.config.voiceId);
            }
            return state.localConfig.config.ttsProvider;
        },
        activeTtsProviderParam(state): Record<string, any> {
            if (state.localConfig.config.voiceId) {
                return {};
            }
            return state.localConfig.config.ttsProviderParam;
        },
        activeTtsProviderSetting(state): Record<string, any> {
            if (state.localConfig.config.voiceId) {
                return { voiceId: state.localConfig.config.voiceId };
            }
            return state.localConfig.config.ttsProviderSetting;
        },
    },
    actions: {
        async init() {
            const localConfig = await $mapi.storage.get("live", "config", {});
            // console.log('live.init', localConfig)
            this.localConfig.model =
                localConfig.model || this.localConfig.model;
            this.localConfig.mode = localConfig.mode || this.localConfig.mode;
            this.localConfig.avatar.width =
                localConfig.avatar?.width || this.localConfig.avatar.width;
            this.localConfig.avatar.height =
                localConfig.avatar?.height || this.localConfig.avatar.height;
            this.localConfig.avatar.avatarId =
                localConfig.avatar?.avatarId ||
                this.localConfig.avatar.avatarId;
            this.localConfig.video.enable =
                localConfig.video?.enable || this.localConfig.video.enable;
            this.localConfig.video.width =
                localConfig.video?.width || this.localConfig.video.width;
            this.localConfig.video.height =
                localConfig.video?.height || this.localConfig.video.height;
            this.localConfig.config.flowVideoMode =
                localConfig.config?.flowVideoMode ||
                this.localConfig.config.flowVideoMode;
            this.localConfig.config.flowTalkMode =
                localConfig.config?.flowTalkMode ||
                this.localConfig.config.flowTalkMode;
            // `??` rather than `||`: 0 is a valid value (continuous talk) and `||`
            // silently replaced it with the default on every reload.
            this.localConfig.config.flowTalkDelayMin =
                localConfig.config?.flowTalkDelayMin ??
                this.localConfig.config.flowTalkDelayMin;
            this.localConfig.config.flowTalkDelayMax =
                localConfig.config?.flowTalkDelayMax ??
                this.localConfig.config.flowTalkDelayMax;
            this.localConfig.config.ttsProvider =
                localConfig.config?.ttsProvider ||
                this.localConfig.config.ttsProvider;
            this.localConfig.config.ttsProviderParam =
                localConfig.config?.ttsProviderParam ||
                this.localConfig.config.ttsProviderParam;
            this.localConfig.config.ttsProviderSetting =
                localConfig.config?.ttsProviderSetting ||
                this.localConfig.config.ttsProviderSetting;
            this.localConfig.config.voiceId =
                localConfig.config?.voiceId || this.localConfig.config.voiceId;
            this.localConfig.config.eventDefaultUsername =
                localConfig.config?.eventDefaultUsername ||
                this.localConfig.config.eventDefaultUsername;
            this.localConfig.config.eventEnterIgnoreSecond =
                localConfig.config?.eventEnterIgnoreSecond ||
                this.localConfig.config.eventEnterIgnoreSecond;
            this.localConfig.config.liveMonitorType =
                localConfig.config?.liveMonitorType ||
                this.localConfig.config.liveMonitorType;
            this.localConfig.config.liveMonitorUrl =
                localConfig.config?.liveMonitorUrl ||
                this.localConfig.config.liveMonitorUrl;
            await this.statusUpdate();
            // 直播模型可能已经自动启动：拉一次能力与预热进度，刷新页面后能接着看
            if (this.available) {
                await this.configUpdate();
                if (this.serverConfig.preheat === true) {
                    await this.preheatStatusUpdate();
                }
            }
        },
        async saveLocalConfig() {
            await $mapi.storage.set(
                "live",
                "config",
                ObjectUtil.clone(this.localConfig),
            );
        },
        async onKnowledgeUpdate() {
            if (this.status !== "running") {
                // 预热只在停止时跑；知识库改了，预热快照就旧了
                if (this.preheat.running) {
                    await this.preheatStop();
                    Dialog.tipSuccess(t("live.preheatStoppedByKnowledge"));
                }
                return;
            }
            Dialog.tipSuccess(t("live.knowledgeUpdateHint"));
            if (this.liveDataUpdateTimer) {
                clearTimeout(this.liveDataUpdateTimer);
            }
            this.liveDataUpdateTimer = setTimeout(async () => {
                await this.update();
            }, 5 * 1000);
        },
        async statusUpdate() {
            // console.log('update live', JSON.stringify(this.server))
            if (this.liveStatusTimer) {
                clearTimeout(this.liveStatusTimer);
            }
            if (!this.server) {
                if (this.status !== "stopped") {
                    this.status = "stopped";
                    this.liveStatus = ObjectUtil.clone(EMPTY_LIVE_STATUS);
                }
                this.liveStatusTimer = setTimeout(this.statusUpdate, 2000);
                return;
            }
            // console.log('server', {
            //     serverInfo,
            //     server: ObjectUtil.clone(this.server),
            // })
            if (this.server.status !== EnumServerStatus.RUNNING) {
                this.liveStatus = ObjectUtil.clone(EMPTY_LIVE_STATUS);
                this.liveStatusTimer = setTimeout(this.statusUpdate, 2000);
                return;
            }
            const res = await this.apiRequest("status", {});
            // console.log('res', JSON.stringify(res, null, 2))
            if (res.code) {
                this.liveStatusTimer = setTimeout(this.statusUpdate, 2000);
                return;
            }
            const data = res.data.scenes[0] || null;

            if (data) {
                this.liveStatus.id = data.id || SCENE_ID;
                this.liveStatus.status = data.status || "stopped";
                this.liveStatus.statusMsg = data.statusMsg || "";
                this.liveStatus.avatars = data.avatars || [];
                this.liveStatus.avatar.enable = data.avatar.enable;
                this.liveStatus.avatar.width = data.avatar.width;
                this.liveStatus.avatar.height = data.avatar.height;
                this.liveStatus.video.enable = data.video.enable;
                this.liveStatus.video.width = data.video.width;
                this.liveStatus.video.height = data.video.height;
                this.liveStatus.audio.enable = data.audio.enable;
                this.liveStatus.videoTitle = data.videoTitle;
                this.liveStatus.talkTitle = data.talkTitle;
                this.liveStatus.talkContent = data.talkContent;
                this.liveStatus.talkQueue = data.talkQueue || [];
                this.liveStatus.errors = data.errors || [];
                this.liveStatus.lastError = data.lastError || null;
                this.liveStatus.avatarRtmp = data.avatarRtmp || "";
                this.liveStatus.avatarHls = data.avatarHls || "";
                this.liveStatus.videoRtmp = data.videoRtmp || "";
                this.liveStatus.videoHls = data.videoHls || "";
                this.liveStatus.audioRtmp = data.audioRtmp || "";
                this.liveStatus.audioHls = data.audioHls || "";
                this.liveStatus.runtime.avatarStatus =
                    data.runtime.avatarStatus || "";
                this.liveStatus.runtime.avatarVideoFps =
                    data.runtime.avatarVideoFps || 0;
                this.liveStatus.runtime.avatarAudioFps =
                    data.runtime.avatarAudioFps || 0;
                this.liveStatus.runtime.videoStatus =
                    data.runtime.videoStatus || "";
                this.liveStatus.runtime.videoVideoFps =
                    data.runtime.videoVideoFps || 0;
                this.liveStatus.runtime.videoAudioFps =
                    data.runtime.videoAudioFps || 0;
                this.liveStatus.runtime.audioStatus =
                    data.runtime.audioStatus || "";
                this.liveStatus.runtime.audioFps = data.runtime.audioFps || 0;
            } else {
                this.liveStatus = ObjectUtil.clone(EMPTY_LIVE_STATUS);
            }
            if (this.liveStatus.status === "stopped") {
                this.status = "stopped";
            } else if (this.liveStatus.status === "running") {
                this.status = "running";
            }
            // 队列中有待合成/待播报内容，或刚刚出现错误时加快轮询，
            // 让状态变化及时可见；错误历史本身不需要一直 1 秒轮询。
            const now = Date.now() / 1000;
            const hasActiveTalk = this.liveStatus.talkQueue.some(
                (item) => item.status !== "failed",
            );
            const hasRecentError = this.liveStatus.errors.some(
                (item) => now - item.time < 30,
            );
            const nextDelay = hasActiveTalk || hasRecentError ? 1000 : 5000;
            this.liveStatusTimer = setTimeout(this.statusUpdate, nextDelay);
        },
        async apiRequest(
            url: string,
            param: {
                [key: string]: any;
            } = {},
        ) {
            if (!this.server) {
                return {
                    code: -1,
                    msg: t("error.noLiveServerAvailable"),
                    data: {},
                } as ServerCallFunctionResult;
            }
            const serverInfo = await serverStore.serverInfo(this.server);
            return await $mapi.server.callFunctionWithException(
                serverInfo,
                "apiRequest",
                {
                    id: "live",
                    result: {},
                    url,
                    param,
                },
            );
        },
        async configUpdate() {
            const res = await this.apiRequest("config", {});
            let ttsProviders: any[] = [];
            if (0 === res.code) {
                ttsProviders = res.data.ttsProviders || [];
                this.serverConfig.preheat = res.data.preheat === true;
                if (this.serverConfig.preheat !== true) {
                    // 切到不支持预热的模型（或降级）时清掉残留状态，
                    // 否则卡片会停在「预热中」，开播时还会对不存在的接口发一次 stop
                    this.resetPreheat();
                }
            } else {
                // 拉取失败时不要误判成“不支持”，保持未知
                this.serverConfig.preheat = undefined;
            }
            for (const server of serverStore.records) {
                if (server.status !== EnumServerStatus.RUNNING) {
                    continue;
                }
                if (!["server-live-indextts"].includes(server.name)) {
                    continue;
                }
                const res = await $mapi.server.config(
                    await serverStore.serverInfo(server),
                );
                if (res.code) {
                    Dialog.tipError(mapError(res.msg));
                    continue;
                }
                const setting = {};
                if (res.data.httpUrl) {
                    setting["httpUrl"] = res.data.httpUrl;
                }
                const config = res.data;
                let param = [];
                if ("soundTts" in config.functions) {
                    param = config.functions.soundTts.param || [];
                } else if ("soundClone" in config.functions) {
                    param = config.functions.soundClone.param || [];
                }
                ttsProviders.push({
                    name: server.name,
                    title: server.title,
                    param: param,
                    setting: setting,
                });
            }
            // console.log('ttsProviders', ttsProviders)
            this.serverConfig.ttsProviders = ttsProviders;
        },
        /**
         * 统计已启用的循环素材数量。
         * 用于开始直播前的校验，以及配置页里「循环口播 / 循环内容视频」的状态提示。
         */
        async knowledgeMaterialCounts() {
            const list = await StorageService.list("LiveKnowledge");
            const counts = {
                flowTalk: 0,
                flowVideo: 0,
            };
            for (const record of list) {
                if (!record.content.enable) {
                    continue;
                }
                if (record.content.type === "flowTalk") {
                    counts.flowTalk++;
                } else if (record.content.type === "flowVideo") {
                    counts.flowVideo++;
                }
            }
            return counts;
        },
        /**
         * 检查开始直播所需的素材，按缺失项返回，顺序即处理优先级。
         * 启动前用它给出具体提示和跳转入口，而不是用一句含糊的报错打断用户。
         */
        async materialCheck(): Promise<{
            counts: { flowTalk: number; flowVideo: number };
            problems: LiveMaterialProblemType[];
        }> {
            const problems: LiveMaterialProblemType[] = [];
            if (!this.localConfig.config.voiceId) {
                problems.push("voice");
            }
            if (this.localConfig.mode === "avatar") {
                const liveAvatar = this.localConfig.avatar.avatarId
                    ? await LiveAvatarService.get(
                          this.localConfig.avatar.avatarId,
                      )
                    : null;
                if (!liveAvatar) {
                    problems.push("avatar");
                }
            }
            const counts = await this.knowledgeMaterialCounts();
            if (!counts.flowTalk) {
                problems.push("flowTalk");
            }
            if (this.localConfig.video.enable && !counts.flowVideo) {
                problems.push("flowVideo");
            }
            return { counts, problems };
        },
        async buildData(ttsOnly: boolean = false) {
            const avatars: any[] = [];
            // 预热只需要音色 + 话术，不要求形象/内容视频
            if (this.localConfig.mode === "avatar" && !ttsOnly) {
                const liveAvatar = await LiveAvatarService.get(
                    this.localConfig.avatar.avatarId,
                );
                if (!liveAvatar) {
                    throw new Error(t("live.noAvatarSelected"));
                }
                avatars.push({
                    id: "Avatar" + liveAvatar.id,
                    title: liveAvatar.name,
                    url: liveAvatar.video,
                });
            }
            // 只读取一次知识库，避免多次读取之间数据不一致
            const knowledgeList = (
                await StorageService.list("LiveKnowledge")
            ).filter((s) => {
                return s.content.enable;
            });
            const flowVideos: any[] = [];
            if (this.localConfig.video.enable && !ttsOnly) {
                for (const s of knowledgeList) {
                    if (s.content.type !== "flowVideo") {
                        continue;
                    }
                    flowVideos.push({
                        id: "FlowVideo" + s.id,
                        title: s.title,
                        video: s.content.url,
                    });
                }
                if (flowVideos.length === 0) {
                    throw new Error(t("live.materialMissingFlowVideo"));
                }
            }
            const flowTalks: any[] = [];
            for (const s of knowledgeList) {
                if (s.content.type !== "flowTalk") {
                    continue;
                }
                s.content.replies = s.content.replies.map((r) => {
                    return {
                        value: r.value,
                    };
                });
                flowTalks.push({
                    id: "FlowTalk" + s.id,
                    title: s.title,
                    talks: [{ value: s.content.reply }, ...s.content.replies],
                    video: s.content.url,
                });
            }
            if (flowTalks.length === 0) {
                throw new Error(t("live.materialMissingFlowTalk"));
            }
            const users: any[] = [];
            const systems: any[] = [];
            for (const s of knowledgeList) {
                s.content.replies = s.content.replies.map((r) => {
                    return {
                        value: r.value,
                    };
                });
                if (s.content.type === "user") {
                    users.push({
                        id: "User" + s.id,
                        title: s.title,
                        talks: [
                            { value: s.content.reply },
                            ...s.content.replies,
                        ],
                        keywords: s.content.keywords,
                        video: s.content.url,
                    });
                } else if (s.content.type === "system") {
                    systems.push({
                        id: "System" + s.id,
                        title: s.title,
                        talks: [
                            { value: s.content.reply },
                            ...s.content.replies,
                        ],
                        systemType: s.content.systemType,
                        video: s.content.url,
                    });
                }
            }
            return { avatars, flowVideos, flowTalks, users, systems };
        },
        async update() {
            // 直播进行中素材可能被清空（例如停用了全部循环口播），
            // 此时保留直播继续运行，只提示哪类素材缺失，避免静默失败。
            let data: any = null;
            try {
                data = await this.buildData();
            } catch (e) {
                Dialog.tipError(
                    t("live.knowledgeUpdateSkipped", {
                        reason: mapError(e),
                    }),
                );
                return;
            }
            const configPost = {
                id: SCENE_ID,
                config: {
                    flowVideoMode: this.localConfig.config.flowVideoMode,
                    flowTalkMode: this.localConfig.config.flowTalkMode,
                    flowTalkDelayMin: this.localConfig.config.flowTalkDelayMin,
                    flowTalkDelayMax: this.localConfig.config.flowTalkDelayMax,
                },
                data,
            };
            const res = await this.apiRequest("scene/update", {
                scene: ObjectUtil.clone(configPost),
            });
            if (res.code) {
                Dialog.tipError(t("error.updateFailed") + ":" + res.msg);
            } else {
                Dialog.tipSuccess(t("live.knowledgeUpdated"));
            }
        },
        async buildSceneConfig(options?: { ttsOnly?: boolean }) {
            const ttsOnly = !!options?.ttsOnly;
            // 音色内容指纹：直播端用它参与音频缓存 key，音色改绑模型/参数/参考音频后
            // 旧缓存自动失效，避免继续播出旧声音。
            let ttsVoiceFingerprint = "";
            try {
                if (this.localConfig.config.voiceId) {
                    const voice = await LiveVoiceService.get(
                        this.localConfig.config.voiceId,
                    );
                    if (voice) {
                        ttsVoiceFingerprint = voiceContentFingerprint(
                            voice.content,
                        );
                    }
                }
            } catch (e) {
                // 指纹只是缓存标识，读取失败不能挡住开播；直播端会按空指纹退化
                console.error("live.voiceFingerprint.error", e);
            }
            return {
                id: SCENE_ID,
                model: this.localConfig.model,
                avatar: {
                    enable: this.localConfig.mode === "avatar",
                    width: this.localConfig.avatar.width,
                    height: this.localConfig.avatar.height,
                },
                audio: {
                    enable: this.localConfig.mode === "audio",
                },
                video: {
                    enable: this.localConfig.video.enable,
                    width: this.localConfig.video.width,
                    height: this.localConfig.video.height,
                },
                config: {
                    flowVideoMode: this.localConfig.config.flowVideoMode,
                    flowTalkMode: this.localConfig.config.flowTalkMode,
                    flowTalkDelayMin: this.localConfig.config.flowTalkDelayMin,
                    flowTalkDelayMax: this.localConfig.config.flowTalkDelayMax,
                    ttsProvider: this.activeTtsProvider,
                    ttsProviderParam: this.activeTtsProviderParam,
                    ttsProviderSetting: this.activeTtsProviderSetting,
                    ttsVoiceFingerprint,
                    eventDefaultUsername:
                        this.localConfig.config.eventDefaultUsername,
                    eventEnterIgnoreSecond:
                        this.localConfig.config.eventEnterIgnoreSecond,
                },
                data: await this.buildData(ttsOnly),
            };
        },
        async currentVoiceFingerprint() {
            try {
                if (!this.localConfig.config.voiceId) {
                    return "";
                }
                const voice = await LiveVoiceService.get(
                    this.localConfig.config.voiceId,
                );
                return voice ? voiceContentFingerprint(voice.content) : "";
            } catch {
                return "";
            }
        },
        resetPreheat() {
            if (this.preheatTimer) {
                clearTimeout(this.preheatTimer);
                this.preheatTimer = undefined;
            }
            this.preheat = ObjectUtil.clone(EMPTY_PREHEAT);
        },
        applyPreheat(data: any) {
            if (!data) {
                return;
            }
            this.preheat.running = !!data.running;
            this.preheat.total = Number(data.total) || 0;
            this.preheat.done = Number(data.done) || 0;
            this.preheat.cached = Number(data.cached) || 0;
            this.preheat.synthesized = Number(data.synthesized) || 0;
            this.preheat.failed = Number(data.failed) || 0;
            this.preheat.current = data.current || "";
            this.preheat.avgSeconds = Number(data.avgSeconds) || 0;
            this.preheat.etaSeconds = Number(data.etaSeconds) || 0;
            this.preheat.lastError = data.lastError || "";
            this.preheat.message = data.message || "";
            this.preheat.startedAt = Number(data.startedAt) || 0;
            this.preheat.finishedAt = Number(data.finishedAt) || 0;
        },
        preheatSchedule() {
            if (this.preheatTimer) {
                clearTimeout(this.preheatTimer);
            }
            this.preheatTimer = setTimeout(this.preheatStatusUpdate, 2000);
        },
        async preheatStatusUpdate() {
            if (this.preheatTimer) {
                clearTimeout(this.preheatTimer);
                this.preheatTimer = undefined;
            }
            let res: any;
            try {
                res = await this.apiRequest("scene/preheat/status", {
                    sceneId: SCENE_ID,
                });
            } catch {
                return;
            }
            if (!res || res.code) {
                return;
            }
            this.applyPreheat(res.data);
            if (!this.preheat.running) {
                return;
            }
            // 音色内容在预热期间被改动：旧指纹的缓存开播不会命中，停掉并提示
            if (this.preheat.fingerprint) {
                const fingerprint = await this.currentVoiceFingerprint();
                if (fingerprint && fingerprint !== this.preheat.fingerprint) {
                    await this.preheatStop();
                    Dialog.tipError(t("live.preheatVoiceChanged"));
                    return;
                }
            }
            this.preheatSchedule();
        },
        async preheatStart() {
            // 服务端首次启动预热要加载语音模型，响应可能要几十秒；
            // 期间按钮必须立刻进入「启动中」并忽略重复点击，否则会堆出多次预热请求。
            if (this.preheat.starting || this.preheat.running) {
                return;
            }
            this.preheat.starting = true;
            try {
                if (!this.available) {
                    Dialog.tipError(t("live.preheatStartModel"));
                    return;
                }
                if (this.serverConfig.preheat !== true) {
                    Dialog.tipError(t("live.preheatUnsupported"));
                    return;
                }
                if (["running", "starting", "stopping"].includes(this.status)) {
                    Dialog.tipError(t("live.preheatStopLiveFirst"));
                    return;
                }
                if (!this.localConfig.config.voiceId) {
                    Dialog.tipError(t("live.materialMissingVoice"));
                    return;
                }
                const counts = await this.knowledgeMaterialCounts();
                if (!counts.flowTalk) {
                    Dialog.tipError(t("live.materialMissingFlowTalk"));
                    return;
                }
                let scene: any;
                try {
                    scene = await this.buildSceneConfig({ ttsOnly: true });
                } catch (e) {
                    Dialog.tipError(mapError(e));
                    return;
                }
                const res = await this.apiRequest("scene/preheat", { scene });
                if (!res || res.code) {
                    const msg = res?.msg || t("common.failed");
                    Dialog.tipError(msg);
                    // 请求失败不代表服务端没开始（例如响应丢失），拉一次状态对齐；
                    // 确认没在跑再在卡片上保留失败原因，避免覆盖服务端的真实状态
                    await this.preheatStatusUpdate().catch(() => {});
                    if (!this.preheat.running) {
                        this.preheat.lastError = msg;
                    }
                    return;
                }
                this.preheat.fingerprint =
                    scene.config?.ttsVoiceFingerprint || "";
                this.applyPreheat(res.data);
                if (this.preheat.running) {
                    this.preheatSchedule();
                }
            } catch (e) {
                const msg = mapError(e);
                Dialog.tipError(msg);
                await this.preheatStatusUpdate().catch(() => {});
                if (!this.preheat.running) {
                    this.preheat.lastError = msg;
                }
            } finally {
                this.preheat.starting = false;
            }
        },
        async preheatStop() {
            if (this.preheatTimer) {
                clearTimeout(this.preheatTimer);
                this.preheatTimer = undefined;
            }
            try {
                const res = await this.apiRequest("scene/preheat/stop", {
                    sceneId: SCENE_ID,
                });
                if (!res.code) {
                    this.applyPreheat(res.data);
                }
            } catch {
                // 网络异常时保留本地状态，下一次轮询会刷新
            }
        },
        async start() {
            await this.saveLocalConfig();
            if (this.preheat.running) {
                await this.preheatStop();
            }
            const configPost = await this.buildSceneConfig();
            const configPostContent = JSON.stringify(configPost, null, 2);
            await $mapi.file.write("data-live-last.json", configPostContent);
            this.status = "starting";
            this.statusMsg = "";
            this.dismissedErrorId = "";
            const res = await this.apiRequest("scene/start", {
                scene: ObjectUtil.clone(configPost),
            });
            if (res.code) {
                this.status = "error";
                this.statusMsg = res.msg;
                Dialog.tipError(t("service.startFailed") + ":" + res.msg);
                return;
            }
        },
        async stop() {
            this.status = "stopping";
            const res = await this.apiRequest("scene/stop", {
                sceneId: SCENE_ID,
            });
            // console.log('live.stop', res)
            if (res.code) {
                this.status = "error";
                this.statusMsg = res.msg;
                Dialog.tipError(t("common.stopFailed") + ":" + res.msg);
                return;
            }
            this.statusMsg = "";
            this.dismissedErrorId = "";
        },
        /**
         * 动态打字播报：把文字交给直播服务，服务端先合成语音再插入播报队列。
         * 失败时抛出异常，由调用方展示错误。
         */
        async talk(text: string) {
            const res = await this.apiRequest("scene/talk", {
                sceneId: SCENE_ID,
                data: { text },
            });
            if (res.code) {
                throw new Error(res.msg || t("common.sendFailed"));
            }
            return res.data || {};
        },
        fireEvent(type, data) {
            this.apiRequest("scene/event", { sceneId: SCENE_ID, type, data });
        },
        /** 关闭顶部的最近错误提示（服务端仍保留错误记录） */
        dismissError(id: string) {
            this.dismissedErrorId = id;
        },
        onMonitorBroadcast(data: any) {
            // console.log('MonitorEvent', JSON.stringify(data))
            // 监控窗口的监听状态：未登录、平台不提供聊天等，直接显示在直播界面
            if (data.type === "Status") {
                const status = (data as any).data || {};
                this.liveRuntime.liveMonitorStatus = status;
                if (status.code === "LoginRequired") {
                    const tipKey = `${status.code}|${status.msg || ""}`;
                    if (this.liveRuntime.liveMonitorStatusTipKey !== tipKey) {
                        this.liveRuntime.liveMonitorStatusTipKey = tipKey;
                        Dialog.tipError(
                            status.hint
                                ? `${status.msg}：${status.hint}`
                                : status.msg || "",
                        );
                    }
                } else {
                    // 登录恢复或其他状态后，同一原因再次出现时仍要提示
                    this.liveRuntime.liveMonitorStatusTipKey = "";
                }
                return;
            }
            this.liveRuntime.liveMonitorEvent = data;
            // {"type":"Comment","data":{"source":"douyin","username":"老*****","content":"111"}}
            StorageService.add("LiveEvent", {
                title: data.type,
                content: data.data,
            });
            if (data.type === "Enter") {
                this.fireEvent("Enter", {
                    username: data.data.username,
                });
            } else if (data.type === "Like") {
                this.fireEvent("Like", {
                    username: data.data.username,
                });
            } else if (data.type === "Comment") {
                this.fireEvent("Comment", {
                    content: data.data.content,
                    username: data.data.username,
                });
            }
        },
        async startMonitor() {
            if (!this.localConfig.config.liveMonitorUrl) {
                Dialog.tipError(t("live.setLiveRoomAddressFirst"));
                return;
            }
            await this.saveLocalConfig();
            // 新的监听窗口重新开始，清掉上一次的监听状态与提示去重记录
            this.liveRuntime.liveMonitorStatus = null;
            this.liveRuntime.liveMonitorStatusTipKey = "";
            window.__page.offBroadcast("MonitorEvent", this.onMonitorBroadcast);
            window.__page.onBroadcast("MonitorEvent", this.onMonitorBroadcast);
            await $mapi.app.windowOpen("monitor", {
                title: t("live.listeningTitle"),
                width: 1300,
                height: 800,
                url: this.localConfig.config.liveMonitorUrl,
                script: "server/live_monitor_script",
                openDevTools: false,
                broadcastPages: ["main"],
            });
        },
        async stopMonitor() {
            await $mapi.app.windowClose("monitor");
        },
    },
});

const live = liveStore(store);
live.init().then(() => {});

export const useLiveStore = () => {
    return live;
};
