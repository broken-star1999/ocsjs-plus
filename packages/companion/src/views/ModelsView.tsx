/* global GM_getValue, GM_deleteValue */
import type { TargetedEvent } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import {
	getAIAuthMode,
	getAIConfigurationError,
	getAIKeyStorage,
	normalizeAIEndpoint,
	searchAIAnswer,
	validateAIExtraBody
} from '../../../core/src/core/answer-wrapper/ai';
import type { AIModel } from '../../../core/src/core/answer-wrapper/ai';
import { deepSeekCapabilities } from '../../../core/src/core/answer-wrapper/deepseek';
import type { DeepSeekEffort, DeepSeekSettings } from '../../../core/src/core/answer-wrapper/deepseek';
import { supportsMiMoWebSearch } from '../../../core/src/core/answer-wrapper/mimo';
import {
	aiModelKey,
	deleteAIModel,
	deleteAISource,
	resolveAISelection,
	saveAIModel
} from '../../../core/src/core/answer-wrapper/ai-providers';
import type {
	AIConfiguredModel,
	AIProviderSource,
	AIProviderState
} from '../../../core/src/core/answer-wrapper/ai-providers';
import { answerParts } from '../answers';
import { prepareProviderDraft } from '../provider-draft';
import { checkEndpoint, presets, safeHost, Settings } from '../settings';
import { errorMessage } from '../ui';
import { Badge, CheckField, ConfirmState, Field, Icon, PageHeading } from '../components/primitives';

type Preset = (typeof presets)[number];
const effortLabels: Record<DeepSeekEffort, string> = { none: '关闭思考', low: '低', high: '高', max: '最高' };
const mimoSearchLabels = { auto: '按需搜索', force: '强制搜索' };

function safeUrl(input: string): URL | undefined {
	try {
		return new URL(input);
	} catch {
		return undefined;
	}
}

function providerPreset(source: AIProviderSource): Preset {
	const host = safeUrl(source.endpoint)?.hostname;
	return presets.find((preset) => preset.endpoint && host && safeUrl(preset.endpoint)?.hostname === host) || presets[3];
}

export function modelChoices(providers: AIProviderState): [string, string][] {
	return providers.sources.flatMap((source) =>
		source.models
			.filter((model) => model.enabled)
			.map((model) => [aiModelKey(source.id, model.id), `${source.name} · ${model.name}`] as [string, string])
	);
}

function applyProviderUpdate(current: Settings, change: (providers: AIProviderState) => AIProviderState): Settings {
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
}

export interface ModelsViewProps {
	active: boolean;
	settings: Settings;
	onUpdateSettings: (change: (current: Settings) => Settings) => void;
	onAnnounce: (message: string, error?: boolean) => void;
	onConfirm: (state: ConfirmState) => void;
}

interface ModelEditorProps {
	source: AIProviderSource;
	current?: AIConfiguredModel;
	onSave: (model: AIConfiguredModel) => void;
	onCancel: () => void;
	onDelete?: () => void;
	onAnnounce: (message: string, error?: boolean) => void;
}

function ModelEditor({ source, current, onSave, onCancel, onDelete, onAnnounce }: ModelEditorProps) {
	const [modelId, setModelId] = useState(current?.id || '');
	const [name, setName] = useState(current?.name || '');
	const [vision, setVision] = useState(current?.vision || false);
	const [effort, setEffort] = useState<string>(current?.deepSeek?.effort || '');
	const [webSearch, setWebSearch] = useState(current?.deepSeek?.webSearch === true);
	const [mimoSearch, setMimoSearch] = useState<string>(current?.mimoWebSearch || '');
	const [extra, setExtra] = useState(() =>
		current && Object.keys(current.extraBody).length ? JSON.stringify(current.extraBody, null, 2) : ''
	);

	let endpointUrl: URL | undefined;
	try {
		endpointUrl = new URL(normalizeAIEndpoint(source.endpoint));
	} catch {
		endpointUrl = safeUrl(source.endpoint);
	}
	const capabilities = endpointUrl ? deepSeekCapabilities(endpointUrl, modelId) : { thinking: false, webSearch: false };
	const mimoCapable = endpointUrl ? supportsMiMoWebSearch(endpointUrl, modelId) : false;
	const defaultEffort = current?.defaultEffort ? `接口默认（${effortLabels[current.defaultEffort]}）` : '接口默认';
	const levels = current?.effortLevels ?? (['low', 'high', 'max'] as const);

	const handleSubmit = (event: TargetedEvent<HTMLFormElement>) => {
		event.preventDefault();
		try {
			const trimmedId = modelId.trim();
			if (!trimmedId) throw new Error('请填写模型 ID。');
			if (!current && source.models.some((model) => model.id === trimmedId)) throw new Error('这个模型已经添加。');
			const extraBody = validateAIExtraBody(extra.trim() ? JSON.parse(extra) : {});
			const modes: DeepSeekSettings = !capabilities.thinking
				? {}
				: {
						...(effort ? { effort: effort as DeepSeekEffort } : {}),
						...(capabilities.webSearch && webSearch ? { webSearch: true } : {})
				  };
			onSave({
				id: trimmedId,
				name: name.trim() || trimmedId,
				enabled: current?.enabled ?? true,
				vision,
				extraBody,
				...(modes.effort || modes.webSearch ? { deepSeek: modes } : {}),
				...(mimoCapable && (mimoSearch === 'auto' || mimoSearch === 'force') ? { mimoWebSearch: mimoSearch } : {})
			});
		} catch (error) {
			onAnnounce(errorMessage(error), true);
		}
	};

	return (
		<form
			class="editor"
			onSubmit={handleSubmit}
		>
			<h3>{current ? '编辑模型' : '手动添加模型'}</h3>
			<Field label="模型 ID">
				<input
					type="text"
					aria-label="模型 ID"
					required
					readOnly={Boolean(current)}
					placeholder="例如 deepseek-flash"
					value={modelId}
					onInput={(event) => setModelId(event.currentTarget.value)}
				/>
			</Field>
			<Field label="显示名称">
				<input
					type="text"
					aria-label="显示名称"
					placeholder="留空时显示模型 ID"
					value={name}
					onInput={(event) => setName(event.currentTarget.value)}
				/>
			</Field>
			<CheckField
				label="允许图片输入"
				checked={vision}
				onChange={setVision}
			/>
			<div
				class="model-settings deepseek-settings"
				hidden={!capabilities.thinking}
			>
				<h3>DeepSeek 模型设置</h3>
				<Field label="思考强度">
					<select
						aria-label="思考强度"
						value={effort}
						onChange={(event) => setEffort(event.currentTarget.value)}
					>
						<option value="">{defaultEffort}</option>
						<option value="none">{effortLabels.none}</option>
						{levels.map((level) => (
							<option
								key={level}
								value={level}
							>
								{effortLabels[level]}
							</option>
						))}
					</select>
				</Field>
				{capabilities.webSearch && (
					<>
						<CheckField
							label="联网搜索"
							checked={webSearch}
							onChange={setWebSearch}
						/>
						{webSearch && (
							<p class="muted">
								{effort === 'none'
									? '当前为普通联网搜索，由模型按题目决定是否搜索。'
									: '当前为深度思考搜索，模型可分多步搜索和阅读网页。'}
							</p>
						)}
					</>
				)}
			</div>
			<div
				class="model-settings mimo-settings"
				hidden={!mimoCapable}
			>
				<h3>MiMo 联网设置</h3>
				<Field
					label="联网搜索"
					hint="需先在小米控制台开通联网服务插件。"
				>
					<select
						aria-label="联网搜索"
						disabled={!mimoCapable}
						value={mimoSearch}
						onChange={(event) => setMimoSearch(event.currentTarget.value)}
					>
						<option value="">关闭</option>
						<option value="auto">{mimoSearchLabels.auto}</option>
						<option value="force">{mimoSearchLabels.force}</option>
					</select>
				</Field>
			</div>
			<Field
				label="额外请求参数"
				hint="使用 JSON 对象填写，可以留空。"
			>
				<textarea
					aria-label="额外请求参数"
					rows={3}
					placeholder='{ "temperature": 0.3 }'
					value={extra}
					onInput={(event) => setExtra(event.currentTarget.value)}
				/>
			</Field>
			<div class="actions">
				<button
					type="submit"
					class="primary"
				>
					保存模型
				</button>
				<button
					type="button"
					class="quiet"
					onClick={onCancel}
				>
					取消
				</button>
			</div>
			{onDelete && (
				<button
					type="button"
					class="danger"
					onClick={onDelete}
				>
					删除模型
				</button>
			)}
		</form>
	);
}

interface ProviderEditorProps {
	active: boolean;
	updateProviders: (change: (providers: AIProviderState) => AIProviderState) => void;
	source?: AIProviderSource;
	draftId: string;
	draftPreset?: Preset;
	onPersist: (next: AIProviderSource, catalog?: AIModel[]) => void;
	onClose: () => void;
	onAnnounce: (message: string, error?: boolean) => void;
}

function ProviderEditor({
	active,
	updateProviders,
	source,
	draftId,
	draftPreset,
	onPersist,
	onClose,
	onAnnounce
}: ProviderEditorProps) {
	const preset = draftPreset || (source ? providerPreset(source) : presets[3]);
	const formRef = useRef<HTMLFormElement>(null);
	const [name, setName] = useState(source?.name || preset.label);
	const [endpoint, setEndpoint] = useState(source?.endpoint || preset.endpoint);
	const [timeout, setTimeoutVal] = useState(String(source?.timeoutSeconds ?? (preset.id === 'deepseek' ? 60 : 30)));
	const [apiKey, setApiKey] = useState('');
	const [reveal, setReveal] = useState(false);
	const [noAuth, setNoAuth] = useState(source?.authMode === 'none');
	const [pending, setPending] = useState(false);
	const [fetching, setFetching] = useState(false);
	const request = useRef<AbortController | null>(null);
	const cancelPending = () => {
		if (!request.current) return;
		request.current.abort();
		request.current = null;
		setPending(false);
		setFetching(false);
	};
	useLayoutEffect(() => {
		if (!active) {
			cancelPending();
			setReveal(false);
		}
		return () => request.current?.abort();
	}, [active]);

	const storedKey = Boolean(source && GM_getValue(getAIKeyStorage(source.endpoint, source.id), ''));
	let normalizedPreview = '';
	try {
		normalizedPreview = endpoint.trim() ? normalizeAIEndpoint(endpoint.trim()) : '';
	} catch {
		normalizedPreview = '';
	}
	const endpointChanged = Boolean(source && normalizedPreview && normalizedPreview !== source.endpoint);

	let mandatoryAuth = preset.id !== 'custom';
	try {
		mandatoryAuth = getAIAuthMode({ endpoint, authMode: 'none' }) === 'api-key';
	} catch {
		/* Validated on save */
	}
	const effectiveNoAuth = mandatoryAuth ? false : noAuth;

	const persist = async (fetchCatalog: boolean) => {
		if (!active || request.current) return;
		const controller = new AbortController();
		request.current = controller;
		setPending(true);
		setFetching(fetchCatalog);
		try {
			const url = normalizeAIEndpoint(checkEndpoint(endpoint).href);
			const authMode = getAIAuthMode({ endpoint: url, authMode: effectiveNoAuth ? 'none' : 'api-key' });
			const trimmedName = name.trim();
			const timeoutSeconds = Number(timeout);
			if (!trimmedName || !Number.isInteger(timeoutSeconds) || timeoutSeconds < 10 || timeoutSeconds > 180) {
				throw new Error('请填写名称与单次超时时间。');
			}
			const next: AIProviderSource = {
				id: draftId,
				name: trimmedName,
				preset: preset.id === 'custom' ? 'openai' : preset.id,
				endpoint: url,
				authMode,
				timeoutSeconds,
				models: [],
				catalog: []
			};
			const { list, commit } = await prepareProviderDraft(source, next, apiKey, fetchCatalog, controller.signal);
			if (controller.signal.aborted) return;
			commit(updateProviders);
			onPersist(next, list);
			if (list) {
				onAnnounce(`已读取 ${list.length} 个模型。`);
			} else {
				onAnnounce(
					source && source.endpoint !== url && !apiKey.trim() && authMode === 'api-key'
						? '提供商已保存。接口地址已变更，请填写新地址对应的 API Key。'
						: '提供商已保存。'
				);
			}
			setApiKey('');
			setReveal(false);
		} catch (error) {
			if (!controller.signal.aborted) onAnnounce('本次修改未保存。' + errorMessage(error), true);
		} finally {
			if (request.current === controller && !controller.signal.aborted) {
				request.current = null;
				setPending(false);
				setFetching(false);
			}
		}
	};

	const handleSubmit = (event: TargetedEvent<HTMLFormElement>) => {
		event.preventDefault();
		persist(false);
	};

	// Cancel after the field has read the native value. A capture-phase render can restore the previous value.
	return (
		<form
			ref={formRef}
			class="editor"
			onInput={cancelPending}
			onSubmit={handleSubmit}
		>
			<h3>{source ? '接口设置' : `添加 ${preset.label}`}</h3>
			<Field label="提供商名称">
				<input
					type="text"
					aria-label="提供商名称"
					required
					placeholder="显示名称"
					value={name}
					onInput={(event) => setName(event.currentTarget.value)}
				/>
			</Field>
			<Field
				label="API 地址"
				hint="可输入 Base URL 或完整的 Chat Completions 地址。"
			>
				<input
					type="url"
					aria-label="API 地址"
					required
					placeholder="https://example.com/v1"
					value={endpoint}
					onInput={(event) => setEndpoint(event.currentTarget.value)}
				/>
			</Field>
			<div class="with-action">
				<Field
					label="API Key"
					hint={
						endpointChanged && storedKey
							? '接口地址已变更，保存后旧地址密钥会被清除，如需鉴权请填写新 API Key。'
							: undefined
					}
				>
					<input
						type={(reveal ? 'text' : 'password') as 'text'}
						aria-label="API Key"
						autocomplete="new-password"
						disabled={effectiveNoAuth}
						placeholder={storedKey && !endpointChanged ? '已保存密钥，留空保留' : '粘贴 API Key'}
						value={apiKey}
						onInput={(event) => setApiKey(event.currentTarget.value)}
					/>
				</Field>
				<button
					type="button"
					class="quiet"
					disabled={effectiveNoAuth}
					onClick={() => setReveal((prev) => !prev)}
				>
					{reveal ? '隐藏' : '显示'}
				</button>
			</div>
			<div class="settings-line">
				<CheckField
					label="无需 API Key"
					hint={
						effectiveNoAuth && storedKey
							? '保存后会清除原密钥。此接口的请求将不携带密钥。'
							: '用于本机或无需鉴权的兼容接口。'
					}
					checked={effectiveNoAuth}
					disabled={mandatoryAuth}
					onChange={(value) => {
						cancelPending();
						setReveal(false);
						setNoAuth(value);
					}}
				/>
				<Field label="单次超时（秒）">
					<input
						type="number"
						aria-label="单次超时（秒）"
						min={10}
						max={180}
						value={timeout}
						onInput={(event) => setTimeoutVal(event.currentTarget.value)}
					/>
				</Field>
			</div>
			<div class="actions">
				<button
					type="button"
					class="primary"
					disabled={pending}
					onClick={() => {
						if (formRef.current?.reportValidity()) persist(true);
					}}
				>
					{fetching ? '正在读取…' : '保存并读取模型'}
				</button>
				<button
					type="submit"
					class="secondary"
					title="只保存提供商设置，不读取模型列表"
					disabled={pending}
				>
					保存
				</button>
				<button
					type="button"
					class="quiet"
					onClick={() => {
						cancelPending();
						onClose();
					}}
				>
					{source ? '收起' : '取消'}
				</button>
			</div>
		</form>
	);
}

function ModelCatalog({ available, onAdd }: { available: AIModel[]; onAdd: (model: AIModel) => void }) {
	const [query, setQuery] = useState('');
	const normalized = query.trim().toLowerCase();
	const matches = available.filter((model) => `${model.name} ${model.id}`.toLowerCase().includes(normalized));

	return (
		<>
			<Field label="可添加的模型">
				<input
					type="search"
					aria-label="筛选模型"
					placeholder="按模型名称或 ID 筛选"
					value={query}
					onInput={(event) => setQuery(event.currentTarget.value)}
				/>
			</Field>
			<div class="catalog">
				{matches.slice(0, 25).map((model) => (
					<div
						key={model.id}
						class="model-row"
					>
						<div class="grow ellipsis">{model.name}</div>
						<button
							type="button"
							class="secondary"
							onClick={() => onAdd(model)}
						>
							添加
						</button>
					</div>
				))}
				{!matches.length && <p class="muted">没有找到匹配的模型。</p>}
				{matches.length > 25 && <p class="muted">显示前 25 项，可通过模型 ID 缩小范围。</p>}
			</div>
		</>
	);
}

export function ModelsView({ active, settings, onUpdateSettings, onAnnounce, onConfirm }: ModelsViewProps) {
	const [editor, setEditor] = useState<{ id: string; preset?: Preset } | undefined>(undefined);
	const [editingModel, setEditingModel] = useState<string | undefined>(undefined);
	const [pickerOpen, setPickerOpen] = useState(false);
	const [catalogs, setCatalogs] = useState<Record<string, AIModel[]>>({});
	const [testing, setTesting] = useState<Set<string>>(() => new Set());

	const updateProviders = (change: (providers: AIProviderState) => AIProviderState) => {
		onUpdateSettings((current) => applyProviderUpdate(current, change));
	};

	const openEditor = (next?: { id: string; preset?: Preset }) => {
		setEditor(next);
		setEditingModel(undefined);
		setPickerOpen(false);
	};

	const handleTest = async (source: AIProviderSource, model: AIConfiguredModel) => {
		const key = aiModelKey(source.id, model.id);
		const searchProvider = model.mimoWebSearch ? 'MiMo' : model.deepSeek?.webSearch ? 'DeepSeek' : '';
		if (testing.has(key)) return;
		setTesting((prev) => new Set(prev).add(key));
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
				onAnnounce(`${searchProvider} 联网成功，接口返回 ${search.sources.length} 个来源。`);
				return;
			}
			if (answer !== 'B') throw new Error(`接口可连通，测试题返回 ${answer || '空答案'}，预期 B。`);
			onAnnounce(`${model.name} 连通，测试题答对了。`);
		} catch (error) {
			onAnnounce(errorMessage(error), true);
		} finally {
			setTesting((prev) => {
				const next = new Set(prev);
				next.delete(key);
				return next;
			});
		}
	};

	const sources = settings.providers.sources;
	const adding = Boolean(editor?.preset && !sources.some((source) => source.id === editor?.id));
	const enabledCount = modelChoices(settings.providers).length;

	return (
		<div class="stack">
			<PageHeading
				title="模型提供商"
				info={
					sources.length
						? `${sources.length} 个提供商 · ${enabledCount} 个模型已启用`
						: '选择提供商，连接自己的模型接口。'
				}
				action={
					sources.length && !adding ? (
						<button
							type="button"
							class="secondary"
							aria-expanded={pickerOpen}
							onClick={() => {
								setPickerOpen((prev) => {
									const next = !prev;
									if (next) {
										setEditor(undefined);
										setEditingModel(undefined);
									}
									return next;
								});
							}}
						>
							<Icon name="plus" />
							{pickerOpen ? '收起选择' : '添加提供商'}
						</button>
					) : undefined
				}
			/>

			{(!sources.length || pickerOpen) && !adding && (
				<div class="presets">
					{presets.map((preset) => (
						<button
							key={preset.id}
							type="button"
							class="preset"
							aria-label={`添加 ${preset.label} 提供商`}
							onClick={() => openEditor({ id: crypto.randomUUID(), preset })}
						>
							<span class={`provider-mark ${preset.id}`}>{preset.glyph}</span>
							{preset.label}
						</button>
					))}
				</div>
			)}

			{adding && editor && (
				<ProviderEditor
					key={editor.id}
					active={active}
					updateProviders={updateProviders}
					draftId={editor.id}
					draftPreset={editor.preset}
					onPersist={(next, list) => {
						setEditor({ id: next.id });
						if (list) setCatalogs((prev) => ({ ...prev, [next.id]: list }));
					}}
					onClose={() => openEditor(undefined)}
					onAnnounce={onAnnounce}
				/>
			)}

			{sources.map((source) => {
				const preset = providerPreset(source);
				const isOpen = editor?.id === source.id;
				const enabled = source.models.filter((model) => model.enabled).length;
				const available = (catalogs[source.id] || []).filter(
					(model) => !source.models.some((existing) => existing.id === model.id)
				);

				return (
					<article
						key={source.id}
						class="card provider-card"
					>
						<div class="provider-row">
							<span class={`provider-mark ${preset.id}`}>{preset.glyph}</span>
							<div class="grow">
								<h3>{source.name}</h3>
								<small class="muted ellipsis">{safeHost(source.endpoint)}</small>
							</div>
							<Badge
								text={`已启用 ${enabled} 个`}
								state={enabled ? 'positive' : ''}
							/>
							<button
								type="button"
								class="quiet"
								aria-expanded={isOpen}
								onClick={() => openEditor(isOpen ? undefined : { id: source.id })}
							>
								{isOpen ? '收起' : '设置'}
							</button>
						</div>

						{source.models.map((model) => {
							const details = [
								model.vision ? '图片输入' : '',
								model.deepSeek?.webSearch ? '联网搜索' : '',
								model.mimoWebSearch ? mimoSearchLabels[model.mimoWebSearch] : '',
								model.deepSeek?.effort ? `思考：${effortLabels[model.deepSeek.effort]}` : ''
							]
								.filter(Boolean)
								.join(' · ');
							const key = aiModelKey(source.id, model.id);
							const isTesting = testing.has(key);
							const testLabel = model.deepSeek?.webSearch || model.mimoWebSearch ? '测试联网' : '测试';

							return (
								<div
									key={model.id}
									class="model-item"
								>
									<div class="model-row">
										<CheckField
											label={model.name}
											checked={model.enabled}
											hint={details || undefined}
											onChange={(checked) =>
												updateProviders((state) => saveAIModel(state, source.id, { ...model, enabled: checked }))
											}
										/>
										<button
											type="button"
											class="quiet"
											disabled={isTesting}
											onClick={() => {
												handleTest(source, model);
											}}
										>
											{isTesting ? '测试中…' : testLabel}
										</button>
										<button
											type="button"
											class="quiet"
											onClick={() => {
												setEditor({ id: source.id });
												setEditingModel(model.id);
											}}
										>
											编辑
										</button>
									</div>
									{isOpen && editingModel === model.id && (
										<ModelEditor
											key={model.id}
											source={source}
											current={model}
											onSave={(saved) => {
												updateProviders((state) => saveAIModel(state, source.id, saved));
												setEditingModel(undefined);
												onAnnounce('模型已保存。');
											}}
											onCancel={() => setEditingModel(undefined)}
											onDelete={() => {
												updateProviders((state) => deleteAIModel(state, source.id, model.id));
												setEditingModel(undefined);
											}}
											onAnnounce={onAnnounce}
										/>
									)}
								</div>
							);
						})}

						{isOpen && (
							<>
								<div hidden={editingModel !== undefined}>
									<ProviderEditor
										key={source.id + ':' + source.endpoint}
										active={active && editingModel === undefined}
										updateProviders={updateProviders}
										source={source}
										draftId={source.id}
										onPersist={(next, list) => {
											const changed = source.endpoint !== next.endpoint;
											if (list) setCatalogs((prev) => ({ ...prev, [next.id]: list }));
											else if (changed) {
												setCatalogs((prev) => {
													const copy = { ...prev };
													delete copy[next.id];
													return copy;
												});
											}
										}}
										onClose={() => openEditor(undefined)}
										onAnnounce={onAnnounce}
									/>
								</div>

								<div class="actions">
									<button
										type="button"
										class="secondary"
										onClick={() => setEditingModel('')}
									>
										手动添加模型
									</button>
									<button
										type="button"
										class="danger"
										onClick={() =>
											onConfirm({
												title: '移除提供商',
												message: `移除 ${source.name} 及它的模型设置？已保存的本机 API Key 也会一并清除。`,
												confirmLabel: '确认移除',
												danger: true,
												onConfirm: () => {
													GM_deleteValue(getAIKeyStorage(source.endpoint, source.id));
													updateProviders((state) => deleteAISource(state, source.id));
													setCatalogs((prev) => {
														const copy = { ...prev };
														delete copy[source.id];
														return copy;
													});
													openEditor(undefined);
												}
											})
										}
									>
										移除提供商
									</button>
								</div>

								{editingModel === '' && (
									<ModelEditor
										key="new-model"
										source={source}
										onSave={(saved) => {
											updateProviders((state) => saveAIModel(state, source.id, saved));
											setEditingModel(undefined);
											onAnnounce('模型已保存。');
										}}
										onCancel={() => setEditingModel(undefined)}
										onAnnounce={onAnnounce}
									/>
								)}

								{available.length > 0 && (
									<ModelCatalog
										available={available}
										onAdd={(model) => {
											updateProviders((state) =>
												saveAIModel(state, source.id, {
													...model,
													enabled: true,
													vision: model.vision === true,
													extraBody: {}
												})
											);
											onAnnounce(`${model.name} 已添加。`);
										}}
									/>
								)}
							</>
						)}
					</article>
				);
			})}
		</div>
	);
}
