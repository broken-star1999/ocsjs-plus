/* global GM_getValue, GM_setValue, GM_listValues, GM_deleteValue, GM_addValueChangeListener */
import type { AIEnsembleResult } from '../../core/src/core/answer-wrapper/ai-ensemble';
import type { AICallDetails } from '../../core/src/core/answer-wrapper/ai-call-log';
import { resolveAIQuestionType } from '../../core/src/core/answer-wrapper/ai-question-type';
import type { SearchInformation } from '../../core/src/core/answer-wrapper/interface';
import { answerParts, checkQuestion, lookup, replyAnswer } from './answers';
import type { BridgeRequest, BridgeResult, Question } from './bridge';
import { readSettings } from './settings';
import { createImageCache, currentSession, pageId, RecordSession, retryTemplate } from './history';
import { groupedType } from './question-fields';

export const logChanged = 'companion.records.changed';
const recordPrefix = 'companion.record:';
const actionKey = 'companion.record-action';
export const lastBridgeKey = 'companion.last-bridge';

export interface Candidate {
	name: string;
	answer?: string;
	handoff?: string;
	error?: string;
	reasoning?: string;
	duration?: number;
	tokens?: number;
	webSearch?: AICallDetails['webSearch'];
}

export interface JobRecord {
	id: string;
	via: 'ocs' | 'manual';
	site: string;
	session?: RecordSession;
	imagePage?: string;
	imageRetryUntil?: number;
	started: number;
	deadline: number;
	title: string;
	type?: string;
	imageCount: number;
	status: 'running' | 'done' | 'review' | 'error' | 'skipped';
	message: string;
	answer?: string;
	candidates: Candidate[];
	banks: { name: string; status: string }[];
	vote?: AIEnsembleResult['vote'];
	progress?: AIEnsembleResult['progress'];
	decision?: string;
	reviewUntil?: number;
	retry?: Question;
}

type JobAction =
	| { id: string; kind: 'skip' }
	| { id: string; kind: 'adopt'; candidate: number }
	| { id: string; kind: 'retry-image'; next: string; expires: number };

export function canAdopt(record: JobRecord) {
	return record.status === 'review' && Number(record.reviewUntil) > Date.now() && record.deadline > Date.now();
}

export function readRecords(): JobRecord[] {
	return GM_listValues()
		.filter((key) => key.startsWith(recordPrefix))
		.map((key) => GM_getValue<JobRecord | undefined>(key, undefined))
		.filter((record): record is JobRecord => Boolean(record))
		.sort((a, b) => b.started - a.started)
		.map((record) => {
			if (record.status === 'running' && record.deadline <= Date.now())
				return { ...record, status: 'error', message: '等待已结束，请重新搜题。' };
			return record.reviewUntil && !canAdopt(record) ? { ...record, reviewUntil: undefined } : record;
		});
}

function notify(record?: JobRecord) {
	GM_setValue(logChanged, { change: crypto.randomUUID(), id: record?.id, until: record?.reviewUntil });
}

export function clearRecords() {
	for (const record of readRecords()) {
		if (record.status !== 'running' && !record.reviewUntil) GM_deleteValue(recordPrefix + record.id);
	}
	notify();
}

export function lastBridge(): number {
	return GM_getValue(lastBridgeKey, 0);
}

function shortText(value: string, length: number): string {
	return value.replace(/data:image\/[^\s]+/gi, '[图片]').slice(0, length);
}

function candidate(name: string, answers: string[], question: Question, ai?: AICallDetails, error?: string): Candidate {
	return {
		name: shortText(name, 150),
		answer: answers.length ? shortText(answers.join(' / '), 8000) : undefined,
		handoff: replyAnswer(question, answers),
		error: error ? shortText(error, 300) : undefined,
		reasoning: ai?.reasoning ? shortText(ai.reasoning, 6000) : undefined,
		duration: ai?.call.durationMs,
		tokens: ai?.call.usage?.total,
		webSearch: ai?.webSearch
	};
}

function setDetails(record: JobRecord, question: Question, info: SearchInformation) {
	const ensemble = info.ensemble;
	if (ensemble) {
		record.candidates = ensemble.members.map((member) =>
			candidate(member.name, member.answers || [], question, member.ai, member.error)
		);
		if (ensemble.summary) {
			const summary = ensemble.summary;
			record.candidates.push(
				candidate('总结 · ' + summary.name, summary.answers || [], question, summary.ai, summary.error)
			);
		}
		record.progress = ensemble.progress;
		record.vote = ensemble.vote;
		record.decision = ensemble.reason;
	} else if (info.ai || info.results.length) {
		record.candidates = [candidate(info.name, answerParts(info), question, info.ai, info.error)];
	}
}

export function createJobs() {
	const active = new Map<string, { stop: AbortController; adopt?: (choice: number) => void }>();
	const images = createImageCache();
	const onAction = (action: JobAction) => {
		if (action.kind === 'retry-image') {
			const question = images.get(action.id);
			const source = GM_getValue<JobRecord | undefined>(recordPrefix + action.id, undefined);
			if (question && source && Date.now() < action.expires && !GM_getValue(recordPrefix + action.next))
				return run('manual', action.next, Date.now() + 180_000, question, source.session);
			return;
		}
		const job = active.get(action.id);
		if (action.kind === 'skip') job?.stop.abort('skip');
		else job?.adopt?.(action.candidate);
	};
	GM_addValueChangeListener(actionKey, (_key, _previous, request, remote) => {
		if (remote && request?.action) onAction(request.action);
	});
	const save = (record: JobRecord) => {
		GM_setValue(recordPrefix + record.id, record);
		notify(record);
	};

	function act(action: JobAction) {
		onAction(action);
		GM_setValue(actionKey, { nonce: crypto.randomUUID(), action });
	}

	let lastSession = '';
	function trimHistory(session: RecordSession) {
		if (lastSession === session.id) return;
		lastSession = session.id;
		const records = readRecords();
		const group = (record: JobRecord) => record.session?.id || 'legacy';
		const keep = new Set([...new Set(records.map(group))].slice(0, 5));
		for (const record of records) if (record.status === 'running' || canAdopt(record)) keep.add(group(record));
		for (const record of records)
			if (!keep.has(group(record))) {
				GM_deleteValue(recordPrefix + record.id);
				images.remove(record.id);
			}
	}

	async function run(
		via: JobRecord['via'],
		id: string,
		deadline: number,
		raw: Question,
		session = currentSession()
	): Promise<BridgeResult> {
		const settings = readSettings();
		if (via === 'ocs' && !settings.enabled) return { error: '搭档已暂停接收原版 OCS 的题目。' };
		const question = checkQuestion(raw);
		const started = Date.now();
		const stop = new AbortController();
		const job: { stop: AbortController; adopt?: (choice: number) => void } = { stop };
		const retry = retryTemplate(question);
		const record: JobRecord = {
			id,
			via,
			session,
			started,
			deadline,
			site: location.hostname,
			type: question.type,
			title: shortText(question.suggestion_title || retry.title, 1200),
			imageCount: question.expected_image_count || 0,
			status: 'running',
			message: '正在搜题',
			candidates: [],
			banks: [],
			retry,
			...(question.expected_image_count ? { imagePage: pageId(), imageRetryUntil: images.keep(id, question) } : {})
		};
		function deliver(handoff: string): BridgeResult {
			// Keep the native fill envelope out of history and the copy-answer button.
			record.answer =
				resolveAIQuestionType(question) === 'completion' || groupedType(question.type)
					? (JSON.parse(handoff) as string[]).join('#')
					: handoff;
			return { answer: handoff };
		}
		if (active.size >= 16) {
			record.status = 'error';
			record.message = '同时查询的题目过多，请降低原版 OCS 的答题线程数。';
			save(record);
			return { error: record.message };
		}
		active.set(id, job);
		const timeout = setTimeout(() => stop.abort('timeout'), Math.max(0, deadline - started));
		try {
			save(record);
			trimHistory(session);
			const info = await lookup(
				settings,
				{
					...question,
					signal: stop.signal,
					beforeRequest: () => {
						if (stop.signal.aborted || deadline <= Date.now()) throw new Error('整题等待时间已用完。');
						if (record.progress?.stage === 'summary' && deadline - Date.now() < 2000)
							throw new Error('整题剩余不足 2 秒，已保留参与模型的候选，本次跳过总结请求。');
						if (!record.progress) {
							record.message = '模型正在作答';
							save(record);
						}
					},
					onProgress: (progress) => {
						if (stop.signal.aborted) return;
						setDetails(record, question, progress);
						record.message = progress.ensemble?.progress?.stage === 'summary' ? '总结模型正在核对' : '模型正在作答';
						save(record);
					}
				},
				(name, status) => {
					const current = record.banks.find((entry) => entry.name === name);
					if (current) current.status = status;
					else record.banks.push({ name, status });
					record.message = '正在查询题库';
					save(record);
				}
			);
			if (stop.signal.aborted) throw new Error('已停止搜题。');
			setDetails(record, question, info);
			const proposed = answerParts(info);
			const handoff = replyAnswer(question, proposed);
			if (proposed.length && (handoff || (via === 'manual' && !groupedType(question.type)))) {
				record.status = 'done';
				record.message = via === 'ocs' ? `已回传给原版 OCS · ${info.name}` : `已找到答案 · ${info.name}`;
				if (via === 'ocs' && handoff) return deliver(handoff);
				record.answer = shortText(proposed.join(' / '), 8000);
				return { answer: record.answer };
			}
			record.status =
				record.candidates.some((entry) => entry.answer) || groupedType(question.type) ? 'review' : 'error';
			record.message = info.error || (proposed.length ? '答案格式需要人工核对。' : '没有可用答案。');
			const holdUntil = Math.min(Date.now() + settings.reviewSeconds * 1000, deadline - 500);
			if (via === 'ocs' && holdUntil > Date.now() && record.candidates.some((entry) => entry.handoff)) {
				record.reviewUntil = holdUntil;
				save(record);
				const adopted = await new Promise<string | undefined>((resolve) => {
					const finish = (answer?: string) => {
						clearTimeout(timer);
						stop.signal.removeEventListener('abort', onAbort);
						job.adopt = undefined;
						resolve(answer);
					};
					const onAbort = () => finish();
					const timer = setTimeout(onAbort, Math.max(0, holdUntil - Date.now()));
					stop.signal.addEventListener('abort', onAbort, { once: true });
					job.adopt = (choice) => {
						const answer = record.candidates[choice]?.handoff;
						if (answer && holdUntil > Date.now()) finish(answer);
					};
				});
				if (stop.signal.aborted) throw new Error('已停止搜题。');
				if (adopted) {
					record.status = 'done';
					record.message = '已将你选择的答案回传给原版 OCS';
					return deliver(adopted);
				}
			}
			return { error: record.message };
		} catch (error) {
			record.status = stop.signal.reason === 'skip' ? 'skipped' : 'error';
			record.message =
				stop.signal.reason === 'skip'
					? '已跳过本题'
					: stop.signal.reason === 'timeout'
					? '搜题达到等待上限。'
					: error instanceof Error
					? error.message
					: '搜题失败。';
			return { error: record.message };
		} finally {
			record.reviewUntil = undefined;
			clearTimeout(timeout);
			active.delete(id);
			save(record);
		}
	}

	return {
		answer(request: BridgeRequest) {
			GM_setValue(lastBridgeKey, Date.now());
			return run('ocs', request.id, request.deadline, request.question);
		},
		manual(question: Question, session?: RecordSession) {
			return run('manual', crypto.randomUUID(), Date.now() + 180_000, question, session);
		},
		canRetryImage(record: JobRecord) {
			return record.imagePage === pageId() && Number(record.imageRetryUntil) > Date.now();
		},
		async retryImage(id: string) {
			const next = crypto.randomUUID();
			act({ id, kind: 'retry-image', next, expires: Date.now() + 1200 });
			for (let i = 0; i < 12; i++) {
				if (GM_getValue(recordPrefix + next)) return next;
				await new Promise((resolve) => setTimeout(resolve, 100));
			}
		},
		act
	};
}
