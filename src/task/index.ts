import { nextTick } from "vue";
import { AudioNormal, AudioNormalCleaner } from "../apps/AudioNormal/task";
import { Ffmpeg, FfmpegCleaner } from "../apps/Ffmpeg/task";
import {
    ImageToImage,
    ImageToImageCleaner,
} from "../pages/Studio/Media/ImageToImage/task";
import {
    ImageToVideo,
    ImageToVideoCleaner,
} from "../pages/Studio/Media/ImageToVideo/task";
import { LongTextTts, LongTextTtsCleaner } from "../apps/LongTextTts/task";
import {
    MediaFormatConvert,
    MediaFormatConvertCleaner,
} from "../apps/MediaFormatConvert/task";
import { SoundReplace, SoundReplaceCleaner } from "../apps/SoundReplace/task";
import { SubtitleTts, SubtitleTtsCleaner } from "../apps/SubtitleTts/task";
import {
    TextToImage,
    TextToImageCleaner,
} from "../pages/Studio/Media/TextToImage/task";
import {
    TextToVideo,
    TextToVideoCleaner,
} from "../pages/Studio/Media/TextToVideo/task";
import {
    VideoBackground,
    VideoBackgroundCleaner,
} from "../apps/VideoBackground/task";
import {
    VideoBackgroundReplace,
    VideoBackgroundReplaceCleaner,
} from "../apps/VideoBackgroundReplace/task";
import {
    VideoCompress,
    VideoCompressCleaner,
} from "../apps/VideoCompress/task";
import { VideoGenFlow } from "../pages/Studio/OneClick/VideoGenFlow/task";
import {
    VideoKeepPart,
    VideoKeepPartCleaner,
} from "../apps/VideoKeepPart/task";
import { VideoMark, VideoMarkCleaner } from "../apps/VideoMark/task";
import { VideoMerge, VideoMergeCleaner } from "../apps/VideoMerge/task";
import {
    VideoMergeAudio,
    VideoMergeAudioCleaner,
} from "../apps/VideoMergeAudio/task";
import {
    VideoMergeImage,
    VideoMergeImageCleaner,
} from "../apps/VideoMergeImage/task";
import {
    VideoQuickCut,
    VideoQuickCutCleaner,
} from "../apps/VideoQuickCut/task";
import {
    VideoSizeConvert,
    VideoSizeConvertCleaner,
} from "../apps/VideoSizeConvert/task";
import { VideoSpeed, VideoSpeedCleaner } from "../apps/VideoSpeed/task";
import {
    VideoSpeedPart,
    VideoSpeedPartCleaner,
} from "../apps/VideoSpeedPart/task";
import {
    VideoSubtitle,
    VideoSubtitleCleaner,
} from "../apps/VideoSubtitle/task";
import { VideoZoom, VideoZoomCleaner } from "../apps/VideoZoom/task";
import {
    GeneralModel,
    GeneralModelCleaner,
} from "../pages/Studio/GeneralModel/task";
import {
    GeneralComfyUI,
    GeneralComfyUICleaner,
} from "../pages/Studio/GeneralComfyUI/task";
import { TaskService } from "../service/TaskService";

import { useServerStore } from "../store/modules/server";
import { useTaskStore } from "../store/modules/task";
import { SoundAsr } from "./SoundAsr";
import { SoundGenerate } from "./SoundGenerate";
import { VideoGen } from "./VideoGen";


const taskStore = useTaskStore();
const serverStore = useServerStore();

export const tasks = {
    // basics
    SoundGenerate,
    SoundAsr,
    VideoGen,
    // sound apps
    LongTextTts,
    SubtitleTts,
    SoundReplace,
    AudioNormal,
    // video apps
    VideoGenFlow,
    TextToImage,
    ImageToImage,
    TextToVideo,
    ImageToVideo,
    // video processing apps
    VideoBackground,
    VideoBackgroundReplace,
    VideoQuickCut,
    VideoZoom,
    VideoMark,
    VideoSubtitle,
    VideoSpeed,
    VideoSizeConvert,
    VideoCompress,
    VideoSpeedPart,
    VideoKeepPart,
    VideoMergeImage,
    VideoMergeAudio,
    VideoMerge,
    MediaFormatConvert,
    Ffmpeg,
    // general apps
    GeneralModel,
    GeneralComfyUI,
    
};

export const taskCleaners = {
    // sound cleaners
    LongTextTts: LongTextTtsCleaner,
    SubtitleTts: SubtitleTtsCleaner,
    SoundReplace: SoundReplaceCleaner,
    AudioNormal: AudioNormalCleaner,
    // video cleaners
    TextToImage: TextToImageCleaner,
    ImageToImage: ImageToImageCleaner,
    TextToVideo: TextToVideoCleaner,
    ImageToVideo: ImageToVideoCleaner,
    // video processing cleaners
    VideoBackground: VideoBackgroundCleaner,
    VideoBackgroundReplace: VideoBackgroundReplaceCleaner,
    VideoQuickCut: VideoQuickCutCleaner,
    VideoZoom: VideoZoomCleaner,
    VideoMark: VideoMarkCleaner,
    VideoSubtitle: VideoSubtitleCleaner,
    VideoSpeed: VideoSpeedCleaner,
    VideoSizeConvert: VideoSizeConvertCleaner,
    VideoCompress: VideoCompressCleaner,
    VideoSpeedPart: VideoSpeedPartCleaner,
    VideoKeepPart: VideoKeepPartCleaner,
    VideoMergeImage: VideoMergeImageCleaner,
    VideoMergeAudio: VideoMergeAudioCleaner,
    VideoMerge: VideoMergeCleaner,
    MediaFormatConvert: MediaFormatConvertCleaner,
    Ffmpeg: FfmpegCleaner,
    // general cleaners（归档到 hub 的结果文件清理）
    GeneralModel: GeneralModelCleaner,
    GeneralComfyUI: GeneralComfyUICleaner,
    
};

export const TaskManager = {
    init() {
        for (const k in tasks) {
            taskStore.register(k, tasks[k]);
        }
        window.__page.registerCallPage(
            "httpserver:submitTask",
            async (
                resolve: (data: any) => void,
                reject: (error: string) => void,
                data: any,
            ) => {
                try {
                    const { biz, taskId } = data;
                    await taskStore.dispatch(biz, taskId, {});
                    resolve({ taskId });
                } catch (e: any) {
                    reject(String(e));
                }
            },
        );
        // CLI 安装/卸载模型后刷新 server 列表
        window.__page.registerCallPage(
            "httpserver:serverReload",
            async (
                resolve: (data: any) => void,
                reject: (error: string) => void,
            ) => {
                try {
                    await useServerStore().reloadRecords();
                    resolve({ ok: true });
                } catch (e: any) {
                    reject(String(e));
                }
            },
        );
        
        nextTick(async () => {
            await serverStore.waitReady();
            for (const k in tasks) {
                await TaskService.restoreForTask(k as any);
            }
            
            for (const k in taskCleaners) {
                TaskService.registerCleaner(k as any, taskCleaners[k]);
            }
        }).then();
    },
    count() {
        return taskStore.records.length;
    },
};
