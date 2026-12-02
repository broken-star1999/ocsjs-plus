/* global GM_getValue, GM_setValue, GM_deleteValue */
import { modelChoices } from './models-view';
import { Bank, Settings, bankKey, checkEndpoint, objectiveRules, subjectiveRules, updateSettings } from './settings';
import {
	ViewContext,
	badge,
	button,
	check,
	el,
	errorMessage,
	field,
	icon,
	input,
	numberInput,
	pageHeading,
	select
} from './ui';

export function createStrategyView(ctx: ViewContext) {
	let openBanks = false;
	let editor: string | undefined;
	const patch = (values: Partial<Settings>) => {
		updateSettings((previous) => ({ ...previous, ...values }));
		ctx.refresh();
	};

	function bankForm(banks: Bank[], existing?: Bank) {
		const name = input(existing?.name || '', '例如课程资料题库');
		const endpoint = input(existing?.endpoint || '', 'https://example.com/search', 'url');
		const method = select(
			[
				['POST', 'POST · JSON'],
				['GET', 'GET · 查询参数']
			],
			existing?.method || 'POST'
		);
		const question = input(existing?.queryField || 'title');
		const options = input(existing?.optionsField ?? '', '可留空');
		const itemsPath = input(existing?.itemsPath ?? '', '例如 data.items');
		const questionPath = input(existing?.questionPath ?? '', '例如 question（可留空）');
		const answerPath = input(existing?.answerPath ?? 'answer', '例如 answer');
		const key = input('', existing && GM_getValue(bankKey(existing), '') ? '已保存，留空保留' : '可留空', 'password');
		key.autocomplete = 'new-password';
		name.required = endpoint.required = question.required = true;
		const submit = button('保存题库', 'primary');
		submit.type = 'submit';
		const form = el(
			'form',
			'editor',
			el('h3', '', existing ? '编辑题库' : '添加 JSON 题库'),
			field('题库名称', name),
			field('接口地址', endpoint),
			el('div', 'columns', field('请求方式', method), field('访问令牌', key)),
			el('div', 'columns', field('题干参数名', question), field('选项参数名', options)),
			field('结果路径', itemsPath, 'JSON 对象或数组所在位置。留空代表整个响应。'),
			el('div', 'columns', field('结果中题干的路径', questionPath), field('答案路径', answerPath)),
			el(
				'div',
				'actions',
				submit,
				button('取消', 'quiet', () => {
					editor = undefined;
					ctx.refresh();
				})
			)
		);
		form.onsubmit = (event) => {
			event.preventDefault();
			try {
				const entry: Bank = {
					id: existing?.id || crypto.randomUUID(),
					name: name.value.trim(),
					endpoint: checkEndpoint(endpoint.value).href,
					method: method.value === 'GET' ? 'GET' : 'POST',
					queryField: question.value.trim(),
					optionsField: options.value.trim(),
					itemsPath: itemsPath.value.trim(),
					questionPath: questionPath.value.trim(),
					answerPath: answerPath.value.trim(),
					enabled: existing?.enabled ?? true
				};
				if (!entry.name || !entry.queryField || entry.queryField === entry.optionsField)
					throw new Error('请填写题库名称与不同的请求参数名。');
				if (
					[entry.itemsPath, entry.questionPath, entry.answerPath].some(
						(path) => path && !/^[\p{L}\d_-]+(?:\.[\p{L}\d_-]+)*$/u.test(path)
					)
				) {
					throw new Error('结果字段使用点号分隔，例如 data.answer。');
				}
				if (key.value.trim()) GM_setValue(bankKey(entry), key.value.trim());
				editor = undefined;
				patch({ banks: existing ? banks.map((bank) => (bank.id === entry.id ? entry : bank)) : [...banks, entry] });
				ctx.announce('题库已保存。');
			} catch (error) {
				ctx.announce(errorMessage(error), true);
			}
		};
		return form;
	}

	function bankSection(settings: Settings) {
		const { banks } = settings;
		const toggle = check('题库优先，AI 兜底', settings.bankFirst);
		toggle.control.onchange = () => patch({ bankFirst: toggle.control.checked });
		const expand = button(openBanks ? '收起' : '管理题库', 'secondary', () => {
			openBanks = !openBanks;
			ctx.refresh();
		});
		expand.setAttribute('aria-expanded', String(openBanks));
		const list = el('div', 'card', el('div', 'spread', toggle.view, expand));
		if (!openBanks) return list;
		list.append(el('p', 'muted', '按顺序查询启用的题库。有可用答案时直接返回，全部查不到再问模型。'));
		for (const [index, bank] of banks.entries()) {
			const enabled = check(bank.name, bank.enabled, new URL(bank.endpoint).host);
			enabled.control.onchange = () =>
				patch({
					banks: banks.map((entry) => (entry.id === bank.id ? { ...entry, enabled: enabled.control.checked } : entry))
				});
			const move = (offset: number) => {
				const ordered = [...banks];
				[ordered[index], ordered[index + offset]] = [ordered[index + offset], ordered[index]];
				patch({ banks: ordered });
			};
			const up = button('↑', 'quiet compact', () => move(-1));
			const down = button('↓', 'quiet compact', () => move(1));
			up.disabled = index === 0;
			down.disabled = index === banks.length - 1;
			up.setAttribute('aria-label', `上移 ${bank.name}`);
			down.setAttribute('aria-label', `下移 ${bank.name}`);
			list.append(
				el(
					'div',
					'model-row',
					enabled.view,
					up,
					down,
					button('编辑', 'quiet', () => {
						editor = bank.id;
						ctx.refresh();
					})
				)
			);
			if (editor === bank.id) {
				const form = bankForm(banks, bank);
				form.append(
					button('移除题库', 'danger', () => {
						GM_deleteValue(bankKey(bank));
						editor = undefined;
						patch({ banks: banks.filter((entry) => entry.id !== bank.id) });
					})
				);
				list.append(form);
			}
		}
		if (editor === '') list.append(bankForm(banks));
		else
			list.append(
				button('添加 JSON 题库', 'secondary', () => {
					editor = '';
					ctx.refresh();
				})
			);
		return list;
	}

	return (settings: Settings) => {
		const choices = modelChoices(settings.providers);
		const advanced = settings.mode === 'ensemble';
		const modes = el(
			'div',
			'mode-picker',
			...(
				[
					['single', '普通模式'],
					['ensemble', '联合答题']
				] as const
			).map(([id, label]) => {
				const control = button('', id === settings.mode ? 'chosen' : '', () => patch({ mode: id }));
				control.append(
					icon(id === 'single' ? 'search' : 'models'),
					el(
						'span',
						'mode-text',
						el('strong', '', label),
						el('small', '', id === 'single' ? '单模型答一次' : '多次作答再决策')
					)
				);
				control.setAttribute('aria-label', label);
				control.setAttribute('aria-pressed', String(id === settings.mode));
				return control;
			})
		);
		const content = el('div', 'stack', pageHeading('作答策略'), modes);
		const withPlaceholder: [string, string][] = [
			['', choices.length ? '请选择模型' : '请先添加并启用模型'],
			...choices
		];
		if (!advanced) {
			const model = select(withPlaceholder, settings.providers.selection);
			model.onchange = () => {
				updateSettings((current) => ({ ...current, providers: { ...current.providers, selection: model.value } }));
				ctx.refresh();
			};
			content.append(el('div', 'card', field('默认模型', model, '每道题请求一次。')));
		} else {
			const participants = settings.participants;
			const calls = participants.reduce((total, model) => total + model.threads, 0);
			const votes = el(
				'div',
				'card votes',
				el('div', 'spread', el('h3', '', '参与模型'), badge(`每题并行 ${calls} 次`, 'violet'))
			);
			for (const assignment of participants) {
				const label = choices.find(([key]) => key === assignment.key)?.[1] || '已停用模型';
				const threads = numberInput(assignment.threads, 1, 8);
				threads.onchange = () => {
					if (threads.reportValidity() && Number.isInteger(threads.valueAsNumber)) {
						patch({
							participants: participants.map((model) =>
								model.key === assignment.key ? { ...model, threads: threads.valueAsNumber } : model
							)
						});
					}
				};
				votes.append(
					el(
						'div',
						'model-row participant',
						el('span', 'grow', label),
						field('同题次数', threads),
						button('移除', 'quiet', () =>
							patch({ participants: participants.filter((model) => model.key !== assignment.key) })
						)
					)
				);
			}
			const available: [string, string][] = choices.filter(([key]) =>
				participants.every((assignment) => assignment.key !== key)
			);
			const add = select([['', available.length ? '添加参与模型…' : '没有其他已启用模型'], ...available], '');
			add.setAttribute('aria-label', '添加参与模型');
			add.disabled = !available.length;
			add.onchange = () => {
				if (add.value) patch({ participants: [...participants, { key: add.value, threads: 1 }] });
			};
			votes.append(add);
			if (calls < 2) votes.append(el('p', 'muted', '联合答题需要至少两次作答，可增加同一个模型的次数。'));
			const objective = select(Object.entries(objectiveRules), settings.rule);
			objective.onchange = () => patch({ rule: objective.value as Settings['rule'] });
			const subjective = select(Object.entries(subjectiveRules), settings.subjective);
			subjective.onchange = () => patch({ subjective: subjective.value as Settings['subjective'] });
			const objectiveGroup = el('div', 'rule-group', field('客观题', objective, '适用于单选、多选和判断。'));
			const subjectiveHint = {
				manual: '填空和简答保留各次回答，供你核对。',
				selected: '填空和简答采用指定参与模型的回答。',
				summary: '填空和简答先由参与模型分别作答，再交给总结模型核对。'
			}[settings.subjective];
			const subjectiveGroup = el('div', 'rule-group', field('主观题', subjective, subjectiveHint));
			const rules = el('div', 'card rule-card', el('h3', '', '答案采用规则'), objectiveGroup, subjectiveGroup);
			if (settings.rule.includes('confidence')) {
				const rate = numberInput(settings.threshold, 51, 100);
				rate.onchange = () => {
					if (rate.reportValidity() && Number.isInteger(rate.valueAsNumber)) patch({ threshold: rate.valueAsNumber });
				};
				objectiveGroup.append(field('最低一致率（%）', rate, '客观题中，相同答案占全部作答次数的比例。'));
			}
			if (settings.rule.includes('summary') || settings.subjective === 'summary') {
				const summary = select(withPlaceholder, settings.summary);
				summary.onchange = () => patch({ summary: summary.value });
				rules.append(field('总结模型', summary, '进入总结时，额外请求一次模型核对原题和候选答案。'));
			}
			if (settings.subjective === 'selected') {
				const preferred = select(
					[['', '请选择参与模型'], ...choices.filter(([key]) => participants.some((m) => m.key === key))],
					settings.subjectiveModel
				);
				preferred.onchange = () => patch({ subjectiveModel: preferred.value });
				subjectiveGroup.append(field('优先采用', preferred));
			}
			content.append(votes, rules);
		}
		const picture = check(
			'允许题目图片',
			settings.imageInput,
			'自动搜题还需开启原版的图片题优化，模型也要允许图片输入。'
		);
		picture.control.onchange = () => patch({ imageInput: picture.control.checked });
		const review = numberInput(settings.reviewSeconds, 0, 45);
		review.onchange = () => {
			if (review.reportValidity() && Number.isInteger(review.valueAsNumber))
				patch({ reviewSeconds: review.valueAsNumber });
		};
		return el(
			'div',
			'stack',
			content,
			bankSection(settings),
			el(
				'div',
				'card',
				el('h3', '', '图片与人工处理'),
				picture.view,
				field('等待人工选择（秒）', review, '填 0 会直接留空。开启后可在原版仍等待时从记录中选一个答案回传。')
			)
		);
	};
}
