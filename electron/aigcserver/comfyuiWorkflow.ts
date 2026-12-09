/**
 * ComfyUI 工作流 key（comfyuiName）解析
 *
 * 平台前端的图/视频表单把用户选中的工作流 key 放在调用参数顶层（与工作流 param
 * 平级），旧调用方可能把同一字段放在 param 里。两者都接受；都没有时返回空串，
 * 由调用方明确报错——不能用某个内置工作流名兜底，否则会拿着别的模型的工作流名
 * 去加载工作流，最终报“工作流目录缺少 workflow.json”。
 */
export const resolveComfyuiWorkflowName = (data: any): string => {
    const param = (data && data.param) || {};
    const name = (data && data.comfyuiName) || param.comfyuiName || "";
    return String(name).trim();
};
