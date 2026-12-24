import type { RefObject } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { createOCSConfig } from '../bridge';
import { Connection, pairingSecret, readSecret, readSettings, rotatePairingSecret, Settings } from '../settings';
import type { UpdateState } from '../updates';
import { copyText } from '../ui';
import { Badge, CheckField, ConfirmState, Field, Icon } from '../components/primitives';
import { modelChoices } from './ModelsView';

const timeFormat = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export interface ConnectViewProps {
	settings: Settings;
	connection: Connection;
	recordCount: number;
	showConfig: boolean;
	onToggleConfig: (next: boolean) => void;
	onUpdateSettings: (change: (current: Settings) => Settings) => void;
	onGo: (tab: 'models' | 'log') => void;
	onAnnounce: (message: string, error?: boolean) => void;
	onConfirm: (state: ConfirmState) => void;
	update: UpdateState;
	onCheckUpdate: () => void;
	onSetAutoUpdate: (enabled: boolean) => void;
	updateCardRef: RefObject<HTMLElement | null>;
}

export function ConnectView({
	settings,
	connection,
	recordCount,
	showConfig,
	onToggleConfig,
	onUpdateSettings,
	onGo,
	onAnnounce,
	onConfirm,
	update,
	onCheckUpdate,
	onSetAutoUpdate,
	updateCardRef
}: ConnectViewProps) {
	const secret = readSecret();
	const [waitDraft, setWaitDraft] = useState(() => String(settings.bridgeWaitSeconds));

	useEffect(() => {
		setWaitDraft(String(settings.bridgeWaitSeconds));
	}, [settings.bridgeWaitSeconds]);

	const enabledModels = modelChoices(settings.providers).length;
	const paired = Boolean(secret);
	const { received, legacy } = connection;
	const connected = Boolean(received) && !legacy;
	const title = !settings.enabled
		? '已暂停接收题目'
		: legacy
		? '更新搭档题库配置'
		: connected
		? '已收到原版 OCS 的题目'
		: paired
		? '等待原版 OCS 发来题目'
		: '连接原版 OCS';

	const configJson = showConfig && secret ? createOCSConfig(secret, settings.bridgeWaitSeconds) : '';

	const handleCopyConfig = async () => {
		try {
			const data = createOCSConfig(pairingSecret(), readSettings().bridgeWaitSeconds);
			await copyText(data);
			onAnnounce(
				legacy ? '已复制。替换原版中的旧搭档配置，保存后从原版试查一道题。' : '已复制，打开原版 OCS 的题库配置并粘贴。'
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
			<li class={enabledModels > 0 ? 'complete' : ''}>
				<div class="grow">
					<strong>设置模型</strong>
					<p class="muted">{enabledModels ? `已启用 ${enabledModels} 个模型。` : '添加提供商并启用至少一个模型。'}</p>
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
					<p class="muted">在原版「通用 → 全局设置 → 题库配置」粘贴并保存。</p>
				</div>
			</li>
			<li class={connected ? 'complete' : ''}>
				<div class="grow">
					<strong>从原版试查一道题</strong>
					<p class="muted">进入原版「通用 → 在线搜题」，在搭档记录中查看回传结果。</p>
				</div>
				{connected && (
					<button
						type="button"
						class="quiet compact"
						onClick={() => onGo('log')}
					>
						查看记录
					</button>
				)}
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
						? '使用 OCS 5.11.0 时，请重新复制配置，替换原版题库中的旧搭档条目，保存后从原版试查一道题。模型和密钥会保留。'
						: connected
						? `上次接收题目于 ${timeFormat.format(received)}。`
						: '把搭档添加到原版题库，就能在课程页调用自己的模型。'}
				</p>
				{connected && (
					<div class="hero-metrics">
						<button
							type="button"
							class="metric-chip"
							onClick={() => onGo('models')}
						>
							已启用 {enabledModels} 个模型
						</button>
						<button
							type="button"
							class="metric-chip"
							onClick={() => onGo('log')}
						>
							已记录 {recordCount} 条查题
						</button>
					</div>
				)}
				<div class="actions">
					<button
						type="button"
						class="primary"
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

			{connected ? (
				<details class="card setup-card setup-collapsed">
					<summary>
						<Icon name="check" />
						<span class="grow">已完成接入，展开查看接入步骤</span>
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
					hint="进入或返回课程页时检查，成功后 24 小时内复用结果。"
					onChange={onSetAutoUpdate}
				/>
			</section>
		</div>
	);
}
