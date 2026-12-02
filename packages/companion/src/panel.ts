/* global GM_addValueChangeListener, GM_registerMenuCommand */
import { readSearchSelection } from '../../scripts/src/utils/online-search-selection';
import type { SearchSelection } from '../../scripts/src/utils/online-search-selection';
import { imageLimit, prepareManualQuestion } from './answers';
import { createOCSConfig } from './bridge';
import {
	Candidate,
	JobRecord,
	clearRecords,
	createJobs,
	lastBridge,
	lastBridgeKey,
	logChanged,
	readRecords
} from './jobs';
import { createModelsView, modelChoices } from './models-view';
import { Settings, pairingSecret, readSecret, readSettings, settingsKey, updateSettings } from './settings';
import { createStrategyView } from './strategy-view';
import { attachWindowLayout } from './window-layout';
import { area, badge, button, check, copyText, el, errorMessage, field, section, select } from './ui';
import style from './panel.css';

const tabs = [
	['connect', '接入'],
	['models', '模型'],
	['strategy', '策略'],
	['search', '搜题'],
	['log', '记录']
] as const;
type Tab = (typeof tabs)[number][0];
const statuses = { running: '查询中', done: '已完成', review: '待核对', error: '未完成', skipped: '已跳过' };
const types = [
	['unknown', '自动判断'],
	['single', '单选题'],
	['multiple', '多选题'],
	['judgement', '判断题'],
	['completion', '填空或简答']
] as [string, string][];
const timeFormat = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

function selectedText() {
	const frame = document.activeElement;
	const source = frame instanceof HTMLIFrameElement ? frame.contentDocument?.getSelection() : undefined;
	return readSearchSelection(source || document.getSelection());
}

export function mountPanel(jobs: ReturnType<typeof createJobs>) {
	const host = el('div');
	host.id = 'ocs-plus-companion';
	const root = host.attachShadow({ mode: 'closed' });
	const navigation = el('nav', 'nav');
	navigation.setAttribute('aria-label', '搭档设置');
	const content = el('div', 'content');
	const notice = el('div', 'notice');
	notice.setAttribute('role', 'status');
	notice.hidden = true;
	const launcher = button('', 'launcher', () => show(true));
	launcher.append(el('span', 'logo'), el('span', 'launcher-label', '搭档'));
	launcher.setAttribute('aria-label', '打开 OCS Plus 搭档');
	const panel = el('aside', 'panel');
	panel.setAttribute('aria-label', 'OCS Plus 搭档');
	panel.hidden = true;
	const close = button('×', 'close', () => show(false));
	close.setAttribute('aria-label', '关闭搭档面板');
	const minimize = button('−', 'close minimize', () => {
		layout.minimize();
		show(false);
	});
	minimize.setAttribute('aria-label', '最小化搭档面板');
	minimize.title = '最小化';
	const connection = el('span', 'connect-status');
	const head = el(
		'header',
		'top',
		el('span', 'logo'),
		el('h1', 'grow', 'OCS Plus ', el('span', '', '搭档')),
		connection,
		minimize,
		close
	);
	panel.append(head, navigation, notice, content);
	if ('replaceSync' in CSSStyleSheet.prototype) {
		const sheet = new CSSStyleSheet();
		sheet.replaceSync(style);
		root.adoptedStyleSheets = [sheet];
	} else root.append(el('style', '', style));
	root.append(launcher, panel);
	document.documentElement.append(host);
	const layout = attachWindowLayout(panel, head, launcher);
	let tab: Tab = 'connect';
	let activeRecord = '';
	let timer: ReturnType<typeof setTimeout>;
	let pending = false;
	let queuedRefresh = false;
	let selection: SearchSelection = { text: '', images: [] };
	let type = 'unknown';
	let options = '';
	let showConfig = false;
	let expanded = new Set<string>();
	const tabButtons = new Map(
		tabs.map(([id, label]) => {
			const link = button(label, '', () => go(id));
			navigation.append(link);
			return [id, link];
		})
	);
	const views = {
		models: createModelsView({ refresh, announce }),
		strategy: createStrategyView({ refresh, announce })
	};

	function show(open: boolean) {
		const restoring = open && layout.restore();
		panel.hidden = !open;
		launcher.hidden = open;
		launcher.setAttribute('aria-expanded', String(open));
		layout.reflow();
		if (open) {
			if (!restoring || !content.hasChildNodes() || tab === 'log') refresh();
			close.focus();
		} else launcher.focus();
	}

	function go(next: Tab) {
		tab = next;
		content.scrollTop = 0;
		refresh();
	}

	function announce(message: string, error = false) {
		clearTimeout(timer);
		notice.textContent = message;
		notice.classList.toggle('error', error);
		notice.hidden = false;
		timer = setTimeout(
			() => {
				notice.hidden = true;
			},
			error ? 8500 : 3600
		);
	}

	function updateConnection(settings = readSettings()) {
		const received = Boolean(lastBridge());
		connection.textContent = !settings.enabled ? '已暂停' : received ? '已连通' : '待连接';
		connection.classList.toggle('online', received && settings.enabled);
	}

	function refresh() {
		const settings = readSettings();
		updateConnection(settings);
		for (const [id, item] of tabButtons) {
			item.classList.toggle('current', tab === id);
			if (tab === id) item.setAttribute('aria-current', 'page');
			else item.removeAttribute('aria-current');
		}
		const previousScroll = content.scrollTop;
		const view =
			tab === 'connect'
				? connectView(settings)
				: tab === 'search'
				? searchView(settings)
				: tab === 'log'
				? recordsView()
				: views[tab](settings);
		content.replaceChildren(view);
		content.scrollTop = previousScroll;
	}

	async function copy(value: string, success: string) {
		try {
			await copyText(value);
			announce(success);
		} catch (error) {
			announce(errorMessage(error), true);
		}
	}

	function connectView(settings: Settings) {
		const received = lastBridge();
		const enabled = modelChoices(settings.providers).length;
		const paired = Boolean(readSecret());
		const title = !settings.enabled
			? '已暂停接收题目'
			: received
			? '已收到原版 OCS 的题目'
			: paired
			? '等待原版 OCS 发来题目'
			: '连接原版 OCS';
		const copyConfig = button('复制题库配置', 'primary', async () => {
			try {
				const data = createOCSConfig(pairingSecret());
				await copyText(data);
				refresh();
				announce('已复制，打开原版 OCS 的题库配置并粘贴。');
			} catch {
				showConfig = true;
				refresh();
				announce('剪贴板不可用，可以手动复制配置。', true);
			}
		});
		const show = button(showConfig ? '收起配置' : '查看配置', 'hero-link', () => {
			pairingSecret();
			showConfig = !showConfig;
			refresh();
		});
		const hero = el(
			'div',
			'hero',
			badge(received ? `最近接收 ${timeFormat.format(received)}` : '原版题库连接', 'hero-badge'),
			el('h2', '', title),
			el('p', '', '原版发题，搭档查题并把答案送回。'),
			el('div', 'actions', copyConfig, show)
		);
		if (showConfig) {
			const config = area(createOCSConfig(pairingSecret()), '', 5);
			config.readOnly = true;
			config.spellcheck = false;
			config.className = 'code';
			config.onclick = () => config.select();
			hero.append(field('本机题库配置', config, '配置含本机配对数据，请在自己的脚本里使用。'));
		}
		const toggle = check('接收原版 OCS 的题目', settings.enabled);
		toggle.control.onchange = () => {
			updateSettings((current) => ({ ...current, enabled: toggle.control.checked }));
			refresh();
		};
		return el(
			'div',
			'stack',
			hero,
			el(
				'section',
				'card',
				section('接入步骤'),
				el(
					'ol',
					'steps',
					el('li', '', el('strong', '', '设置模型'), el('p', 'muted', '添加提供商、保存密钥，至少启用一个模型。')),
					el(
						'li',
						'',
						el('strong', '', '导入题库配置'),
						el('p', 'muted', '在原版 OCS 的通用 → 全局设置 → 题库配置中粘贴。配置会触发原版的脚本代码提示。')
					),
					el(
						'li',
						'',
						el('strong', '', '在原版发起搜题'),
						el('p', 'muted', '在原版的通用 → 在线搜题试查一次。收到题目后，搭档会显示已连通。')
					)
				),
				el('p', 'muted pairing-note', '原版题库的 HTTP 检测会显示连接失败。以搭档的实际搜题记录为准。')
			),
			el(
				'div',
				'card',
				el(
					'div',
					'spread',
					toggle.view,
					button(enabled ? '管理模型' : '添加模型', 'secondary', () => go('models'))
				)
			)
		);
	}

	function searchView(settings: Settings) {
		const title = area(selection.text, '输入题干，或读取网页划选', 4);
		title.oninput = () => {
			selection.text = title.value;
		};
		const optionText = area(options, '每行一个选项', 3);
		optionText.oninput = () => {
			options = optionText.value;
		};
		const questionType = select(types, type);
		questionType.onchange = () => {
			type = questionType.value;
		};
		const pick = button('读取网页划选', 'secondary', () => {
			const found = selectedText();
			if (!found) {
				announce('请先在网页中划选题目文字或图片。', true);
				return;
			}
			selection = found;
			refresh();
		});
		pick.addEventListener('pointerdown', (event) => event.preventDefault());
		const images = el('div', 'previews');
		for (const image of selection.images) {
			const preview = el('img');
			preview.src = image.url;
			preview.alt = image.marker;
			preview.referrerPolicy = 'no-referrer';
			const remove = button('移除', 'quiet', () => {
				selection.images = selection.images.filter((item) => item.marker !== image.marker);
				selection.text = selection.text.split(image.marker).join('');
				options = options.split(image.marker).join('');
				refresh();
			});
			remove.setAttribute('aria-label', `移除 ${image.marker}`);
			images.append(el('div', 'preview', preview, remove));
		}
		const file = el('input');
		file.type = 'file';
		file.accept = 'image/png,image/jpeg,image/webp,image/gif';
		file.multiple = true;
		file.hidden = true;
		file.onchange = async () => {
			const files = Array.from(file.files || []);
			if (files.length + selection.images.length > imageLimit || files.some((item) => item.size > 5_000_000)) {
				announce('每题最多 8 张，每个上传文件最多 5 MB。', true);
				file.value = '';
				return;
			}
			try {
				for (const image of files) {
					const url = await new Promise<string>((resolve, reject) => {
						const reader = new FileReader();
						reader.onload = () => resolve(String(reader.result));
						reader.onerror = () => reject(new Error('无法读取所选图片。'));
						reader.readAsDataURL(image);
					});
					const number = Math.max(0, ...selection.images.map((item) => Number(item.marker.match(/\d+/)?.[0]))) + 1;
					const marker = `[图片${number}]`;
					selection.images.push({ marker, url });
					selection.text += (selection.text ? ' ' : '') + marker;
				}
				refresh();
			} catch (error) {
				announce(errorMessage(error), true);
			}
		};
		const search = button(pending ? '正在准备…' : '开始搜题', 'primary');
		search.type = 'submit';
		search.disabled = pending;
		const form = el(
			'form',
			'card search-form',
			el(
				'div',
				'actions',
				pick,
				button('添加图片', 'secondary', () => file.click()),
				file
			),
			field('题目', title),
			field('题型', questionType),
			field('选项（可选）', optionText),
			images,
			selection.images.length > 0 && !settings.imageInput && el('p', 'muted', '请在策略中允许题目图片。'),
			el(
				'div',
				'actions',
				search,
				button('清空', 'quiet', () => {
					selection = { text: '', images: [] };
					options = '';
					refresh();
				})
			)
		);
		form.onsubmit = async (event) => {
			event.preventDefault();
			if (pending) return;
			if (!selection.text.trim()) {
				announce('请输入题目或选择图片。', true);
				return;
			}
			pending = search.disabled = true;
			search.textContent = '正在准备…';
			try {
				const question = await prepareManualQuestion(selection, type, options, settings.imageInput);
				const finished = jobs.manual(question);
				activeRecord = '';
				go('log');
				await finished;
			} catch (error) {
				announce(errorMessage(error), true);
			} finally {
				pending = false;
				if (tab === 'search') refresh();
			}
		};
		return el('div', 'stack', section('手动搜题', '可以只在搭档里查看结果。'), form);
	}

	function candidateView(record: JobRecord, entry: Candidate, index: number) {
		const items = el(
			'div',
			'candidate',
			el(
				'div',
				'spread',
				el('strong', 'grow', entry.name),
				entry.answer && badge(entry.answer.length <= 22 ? entry.answer : '已作答', 'violet')
			),
			entry.answer && entry.answer.length > 22 && el('p', 'answer-text', entry.answer),
			entry.error && el('p', 'muted', entry.error)
		);
		const stats = [
			entry.duration !== undefined ? `${(entry.duration / 1000).toFixed(1)} 秒` : '',
			entry.tokens !== undefined ? `${entry.tokens} token` : ''
		]
			.filter(Boolean)
			.join(' · ');
		if (stats) items.append(el('small', 'muted', stats));
		const web = entry.webSearch;
		if (web) {
			const status = web.status === 'used' ? '已联网' : web.status === 'failed' ? '联网失败' : '本次未联网';
			const counts = [
				web.searches ? `搜索 ${web.searches} 次` : '',
				web.pages ? `阅读 ${web.pages} 页` : '',
				web.imageSearches ? `搜图 ${web.imageSearches} 次` : ''
			]
				.filter(Boolean)
				.join(' · ');
			items.append(
				el(
					'div',
					'web-status',
					badge(status, web.status === 'used' ? 'positive' : web.status === 'failed' ? 'error' : ''),
					counts && el('small', 'muted', counts)
				)
			);
			if (web.sources.length) {
				const list = el('ul', 'web-sources');
				for (const source of web.sources) {
					const link = el('a', '', source.title);
					link.href = source.url;
					link.target = '_blank';
					link.rel = 'noopener noreferrer';
					list.append(
						el(
							'li',
							'',
							link,
							el('small', 'muted', `${new URL(source.url).host} · ${source.cited ? '模型引用' : '检索到'}`)
						)
					);
				}
				items.append(el('details', '', el('summary', '', `查看 ${web.sources.length} 个来源`), list));
			}
		}
		if (entry.reasoning) {
			const details = el('details', '', el('summary', '', '模型思考'), el('p', 'answer-text', entry.reasoning));
			const key = `${record.id}:${index}`;
			details.open = expanded.has(key);
			details.ontoggle = () => {
				if (details.open) expanded.add(key);
				else expanded.delete(key);
			};
			items.append(details);
		}
		if (entry.answer)
			items.append(
				el(
					'div',
					'actions',
					button('复制候选', 'quiet', () => copy(entry.answer!, '已复制候选答案。')),
					Boolean(record.reviewUntil && record.reviewUntil > Date.now() && entry.handoff) &&
						button('采用并回传', 'secondary', () => {
							jobs.act({ id: record.id, kind: 'adopt', candidate: index });
						})
				)
			);
		return items;
	}

	function recordsView() {
		const records = readRecords();
		const current = records.find((record) => record.id === activeRecord) || records[0];
		const clear = button('清除记录', 'quiet', () => {
			if (confirm('清除搭档中已结束的搜题记录？')) {
				clearRecords();
				activeRecord = '';
				expanded = new Set();
				refresh();
			}
		});
		const list = el('div', 'stack', el('div', 'spread', section('搜题记录'), records.length > 0 && clear));
		if (!current) return el('div', 'stack', list, el('div', 'empty', '收到原版题目或手动搜题后，记录会出现在这里。'));
		const rows = el('div', 'history');
		for (const record of records) {
			const row = button('', `history-row ${current.id === record.id ? 'selected' : ''}`, () => {
				activeRecord = record.id;
				refresh();
			});
			row.setAttribute('aria-pressed', String(current.id === record.id));
			row.append(el('span', 'ellipsis grow', record.title), badge(statuses[record.status], record.status));
			rows.append(row);
		}
		const live = current.status === 'running' || Boolean(current.reviewUntil && current.reviewUntil > Date.now());
		const meta = [
			current.via === 'ocs' ? '原版 OCS' : '手动查询',
			current.site,
			timeFormat.format(current.started)
		].join(' · ');
		const result = el(
			'article',
			'card result',
			el('div', 'spread', el('small', 'muted', meta), badge(statuses[current.status], current.status)),
			el('h3', 'answer-text', current.title),
			el('p', 'muted', current.message)
		);
		if (current.imageCount) result.append(el('small', 'muted', `${current.imageCount} 张题目图片`));
		if (current.progress && current.status === 'running') {
			const progress = el('progress');
			progress.max = current.progress.total || 1;
			progress.value = current.progress.completed;
			progress.setAttribute('aria-label', '模型答题进度');
			result.append(progress, el('small', 'muted', `已返回 ${progress.value} / ${progress.max}`));
		}
		if (current.vote)
			result.append(
				badge(`一致 ${current.vote.count} / ${current.vote.total} · 阈值 ${current.vote.threshold}%`, 'violet')
			);
		if (current.answer)
			result.append(el('div', 'answer-box', el('strong', '', '结果'), el('div', 'answer-text', current.answer)));
		if (live && current.reviewUntil)
			result.append(
				el('p', 'review-note', `原版仍在等待，可在 ${timeFormat.format(current.reviewUntil)} 前选一份候选。`)
			);
		const actions = el('div', 'actions');
		if (current.answer) actions.append(button('复制答案', 'secondary', () => copy(current.answer!, '答案已复制。')));
		if (live) actions.append(button('跳过本题', 'quiet', () => jobs.act({ id: current.id, kind: 'skip' })));
		if (!live && current.retry)
			actions.append(
				button('重新查题', 'quiet', () => {
					activeRecord = '';
					jobs.manual(current.retry!).catch((error) => announce(errorMessage(error), true));
					refresh();
				})
			);
		if (actions.childElementCount) result.append(actions);
		if (current.banks.length)
			result.append(
				el(
					'div',
					'diagnostics',
					el('h3', '', '题库'),
					...current.banks.map((bank) =>
						el('div', 'spread', el('span', '', bank.name), el('span', 'muted', bank.status))
					)
				)
			);
		if (current.candidates.length)
			result.append(
				el(
					'div',
					'diagnostics',
					el('h3', '', '模型与候选'),
					...current.candidates.map((entry, index) => candidateView(current, entry, index))
				)
			);
		return el('div', 'stack', list, rows, result);
	}

	root.addEventListener('keydown', (event) => {
		if ((event as KeyboardEvent).key === 'Escape' && !panel.hidden) show(false);
	});
	GM_registerMenuCommand('打开 OCS Plus 搭档', () => show(true));
	GM_registerMenuCommand('恢复搭档窗口布局', layout.reset);
	GM_addValueChangeListener(logChanged, () => {
		if (queuedRefresh || panel.hidden || tab !== 'log') return;
		queuedRefresh = true;
		requestAnimationFrame(() => {
			queuedRefresh = false;
			if (!panel.hidden && tab === 'log') refresh();
		});
	});
	GM_addValueChangeListener(lastBridgeKey, () => {
		if (!panel.hidden && tab === 'connect' && !showConfig) refresh();
		else updateConnection();
	});
	GM_addValueChangeListener(settingsKey, (_key, _old, _value, remote) => {
		if (remote) updateConnection();
	});
	updateConnection();
}
