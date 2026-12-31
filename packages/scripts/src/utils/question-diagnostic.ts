import type { SimplifyWorkResult } from '@ocsjs/core';
import { $gm, h } from 'easy-us';

type Snapshot = NonNullable<SimplifyWorkResult['diagnostic']>;
function getPage(host: string, path: string): Snapshot['page'] {
	if (/(^|\.)(polymas|zhihuishu)\.com$/i.test(host)) {
		const training = /^\/(?:stu\/answer-homework|stu-exam\/answer-exam|stu-hike\/stuHomeworkDo)(?:\/|$)/;
		if (training.test(path) || /^\/exam-hub\/.+\/stu\/answer-training(?:\/|$)/.test(path)) return 'zhs-training';
		if (path === '/stuExamWeb.html') return 'zhs-shared';
		return 'zhs';
	}
	if (!/(^|\.)(chaoxing|xuexitong)\.com$/i.test(host)) return 'other';
	if (path.includes('/page/quiz/stu/')) return 'practice';
	if (path.includes('/page/questionnaire')) return 'survey';
	if (path.includes('/exam/')) return 'exam';
	if (path.includes('/mooc2/work/')) return 'work';
	if (path.includes('/ananas/modules/work/') || path.includes('/work/doHomeWorkNew')) return 'chapter';
	return 'cx';
}

/** Capture counts in the owning frame. Diagnostics must never prevent a result from rendering. */
export function inspectQuestionControls(
	root: HTMLElement | undefined,
	type: SimplifyWorkResult['type']
): Snapshot | undefined {
	if (!root?.querySelectorAll) return;
	try {
		const { hostname, pathname } = root.ownerDocument.location;
		const page = getPage(hostname, pathname);
		const fields = root.querySelectorAll<HTMLElement>(
			type === 'completion'
				? 'input.ofl-ipt, input[type="text"], input:not([type]), textarea, [contenteditable="true"], [contenteditable="plaintext-only"], [contenteditable=""], iframe' +
						(page === 'zhs-training'
							? ', .tiptap[contenteditable="false"], .vditor-reset[contenteditable="false"]'
							: '')
				: 'input[type="checkbox"], input[type="radio"], [role="radio"], [role="checkbox"]'
		);
		let editable = 0;
		let blocked = 0;
		for (const field of Array.from(fields)) {
			if (field.matches('input[type="hidden"]') || field.closest('[hidden], [inert]')) continue;
			if (
				field.matches('[contenteditable="false"]') ||
				field.closest(':disabled, [readonly], [aria-disabled="true"], [aria-readonly="true"]')
			) {
				blocked++;
				continue;
			}
			if (field.matches('iframe')) {
				const doc = (field as HTMLIFrameElement).contentDocument;
				if (!doc?.body) continue;
				if (!doc.body.isContentEditable && doc.designMode !== 'on') {
					blocked++;
					continue;
				}
			}
			editable++;
		}
		return { page, editable, blocked };
	} catch {
		return undefined;
	}
}

function requestState(result: SimplifyWorkResult) {
	const calls = (Array.isArray(result.searchInfos) ? result.searchInfos : [])
		.flatMap((info) => [
			info?.ai,
			...(Array.isArray(info?.ensemble?.members) ? info.ensemble!.members.map((member) => member?.ai) : []),
			info?.ensemble?.summary?.ai
		])
		.filter(Boolean)
		.map((a) => a?.call?.requested);
	if (calls.includes(true)) return '已发起';
	if (calls.length && calls.every((sent) => sent === false)) return '未发起';
	return calls.length ? '未知' : '无调用记录';
}

/** Reconstruct the preview from a closed set even when tab storage is stale or malformed. */
export function formatQuestionDiagnostic(result: SimplifyWorkResult, version?: string): string {
	const data = result.diagnostic;
	const page =
		new Map<string, string>([
			['practice', '学习通随堂练习'],
			['work', '学习通作业'],
			['exam', '学习通考试'],
			['chapter', '学习通章节测验'],
			['survey', '学习通问卷'],
			['cx', '学习通其他页面'],
			['zhs-training', '智慧树 AI 教学中心'],
			['zhs-shared', '智慧树共享课'],
			['zhs', '智慧树其他页面']
		]).get(data?.page || '') || '其他页面';
	const type =
		new Map<string, string>([
			['single', '单选题'],
			['multiple', '多选题'],
			['judgement', '判断题'],
			['completion', '填空题']
		]).get(result.type || '') || '未知';
	const count = (value?: number) =>
		typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 999 ? String(value) : '未知';
	return [
		'OCS Plus ' + (typeof version === 'string' && /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(version) ? version : '版本未知'),
		'页面：' + page,
		'题型：' + type,
		'可编辑控件：' + count(data?.editable),
		'只读或禁用控件：' + count(data?.blocked),
		'AI 请求：' + requestState(result)
	].join('\n');
}

export function createQuestionDiagnostic(result: SimplifyWorkResult) {
	if (!result.diagnostic || result.finish || result.retrying || result.searching || result.skipped) return;
	const text = formatQuestionDiagnostic(result, $gm.getInfos()?.script?.version);
	const preview = h('textarea', {
		value: text,
		readOnly: true,
		rows: 6,
		style: { width: '100%', boxSizing: 'border-box', margin: '6px 0', fontSize: '13px' }
	});
	preview.setAttribute('aria-label', '诊断内容预览');
	const button = h('button', { type: 'button', className: 'base-style-button-secondary' }, '复制诊断');
	const status = h('span', { role: 'status', style: { marginLeft: '6px' } });
	button.onclick = async () => {
		try {
			await navigator.clipboard.writeText(text);
			status.textContent = '已复制';
		} catch {
			preview.focus();
			preview.select();
			status.textContent = '请手动复制上方内容';
		}
	};
	return h('details', { className: 'question-diagnostic', style: { marginTop: '10px' } }, [
		h('summary', { style: { cursor: 'pointer' } }, '查看并复制诊断'),
		h('div', { style: { fontSize: '12px', marginTop: '6px' } }, '只复制下方内容，不含题目、答案或账号信息。'),
		preview,
		button,
		status
	]);
}
