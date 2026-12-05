/* global GM_getValue, GM_setValue, GM_deleteValue */
import type { TargetedEvent } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
	Bank,
	bankKey,
	checkEndpoint,
	cleanupChangedBankKey,
	objectiveRules,
	safeHost,
	Settings,
	subjectiveRules
} from '../settings';
import { errorMessage } from '../ui';
import { Badge, CheckField, Field, Icon, PageHeading } from '../components/primitives';
import { modelChoices } from './ModelsView';

export interface StrategyViewProps {
	settings: Settings;
	onUpdateSettings: (change: (current: Settings) => Settings) => void;
	onAnnounce: (message: string, error?: boolean) => void;
}

interface BankFormProps {
	existing?: Bank;
	onSave: (entry: Bank, endpointChanged: boolean, hasNewKey: boolean) => void;
	onCancel: () => void;
	onRemove?: () => void;
	onAnnounce: (message: string, error?: boolean) => void;
}

function BankForm({ existing, onSave, onCancel, onRemove, onAnnounce }: BankFormProps) {
	const [name, setName] = useState(existing?.name || '');
	const [endpoint, setEndpoint] = useState(existing?.endpoint || '');
	const [method, setMethod] = useState<'GET' | 'POST'>(existing?.method || 'POST');
	const [queryField, setQueryField] = useState(existing?.queryField || 'title');
	const [optionsField, setOptionsField] = useState(existing?.optionsField ?? '');
	const [itemsPath, setItemsPath] = useState(existing?.itemsPath ?? '');
	const [questionPath, setQuestionPath] = useState(existing?.questionPath ?? '');
	const [answerPath, setAnswerPath] = useState(existing?.answerPath ?? 'answer');
	const [token, setToken] = useState('');

	const hasStoredToken = Boolean(existing && GM_getValue(bankKey(existing), ''));
	const endpointChanged = Boolean(existing && endpoint.trim() && endpoint.trim() !== existing.endpoint);

	const handleSubmit = (event: TargetedEvent<HTMLFormElement>) => {
		event.preventDefault();
		try {
			const entry: Bank = {
				id: existing?.id || crypto.randomUUID(),
				name: name.trim(),
				endpoint: checkEndpoint(endpoint).href,
				method: method === 'GET' ? 'GET' : 'POST',
				queryField: queryField.trim(),
				optionsField: optionsField.trim(),
				itemsPath: itemsPath.trim(),
				questionPath: questionPath.trim(),
				answerPath: answerPath.trim(),
				enabled: existing?.enabled ?? true
			};
			if (!entry.name || !entry.queryField || entry.queryField === entry.optionsField) {
				throw new Error('请填写题库名称与不同的请求参数名。');
			}
			if (
				[entry.itemsPath, entry.questionPath, entry.answerPath].some(
					(path) => path && !/^[\p{L}\d_-]+(?:\.[\p{L}\d_-]+)*$/u.test(path)
				)
			) {
				throw new Error('结果字段使用点号分隔，例如 data.answer。');
			}
			const changed = Boolean(existing && existing.endpoint !== entry.endpoint);
			cleanupChangedBankKey(existing, entry);
			const trimmedToken = token.trim();
			if (trimmedToken) GM_setValue(bankKey(entry), trimmedToken);
			onSave(entry, changed, Boolean(trimmedToken));
		} catch (error) {
			onAnnounce(errorMessage(error), true);
		}
	};

	return (
		<form
			class="editor"
			onSubmit={handleSubmit}
		>
			<h3>{existing ? '编辑题库' : '添加 JSON 题库'}</h3>
			<Field label="题库名称">
				<input
					type="text"
					aria-label="题库名称"
					required
					placeholder="例如课程资料题库"
					value={name}
					onInput={(event) => setName(event.currentTarget.value)}
				/>
			</Field>
			<Field label="接口地址">
				<input
					type="url"
					aria-label="接口地址"
					required
					placeholder="https://example.com/search"
					value={endpoint}
					onInput={(event) => setEndpoint(event.currentTarget.value)}
				/>
			</Field>
			<div class="columns">
				<Field label="请求方式">
					<select
						aria-label="请求方式"
						value={method}
						onChange={(event) => setMethod(event.currentTarget.value === 'GET' ? 'GET' : 'POST')}
					>
						<option value="POST">POST · JSON</option>
						<option value="GET">GET · 查询参数</option>
					</select>
				</Field>
				<Field
					label="访问令牌"
					hint={endpointChanged && hasStoredToken ? '接口地址已变更，旧令牌将被清除，如需鉴权请重新填写。' : undefined}
				>
					<input
						type="password"
						aria-label="访问令牌"
						autoComplete="new-password"
						placeholder={hasStoredToken && !endpointChanged ? '已保存，留空保留' : '可留空'}
						value={token}
						onInput={(event) => setToken(event.currentTarget.value)}
					/>
				</Field>
			</div>
			<div class="columns">
				<Field label="题干参数名">
					<input
						type="text"
						aria-label="题干参数名"
						required
						value={queryField}
						onInput={(event) => setQueryField(event.currentTarget.value)}
					/>
				</Field>
				<Field label="选项参数名">
					<input
						type="text"
						aria-label="选项参数名"
						placeholder="可留空"
						value={optionsField}
						onInput={(event) => setOptionsField(event.currentTarget.value)}
					/>
				</Field>
			</div>
			<Field
				label="结果路径"
				hint="JSON 对象或数组所在位置。留空代表整个响应。"
			>
				<input
					type="text"
					aria-label="结果路径"
					placeholder="例如 data.items"
					value={itemsPath}
					onInput={(event) => setItemsPath(event.currentTarget.value)}
				/>
			</Field>
			<div class="columns">
				<Field label="结果中题干的路径">
					<input
						type="text"
						aria-label="结果中题干的路径"
						placeholder="例如 question（可留空）"
						value={questionPath}
						onInput={(event) => setQuestionPath(event.currentTarget.value)}
					/>
				</Field>
				<Field label="答案路径">
					<input
						type="text"
						aria-label="答案路径"
						placeholder="例如 answer"
						value={answerPath}
						onInput={(event) => setAnswerPath(event.currentTarget.value)}
					/>
				</Field>
			</div>
			<div class="actions">
				<button
					type="submit"
					class="primary"
				>
					保存题库
				</button>
				<button
					type="button"
					class="quiet"
					onClick={onCancel}
				>
					取消
				</button>
			</div>
			{onRemove && (
				<button
					type="button"
					class="danger"
					onClick={onRemove}
				>
					移除题库
				</button>
			)}
		</form>
	);
}

export function StrategyView({ settings, onUpdateSettings, onAnnounce }: StrategyViewProps) {
	const [openBanks, setOpenBanks] = useState(false);
	const [bankEditor, setBankEditor] = useState<string | undefined>(undefined);
	const [thresholdDraft, setThresholdDraft] = useState(String(settings.threshold));
	const [reviewDraft, setReviewDraft] = useState(String(settings.reviewSeconds));

	useEffect(() => {
		setThresholdDraft(String(settings.threshold));
	}, [settings.threshold]);

	useEffect(() => {
		setReviewDraft(String(settings.reviewSeconds));
	}, [settings.reviewSeconds]);

	const patch = (values: Partial<Settings>) => onUpdateSettings((current) => ({ ...current, ...values }));

	const choices = modelChoices(settings.providers);
	const advanced = settings.mode === 'ensemble';
	const participants = settings.participants;
	const calls = participants.reduce((total, model) => total + model.threads, 0);
	const availableParticipants = choices.filter(([key]) => participants.every((assignment) => assignment.key !== key));

	const subjectiveHint = {
		manual: '填空和简答保留各次回答，供你核对。',
		selected: '填空和简答采用指定参与模型的回答。',
		summary: '填空和简答先由参与模型分别作答，再交给总结模型核对。'
	}[settings.subjective];

	const moveBank = (id: string, offset: number) => {
		onUpdateSettings((current) => {
			const idx = current.banks.findIndex((item) => item.id === id);
			const target = idx + offset;
			if (idx < 0 || target < 0 || target >= current.banks.length) return current;
			const ordered = [...current.banks];
			[ordered[idx], ordered[target]] = [ordered[target], ordered[idx]];
			return { ...current, banks: ordered };
		});
	};

	return (
		<div class="stack">
			<div class="stack">
				<PageHeading title="作答策略" />
				<div class="mode-picker">
					{(
						[
							['single', '普通模式', 'search', '单模型答一次'],
							['ensemble', '联合答题', 'models', '多次作答再决策']
						] as const
					).map(([id, label, symbol, desc]) => (
						<button
							key={id}
							type="button"
							class={id === settings.mode ? 'chosen' : ''}
							aria-label={label}
							aria-pressed={id === settings.mode}
							onClick={() => patch({ mode: id })}
						>
							<Icon name={symbol} />
							<span class="mode-text">
								<strong>{label}</strong>
								<small>{desc}</small>
							</span>
						</button>
					))}
				</div>

				{!advanced ? (
					<div class="card">
						<Field
							label="默认模型"
							hint="每道题请求一次。"
						>
							<select
								aria-label="默认模型"
								value={settings.providers.selection}
								onChange={(event) => {
									const selection = event.currentTarget.value;
									onUpdateSettings((current) => ({
										...current,
										providers: { ...current.providers, selection }
									}));
								}}
							>
								<option value="">{choices.length ? '请选择模型' : '请先添加并启用模型'}</option>
								{choices.map(([key, label]) => (
									<option
										key={key}
										value={key}
									>
										{label}
									</option>
								))}
							</select>
						</Field>
					</div>
				) : (
					<>
						<div class="card votes">
							<div class="spread">
								<h3>参与模型</h3>
								<Badge
									text={`每题并行 ${calls} 次`}
									state="violet"
								/>
							</div>

							{participants.map((assignment) => {
								const label = choices.find(([key]) => key === assignment.key)?.[1] || '已停用模型';
								return (
									<div
										key={assignment.key}
										class="model-row participant"
									>
										<span class="grow">{label}</span>
										<Field label="同题次数">
											<input
												type="number"
												aria-label="同题次数"
												min={1}
												max={8}
												value={assignment.threads}
												onChange={(event) => {
													const control = event.currentTarget;
													if (!control.reportValidity() || !Number.isInteger(control.valueAsNumber)) return;
													const threads = control.valueAsNumber;
													onUpdateSettings((current) => ({
														...current,
														participants: current.participants.map((model) =>
															model.key === assignment.key ? { ...model, threads } : model
														)
													}));
												}}
											/>
										</Field>
										<button
											type="button"
											class="quiet"
											onClick={() =>
												onUpdateSettings((current) => ({
													...current,
													participants: current.participants.filter((model) => model.key !== assignment.key)
												}))
											}
										>
											移除
										</button>
									</div>
								);
							})}

							<select
								aria-label="添加参与模型"
								disabled={!availableParticipants.length}
								value=""
								onChange={(event) => {
									const key = event.currentTarget.value;
									if (!key) return;
									onUpdateSettings((current) =>
										current.participants.some((item) => item.key === key)
											? current
											: { ...current, participants: [...current.participants, { key, threads: 1 }] }
									);
								}}
							>
								<option value="">{availableParticipants.length ? '添加参与模型…' : '没有其他已启用模型'}</option>
								{availableParticipants.map(([key, label]) => (
									<option
										key={key}
										value={key}
									>
										{label}
									</option>
								))}
							</select>

							{calls < 2 && <p class="muted">联合答题需要至少两次作答，可增加同一个模型的次数。</p>}
						</div>

						<div class="card rule-card">
							<h3>答案采用规则</h3>
							<div class="rule-group">
								<Field
									label="客观题"
									hint="适用于单选、多选和判断。"
								>
									<select
										aria-label="客观题"
										value={settings.rule}
										onChange={(event) => patch({ rule: event.currentTarget.value as Settings['rule'] })}
									>
										{Object.entries(objectiveRules).map(([id, label]) => (
											<option
												key={id}
												value={id}
											>
												{label}
											</option>
										))}
									</select>
								</Field>
								{settings.rule.includes('confidence') && (
									<Field
										label="最低一致率（%）"
										hint="客观题中，相同答案占全部作答次数的比例。"
									>
										<input
											type="number"
											aria-label="最低一致率（%）"
											min={51}
											max={100}
											value={thresholdDraft}
											onInput={(event) => setThresholdDraft(event.currentTarget.value)}
											onChange={(event) => {
												const control = event.currentTarget;
												if (!control.reportValidity() || !Number.isInteger(control.valueAsNumber)) return;
												patch({ threshold: control.valueAsNumber });
											}}
										/>
									</Field>
								)}
							</div>

							<div class="rule-group">
								<Field
									label="主观题"
									hint={subjectiveHint}
								>
									<select
										aria-label="主观题"
										value={settings.subjective}
										onChange={(event) => patch({ subjective: event.currentTarget.value as Settings['subjective'] })}
									>
										{Object.entries(subjectiveRules).map(([id, label]) => (
											<option
												key={id}
												value={id}
											>
												{label}
											</option>
										))}
									</select>
								</Field>
								{settings.subjective === 'selected' && (
									<Field label="优先采用">
										<select
											aria-label="优先采用"
											value={settings.subjectiveModel}
											onChange={(event) => patch({ subjectiveModel: event.currentTarget.value })}
										>
											<option value="">请选择参与模型</option>
											{choices
												.filter(([key]) => participants.some((m) => m.key === key))
												.map(([key, label]) => (
													<option
														key={key}
														value={key}
													>
														{label}
													</option>
												))}
										</select>
									</Field>
								)}
							</div>

							{(settings.rule.includes('summary') || settings.subjective === 'summary') && (
								<Field
									label="总结模型"
									hint="进入总结时，额外请求一次模型核对原题和候选答案。"
								>
									<select
										aria-label="总结模型"
										value={settings.summary}
										onChange={(event) => patch({ summary: event.currentTarget.value })}
									>
										<option value="">{choices.length ? '请选择模型' : '请先添加并启用模型'}</option>
										{choices.map(([key, label]) => (
											<option
												key={key}
												value={key}
											>
												{label}
											</option>
										))}
									</select>
								</Field>
							)}
						</div>
					</>
				)}
			</div>

			<div class="card">
				<div class="spread">
					<CheckField
						label="题库优先，AI 兜底"
						checked={settings.bankFirst}
						onChange={(bankFirst) => patch({ bankFirst })}
					/>
					<button
						type="button"
						class="secondary"
						aria-expanded={openBanks}
						onClick={() => setOpenBanks((prev) => !prev)}
					>
						{openBanks ? '收起' : '管理题库'}
					</button>
				</div>

				{openBanks && (
					<>
						<p class="muted">按顺序查询启用的题库。有可用答案时直接返回，全部查不到再问模型。</p>
						{settings.banks.map((bank, index) => (
							<div
								key={bank.id}
								class="bank-item"
							>
								<div class="model-row">
									<CheckField
										label={bank.name}
										checked={bank.enabled}
										hint={safeHost(bank.endpoint)}
										onChange={(enabled) =>
											onUpdateSettings((current) => ({
												...current,
												banks: current.banks.map((entry) => (entry.id === bank.id ? { ...entry, enabled } : entry))
											}))
										}
									/>
									<button
										type="button"
										class="quiet compact"
										disabled={index === 0}
										aria-label={`上移 ${bank.name}`}
										onClick={() => moveBank(bank.id, -1)}
									>
										↑
									</button>
									<button
										type="button"
										class="quiet compact"
										disabled={index === settings.banks.length - 1}
										aria-label={`下移 ${bank.name}`}
										onClick={() => moveBank(bank.id, 1)}
									>
										↓
									</button>
									<button
										type="button"
										class="quiet"
										onClick={() => setBankEditor(bank.id)}
									>
										编辑
									</button>
								</div>
								{bankEditor === bank.id && (
									<BankForm
										key={bank.id}
										existing={bank}
										onSave={(entry, changed, hasNewKey) => {
											onUpdateSettings((current) => ({
												...current,
												banks: current.banks.map((item) => (item.id === entry.id ? entry : item))
											}));
											setBankEditor(undefined);
											onAnnounce(
												changed && !hasNewKey ? '题库已保存。接口地址已变更，如需令牌请重新填写。' : '题库已保存。'
											);
										}}
										onCancel={() => setBankEditor(undefined)}
										onRemove={() => {
											GM_deleteValue(bankKey(bank));
											setBankEditor(undefined);
											onUpdateSettings((current) => ({
												...current,
												banks: current.banks.filter((item) => item.id !== bank.id)
											}));
										}}
										onAnnounce={onAnnounce}
									/>
								)}
							</div>
						))}

						{bankEditor === '' ? (
							<BankForm
								key="new-bank"
								onSave={(entry) => {
									onUpdateSettings((current) => ({
										...current,
										banks: [...current.banks, entry]
									}));
									setBankEditor(undefined);
									onAnnounce('题库已保存。');
								}}
								onCancel={() => setBankEditor(undefined)}
								onAnnounce={onAnnounce}
							/>
						) : (
							<button
								type="button"
								class="secondary"
								onClick={() => setBankEditor('')}
							>
								添加 JSON 题库
							</button>
						)}
					</>
				)}
			</div>

			<div class="card">
				<h3>图片与人工处理</h3>
				<CheckField
					label="允许题目图片"
					checked={settings.imageInput}
					hint="自动搜题还需开启原版的图片题优化，模型也要允许图片输入。"
					onChange={(imageInput) => patch({ imageInput })}
				/>
				<Field
					label="等待人工选择（秒）"
					hint="填 0 会直接留空。开启后可在原版仍等待时从记录中选一个答案回传。"
				>
					<input
						type="number"
						aria-label="等待人工选择（秒）"
						min={0}
						max={45}
						value={reviewDraft}
						onInput={(event) => setReviewDraft(event.currentTarget.value)}
						onChange={(event) => {
							const control = event.currentTarget;
							if (!control.reportValidity() || !Number.isInteger(control.valueAsNumber)) return;
							patch({ reviewSeconds: control.valueAsNumber });
						}}
					/>
				</Field>
			</div>
		</div>
	);
}
