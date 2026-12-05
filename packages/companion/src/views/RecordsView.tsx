import { useEffect, useRef, useState } from 'preact/hooks';
import { Candidate, JobRecord, canAdopt, clearRecords, createJobs } from '../jobs';
import { safeHost, safeHttpUrl } from '../settings';
import { copyText, errorMessage } from '../ui';
import { Badge, ConfirmState, Disclosure, Field, Icon, ImageRetryState, PageHeading } from '../components/primitives';

export type RecordFilter = 'all' | 'live' | 'review' | 'error';

const statuses = { running: '查询中', done: '已完成', review: '待核对', error: '未完成', skipped: '已跳过' };
const filterNames: Record<RecordFilter, string> = {
	all: '全部',
	live: '可回传',
	review: '待核对',
	error: '未完成'
};
const timeFormat = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const sessionTime = new Intl.DateTimeFormat('zh-CN', {
	month: 'numeric',
	day: 'numeric',
	hour: '2-digit',
	minute: '2-digit'
});

function Countdown({ until, onExpire }: { until: number; onExpire: () => void }) {
	const [remaining, setRemaining] = useState(() => Math.max(0, Math.ceil((until - Date.now()) / 1000)));

	useEffect(() => {
		const update = () => {
			const next = Math.max(0, Math.ceil((until - Date.now()) / 1000));
			setRemaining(next);
			if (next <= 0) onExpire();
		};
		update();
		const id = setInterval(update, 1000);
		return () => clearInterval(id);
	}, [until, onExpire]);

	return <strong data-until={String(until)}>{remaining} 秒</strong>;
}

interface CandidateCardProps {
	record: JobRecord;
	entry: Candidate;
	index: number;
	expanded: Set<string>;
	onToggleExpand: (key: string, open: boolean) => void;
	onCopy: (value: string, success: string) => void;
	onAdopt: (record: JobRecord, index: number) => void;
	adopting: boolean;
}

function CandidateCard({
	record,
	entry,
	index,
	expanded,
	onToggleExpand,
	onCopy,
	onAdopt,
	adopting
}: CandidateCardProps) {
	const stats = [
		entry.duration !== undefined ? `${(entry.duration / 1000).toFixed(1)} 秒` : '',
		entry.tokens !== undefined ? `${entry.tokens} token` : ''
	]
		.filter(Boolean)
		.join(' · ');

	const web = entry.webSearch;
	const webStatus = web ? (web.status === 'used' ? '已联网' : web.status === 'failed' ? '联网失败' : '本次未联网') : '';
	const webCounts = web
		? [
				web.searches ? `搜索 ${web.searches} 次` : '',
				web.pages ? `阅读 ${web.pages} 页` : '',
				web.imageSearches ? `搜图 ${web.imageSearches} 次` : ''
		  ]
				.filter(Boolean)
				.join(' · ')
		: '';

	const safeSources = web
		? web.sources
				.map((source) => ({ ...source, href: safeHttpUrl(source.url) }))
				.filter((source): source is typeof source & { href: string } => Boolean(source.href))
		: [];

	const sourcesKey = `sources:${record.id}:${index}`;
	const reasoningKey = `reasoning:${record.id}:${index}`;

	return (
		<div class="candidate">
			<div class="spread">
				<strong class="grow">{entry.name}</strong>
				{entry.answer && (
					<Badge
						text={entry.answer.length <= 22 ? entry.answer : '已作答'}
						state="violet"
					/>
				)}
			</div>
			{entry.answer && entry.answer.length > 22 && <p class="answer-text">{entry.answer}</p>}
			{entry.error && <p class="muted">{entry.error}</p>}
			{stats && <small class="muted">{stats}</small>}
			{web && (
				<>
					<div class="web-status">
						<Badge
							text={webStatus}
							state={web.status === 'used' ? 'positive' : web.status === 'failed' ? 'error' : ''}
						/>
						{webCounts && <small class="muted">{webCounts}</small>}
					</div>
					{safeSources.length > 0 && (
						<Disclosure
							label={`查看 ${safeSources.length} 个来源`}
							open={expanded.has(sourcesKey)}
							onToggle={(open) => onToggleExpand(sourcesKey, open)}
						>
							<ul class="web-sources">
								{safeSources.map((source, i) => (
									<li key={`${source.href}-${i}`}>
										<a
											href={source.href}
											target="_blank"
											rel="noopener noreferrer"
										>
											{source.title}
										</a>
										<small class="muted">
											{safeHost(source.href)} · {source.cited ? '模型引用' : '检索到'}
										</small>
									</li>
								))}
							</ul>
						</Disclosure>
					)}
				</>
			)}
			{entry.reasoning && (
				<Disclosure
					label="模型思考"
					open={expanded.has(reasoningKey)}
					onToggle={(open) => onToggleExpand(reasoningKey, open)}
				>
					<p class="answer-text">{entry.reasoning}</p>
				</Disclosure>
			)}
			{entry.answer && (
				<div class="actions">
					<button
						type="button"
						class="quiet"
						onClick={() => onCopy(entry.answer!, '已复制候选答案。')}
					>
						复制候选
					</button>
					{canAdopt(record) && Boolean(entry.handoff) && (
						<button
							type="button"
							class="secondary"
							disabled={adopting}
							onClick={() => onAdopt(record, index)}
						>
							采用并回传
						</button>
					)}
				</div>
			)}
		</div>
	);
}

export interface RecordsViewProps {
	records: JobRecord[];
	waitingIds: string[];
	activeRecord: string;
	recordFilter: RecordFilter;
	sessionFilter: string;
	expanded: Set<string>;
	jobs: ReturnType<typeof createJobs>;
	onSelectRecord: (id: string) => void;
	onFilterChange: (filter: RecordFilter) => void;
	onSessionChange: (session: string) => void;
	onToggleExpand: (key: string, open: boolean) => void;
	onClearExpanded: () => void;
	onOpenReview: (id: string) => void;
	onRefreshRecords: () => void;
	onGoSearch: () => void;
	onAnnounce: (message: string, error?: boolean) => void;
	onConfirm: (state: ConfirmState) => void;
	onAttachRetryImages: (state: ImageRetryState) => void;
}

export function RecordsView({
	records,
	waitingIds,
	activeRecord,
	recordFilter,
	sessionFilter,
	expanded,
	jobs,
	onSelectRecord,
	onFilterChange,
	onSessionChange,
	onToggleExpand,
	onClearExpanded,
	onOpenReview,
	onRefreshRecords,
	onGoSearch,
	onAnnounce,
	onConfirm,
	onAttachRetryImages
}: RecordsViewProps) {
	const historyRef = useRef<HTMLDivElement>(null);
	const [unavailableImages, setUnavailableImages] = useState<Set<string>>(() => new Set());
	const [retryingImageId, setRetryingImageId] = useState('');
	const [adoptingKey, setAdoptingKey] = useState('');

	const copy = async (value: string, success: string) => {
		try {
			await copyText(value);
			onAnnounce(success);
		} catch (error) {
			onAnnounce(errorMessage(error), true);
		}
	};

	const sessions = new Map<string, { label: string; started: number }>();
	for (const record of records) {
		const id = record.session?.id || 'legacy';
		sessions.set(id, { label: record.session?.label || '较早版本的记录', started: record.started });
	}
	const activeSession = sessionFilter && sessions.has(sessionFilter) ? sessionFilter : '';
	const group = activeSession
		? records.filter((record) => (record.session?.id || 'legacy') === activeSession)
		: records;

	const subsets: Record<RecordFilter, JobRecord[]> = {
		all: group,
		live: group.filter(canAdopt).sort((a, b) => a.reviewUntil! - b.reviewUntil!),
		review: group.filter((record) => record.status === 'review'),
		error: group.filter((record) => record.status === 'error')
	};
	const visible = subsets[recordFilter];
	const current = visible.find((record) => record.id === activeRecord) || visible[0];

	const handleClear = () => {
		onConfirm({
			title: '清除搜题记录',
			message: '清除搭档中已结束的搜题记录？仍在查询中或等待人工回传的题目会保留。',
			confirmLabel: '确认清除',
			danger: true,
			onConfirm: () => {
				clearRecords();
				onSelectRecord('');
				onFilterChange('all');
				onSessionChange('');
				onClearExpanded();
				onRefreshRecords();
			}
		});
	};

	const handleAdopt = async (record: JobRecord, index: number) => {
		const key = `${record.id}:${index}`;
		if (adoptingKey) return;
		setAdoptingKey(key);
		try {
			const outcome = await jobs.adopt(record.id, index);
			onRefreshRecords();
			if (outcome === 'expired') {
				onAnnounce('该题等待已超时，未能回传。', true);
				return;
			}
			const next = waitingIds.find((id) => id !== record.id) || '';
			onSelectRecord(next);
			if (!next && recordFilter === 'live') onFilterChange('all');
		} finally {
			setAdoptingKey('');
		}
	};

	if (!records.length) {
		return (
			<div class="stack">
				<PageHeading title="搜题记录" />
				<div class="empty">
					<Icon name="log" />
					<h3>还没有搜题记录</h3>
					<p class="muted">从原版 OCS 查题，或在搭档中发起第一次搜题。</p>
					<button
						type="button"
						class="secondary"
						onClick={onGoSearch}
					>
						去搜题
					</button>
				</div>
			</div>
		);
	}

	const tokens = group.flatMap((record) =>
		record.candidates.flatMap((entry) => (entry.tokens === undefined ? [] : [entry.tokens]))
	);
	const tokenTotal = tokens.reduce((sum, n) => sum + n, 0);

	const live = current
		? current.status === 'running' || Boolean(current.reviewUntil && current.reviewUntil > Date.now())
		: false;
	const meta = current
		? [current.via === 'ocs' ? '原版 OCS' : '手动查询', current.site, timeFormat.format(current.started)].join(' · ')
		: '';
	const firstLine = current ? current.title.split('\n', 1)[0] : '';
	const shortTitle = firstLine.length > 100 ? firstLine.slice(0, 99) + '…' : firstLine;
	const nextWaiting = current ? waitingIds.find((id) => id !== current.id) : undefined;

	const startRetry = (record: JobRecord, images?: string[]) => {
		onSelectRecord('');
		onFilterChange('all');
		jobs.manual({ ...record.retry!, images }, record.session).catch((error) => onAnnounce(errorMessage(error), true));
		onRefreshRecords();
	};

	const handleCachedImageRetry = async (record: JobRecord) => {
		setRetryingImageId(record.id);
		try {
			const id = await jobs.retryImage(record.id);
			if (id) {
				onFilterChange('all');
				onSelectRecord(id);
				onRefreshRecords();
			} else {
				setUnavailableImages((prev) => new Set(prev).add(record.id));
				onAnnounce('原图缓存已释放，请按原顺序重新附图。', true);
			}
		} finally {
			setRetryingImageId('');
		}
	};

	return (
		<div class="stack">
			<PageHeading
				title="搜题记录"
				action={
					<button
						type="button"
						class="quiet"
						onClick={handleClear}
					>
						清除记录
					</button>
				}
			/>

			<Field label="作业与页面">
				<select
					aria-label="作业与页面"
					value={activeSession}
					onChange={(event) => {
						onSessionChange(event.currentTarget.value);
						onSelectRecord('');
					}}
				>
					<option value="">所有作业与页面</option>
					{Array.from(sessions, ([id, entry]) => (
						<option
							key={id}
							value={id}
						>
							{entry.label} · {sessionTime.format(entry.started)}
						</option>
					))}
				</select>
			</Field>

			<small class="muted session-stats">
				{group.length} 条查询
				{tokens.length > 0 ? ` · 模型已报告 ${tokenTotal.toLocaleString('zh-CN')} token` : ''}
			</small>

			<div class="record-filters">
				{(Object.keys(filterNames) as RecordFilter[]).map((id) => (
					<button
						key={id}
						type="button"
						class="filter"
						aria-pressed={id === recordFilter}
						onClick={() => {
							onFilterChange(id);
							historyRef.current?.scrollTo(0, 0);
						}}
					>
						{filterNames[id]}
						<span class="count">{subsets[id].length}</span>
					</button>
				))}
			</div>

			{!current ? (
				<div class="empty">
					<Icon name="log" />
					<h3>当前没有{filterNames[recordFilter]}的题目</h3>
				</div>
			) : (
				<div class="records-layout">
					<div
						ref={historyRef}
						class="history"
						role="group"
						aria-label="历史题目"
					>
						{visible.map((record) => {
							const selected = current.id === record.id;
							return (
								<button
									key={record.id}
									type="button"
									class={selected ? 'history-row selected' : 'history-row'}
									aria-pressed={selected}
									onClick={() => onSelectRecord(record.id)}
								>
									<span class="row-dot" />
									<span class="ellipsis grow">{record.title}</span>
									<Badge
										text={statuses[record.status]}
										state={record.status}
									/>
								</button>
							);
						})}
					</div>

					<article class="card result">
						<div class="spread">
							<small class="muted">{meta}</small>
							<Badge
								text={statuses[current.status]}
								state={current.status}
							/>
						</div>
						<h3 class="answer-text">{shortTitle}</h3>
						{shortTitle !== current.title && (
							<Disclosure
								label="查看完整题目"
								className="full-question"
								open={expanded.has('question:' + current.id)}
								onToggle={(open) => onToggleExpand('question:' + current.id, open)}
							>
								<p class="answer-text">{current.title}</p>
							</Disclosure>
						)}
						<p class="muted">{current.message}</p>
						{current.imageCount > 0 && <small class="muted">{current.imageCount} 张题目图片</small>}
						{current.progress && current.status === 'running' && (
							<>
								<progress
									max={current.progress.total || 1}
									value={current.progress.completed}
									aria-label="模型答题进度"
								/>
								<small class="muted">
									已返回 {current.progress.completed} / {current.progress.total || 1}
								</small>
							</>
						)}
						{current.answer && (
							<div class="answer-box">
								<strong>采用的答案</strong>
								<div class="answer-text">{current.answer}</div>
								<button
									type="button"
									class="answer-copy"
									onClick={() => {
										copy(current.answer!, '答案已复制。');
									}}
								>
									<Icon name="copy" />
									复制答案
								</button>
							</div>
						)}
						{current.vote && (
							<Badge
								text={`一致 ${current.vote.count} / ${current.vote.total} · 阈值 ${current.vote.threshold}%`}
								state="violet"
							/>
						)}
						{current.decision && current.decision !== current.message && (
							<p class="muted">模型采用依据 · {current.decision}</p>
						)}
						{live ? (
							<p class="review-note">
								{current.reviewUntil ? '原版仍在等待，可回传 ' : '整题剩余 '}
								<Countdown
									until={current.reviewUntil || current.deadline}
									onExpire={onRefreshRecords}
								/>
							</p>
						) : current.status === 'review' ? (
							<p class="review-note">本次查询已结束，可查看或复制候选。</p>
						) : null}

						{(nextWaiting || live || (!live && current.retry)) && (
							<div class="actions">
								{nextWaiting && (
									<button
										type="button"
										class="secondary"
										onClick={() => onOpenReview(nextWaiting)}
									>
										下一道可回传
									</button>
								)}
								{live && (
									<button
										type="button"
										class="quiet"
										onClick={() => jobs.act({ id: current.id, kind: 'skip' })}
									>
										跳过本题
									</button>
								)}
								{!live && current.retry && !current.imageCount && (
									<button
										type="button"
										class="quiet"
										onClick={() => startRetry(current)}
									>
										重新查题
									</button>
								)}
								{!live && current.retry && current.imageCount > 0 && (
									<>
										{!unavailableImages.has(current.id) && jobs.canRetryImage(current) && (
											<button
												type="button"
												class="secondary"
												disabled={retryingImageId === current.id}
												onClick={() => {
													handleCachedImageRetry(current);
												}}
											>
												用原图重查
											</button>
										)}
										<button
											type="button"
											class="quiet"
											onClick={() =>
												onAttachRetryImages({
													count: current.imageCount,
													onRetry: (images) => startRetry(current, images)
												})
											}
										>
											重新附图查题
										</button>
									</>
								)}
							</div>
						)}

						{current.banks.length > 0 && (
							<div class="diagnostics">
								<h3>题库</h3>
								{current.banks.map((bank) => (
									<div
										key={bank.name}
										class="spread"
									>
										<span>{bank.name}</span>
										<span class="muted">{bank.status}</span>
									</div>
								))}
							</div>
						)}

						{current.candidates.length > 0 && (
							<div class="diagnostics">
								<h3>模型与候选</h3>
								{current.candidates.map((entry, index) => (
									<CandidateCard
										key={`${current.id}:${index}`}
										record={current}
										entry={entry}
										index={index}
										expanded={expanded}
										onToggleExpand={onToggleExpand}
										onCopy={(val, ok) => {
											copy(val, ok);
										}}
										onAdopt={(rec, idx) => {
											handleAdopt(rec, idx);
										}}
										adopting={adoptingKey === `${current.id}:${index}`}
									/>
								))}
							</div>
						)}
					</article>
				</div>
			)}
		</div>
	);
}
