import { resolveComfyuiWorkflowName } from "./comfyuiWorkflow";

export type ComfyuiImageFuncName =
    "textToImage" | "imageToImage" | "textToVideo" | "imageToVideo";

/**
 * 构建文生图 / 图生图 / 文生视频 / 图生视频的队列任务（modelConfig）。
 *
 * 四个功能的 modelConfig 结构一致，仅 images 字段不同，统一在这里产出，避免
 * 各处再漏传工作流 key（漏传会退回内置演示工作流，选错工作流）。
 * workflowMissingMessage 由调用方（electron 主进程）按当前语言传入，
 * 使本模块不依赖 Electron，便于单元测试直接覆盖。
 */
export const buildComfyuiImageCallConfig = (
    func: ComfyuiImageFuncName,
    data: any,
    workflowMissingMessage: string,
) => {
    const param = (data && data.param) || {};
    const comfyuiName = resolveComfyuiWorkflowName(data);
    if (!comfyuiName) {
        throw new Error(workflowMissingMessage);
    }
    const modelConfig: any = {
        type: "comfyuiWorkflow",
        comfyuiName,
    };
    if (func === "imageToImage") {
        modelConfig.images = data.image ? [data.image] : [];
    } else if (func === "imageToVideo") {
        modelConfig.images = data.images || [];
    }
    modelConfig.param = Object.assign({ prompt: data.prompt }, param);
    return {
        id: data.id,
        mode: "local",
        modelConfig,
    };
};
