shader_type canvas_item;

// 渐进视觉异化（docs/07 §4.2）：屏幕边缘暗角 / 饱和度偏移 / 涂改液与纸张噪点。
// 参数由 VisualDistortionController 按权威端下发的 visualStage 插值后写入。
// 文字错位抖动（Text_Jitter）与红笔残影（RedMark_FX）作用在 UI 文本层，不在这个全屏叠加层里。

uniform float vignette_radius : hint_range(0.0, 1.0) = 0.85;
uniform float vignette_strength : hint_range(0.0, 1.0) = 0.12;
uniform float saturation : hint_range(0.0, 1.0) = 1.0;
uniform float noise_alpha : hint_range(0.0, 1.0) = 0.03;
uniform vec3 vignette_color : source_color = vec3(0.361, 0.271, 0.188);
uniform vec3 noise_color : source_color = vec3(0.980, 0.976, 0.965);

// 需要 BackBufferCopy 节点先行拷贝整屏（见 DistortionOverlay）
uniform sampler2D screen_texture : hint_screen_texture, filter_linear_mipmap;

float hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

void fragment() {
	vec4 screen = texture(screen_texture, SCREEN_UV);

	// 局部去饱和：适度保护红笔批注与深夜台灯冷蓝的高饱和识别度（docs/07 §4.2）
	float luma = dot(screen.rgb, vec3(0.2126, 0.7152, 0.0722));
	float red_preserve = smoothstep(0.14, 0.32, screen.r - max(screen.g, screen.b));
	float blue_preserve = smoothstep(0.08, 0.24, screen.b - max(screen.r, screen.g));
	float preserve_mask = clamp(max(red_preserve, blue_preserve), 0.0, 1.0);
	float effective_saturation = mix(saturation, 1.0, preserve_mask * 0.65);
	vec3 color = mix(vec3(luma), screen.rgb, effective_saturation);

	vec2 centered = UV - vec2(0.5);
	centered.x *= SCREEN_PIXEL_SIZE.y / SCREEN_PIXEL_SIZE.x;
	float edge = length(centered) * 2.0;
	float vignette = clamp(smoothstep(vignette_radius - 0.25, vignette_radius + 0.25, edge) * vignette_strength, 0.0, 1.0);
	color = mix(color, vignette_color, vignette);

	// 涂改液斑块与纸纹噪点：混合权重严格钳位在 [0.0, 1.0]，杜绝负权值反相越界
	float blotch = hash(floor(FRAGCOORD.xy * 0.125));
	float fine = hash(FRAGCOORD.xy);
	float patch_mask = smoothstep(0.55, 0.95, blotch) * 0.7 + fine * 0.3;
	float noise_factor = clamp(patch_mask * noise_alpha, 0.0, 1.0);
	color = mix(color, noise_color, noise_factor);

	COLOR = vec4(color, 1.0);
}
