import { Combinator } from "@webav/av-cliper";

export const webavWriteStream = async (outputFile: string, com: Combinator) => {
    return new Promise((resolve, reject) => {
        com.on("error", (e) => {
            console.error("webavWriteStream error", e);
            reject("webavWriteStream error: " + e);
        });
        $mapi.file
            .writeStream(outputFile, com.output())
            .then(() => {
                $mapi.file
                    .exists(outputFile)
                    .then((exists) => {
                        if (!exists) {
                            reject(
                                "webavWriteStream writeStream error: file not exists after write",
                            );
                            return;
                        }
                        resolve(true);
                    })
                    .catch((e) => {
                        console.error("webavWriteStream exists error", e);
                        reject("webavWriteStream exists error: " + e);
                    });
            })
            .catch((e) => {
                console.error("webavWriteStream writeStream error", e);
                reject("webavWriteStream writeStream error: " + e);
            });
    });
};

export const webavCombinator = (option: {
    width: number;
    height: number;
    audio?: boolean;
}) => {
    const com = new Combinator({
        width: option.width,
        height: option.height,
        bgColor: "black",
        __unsafe_hardwareAcceleration__: "prefer-software",
        // webav always muxes an AAC audio track. On builds without an AAC
        // encoder that fails with "AudioEncoder closed", so callers can ask for
        // a video-only output and copy the source audio back with ffmpeg.
        ...(option.audio === false ? { audio: false as const } : {}),
    });
    return com;
};

let audioEncodeSupport: Promise<boolean> | null = null;

/**
 * Whether this runtime can encode AAC (the format webav writes).
 * Electron on Linux ships without proprietary encoders, so this is false there
 * while macOS/Windows builds usually support it.
 */
export const isAudioEncodeSupported = async (): Promise<boolean> => {
    if (!audioEncodeSupport) {
        audioEncodeSupport = (async () => {
            try {
                const AE = (globalThis as any).AudioEncoder;
                if (!AE) {
                    return false;
                }
                const res = await AE.isConfigSupported({
                    codec: "mp4a.40.2",
                    sampleRate: 48000,
                    numberOfChannels: 2,
                    bitrate: 128000,
                });
                return !!res?.supported;
            } catch {
                return false;
            }
        })();
    }
    return audioEncodeSupport;
};
