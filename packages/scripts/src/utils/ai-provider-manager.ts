/* global GM_getValue, GM_setValue, GM_deleteValue, GM_listValues */
import { h, $modal } from 'easy-us';
import { AI_PROVIDER_ICONS } from './ai-provider-icons';
import {
	AIProviderState,
	AIProviderSource,
	AIConfiguredModel,
	AIModel,
	AI_API_KEY_STORAGE,
	aiModelKey,
	getAIKeyStorage,
	getAIAuthMode,
	listAIModels,
	searchAIAnswer,
	saveAISource,
	saveAIModel,
	resolveAISelection,
	deleteAISource,
	deleteAIModel,
	validateAIExtraBody
} from '@ocsjs/core';

export interface AIProviderManagerOptions {
	read: () => AIProviderState;
	write: (state: AIProviderState) => void;
	/** Credential writes are intentionally separate from the serializable provider metadata. */
	onCredentialsChange?: () => void;
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const providerCards = [
	{
		id: 'deepseek',
		name: 'DeepSeek',
		endpoint: 'https://api.deepseek.com',
		description: 'DeepSeek 官方接口',
		keywords: 'ds 深度求索'
	},
	{
		id: 'mimo',
		name: 'MiMo',
		endpoint: 'https://api.xiaomimimo.com/v1',
		description: '小米 MiMo 官方接口',
		keywords: '小米 xiaomi'
	},
	{
		id: 'openai',
		name: 'OpenAI',
		endpoint: 'https://api.openai.com/v1',
		description: 'OpenAI 官方接口',
		keywords: 'gpt chatgpt'
	},
	{
		id: 'custom',
		name: '自定义',
		endpoint: '',
		description: 'OpenAI 兼容服务或自建网关',
		keywords: 'custom compatible 中转 本地'
	}
] as const;
/* eslint-disable max-len */
const style = `
.ocs-ai-manager{font:14px system-ui;color:inherit;min-height:420px}
.ocs-ai-manager *{box-sizing:border-box}.ocs-ai-manager button{cursor:pointer}
.ocs-ai-manager .workbench{display:grid;grid-template-columns:285px minmax(0,1fr);gap:24px;height:66vh;max-height:650px;overflow:hidden}
.ocs-ai-manager .workbench>section{overflow:auto;min-width:0;padding-right:4px}
.ocs-ai-manager .source-detail-heading{position:sticky;top:0;z-index:2;background:#fff;border-bottom:1px solid #8080801a;padding-bottom:8px}
.ocs-ai-manager aside{border-right:1px solid #80808026;padding-right:16px;overflow:auto;min-width:0}
.ocs-ai-manager small{display:block;color:#718096;word-break:break-all;margin-top:5px}
.ocs-ai-manager .source-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:2px 12px 18px}
.ocs-ai-manager .source-heading strong{font-size:17px}.ocs-ai-manager .source-add{display:flex;align-items:center;gap:7px;border:0;background:transparent;color:#4296d4;padding:7px 2px;font:inherit}
.ocs-ai-manager .source-add span{font-size:22px;line-height:1}.ocs-ai-manager .source-row{position:relative;border-radius:14px;margin:4px 0;transition:background .15s}
.ocs-ai-manager .source-row:hover{background:#8080800d}.ocs-ai-manager .source-row.selected{background:#80808018}
.ocs-ai-manager .source{display:flex;align-items:center;gap:13px;width:100%;min-height:84px;text-align:left;padding:16px 44px 16px 12px;border:0;border-radius:14px;background:transparent;color:inherit;font:inherit}
.ocs-ai-manager .source:focus-visible,.ocs-ai-manager .source-remove:focus-visible,.ocs-ai-manager .source-add:focus-visible{outline:2px solid #4263eb;outline-offset:-2px}
.ocs-ai-manager .source-icon{display:grid;place-items:center;flex:0 0 32px;width:32px;height:32px}.ocs-ai-manager .source-icon svg{display:block;width:100%;height:100%}
.ocs-ai-manager .source-icon.mimo{font-size:23px;font-weight:700;color:#ff6900}.ocs-ai-manager .source-icon.custom{font-size:28px;color:#718096}
.ocs-ai-manager .source-copy{display:block;flex:1;min-width:0}.ocs-ai-manager .source-name{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:15px;font-weight:700;line-height:1.5}
.ocs-ai-manager .source-url{display:block;margin-top:4px;color:#80838c;font-size:12px;line-height:1.5;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;word-break:normal}
.ocs-ai-manager .source-draft{display:block;font-size:11px;color:#4296d4;margin-top:3px}
.ocs-ai-manager .source-remove{position:absolute;right:8px;top:50%;transform:translateY(-50%);display:grid;place-items:center;width:30px;height:34px;border:0;border-radius:7px;background:transparent;color:inherit;opacity:0;visibility:hidden;pointer-events:none;transition:opacity .15s}
.ocs-ai-manager .source-remove svg{width:17px;height:17px}.ocs-ai-manager .source-row.selected .source-remove,.ocs-ai-manager .source-row:hover .source-remove,.ocs-ai-manager .source-row:focus-within .source-remove{opacity:1;visibility:visible;pointer-events:auto}
.ocs-ai-manager .source-remove:hover{color:#e25b58;background:#e25b5812}
.ocs-ai-manager .toolbar,.ocs-ai-manager .model-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.ocs-ai-manager .toolbar{justify-content:space-between;margin-bottom:14px}.ocs-ai-manager h3{margin:12px 0;font-size:16px}
.ocs-ai-manager .model-controls{display:flex;gap:8px;flex-wrap:wrap}
.ocs-ai-manager .field{display:grid;grid-template-columns:110px minmax(0,1fr);gap:12px;align-items:center;margin:12px 0}
.ocs-ai-manager .field input,.ocs-ai-manager .field select,.ocs-ai-manager textarea,.ocs-ai-manager .search{width:100%;min-width:0;padding:8px;border:1px solid #cdd5e0;border-radius:7px;color:inherit;background:transparent}
.ocs-ai-manager .field.choice{display:flex;align-items:center;justify-content:space-between;cursor:pointer;min-height:34px}
.ocs-ai-manager .field.choice input,.ocs-ai-manager .model-row input[type=checkbox]{width:18px;height:18px;flex:none;margin:0 4px}
.ocs-ai-manager .source-detail-heading h3{overflow-wrap:anywhere;min-width:0}
.ocs-ai-manager .auth-toggle{display:flex;align-items:center;gap:10px;margin:8px 0 12px 122px;font-size:13px;cursor:pointer}
.ocs-ai-manager .auth-toggle .base-style-switch{flex:0 0 48px;width:48px;margin:0;cursor:pointer}
.ocs-ai-manager .auth-toggle input:focus-visible{outline:2px solid #4263eb;outline-offset:3px}
.ocs-ai-manager .auth-toggle input:disabled{cursor:not-allowed;opacity:.55}
.ocs-ai-manager .actions{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}.ocs-ai-manager .model-row{border-top:1px solid #e2e8f0;padding:10px 0;flex-wrap:nowrap}
.ocs-ai-manager .model-name{flex:1;min-width:0;overflow-wrap:anywhere}.ocs-ai-manager .badge{font-size:12px;color:#4263eb;margin-left:8px}
.ocs-ai-manager .status{padding:10px 12px;background:#4263eb0d;border-radius:7px;margin-bottom:14px;white-space:pre-wrap;overflow-wrap:anywhere}
.ocs-ai-manager .error{color:#c0392b}.ocs-ai-manager .muted{color:#718096}.ocs-ai-manager .danger{color:#c0392b}
.ocs-ai-manager .empty{padding:30px 8px;color:#718096}.ocs-ai-manager .model-row button{white-space:nowrap}
.ocs-ai-picker{min-height:0}.ocs-ai-picker .picker-heading{display:flex;justify-content:space-between;align-items:center;margin:18px 0 12px}
.ocs-ai-picker .provider-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;max-height:52vh;overflow:auto;padding:2px}
.ocs-ai-picker .provider-card{display:flex;align-items:center;gap:14px;text-align:left;min-height:100px;padding:18px;border:1px solid #dce3ed;border-radius:12px;color:inherit;background:transparent;transition:border-color .15s,background .15s}
.ocs-ai-picker .provider-card:hover,.ocs-ai-picker .provider-card:focus-visible{border-color:#4263eb;background:#4263eb0d;outline:2px solid #4263eb33;outline-offset:1px}
.ocs-ai-picker .provider-card strong{font-size:16px}.ocs-ai-picker .provider-card small{margin-top:6px;word-break:normal;line-height:1.5}
.ocs-ai-picker .provider-icon{display:grid;place-items:center;flex:0 0 42px;width:42px;height:42px;border-radius:12px;font-size:18px;font-weight:700;background:#4263eb12;color:#4263eb}
.ocs-ai-picker .provider-icon.mimo{background:#ff690014;color:#e65e00;font-size:24px}.ocs-ai-picker .provider-icon.openai{background:#10977f14;color:#10977f}.ocs-ai-picker .provider-icon.custom{background:#71809614;color:#718096;font-size:28px;font-weight:400}
.ocs-ai-picker .picker-note{margin:16px 0 0;line-height:1.6}.ocs-ai-picker .picker-empty{grid-column:1/-1;padding:28px 8px;text-align:center}
@media(max-width:700px){.ocs-ai-manager .workbench{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);min-height:380px}.ocs-ai-manager aside{border:0;max-height:130px}.ocs-ai-manager .field{grid-template-columns:minmax(0,1fr);gap:4px}.ocs-ai-manager .auth-toggle{margin-left:0}}
@media(max-width:900px){.ocs-ai-manager .model-row{flex-wrap:wrap}.ocs-ai-manager .model-name{flex:1 1 calc(100% - 36px)}.ocs-ai-manager .source-detail-heading h3{max-height:3em;overflow:auto}.ocs-ai-manager .toolbar button,.ocs-ai-manager .actions button,.ocs-ai-manager .model-row button{min-height:34px}}
@media(max-width:480px){.ocs-ai-picker .provider-grid{grid-template-columns:1fr}.ocs-ai-picker .provider-card{min-height:80px;padding:12px}}
@media(hover:none){.ocs-ai-manager .source-remove{opacity:1;visibility:visible;pointer-events:auto}}
`;
/* eslint-enable max-len */

let activeProviderModal: HTMLDivElement | undefined;

/** Independent, code-native workbench: source connections, configured models, then task selection. */
export function openAIProviderManager(options: AIProviderManagerOptions) {
	if (activeProviderModal?.isConnected) return;
	let selectedId = options.read().sources[0]?.id || '';
	let draft: AIProviderSource | undefined;
	let dirty = false;
	let clearKey = false;
	let reading: AbortController | undefined;
	let stagedModels: AIConfiguredModel[] | undefined;
	let original: AIProviderSource | undefined;
	const cancelReading = () => {
		if (!reading) return;
		reading.abort();
		reading = undefined;
		notify('已取消获取模型列表。本次读取没有保存配置。');
	};
	const markDirty = () => {
		cancelReading();
		dirty = true;
	};
	const root = h('div', { className: 'ocs-ai-manager' });
	const sidebar = h('aside');
	const detail = h('section');
	const status = h('div', {
		className: 'status',
		role: 'status',
		textContent: '先配置提供商并添加模型。普通模式选择一个模型；高级模式请在“高级模式设置”中安排参与模型。'
	});
	root.append(h('style', style), status, h('div', { className: 'workbench' }, [sidebar, detail]));
	let nameInput: HTMLInputElement;
	let endpointInput: HTMLInputElement;
	let timeoutInput: HTMLInputElement;
	let keyInput: HTMLInputElement;
	let noKeyInput: HTMLInputElement;

	const notify = (text: string, error = false) => {
		status.textContent = text;
		status.classList.toggle('error', error);
	};
	const button = (label: string, action: () => void | Promise<void>, primary = false) => {
		const node = h(
			'button',
			{ type: 'button', className: primary ? 'base-style-button' : 'base-style-button-secondary' },
			label
		);
		node.onclick = async () => {
			node.disabled = true;
			try {
				await action();
			} catch (error) {
				notify(error instanceof Error ? error.message : '操作失败', true);
			} finally {
				node.disabled = false;
			}
		};
		return node;
	};
	const field = (label: string, input: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) => {
		input.setAttribute('aria-label', label);
		return h('label', { className: input.type === 'checkbox' ? 'field choice' : 'field' }, [h('span', label), input]);
	};
	const providerIcon = (preset: string) => {
		const icon = h('span', { className: 'source-icon ' + preset, ariaHidden: 'true' });
		if (preset === 'mimo' || preset === 'custom') icon.textContent = preset === 'mimo' ? 'mi' : '+';
		else icon.innerHTML = AI_PROVIDER_ICONS[preset === 'deepseek' ? 'deepseek' : 'openai'];
		return icon;
	};
	const confirm = (message: string, action: () => void) =>
		$modal.confirm({
			title: '确认操作',
			modalStyle: { maxWidth: 'calc(100vw - 32px)', boxSizing: 'border-box', overflowWrap: 'anywhere' },
			content: h('p', message),
			onConfirm: action
		});
	const select = (source?: AIProviderSource) => {
		if (source && source.id === selectedId) return;
		cancelReading();
		const apply = () => {
			stagedModels = undefined;
			selectedId = source?.id || '';
			draft = source ? clone(source) : undefined;
			original = options.read().sources.some((item) => item.id === selectedId) && source ? clone(source) : undefined;
			dirty = !!source && !original;
			clearKey = false;
			render();
			detail.scrollTop = 0;
			notify(source ? '正在配置：' + source.name + (dirty ? '（未保存）' : '') : '请选择或新增提供商源。');
		};
		if (dirty) confirm('当前提供商有未保存的修改，放弃这些修改并切换？', apply);
		else apply();
	};
	const chooseProvider = () => {
		cancelReading();
		const picker = h('div', { className: 'ocs-ai-manager ocs-ai-picker' });
		const search = h('input', { className: 'search', placeholder: '搜索供应商', ariaLabel: '搜索供应商' });
		const grid = h('div', { className: 'provider-grid' });
		const count = h('span', { className: 'muted', role: 'status' });
		const renderCards = () => {
			const term = search.value.trim().toLowerCase();
			const cards = providerCards.filter((card) =>
				`${card.name} ${card.description} ${card.keywords}`.toLowerCase().includes(term)
			);
			count.textContent = `${cards.length} 个`;
			grid.replaceChildren(
				...cards.map((card) => {
					const node = button(card.name, () => {
						dialog?.remove();
						const baseName = card.id === 'custom' ? '自定义提供商' : card.name;
						const names = new Set(options.read().sources.map((source) => source.name.toLowerCase()));
						let name: string = baseName;
						for (let suffix = 1; names.has(name.toLowerCase()); suffix++) name = baseName + '_' + suffix;
						select({
							id: 'source-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
							name,
							preset: card.id === 'custom' ? 'openai' : card.id,
							endpoint: card.endpoint,
							authMode: 'api-key',
							timeoutSeconds: 120,
							models: [],
							catalog: []
						});
					});
					node.className = 'provider-card';
					node.setAttribute('aria-label', card.name);
					const icon = providerIcon(card.id);
					icon.classList.add('provider-icon');
					node.replaceChildren(icon, h('span', {}, [h('strong', card.name), h('small', card.description)]));
					return node;
				})
			);
			if (!cards.length) grid.append(h('p', { className: 'muted picker-empty' }, '未找到供应商，请尝试其他关键词'));
		};
		search.oninput = renderCards;
		renderCards();
		picker.append(
			h('style', style),
			search,
			h('div', { className: 'picker-heading' }, [h('strong', '选择供应商'), count]),
			grid,
			h('p', { className: 'muted picker-note' }, '选择供应商后，填写 API Key 并获取模型；自定义支持 OpenAI 兼容服务。')
		);
		const dialog: HTMLDivElement | undefined = $modal.simple({
			title: '新增模型提供商',
			width: 740,
			modalStyle: { maxWidth: 'calc(100vw - 32px)', boxSizing: 'border-box' },
			content: picker,
			footer: h('div', {}, [button('取消', () => dialog?.remove())])
		});
	};
	const assertUnchanged = () => {
		const current = options.read().sources.find((item) => item.id === selectedId);
		if (JSON.stringify(current) !== JSON.stringify(original))
			throw new Error('提供商已在其他位置修改。请关闭管理窗口，重新打开后再操作。');
		return current;
	};
	const savedSource = () => {
		if (dirty) throw new Error('提供商有未保存的修改，请先点击“保存配置”，再测试或切换模型。');
		const current = assertUnchanged();
		if (!current) throw new Error('请先保存提供商配置。');
		return current;
	};
	const readDraft = () => {
		if (!draft) throw new Error('请先选择或新增提供商');
		const old = assertUnchanged();
		const state = saveAISource(options.read(), {
			...draft,
			name: nameInput.value,
			endpoint: endpointInput.value,
			authMode: noKeyInput.checked ? 'none' : 'api-key',
			timeoutSeconds: Number(timeoutInput.value),
			models: stagedModels ?? old?.models ?? draft.models,
			catalog: old?.catalog ?? []
		});
		const source = state.sources.find((item) => item.id === selectedId)!;
		const storage = getAIKeyStorage(source.endpoint, source.id);
		const previous = GM_getValue(storage, '');
		const input = keyInput.disabled ? '' : keyInput.value.trim();
		const key = input || (clearKey ? '' : previous);
		return { source, storage, previous, key };
	};
	const commitDraft = ({ source, storage, previous, key }: ReturnType<typeof readDraft>, catalog?: AIModel[]) => {
		if (selectedId !== source.id || GM_getValue(storage, '') !== previous)
			throw new Error('当前提供商或密钥已变更，请重新确认。');
		assertUnchanged();
		const state = saveAISource(options.read(), source);
		const saved = state.sources.find((item) => item.id === source.id)!;
		if (catalog) saved.catalog = catalog;
		if (state.selection && !resolveAISelection(state)) state.selection = '';
		const writeKey = (value: string) => (value ? GM_setValue(storage, value) : GM_deleteValue(storage));
		if (previous !== key) writeKey(key);
		try {
			options.write(state);
		} catch (error) {
			if (previous !== key) writeKey(previous);
			throw error;
		}
		if (previous !== key) options.onCredentialsChange?.();
		keyInput.value = '';
		original = clone(saved);
		draft = clone(saved);
		dirty = false;
		clearKey = false;
		stagedModels = undefined;
		render();
	};
	const fetchModels = async () => {
		const pending = readDraft();
		const { source, key } = pending;
		cancelReading();
		const request = new AbortController();
		reading = request;
		notify('正在获取 ' + source.name + ' 的模型列表…');
		try {
			const catalog = await listAIModels(source.endpoint, source.id, source.authMode, {
				key,
				signal: request.signal,
				timeoutMs: source.timeoutSeconds * 1000
			});
			if (!root.isConnected || request.signal.aborted || reading !== request) return;
			commitDraft(pending, catalog);
			notify(`已获取 ${source.name} 的 ${catalog.length} 个候选模型。点击“添加”后才会成为可选的答题模型。`);
		} catch (error) {
			if (root.isConnected && reading === request) {
				notify(
					(error instanceof Error ? error.message : '获取失败') +
						'\n本次修改未保存。也可以单独保存配置，手动添加模型 ID。',
					true
				);
			}
		} finally {
			if (reading === request) reading = undefined;
		}
	};
	const modelSection = h('div');
	const changeModels = (id: string, change: (state: AIProviderState) => AIProviderState) => {
		if (selectedId !== id) throw new Error('提供商已切换，请重新操作。');
		cancelReading();
		assertUnchanged();
		// Keep the connection fields (including an unsaved key) in their existing inputs.
		if (dirty) {
			const { source } = readDraft();
			const next = change({ sources: [source], selection: '' }).sources[0];
			stagedModels = next.models;
			modelSection.replaceChildren(renderModels(next));
			notify('模型修改已暂存。点击“保存配置”后，模型和提供商修改将一起生效。');
			return;
		}
		const next = change(options.read());
		options.write(next);
		original = clone(next.sources.find((item) => item.id === id)!);
		draft = clone(original);
		render();
	};
	const editModel = (existing?: AIConfiguredModel) => {
		if (!draft) throw new Error('请先选择或新增提供商');
		cancelReading();
		const source = draft;
		const id = h('input', { value: existing?.id || '', readOnly: !!existing });
		const name = h('input', { value: existing?.name || '' });
		const enabled = h('input', { type: 'checkbox', checked: existing?.enabled ?? true });
		const vision = h('input', { type: 'checkbox', checked: existing?.vision || false });
		const extra = h('textarea', { value: JSON.stringify(existing?.extraBody || {}, null, 2), rows: 5 });
		const error = h('p', { className: 'error', role: 'alert' });
		$modal.confirm({
			title: existing ? '编辑模型' : '手动添加模型',
			width: 600,
			modalStyle: { maxWidth: 'calc(100vw - 32px)', boxSizing: 'border-box' },
			content: h('div', { className: 'ocs-ai-manager' }, [
				h('style', style),
				field('模型 ID', id),
				field('显示名称', name),
				field('启用模型', enabled),
				field('允许图片输入', vision),
				field('额外请求参数', extra),
				h('small', 'JSON 对象，例如 {"temperature":0.2}。支持推理强度、输出长度等参数。'),
				...(dirty ? [h('small', '提供商有未保存的修改。确定后模型将暂存，请返回后点击“保存配置”。')] : []),
				error
			]),
			onConfirm: () => {
				try {
					const extraBody = validateAIExtraBody(JSON.parse(extra.value));
					if (!existing && (stagedModels ?? source.models).some((item) => item.id === id.value.trim())) {
						throw new Error('模型 ID 已存在，请编辑已有模型。');
					}
					changeModels(source.id, (state) =>
						saveAIModel(state, source.id, {
							id: id.value,
							name: name.value,
							enabled: enabled.checked,
							vision: vision.checked,
							extraBody
						})
					);
					if (!dirty) notify('模型已保存。可设为普通模式模型，或在高级模式设置中选择它。');
				} catch (err) {
					error.textContent = err instanceof Error ? err.message : '模型参数格式错误';
					return false;
				}
			}
		});
	};
	const testModel = async (model: AIConfiguredModel) => {
		const source = savedSource();
		notify('正在测试 ' + source.name + ' / ' + model.id + '…');
		const info = await searchAIAnswer(
			{
				endpoint: source.endpoint,
				providerName: source.name,
				sourceId: source.id,
				authMode: source.authMode,
				model: model.id,
				vision: model.vision,
				extraBody: model.extraBody,
				timeoutSeconds: source.timeoutSeconds
			},
			{ title: '1 + 1 等于多少？', options: '1\n2\n3\n4', type: 'single' },
			source.timeoutSeconds * 1000
		);
		if (selectedId === source.id && !dirty && root.isConnected)
			notify(info.error || '测试完成，模型返回：' + info.results[0]?.answer, !!info.error);
	};
	const renderModels = (source: AIProviderSource) => {
		const list = h('div');
		const search = h('input', { className: 'search', placeholder: '搜索模型名称或 ID', ariaLabel: '搜索模型' });
		const configured = h('div');
		const available = h('div');
		const renderRows = () => {
			const term = search.value.toLowerCase();
			const matches = (model: AIModel) => (model.name + ' ' + model.id).toLowerCase().includes(term);
			configured.replaceChildren(
				...source.models.filter(matches).map((model) => {
					const key = aiModelKey(source.id, model.id);
					const toggle = h('input', { type: 'checkbox', checked: model.enabled, ariaLabel: '启用 ' + model.id });
					toggle.onchange = () => {
						const nextEnabled = toggle.checked;
						try {
							changeModels(source.id, (state) => saveAIModel(state, source.id, { ...model, enabled: nextEnabled }));
							if (!dirty)
								notify(
									nextEnabled
										? '模型已启用，可用于普通模式或高级模式。'
										: '模型已停用；普通模式的对应选择已清空，高级模式也需要检查参与模型。'
								);
						} catch (error) {
							toggle.checked = model.enabled;
							notify(error instanceof Error ? error.message : String(error), true);
						}
					};
					return h('div', { className: 'model-row' }, [
						h('div', { className: 'model-name' }, [
							h('strong', model.name),
							h('small', source.name + ' / ' + model.id),
							h('span', { className: 'badge' }, model.vision ? '文字 · 图片' : '文字')
						]),
						toggle,
						button(options.read().selection === key ? '普通模式当前模型' : '设为普通模式模型', () => {
							savedSource();
							if (!model.enabled) throw new Error('请先启用此模型');
							options.write({ ...options.read(), selection: key });
							render();
							notify('普通模式模型已切换，下一次任务生效。高级模式参与模型请在“高级模式设置”中选择。');
						}),
						button('测试', () => testModel(model)),
						button('编辑', () => editModel(model)),
						button('删除', () => {
							cancelReading();
							confirm('删除模型 ' + model.id + '？', () => {
								try {
									changeModels(source.id, (state) => deleteAIModel(state, source.id, model.id));
								} catch (error) {
									notify(error instanceof Error ? error.message : '删除模型失败', true);
								}
							});
						})
					]);
				})
			);
			const candidates = source.catalog
				.filter((model) => !source.models.some((item) => item.id === model.id))
				.filter(matches);
			available.replaceChildren(
				...candidates.map((model) =>
					h('div', { className: 'model-row' }, [
						h('div', { className: 'model-name' }, [
							h('strong', model.name),
							h('small', model.id + (model.vision ? ' · 支持图片' : ''))
						]),
						button('添加', () => {
							changeModels(source.id, (state) =>
								saveAIModel(state, source.id, {
									...model,
									enabled: true,
									vision: !!model.vision,
									extraBody: {}
								})
							);
							if (!dirty) notify('模型已添加。可设为普通模式模型，或在高级模式设置中选择它。');
						})
					])
				)
			);
			if (!configured.childNodes.length) configured.append(h('p', { className: 'muted' }, '尚无已配置模型'));
			if (!available.childNodes.length)
				available.append(h('p', { className: 'muted' }, '暂无候选模型，可获取列表或手动添加'));
		};
		search.oninput = renderRows;
		list.append(
			h('div', { className: 'toolbar' }, [
				h('h3', '模型'),
				h('div', { className: 'model-controls' }, [
					button('保存并获取模型', fetchModels, true),
					button('手动添加模型', () => editModel())
				])
			]),
			search,
			h('h3', '已配置模型'),
			configured,
			h('h3', '候选模型'),
			available
		);
		renderRows();
		return list;
	};
	const removeSource = (source: AIProviderSource) => {
		if (source.id === selectedId) cancelReading();
		const saved = options.read().sources.some((item) => item.id === source.id);
		confirm(saved ? '删除提供商 ' + source.name + ' 及其模型？' : '放弃新提供商 ' + source.name + ' 的配置？', () => {
			if (saved) {
				options.write(deleteAISource(options.read(), source.id));
				const prefix = AI_API_KEY_STORAGE + ':' + encodeURIComponent(source.id) + ':';
				let credentialsChanged = false;
				for (const key of GM_listValues())
					if (key.startsWith(prefix)) {
						GM_deleteValue(key);
						credentialsChanged = true;
					}
				if (credentialsChanged) options.onCredentialsChange?.();
			}
			if (source.id === selectedId) {
				dirty = false;
				select(options.read().sources[0]);
			} else renderSidebar();
			notify(saved ? '提供商已删除' : '已放弃新增提供商');
		});
	};
	function renderSidebar() {
		const state = options.read();
		const sources = [...state.sources];
		if (draft && !sources.some((source) => source.id === draft!.id)) sources.push(draft);
		const add = button('新增', chooseProvider);
		add.className = 'source-add';
		add.prepend(h('span', { ariaHidden: 'true' }, '+'));
		sidebar.replaceChildren(
			h('div', { className: 'source-heading' }, [h('strong', '提供商源'), add]),
			...sources.map((source) => {
				const node = button(source.name, () => select(source));
				node.className = 'source';
				node.setAttribute('aria-label', '选择提供商 ' + source.name);
				node.setAttribute('aria-pressed', String(source.id === selectedId));
				const saved = state.sources.some((item) => item.id === source.id);
				node.replaceChildren(
					providerIcon(source.preset),
					h('span', { className: 'source-copy' }, [
						h('strong', { className: 'source-name', title: source.name }, source.name),
						h('span', { className: 'source-url', title: source.endpoint }, source.endpoint || '待填写接口地址'),
						...(!saved ? [h('span', { className: 'source-draft' }, '未保存')] : [])
					])
				);
				const remove = button('', () => removeSource(source));
				remove.className = 'source-remove';
				const label = (saved ? '删除提供商 ' : '放弃新增 ') + source.name;
				remove.setAttribute('aria-label', label);
				remove.title = label;
				remove.innerHTML =
					'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
				return h('div', { className: 'source-row' + (source.id === selectedId ? ' selected' : '') }, [node, remove]);
			})
		);
	}
	function render() {
		const state = options.read();
		renderSidebar();
		if (!draft) {
			detail.replaceChildren(h('p', { className: 'empty' }, '选择一个提供商源，或点击“＋ 新增”开始配置。'));
			return;
		}
		nameInput = h('input', { value: draft.name });
		endpointInput = h('input', { value: draft.endpoint, placeholder: 'https://api.example.com/v1' });
		timeoutInput = h('input', { type: 'number', min: '10', max: '180', value: String(draft.timeoutSeconds) });
		keyInput = h('input', {
			type: 'password',
			autocomplete: 'new-password',
			placeholder: '输入 API Key；留空保留已有密钥'
		});
		noKeyInput = h('input', { type: 'checkbox', className: 'base-style-switch' });
		noKeyInput.setAttribute('role', 'switch');
		noKeyInput.setAttribute('aria-label', '无需 API Key');
		try {
			noKeyInput.checked = getAIAuthMode(draft) === 'none';
		} catch {
			noKeyInput.checked = draft.authMode === 'none';
		}
		timeoutInput.oninput = markDirty;
		const keyStatus = h('small', { role: 'status' });
		const updateKeyStatus = () => {
			let hasKey = false;
			try {
				const noAuthAllowed = getAIAuthMode({ endpoint: endpointInput.value, authMode: 'none' }) === 'none';
				noKeyInput.disabled = !noAuthAllowed;
				noKeyInput.title = noAuthAllowed ? '仅用于本身无需密钥的自定义服务' : '该官方接口需要 API Key';
				if (!noAuthAllowed) noKeyInput.checked = false;
			} catch {
				/* A new source may not have a valid endpoint yet. */
			}
			try {
				hasKey = !!String(GM_getValue(getAIKeyStorage(endpointInput.value, draft!.id), '')).trim();
			} catch {
				/* The source may not have a saved credential yet. */
			}
			noKeyInput.setAttribute('aria-checked', String(noKeyInput.checked));
			keyInput.disabled = noKeyInput.checked;
			keyStatus.textContent = keyInput.disabled
				? clearKey
					? '此接口无需 API Key。保存配置后将清除当前接口的密钥。'
					: '此接口无需 API Key，请求不携带鉴权头；已保存的密钥会保留。'
				: keyInput.value.trim()
				? '新密钥将在保存配置后生效。'
				: clearKey
				? '密钥将在保存配置后清除；重新填写前将跳过 AI 自动答题。'
				: hasKey
				? '当前接口已保存密钥，留空即可保留。'
				: '当前接口尚未设置密钥，自动答题将跳过；无鉴权自定义服务请开启“无需 API Key”。';
		};
		for (const input of [endpointInput, keyInput])
			input.oninput = () => {
				markDirty();
				updateKeyStatus();
			};
		noKeyInput.onchange = () => {
			markDirty();
			updateKeyStatus();
		};
		updateKeyStatus();
		const saved = state.sources.find((source) => source.id === draft!.id);
		const heading = h('h3', draft.name + (saved ? '' : '（未保存）'));
		nameInput.oninput = () => {
			markDirty();
			if (draft && !saved) {
				draft.name = nameInput.value;
				heading.textContent = draft.name + '（未保存）';
				renderSidebar();
			}
		};
		modelSection.replaceChildren(renderModels(saved || draft));
		detail.replaceChildren(
			h('div', { className: 'toolbar source-detail-heading' }, [
				heading,
				button(
					'保存配置',
					() => {
						cancelReading();
						commitDraft(readDraft());
						notify('提供商配置已保存');
					},
					true
				)
			]),
			field('提供商名称', nameInput),
			field('API Key', keyInput),
			h('label', { className: 'auth-toggle' }, [noKeyInput, h('span', '无需 API Key')]),
			keyStatus,
			field('API Base URL', endpointInput),
			field('超时（秒）', timeoutInput),
			h('div', { className: 'actions' }, [
				button('清除密钥', () => {
					clearKey = true;
					markDirty();
					keyInput.value = '';
					updateKeyStatus();
				})
			]),
			modelSection
		);
	}
	const initial = options.read().sources.find((source) => source.id === selectedId);
	original = initial ? clone(initial) : undefined;
	draft = initial ? clone(initial) : undefined;
	// No provider is also a valid initial state.
	if (!selectedId) draft = undefined;
	render();
	const releaseModal = () => {
		cancelReading();
		if (activeProviderModal === modal) activeProviderModal = undefined;
	};
	const closeModal = () => {
		modal?.remove();
		releaseModal();
	};
	const modal: HTMLDivElement | undefined = $modal.simple({
		title: '模型提供商',
		// All dismissals must use the footer's unsaved-draft confirmation.
		maskCloseable: false,
		width: 1000,
		modalStyle: { maxWidth: 'calc(100vw - 32px)', boxSizing: 'border-box' },
		content: root,
		onClose: releaseModal,
		footer: h('div', {}, [
			button('关闭', () => {
				cancelReading();
				if (dirty) confirm('放弃未保存的提供商修改并关闭？', closeModal);
				else closeModal();
			})
		])
	});
	activeProviderModal = modal;
}
