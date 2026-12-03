/**
 * 将服务端 meta.json 的参数定义转换为平台参数表单（ParamForm）兼容格式。
 *
 * meta.json 的 type 必须使用平台规范值（AGENTS.md 1.8.3）：
 *   input / textarea / inputNumber / select / switch / slider /
 *   speaker / soundPromptId / file / audio
 * ParamForm 按 type 渲染对应控件，因此这里必须逐类保留：
 *   - file / audio：文件 / 音频选择器，并带上 extensions（允许的扩展名）
 *   - switch：开关；slider：滑块（min / max / step）
 *   - speaker：音色选择器（带 speakers 候选列表）
 * 只有 string 这类旧写法才回退成 input；绝不能把 file / switch / slider
 * 降级成单行文本框，否则用户无法选择人物图像 / 驱动音频、无法开关选项。
 *
 * 独立成纯函数模块（不 import electron），供单元测试直接校验映射结果。
 */
export function normalizeWorkflowParams(params: any[]): any[] {
    return (params || []).map((p: any) => {
        const base = {
            name: p.name,
            title: p.title || p.name,
            icon: p.icon || "",
            defaultValue: p.defaultValue,
            placeholder: p.placeholder || "",
            required: !!p.required,
            tips: p.tips || p.description || "",
            // 文本参数的快捷示例（meta.json 的 {title,value} 数组，原样透传）
            examples: Array.isArray(p.examples) ? p.examples : [],
        };
        // 文件 / 音频：ParamForm 的 FileSelector / AudioSelector
        if (p.type === "file" || p.type === "audio") {
            return {
                ...base,
                type: p.type,
                extensions: Array.isArray(p.extensions) ? p.extensions : [],
            };
        }
        // 开关：ParamForm 的 a-switch
        if (p.type === "switch") {
            return {
                ...base,
                type: "switch",
            };
        }
        // 滑块：ParamForm 的 a-slider（必须带 min / max / step）
        if (p.type === "slider") {
            return {
                ...base,
                type: "slider",
                min: p.min,
                max: p.max,
                step: p.step,
                sliderMarks: p.sliderMarks,
            };
        }
        // 音色选择：ParamForm 的 SpeakerSelector（需要 speakers 候选列表）
        if (p.type === "speaker") {
            return {
                ...base,
                type: "speaker",
                speakers: Array.isArray(p.speakers) ? p.speakers : [],
            };
        }
        // 声音提示词：ParamForm 的 SoundPromptSelector
        if (p.type === "soundPromptId") {
            return {
                ...base,
                type: "soundPromptId",
            };
        }
        if (p.type === "select" || Array.isArray(p.options)) {
            return {
                ...base,
                type: "select",
                options: p.options || [],
            };
        }
        if (p.type === "number" || p.type === "inputNumber") {
            return {
                ...base,
                type: "inputNumber",
                min: p.min,
                max: p.max,
                step: p.step,
                opt: p.opt || (p.name === "seed" ? ["seed"] : []),
            };
        }
        // 长文本参数（负面提示词等）用多行文本框
        if (
            p.type === "textarea" ||
            /negative|prompt|text|desc|content/i.test(p.name)
        ) {
            return {
                ...base,
                type: "textarea",
                opt: p.opt || [],
            };
        }
        // string 等默认按单行输入框
        return {
            ...base,
            type: "input",
            opt: p.opt || [],
        };
    });
}
