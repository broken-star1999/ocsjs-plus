import type { RefObject } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { createOCSConfig, mergeOCSConfig } from '../bridge';
import { sourceReadiness } from '../answers';
import type { JobRecord } from '../jobs';
import { Connection, pairingSecret, readSecret, readSettings, rotatePairingSecret, Settings } from '../settings';
import type { UpdateState } from '../updates';
import { copyText } from '../ui';
import { Badge, CheckField, ConfirmState, Field, Icon } from '../components/primitives';
import { modelChoices } from './ModelsView';

const timeFormat = new Intl.DateTimeFormat('zh-CN', {
	month: 'numeric',
	day: 'numeric',
	hour: '2-digit',
	minute: '2-digit',
	second: '2-digit'
});

export interface ConnectViewProps {
	settings: Settings;
	connection: Connection;
	here: boolean;
	latest?: JobRecord;
	showConfig: boolean;
	onToggleConfig: (next: boolean) => void;
	onUpdateSettings: (change: (current: Settings) => Settings) => void;
	onGo: (tab: 'models' | 'strategy' | 'log') => void;
	onAnnounce: (message: string, error?: boolean) => void;
	onConfirm: (state: ConfirmState) => void;
	update: UpdateState;
	onCheckUpdate: () => void;
	onSetUpdateSource: (source: UpdateState['source']) => void;
	onSetAutoUpdate: (enabled: boolean) => void;
	updateCardRef: RefObject<HTMLElement | null>;
}

export function ConnectView({
	settings,
	connection,
	here,
	latest,
	showConfig,
	onToggleConfig,
	onUpdateSettings,
	onGo,
	onAnnounce,
	onConfirm,
	update,
	onCheckUpdate,
	onSetUpdateSource,
	onSetAutoUpdate,
	updateCardRef
}: ConnectViewProps) {
	const secret = readSecret();
	const [waitDraft, setWaitDraft] = useState(() => String(settings.bridgeWaitSeconds));
	const [mergeOpen, setMergeOpen] = useState(false);
	const [existing, setExisting] = useState('');
	const preview = useMemo(() => {
		if (!secret || !existing.trim()) return;
		try {
			return mergeOCSConfig(existing, secret, settings.bridgeWaitSeconds);
		} catch (error) {
			return { error: error instanceof Error ? error.message : '请检查已有的题库配置。' };
		}
	}, [existing, secret, settings.bridgeWaitSeconds]);

	useEffect(() => {
		setWaitDraft(String(settings.bridgeWaitSeconds));
	}, [settings.bridgeWaitSeconds]);

	const enabledModels = modelChoices(settings.providers).length;
	const paired = Boolean(secret);
	const { received, legacy } = connection;
	const connected = here && !legacy;
	const { banks, configured, modelReady, warning } = sourceReadiness(settings);
	const sent = latest?.status === 'done' && Boolean(latest.answer);
	const complete = Boolean(settings.enabled && connected && configured && sent);
	const title = !settings.enabled
		? '已暂停接收题目'
		: legacy
		? '更新搭档题库配置'
		: connected
		? '本页已收到题目'
		: paired
		? '等待原版 OCS 发题'
		: '连接原版 OCS';

	const configJson = showConfig && secret ? createOCSConfig(secret, settings.bridgeWaitSeconds) : '';

	const handleCopyConfig = async () => {
		try {
			const data = createOCSConfig(pairingSecret(), readSettings().bridgeWaitSeconds);
			await copyText(data);
			onAnnounce(
				legacy ? '已复制。只替换旧搭档条目，保存后从原版试查一道题。' : '已复制。请保留原有题库，已有搭档时只替换该条。'
			);
		} catch {
			onToggleConfig(true);
			onAnnounce('剪贴板不可用，可以手动复制配置。', true);
		}
	};

	const handleRotateSecret = () => {
		onConfirm({
			title: '重置配对密钥',
			message: '重置后将生成新的本机配对密钥，之前粘贴到原版 OCS 的旧配置会立即失效，需要重新复制导入。',
			confirmLabel: '确认重置',
			danger: true,
			onConfirm: () => {
				rotatePairingSecret();
				onAnnounce('已重置配对密钥，请重新复制题库配置并粘贴到原版 OCS。');
			}
		});
	};

	const setupSteps = (
		<ol class="steps">
			<li class={configured ? 'complete' : ''}>
				<div class="grow">
					<strong>选择答题来源</strong>
					<p class="muted">添加并启用模型，或在「策略」中开启题库优先。</p>
				</div>
				<button
					type="button"
					class="secondary compact"
					onClick={() => onGo('models')}
				>
					{enabledModels ? '管理模型' : '添加模型'}
				</button>
			</li>
			<li class={connected ? 'complete' : ''}>
				<div class="grow">
					<strong>导入题库配置</strong>
					<p class="muted">在原版「通用 → 全局设置 → 题库配置」粘贴并保存。保留其他题库。</p>
				</div>
			</li>
			<li class={complete ? 'complete' : ''}>
				<div class="grow">
					<strong>从原版试查一道题</strong>
					<p class="muted">进入原版「通用 → 在线搜题」，在搭档记录中查看回传结果。</p>
				</div>
			</li>
		</ol>
	);

	return (
		<div class="stack">
			<section class={connected ? 'hero hero-compact' : 'hero'}>
				<span
					class="connection-art"
					aria-hidden="true"
				/>
				<h2>{title}</h2>
				<p>
					{legacy
						? '使用 OCS 5.11 系列时，请重新复制配置，替换原版题库中的旧搭档条目，保存后从原版试查一道题。模型和密钥会保留。'
						: received
						? `${here ? '本页最近收题' : '上次收题'} ${timeFormat.format(received)}${
								here ? '。' : '，本页尚未收到请求。'
						  }`
						: '把搭档添加到原版题库，就能在课程页调用自己的模型。'}
				</p>
				<div class="hero-metrics">
					<button
						type="button"
						class="metric-chip"
						onClick={() => onGo('models')}
					>
						{modelReady ? '模型已配置' : enabledModels ? '检查模型设置' : '未配置模型'}
					</button>
					<button
						type="button"
						class="metric-chip"
						onClick={() => onGo('strategy')}
					>
						{banks ? `优先查 ${banks} 个题库` : '未启用题库'}
					</button>
					<button
						type="button"
						class="metric-chip"
						onClick={() => onGo('log')}
					>
						{!latest ? '暂无回传记录' : sent ? '最近已回传' : latest.status === 'running' ? '正在查询' : '最近未回传'}
					</button>
				</div>
				{warning && (enabledModels > 0 || !latest || sent) && <p>{warning}</p>}
				{latest && !sent && <p>{latest.message}</p>}
				{sent && <p>请在课程页核对实际勾选、填空和案例分析子题。</p>}
				<div class="actions">
					<button
						type="button"
						class="primary"
						disabled={Boolean(existing.trim())}
						onClick={handleCopyConfig}
					>
						<Icon name="copy" />
						复制题库配置
					</button>
					<button
						type="button"
						class="hero-link"
						aria-expanded={showConfig}
						onClick={() => {
							pairingSecret();
							onToggleConfig(!showConfig);
						}}
					>
						{showConfig ? '收起配置' : '查看配置'}
					</button>
				</div>
				<p class="import-hint">原版会保留导入时的代码。升级配置时只替换旧搭档条目，有多个题库可在下方合并。</p>
				<button
					type="button"
					class="hero-link"
					aria-expanded={mergeOpen}
					onClick={() => {
						if (!mergeOpen) pairingSecret();
						setExisting('');
						setMergeOpen(!mergeOpen);
					}}
				>
					{mergeOpen ? '关闭合并并清空' : '合并已有题库'}
				</button>
				{mergeOpen && (
					<div class="merge-config">
						<Field
							label="原版已有配置"
							hint="仅在本页处理。请只使用可信配置，合并内容可能包含题库密钥。"
						>
							<textarea
								aria-label="原版已有配置"
								class="code"
								rows={4}
								spellcheck={false}
								value={existing}
								onInput={(event) => setExisting(event.currentTarget.value)}
							/>
						</Field>
						{preview &&
							('error' in preview ? (
								<p role="alert">{preview.error}</p>
							) : (
								<>
									<p>
										{preview.replaced ? `原位替换搭档，移除 ${preview.replaced - 1} 个重复条目` : '在末尾追加搭档'}
										。请核对顺序。
									</p>
									<ol>
										{preview.names.map((name, index) => (
											<li key={index}>{name}</li>
										))}
									</ol>
									<textarea
										aria-label="合并后配置"
										class="code"
										rows={3}
										readOnly
										spellcheck={false}
										value={preview.json}
										onClick={(event) => event.currentTarget.select()}
									/>
									<button
										type="button"
										class="primary"
										onClick={async () => {
											try {
												if (secret !== readSecret()) throw new Error();
												await copyText(preview.json);
												onAnnounce('已复制完整配置。请核对后粘贴到原版题库配置并保存。');
											} catch {
												onAnnounce('复制失败，请确认配对密钥未变更，再手动复制合并后配置。', true);
											}
										}}
									>
										复制合并后配置
									</button>
								</>
							))}
					</div>
				)}
				{showConfig && (
					<Field
						label="本机题库配置"
						hint="配置含本机配对数据，请在自己的脚本里使用。"
					>
						<textarea
							class="code"
							aria-label="本机题库配置"
							rows={5}
							readOnly
							spellcheck={false}
							value={configJson}
							onClick={(event) => event.currentTarget.select()}
						/>
						<div class="actions config-actions">
							<button
								type="button"
								class="danger compact"
								onClick={handleRotateSecret}
							>
								重置配对密钥
							</button>
						</div>
					</Field>
				)}
			</section>

			{paired && settings.enabled && !connected && (
				<details class="card help">
					<summary>原版报 Failed to fetch，搭档没有记录？</summary>
					<p class="muted">
						如果报错出现在「OCS Plus 搭档」下，可能是页面限制了旧配置的本地请求。请重新复制上方配置，在原版「通用 →
						全局设置 → 题库配置」中替换旧搭档条目。无需重置配对或更换模型。
					</p>
					<p class="muted">保存后在空闲的课程页刷新，从原版「在线搜题」试查，确认出现「本页收题」。</p>
				</details>
			)}

			<p class="muted">
				原版 OCS 5.11.0 新安装时，部分章节测试完成 80% 就会自动提交。完成比例不代表正确率。开始前请核对原版「全局设置 →
				提交方式」，需要先检查时请选择「自动保存（不提交）」。
			</p>

			{complete ? (
				<details class="card setup-card setup-collapsed">
					<summary>
						<Icon name="check" />
						<span class="grow">本页已成功回传，展开查看接入步骤</span>
					</summary>
					{setupSteps}
				</details>
			) : (
				<section class="card setup-card">
					<h3>接入步骤</h3>
					{setupSteps}
				</section>
			)}

			<section class="card receiver">
				<CheckField
					label="接收原版 OCS 的题目"
					checked={settings.enabled}
					onChange={(enabled) => onUpdateSettings((current) => ({ ...current, enabled }))}
				/>
				<Field
					label="备用搜题时限（秒）"
					hint="脚本管理器隔离原版设定时使用。默认 120 秒。若改过原版「搜题最大耗时」，在此填相同的秒数后重新复制题库配置。"
				>
					<input
						type="number"
						aria-label="备用搜题时限（秒）"
						min={10}
						max={180}
						required
						value={waitDraft}
						onInput={(event) => {
							const control = event.currentTarget;
							setWaitDraft(control.value);
							if (control.checkValidity() && Number.isInteger(control.valueAsNumber)) {
								onUpdateSettings((current) => ({ ...current, bridgeWaitSeconds: control.valueAsNumber }));
							}
						}}
						onChange={(event) => {
							const control = event.currentTarget;
							if (!control.reportValidity() || !Number.isInteger(control.valueAsNumber)) return;
							onUpdateSettings((current) => ({ ...current, bridgeWaitSeconds: control.valueAsNumber }));
						}}
					/>
				</Field>
				<details class="help">
					<summary>为什么原版显示“连接失败”？</summary>
					<p class="muted">原版会用 HTTP 探测题库。搭档通过浏览器接收题目，请以实际搜题记录为准。</p>
				</details>
			</section>

			<section
				ref={updateCardRef}
				class="card update-card"
				aria-label="搭档版本更新"
			>
				<div class="spread">
					<h3>版本更新</h3>
					<Badge text={'v' + update.current} />
				</div>
				<Field
					label="更新线路"
					hint="仅影响面板检查和安装链接。脚本管理器默认使用官网加速。"
				>
					<select
						aria-label="更新线路"
						value={update.source}
						onChange={(event) => onSetUpdateSource(event.currentTarget.value === 'github' ? 'github' : 'cdn')}
					>
						<option value="cdn">官网加速</option>
						<option value="github">GitHub 直连</option>
					</select>
				</Field>
				{update.isPrerelease && (
					<small class="muted">当前使用测试版。自动更新跟随正式版，后续测试版可从发布页安装。</small>
				)}
				<p
					class="muted"
					role="status"
				>
					{update.statusText}
				</p>
				<div class="actions">
					<button
						type="button"
						class="secondary compact"
						disabled={update.busy}
						onClick={onCheckUpdate}
					>
						检查更新
					</button>
					{update.newer && (
						<a
							class="update-install"
							href={update.installer}
							target="_blank"
							rel="noopener noreferrer"
						>
							更新到 v{update.newer}
						</a>
					)}
				</div>
				<CheckField
					label="自动检查新版本"
					checked={update.auto}
					hint="页面在前台时每 24 小时检查一次，失败后 1 小时重试。"
					onChange={onSetAutoUpdate}
				/>
			</section>
		</div>
	);
}
