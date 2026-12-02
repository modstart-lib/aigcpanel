import { createI18n } from "vue-i18n";

import enUS from "./en-US.json";
import zhCN from "./zh-CN.json";

// Module locales

import componentsEnUS from "../components/locales/en-US.json";
import componentsZhCN from "../components/locales/zh-CN.json";
import appsEnUS from "../apps/locales/en-US.json";
import appsZhCN from "../apps/locales/zh-CN.json";
import {
    default as soundEnUS,
    default as videoEnUS,
} from "../pages/Studio/locales/en-US.json";
import {
    default as soundZhCN,
    default as videoZhCN,
} from "../pages/Studio/locales/zh-CN.json";

// Apps sub-module locales
import imageToImageEnUS from "../pages/Studio/Media/ImageToImage/lang/en-US.json";
import imageToImageZhCN from "../pages/Studio/Media/ImageToImage/lang/zh-CN.json";
import imageToVideoEnUS from "../pages/Studio/Media/ImageToVideo/lang/en-US.json";
import imageToVideoZhCN from "../pages/Studio/Media/ImageToVideo/lang/zh-CN.json";
import longTextTtsEnUS from "../apps/LongTextTts/lang/en-US.json";
import longTextTtsZhCN from "../apps/LongTextTts/lang/zh-CN.json";
import soundReplaceEnUS from "../apps/SoundReplace/lang/en-US.json";
import soundReplaceZhCN from "../apps/SoundReplace/lang/zh-CN.json";
import subtitleTtsEnUS from "../apps/SubtitleTts/lang/en-US.json";
import subtitleTtsZhCN from "../apps/SubtitleTts/lang/zh-CN.json";
import textToImageEnUS from "../pages/Studio/Media/TextToImage/lang/en-US.json";
import textToImageZhCN from "../pages/Studio/Media/TextToImage/lang/zh-CN.json";
import textToVideoEnUS from "../pages/Studio/Media/TextToVideo/lang/en-US.json";
import textToVideoZhCN from "../pages/Studio/Media/TextToVideo/lang/zh-CN.json";
import videoGenFlowEnUS from "../pages/Studio/OneClick/VideoGenFlow/lang/en-US.json";
import videoGenFlowZhCN from "../pages/Studio/OneClick/VideoGenFlow/lang/zh-CN.json";
import videoMergeAudioEnUS from "../apps/VideoMergeAudio/lang/en-US.json";
import videoMergeAudioZhCN from "../apps/VideoMergeAudio/lang/zh-CN.json";
import videoMergeImageEnUS from "../apps/VideoMergeImage/lang/en-US.json";
import videoMergeImageZhCN from "../apps/VideoMergeImage/lang/zh-CN.json";
import videoQuickCutEnUS from "../apps/VideoQuickCut/lang/en-US.json";
import videoQuickCutZhCN from "../apps/VideoQuickCut/lang/zh-CN.json";
import videoSizeConvertEnUS from "../apps/VideoSizeConvert/lang/en-US.json";
import videoSizeConvertZhCN from "../apps/VideoSizeConvert/lang/zh-CN.json";
import videoSpeedEnUS from "../apps/VideoSpeed/lang/en-US.json";
import videoSpeedZhCN from "../apps/VideoSpeed/lang/zh-CN.json";
import videoSpeedPartEnUS from "../apps/VideoSpeedPart/lang/en-US.json";
import videoSpeedPartZhCN from "../apps/VideoSpeedPart/lang/zh-CN.json";
import videoSubtitleEnUS from "../apps/VideoSubtitle/lang/en-US.json";
import videoSubtitleZhCN from "../apps/VideoSubtitle/lang/zh-CN.json";
import videoZoomEnUS from "../apps/VideoZoom/lang/en-US.json";
import videoZoomZhCN from "../apps/VideoZoom/lang/zh-CN.json";
import generalModelEnUS from "../pages/Studio/GeneralModel/lang/en-US.json";
import generalModelZhCN from "../pages/Studio/GeneralModel/lang/zh-CN.json";
import generalComfyUIEnUS from "../pages/Studio/GeneralComfyUI/lang/en-US.json";
import generalComfyUIZhCN from "../pages/Studio/GeneralComfyUI/lang/zh-CN.json";
import audioNormalEnUS from "../apps/AudioNormal/lang/en-US.json";
import audioNormalZhCN from "../apps/AudioNormal/lang/zh-CN.json";
import ffmpegEnUS from "../apps/Ffmpeg/lang/en-US.json";
import ffmpegZhCN from "../apps/Ffmpeg/lang/zh-CN.json";
import mediaFormatConvertEnUS from "../apps/MediaFormatConvert/lang/en-US.json";
import mediaFormatConvertZhCN from "../apps/MediaFormatConvert/lang/zh-CN.json";
import videoBackgroundEnUS from "../apps/VideoBackground/lang/en-US.json";
import videoBackgroundZhCN from "../apps/VideoBackground/lang/zh-CN.json";
import videoBackgroundReplaceEnUS from "../apps/VideoBackgroundReplace/lang/en-US.json";
import videoBackgroundReplaceZhCN from "../apps/VideoBackgroundReplace/lang/zh-CN.json";
import videoCompressEnUS from "../apps/VideoCompress/lang/en-US.json";
import videoCompressZhCN from "../apps/VideoCompress/lang/zh-CN.json";
import videoKeepPartEnUS from "../apps/VideoKeepPart/lang/en-US.json";
import videoKeepPartZhCN from "../apps/VideoKeepPart/lang/zh-CN.json";
import videoMarkEnUS from "../apps/VideoMark/lang/en-US.json";
import videoMarkZhCN from "../apps/VideoMark/lang/zh-CN.json";
import videoMergeEnUS from "../apps/VideoMerge/lang/en-US.json";
import videoMergeZhCN from "../apps/VideoMerge/lang/zh-CN.json";

let localeInit = false;
export const defaultLocale = "zh-CN";

export const messageList = [
    {
        name: "en-US",
        label: "English",
        messages: {
            ...enUS,
            
            ...soundEnUS,
            ...appsEnUS,
            ...videoEnUS,
            ...componentsEnUS,
            // Apps sub-modules
            ...imageToImageEnUS,
            ...imageToVideoEnUS,
            ...longTextTtsEnUS,
            ...soundReplaceEnUS,
            ...subtitleTtsEnUS,
            ...textToImageEnUS,
            ...textToVideoEnUS,
            ...videoGenFlowEnUS,
            ...videoMergeAudioEnUS,
            ...videoMergeImageEnUS,
            ...videoQuickCutEnUS,
            ...videoSizeConvertEnUS,
            ...videoSpeedEnUS,
            ...videoSpeedPartEnUS,
            ...videoSubtitleEnUS,
            ...videoZoomEnUS,
            ...generalModelEnUS,
            ...generalComfyUIEnUS,
            ...audioNormalEnUS,
            ...ffmpegEnUS,
            ...mediaFormatConvertEnUS,
            ...videoBackgroundEnUS,
            ...videoBackgroundReplaceEnUS,
            ...videoCompressEnUS,
            ...videoKeepPartEnUS,
            ...videoMarkEnUS,
            ...videoMergeEnUS,
        },
    },
    {
        name: "zh-CN",
        label: "简体中文",
        messages: {
            ...zhCN,
            
            ...soundZhCN,
            ...appsZhCN,
            ...videoZhCN,
            ...componentsZhCN,
            // Apps sub-modules
            ...imageToImageZhCN,
            ...imageToVideoZhCN,
            ...longTextTtsZhCN,
            ...soundReplaceZhCN,
            ...subtitleTtsZhCN,
            ...textToImageZhCN,
            ...textToVideoZhCN,
            ...videoGenFlowZhCN,
            ...videoMergeAudioZhCN,
            ...videoMergeImageZhCN,
            ...videoQuickCutZhCN,
            ...videoSizeConvertZhCN,
            ...videoSpeedZhCN,
            ...videoSpeedPartZhCN,
            ...videoSubtitleZhCN,
            ...videoZoomZhCN,
            ...generalModelZhCN,
            ...generalComfyUIZhCN,
            ...audioNormalZhCN,
            ...ffmpegZhCN,
            ...mediaFormatConvertZhCN,
            ...videoBackgroundZhCN,
            ...videoBackgroundReplaceZhCN,
            ...videoCompressZhCN,
            ...videoKeepPartZhCN,
            ...videoMarkZhCN,
            ...videoMergeZhCN,
        },
    },
];

const buildMessages = (): any => {
    let messages = {};
    for (let m of messageList) {
        messages[m.name] = m.messages;
    }
    return messages;
};

const messages = buildMessages();

export const i18n = createI18n({
    locale: defaultLocale,
    legacy: false,
    globalInjection: true,
    messages,
});

if (window.$mapi) {
    window.$mapi.config.get("lang", defaultLocale).then((lang: string) => {
        i18n.global.locale.value = lang as any;
        localeInit = true;
        fireLocaleChange(lang);
    });
}

export type LocaleItem = {
    name: string;
    label: string;
    active?: boolean;
};

export const listLocales = () => {
    let list: LocaleItem[] = messageList;
    list.forEach((item) => {
        item.active = i18n.global.locale.value === item.name;
    });
    return list;
};

export const getLocale = async () => {
    return new Promise<string>((resolve) => {
        if (localeInit) {
            resolve(i18n.global.locale.value);
        } else {
            setTimeout(() => {
                resolve(getLocale());
            }, 100);
        }
    });
};

let localeChangeListener: Array<(locale: string) => void> = [];

export const onLocaleChange = (callback: (lang: string) => void) => {
    localeChangeListener.push(callback);
};

const fireLocaleChange = (lang: string) => {
    localeChangeListener.forEach((callback) => {
        callback(lang);
    });
};

export const changeLocale = (lang: string) => {
    i18n.global.locale.value = lang as any;
    window.$mapi.config.set("lang", lang).then(() => {
        fireLocaleChange(lang);
    });
};

export const t = (key: string, param: object | null = null) => {
    // check if exists key
    if (!(key in messages[i18n.global.locale.value])) {
        if (param) {
            return key.replace(/\{(\w+)\}/g, function (match, key) {
                return key in param ? param[key] : match;
            });
        }
        return key;
    }
    // @ts-ignore
    return i18n.global.t(key, param as any);
};
