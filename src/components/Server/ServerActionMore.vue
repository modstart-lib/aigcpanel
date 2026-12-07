<script setup lang="ts">
import { computed, onMounted, watch } from "vue";
import { Message } from "@arco-design/web-vue";
import { t } from "../../lang";
import { Dialog } from "../../lib/dialog";
import { OfflineAuth } from "../../lib/offlineAuth";
import { sleep } from "../../lib/util";
import {
    findModelVoiceUsage,
    formatModelVoiceUsage,
} from "../../service/ModelVoiceUsage";
import { useServerStore } from "../../store/modules/server";
import {
    EnumServerStatus,
    EnumServerType,
    ServerRecord,
} from "../../types/Server";

const serverStore = useServerStore();

const props = defineProps<{
    record: ServerRecord;
}>();
const emit = defineEmits({
    update: () => true,
});

const doDelete = async () => {
    const record = props.record;
    // 被音色占用时直接拦下，避免用户确认后才看到错误
    const voiceUsage = await findModelVoiceUsage(record);
    if (voiceUsage.total > 0) {
        await Dialog.alertError(
            formatModelVoiceUsage(voiceUsage),
            t("error.serverVoiceInUseTitle"),
        );
        return;
    }
    await Dialog.confirm(
        t("model.deleteConfirm", {
            title: record.title,
            version: record.version,
        }),
    );
    Dialog.loadingOn(t("status.deleting"));
    await sleep(500);
    try {
        await serverStore.delete(record);
    } catch (e: any) {
        Dialog.loadingOff();
        const msg = String(e?.message || e);
        // store 层兜底：确认后占用关系可能刚发生变化
        if (e?.code === "VoiceInUseError") {
            await Dialog.alertError(msg, t("error.serverVoiceInUseTitle"));
            return;
        }
        Dialog.tipError(
            msg === "PreparingStatusError"
                ? t("error.serverPreparingDelete")
                : msg,
        );
        return;
    }
    Dialog.loadingOff();
    emit("update");
};

// 本地模型支持离线授权：已有授权时也可打开修改；
// 免费模型、从未要求过授权的模型不显示入口（避免误认为免费模型也要授权）
const canOfflineAuth = computed(() =>
    serverStore.hasOfflineAuthEntry(props.record),
);

// 先读一次授权状态，入口随缓存刷新（保存/撤销后 bumpOfflineAuth 会清缓存）
const loadOfflineAuth = () => {
    if (!serverStore.isOfflineAuthModel(props.record)) {
        return;
    }
    serverStore.ensureOfflineAuthToken(props.record).then();
};
onMounted(loadOfflineAuth);
watch(
    () => serverStore.offlineAuthVersion,
    () => {
        loadOfflineAuth();
    },
);
watch(
    () => props.record.key,
    () => {
        loadOfflineAuth();
    },
);

const doOfflineAuth = async () => {
    const serverInfo = await serverStore.serverInfo(props.record);
    let token = "";
    let machineId = "";
    try {
        const info: any = await $mapi.server.offlineAuthInfo(serverInfo);
        token = (info && info.data && info.data.token) || "";
        machineId = (info && info.data && info.data.machineId) || "";
    } catch (e) {
        // 读取失败按未授权处理
    }
    const value = await OfflineAuth.require({
        packageName: props.record.name,
        machineId: machineId,
        token: token,
        onSave: async (value: string) => {
            return await $mapi.server.saveOfflineAuth(serverInfo, value);
        },
        onRevoke: async () => {
            return await $mapi.server.revokeOfflineAuth(serverInfo);
        },
        onRevoked: () => {
            // 撤销后这个模型仍然需要授权：保留入口，方便重新输入授权码
            serverStore.markOfflineAuthRequired(props.record).then();
            serverStore.bumpOfflineAuth();
        },
    });
    if (!value) {
        return;
    }
    serverStore.bumpOfflineAuth();
    Message.success(t("offlineAuth.savedShort"));
};

const disabled = computed(() => {
    // 权重下载中禁止删除（autoStart 模型 record.status 恒为 RUNNING，需看 runtime 状态）
    if (props.record.runtime?.status === EnumServerStatus.PREPARING) {
        return true;
    }
    if (props.record.autoStart) {
        return false;
    }
    return (
        props.record.type === EnumServerType.LOCAL_DIR &&
        props.record.status !== EnumServerStatus.STOPPED &&
        props.record.status !== EnumServerStatus.ERROR
    );
});
</script>

<template>
    <a-dropdown trigger="click">
        <a-tooltip :content="$t('common.more')" mini>
            <a-button type="text">
                <template #icon>
                    <icon-more />
                </template>
            </a-button>
        </a-tooltip>
        <template #content>
            <a-doption v-if="canOfflineAuth" @click="doOfflineAuth">
                <template #icon>
                    <icon-safe />
                </template>
                {{ $t("offlineAuth.menu") }}
            </a-doption>
            <a-doption :disabled="disabled" @click="doDelete">
                <template #icon>
                    <icon-delete />
                </template>
                {{ $t("common.delete") }}
            </a-doption>
        </template>
    </a-dropdown>
</template>
