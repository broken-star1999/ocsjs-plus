/* global GM_getValue, GM_setValue, GM_deleteValue */
import {
	getAIAuthMode,
	getAIConfigurationError,
	getAIKeyStorage,
	listAIModels,
	normalizeAIEndpoint,
	searchAIAnswer,
	validateAIExtraBody
} from '../../core/src/core/answer-wrapper/ai';
import type { AIModel } from '../../core/src/core/answer-wrapper/ai';
import { deepSeekCapabilities } from '../../core/src/core/answer-wrapper/deepseek';
import type { DeepSeekEffort, DeepSeekSettings } from '../../core/src/core/answer-wrapper/deepseek';
import { supportsMiMoWebSearch } from '../../core/src/core/answer-wrapper/mimo';
import {
	aiModelKey,
	deleteAIModel,
	deleteAISource,
	resolveAISelection,
	saveAIModel,
	saveAISource
} from '../../core/src/core/answer-wrapper/ai-providers';
import type {
	AIConfiguredModel,
	AIProviderSource,
	AIProviderState
} from '../../core/src/core/answer-wrapper/ai-providers';
import { answerParts } from './answers';
import { Settings, checkEndpoint, presets, updateSettings } from './settings';
import {
	ViewContext,
	area,
	badge,
	button,
	check,
	el,
	errorMessage,
	field,
	input,
	numberInput,
	pageHeading,
	select
} from './ui';

type Preset = (typeof presets)[number];
const effortLabels: Record<DeepSeekEffort, string> = { none: '关闭思考', low: '低', high: '高', max: '最高' };
const mimoSearchLabels = { auto: '按需搜索', force: '强制搜索' };

function providerPreset(source: AIProviderSource): Preset {
	return (
		presets.find((preset) => {
			return preset.endpoint && new URL(preset.endpoint).hostname === new URL(source.endpoint).hostname;
		}) || presets[3]
	);
}

export function modelChoices(providers: AIProviderState): [string, string][] {
	return providers.sources.flatMap((source) =>
		source.models
			.filter((model) => model.enabled)
			.map((model) => [aiModelKey(source.id, model.id), `${source.name} · ${model.name}`] as [string, string])
	);
}

function updateProviders(change: (providers: AIProviderState) => AIProviderState) {
	updateSettings((current) => {
		const providers = change(current.providers);
		const options = modelChoices(providers);
		const keys = new Set(options.map(([key]) => key));
		return {
			...current,
			providers: {
				...providers,
				selection: keys.has(providers.selection) ? providers.selection : options[0]?.[0] || ''
			},
			participants: current.participants.filter((entry) => keys.has(entry.key)),
			summary: keys.has(current.summary) ? current.summary : '',
			subjectiveModel: keys.has(current.subjectiveModel) ? current.subjectiveModel : ''
		};
	});
}

export function createModelsView(ctx: ViewContext) {
	let editor: { id: string; preset?: Preset } | undefined;
	let editingModel: string | undefined;
	let pickerOpen = false;
	const catalogs: Record<string, AIModel[]> = {};
	let pending = false;
	const testing = new Set<string>();
	const go = (next?: typeof editor) => {
		editor = next;
		editingModel = undefined;
		pickerOpen = false;
		ctx.refresh();
	};

	async function test(source: AIProviderSource, model: AIConfiguredModel, trigger: HTMLButtonElement) {
		const key = aiModelKey(source.id, model.id);
		const searchProvider = model.mimoWebSearch ? 'MiMo' : model.deepSeek?.webSearch ? 'DeepSeek' : '';
		if (testing.has(key)) return;
		testing.add(key);
		trigger.disabled = true;
		trigger.textContent = '测试中…';
		try {
			const state = { sources: [{ ...source, models: [{ ...model, enabled: true }] }], selection: key };
			const config = resolveAISelection(state)!;
			const warning = getAIConfigurationError(config);
			if (warning) throw new Error(warning);
			const question = searchProvider
				? { type: 'unknown', title: `请联网查询 ${searchProvider} 官方 API 更新日志中最新一条的日期和标题。` }
				: { title: '1 + 1 = ?', options: '1\n2\n3', type: 'single', option_count: 3 };
			const result = await searchAIAnswer(config, question, 20_000);
			const answer = answerParts(result)[0];
			if (result.error) throw new Error(result.error);
			if (searchProvider) {
				const search = result.ai?.webSearch;
				if (search?.status === 'failed') throw new Error('模型联网搜索失败。');
				if (search?.status !== 'used') throw new Error('模型已回复，本次没有触发联网。');
				ctx.announce(`${searchProvider} 联网成功，接口返回 ${search.sources.length} 个来源。`);
				return;
			}
			if (answer !== 'B') throw new Error(`接口可连通，测试题返回 ${answer || '空答案'}，预期 B。`);
			ctx.announce(`${model.name} 连通，测试题答对了。`);
		} catch (error) {
			ctx.announce(errorMessage(error), true);
		} finally {
			testing.delete(key);
			trigger.disabled = false;
			trigger.textContent = searchProvider ? '测试联网' : '测试';
		}
	}

	function modelEditor(source: AIProviderSource, current?: AIConfiguredModel) {
		const id = input(current?.id || '', '例如 deepseek-flash');
		id.required = true;
		id.readOnly = Boolean(current);
		const name = input(current?.name || '', '留空时显示模型 ID');
		const vision = check('允许图片输入', current?.vision || false);
		const defaultEffort = current?.defaultEffort ? `接口默认（${effortLabels[current.defaultEffort]}）` : '接口默认';
		const levels = current?.effortLevels ?? (['low', 'high', 'max'] as const);
		const effort = select(
			[
				['', defaultEffort],
				['none', effortLabels.none],
				...levels.map((level) => [level, effortLabels[level]] as [string, string])
			],
			current?.deepSeek?.effort || ''
		);
		const web = check('联网搜索', current?.deepSeek?.webSearch === true);
		const webMode = el('p', 'muted');
		const deepSeek = el(
			'div',
			'model-settings deepseek-settings',
			el('h3', '', 'DeepSeek 模型设置'),
			field('思考强度', effort),
			web.view,
			webMode
		);
		const mimoSearch = select(
			[
				['', '关闭'],
				['auto', mimoSearchLabels.auto],
				['force', mimoSearchLabels.force]
			],
			current?.mimoWebSearch || ''
		);
		const mimo = el(
			'div',
			'model-settings mimo-settings',
			el('h3', '', 'MiMo 联网设置'),
			field('联网搜索', mimoSearch, '需先在小米控制台开通联网服务插件。')
		);
		const endpoint = new URL(normalizeAIEndpoint(source.endpoint));
		function updateCapabilities() {
			const capabilities = deepSeekCapabilities(endpoint, id.value);
			deepSeek.hidden = !capabilities.thinking;
			web.view.hidden = !capabilities.webSearch;
			web.control.disabled = !capabilities.webSearch;
			webMode.hidden = !capabilities.webSearch || !web.control.checked;
			webMode.textContent =
				effort.value === 'none'
					? '当前为普通联网搜索，由模型按题目决定是否搜索。'
					: '当前为深度思考搜索，模型可分多步搜索和阅读网页。';
			mimoSearch.disabled = mimo.hidden = !supportsMiMoWebSearch(endpoint, id.value);
		}
		id.oninput = effort.onchange = web.control.onchange = updateCapabilities;
		updateCapabilities();
		const extra = area(
			current && Object.keys(current.extraBody).length ? JSON.stringify(current.extraBody, null, 2) : '',
			'{ "temperature": 0.3 }'
		);
		const editor = el(
			'form',
			'editor',
			el('h3', '', current ? '编辑模型' : '手动添加模型'),
			field('模型 ID', id),
			field('显示名称', name),
			vision.view,
			deepSeek,
			mimo,
			field('额外请求参数', extra, '使用 JSON 对象填写，可以留空。')
		);
		const save = button('保存模型', 'primary');
		save.type = 'submit';
		editor.append(
			el(
				'div',
				'actions',
				save,
				button('取消', 'quiet', () => {
					editingModel = undefined;
					ctx.refresh();
				})
			)
		);
		editor.onsubmit = (event) => {
			event.preventDefault();
			try {
				const modelId = id.value.trim();
				if (!modelId) throw new Error('请填写模型 ID。');
				if (!current && source.models.some((model) => model.id === modelId)) throw new Error('这个模型已经添加。');
				const extraBody = validateAIExtraBody(extra.value.trim() ? JSON.parse(extra.value) : {});
				const modes: DeepSeekSettings = deepSeek.hidden
					? {}
					: {
							...(effort.value ? { effort: effort.value as DeepSeekEffort } : {}),
							...(!web.control.disabled && web.control.checked ? { webSearch: true } : {})
					  };
				const searchMode = mimoSearch.value;
				updateProviders((state) =>
					saveAIModel(state, source.id, {
						id: modelId,
						name: name.value.trim() || modelId,
						enabled: current?.enabled ?? true,
						vision: vision.control.checked,
						extraBody,
						...(modes.effort || modes.webSearch ? { deepSeek: modes } : {}),
						...(!mimoSearch.disabled && (searchMode === 'auto' || searchMode === 'force')
							? { mimoWebSearch: searchMode }
							: {})
					})
				);
				editingModel = undefined;
				ctx.refresh();
				ctx.announce('模型已保存。');
			} catch (error) {
				ctx.announce(errorMessage(error), true);
			}
		};
		return editor;
	}

	function providerEditor(source: AIProviderSource | undefined, draft: NonNullable<typeof editor>) {
		const preset = draft.preset || (source ? providerPreset(source) : presets[3]);
		const name = input(source?.name || preset.label, '显示名称');
		name.required = true;
		const endpoint = input(source?.endpoint || preset.endpoint, 'https://example.com/v1', 'url');
		endpoint.required = true;
		const timeout = numberInput(source?.timeoutSeconds ?? (preset.id === 'deepseek' ? 60 : 30), 10, 180);
		const stored = source && GM_getValue(getAIKeyStorage(source.endpoint, source.id), '');
		const key = input('', stored ? '已保存密钥，留空保留' : '粘贴 API Key', 'password');
		key.autocomplete = 'new-password';
		const noAuth = check('无需 API Key', source?.authMode === 'none', '用于本机或无需鉴权的兼容接口。');
		const reveal = button('显示', 'quiet', () => {
			key.type = key.type === 'password' ? 'text' : 'password';
			reveal.textContent = key.type === 'password' ? '显示' : '隐藏';
		});
		function syncAuth() {
			let mandatory = preset.id !== 'custom';
			try {
				mandatory = getAIAuthMode({ endpoint: endpoint.value, authMode: 'none' }) === 'api-key';
			} catch {
				/* The URL is validated on save. */
			}
			if (mandatory) noAuth.control.checked = false;
			noAuth.control.disabled = mandatory;
			key.disabled = reveal.disabled = noAuth.control.checked;
		}
		endpoint.oninput = noAuth.control.onchange = syncAuth;
		syncAuth();
		const form = el(
			'form',
			'editor',
			el('h3', '', source ? '接口设置' : `添加 ${preset.label}`),
			field('提供商名称', name),
			field('API 地址', endpoint, '可输入 Base URL 或完整的 Chat Completions 地址。'),
			el('div', 'with-action', field('API Key', key), reveal),
			el('div', 'settings-line', noAuth.view, field('单次超时（秒）', timeout))
		);
		const save = button('保存', 'secondary');
		save.type = 'submit';
		const discover = button('保存并读取模型', 'primary', () => {
			if (form.reportValidity()) persist(true);
		});
		form.append(
			el(
				'div',
				'actions',
				discover,
				save,
				button(source ? '收起' : '取消', 'quiet', () => go())
			)
		);
		form.onsubmit = (event) => {
			event.preventDefault();
			persist(false);
		};
		async function persist(fetchCatalog: boolean) {
			if (pending) return;
			pending = save.disabled = discover.disabled = true;
			try {
				const url = normalizeAIEndpoint(checkEndpoint(endpoint.value).href);
				const authMode = getAIAuthMode({ endpoint: url, authMode: noAuth.control.checked ? 'none' : 'api-key' });
				const value = name.value.trim();
				if (!value || !Number.isInteger(timeout.valueAsNumber)) throw new Error('请填写名称与单次超时时间。');
				const next: AIProviderSource = {
					id: draft.id,
					name: value,
					preset: preset.id === 'custom' ? 'openai' : preset.id,
					endpoint: url,
					authMode,
					timeoutSeconds: timeout.valueAsNumber,
					models: source?.models || [],
					catalog: []
				};
				const storage = getAIKeyStorage(url, next.id);
				if (authMode === 'none') GM_deleteValue(storage);
				else if (key.value.trim()) GM_setValue(storage, key.value.trim());
				updateProviders((state) => saveAISource(state, next));
				if (fetchCatalog) {
					discover.textContent = '正在读取…';
					catalogs[next.id] = await listAIModels(url, next.id, authMode);
					ctx.announce(`已读取 ${catalogs[next.id].length} 个模型。`);
				} else {
					ctx.announce('提供商已保存。');
					if (source?.endpoint !== url) delete catalogs[next.id];
				}
			} catch (error) {
				ctx.announce(errorMessage(error), true);
			} finally {
				pending = false;
				ctx.refresh();
			}
		}
		return form;
	}

	function providerCard(source: AIProviderSource) {
		const preset = providerPreset(source);
		const isOpen = editor?.id === source.id;
		const enabled = source.models.filter((m) => m.enabled).length;
		const open = button(isOpen ? '收起' : '设置', 'quiet', () => go(isOpen ? undefined : { id: source.id }));
		open.setAttribute('aria-expanded', String(isOpen));
		const card = el(
			'article',
			'card provider-card',
			el(
				'div',
				'provider-row',
				el('span', `provider-mark ${preset.id}`, preset.glyph),
				el('div', 'grow', el('h3', '', source.name), el('small', 'muted ellipsis', new URL(source.endpoint).host)),
				badge(`已启用 ${enabled} 个`, enabled ? 'positive' : ''),
				open
			)
		);
		for (const model of source.models) {
			const details = [
				model.vision ? '图片输入' : '',
				model.deepSeek?.webSearch ? '联网搜索' : '',
				model.mimoWebSearch ? mimoSearchLabels[model.mimoWebSearch] : '',
				model.deepSeek?.effort ? `思考：${effortLabels[model.deepSeek.effort]}` : ''
			]
				.filter(Boolean)
				.join(' · ');
			const toggle = check(model.name, model.enabled, details || undefined);
			toggle.control.onchange = () => {
				updateProviders((state) => saveAIModel(state, source.id, { ...model, enabled: toggle.control.checked }));
				ctx.refresh();
			};
			const key = aiModelKey(source.id, model.id);
			const testLabel = model.deepSeek?.webSearch || model.mimoWebSearch ? '测试联网' : '测试';
			const testBtn = button(testing.has(key) ? '测试中…' : testLabel, 'quiet', (event) =>
				test(source, model, event.currentTarget as HTMLButtonElement)
			);
			testBtn.disabled = testing.has(key);
			card.append(
				el(
					'div',
					'model-row',
					toggle.view,
					testBtn,
					button('编辑', 'quiet', () => {
						editor = { id: source.id };
						editingModel = model.id;
						ctx.refresh();
					})
				)
			);
			if (isOpen && editingModel === model.id) {
				const edit = modelEditor(source, model);
				edit.append(
					button('删除模型', 'danger', () => {
						updateProviders((state) => deleteAIModel(state, source.id, model.id));
						editingModel = undefined;
						ctx.refresh();
					})
				);
				card.append(edit);
			}
		}
		if (!isOpen) return card;
		if (editingModel === undefined) card.append(providerEditor(source, editor!));
		card.append(
			el(
				'div',
				'actions',
				button('手动添加模型', 'secondary', () => {
					editingModel = '';
					ctx.refresh();
				}),
				button('移除提供商', 'danger', () => {
					if (!confirm(`移除 ${source.name} 及它的模型设置？`)) return;
					GM_deleteValue(getAIKeyStorage(source.endpoint, source.id));
					updateProviders((state) => deleteAISource(state, source.id));
					delete catalogs[source.id];
					go();
				})
			)
		);
		if (editingModel === '') card.append(modelEditor(source));
		const available = (catalogs[source.id] || []).filter(
			(model) => !source.models.some((existing) => existing.id === model.id)
		);
		if (available.length) {
			const results = el('div', 'catalog');
			const filter = input('', '按模型名称或 ID 筛选', 'search');
			filter.setAttribute('aria-label', '筛选模型');
			const render = () => {
				results.replaceChildren();
				const query = filter.value.trim().toLowerCase();
				const matches = available.filter((model) => `${model.name} ${model.id}`.toLowerCase().includes(query));
				for (const model of matches.slice(0, 25)) {
					results.append(
						el(
							'div',
							'model-row',
							el('div', 'grow ellipsis', model.name),
							button('添加', 'secondary', () => {
								updateProviders((state) =>
									saveAIModel(state, source.id, {
										...model,
										enabled: true,
										vision: model.vision === true,
										extraBody: {}
									})
								);
								ctx.refresh();
								ctx.announce(`${model.name} 已添加。`);
							})
						)
					);
				}
				if (!matches.length) results.append(el('p', 'muted', '没有找到匹配的模型。'));
				if (matches.length > 25) results.append(el('p', 'muted', '显示前 25 项，可通过模型 ID 缩小范围。'));
			};
			filter.oninput = render;
			render();
			card.append(field('可添加的模型', filter), results);
		}
		return card;
	}

	return (settings: Settings) => {
		const sources = settings.providers.sources;
		const adding = Boolean(editor?.preset && !sources.some((source) => source.id === editor?.id));
		const add = button(
			pickerOpen ? '收起选择' : '添加提供商',
			'secondary',
			() => {
				pickerOpen = !pickerOpen;
				if (pickerOpen) {
					editor = undefined;
					editingModel = undefined;
				}
				ctx.refresh();
			},
			'plus'
		);
		add.setAttribute('aria-expanded', String(pickerOpen));
		const list = el(
			'div',
			'stack',
			pageHeading(
				'模型提供商',
				sources.length
					? `${sources.length} 个提供商 · ${modelChoices(settings.providers).length} 个模型已启用`
					: '选择提供商，连接自己的模型接口。',
				sources.length && !adding ? add : undefined
			)
		);
		if ((!sources.length || pickerOpen) && !adding) {
			list.append(
				el(
					'div',
					'presets',
					...presets.map((preset) => {
						const pick = button(preset.label, 'preset', () => go({ id: crypto.randomUUID(), preset }));
						pick.prepend(el('span', `provider-mark ${preset.id}`, preset.glyph));
						pick.setAttribute('aria-label', `添加 ${preset.label} 提供商`);
						return pick;
					})
				)
			);
		}
		if (adding && editor) {
			list.append(providerEditor(undefined, editor));
		}
		for (const source of sources) list.append(providerCard(source));
		return list;
	};
}
