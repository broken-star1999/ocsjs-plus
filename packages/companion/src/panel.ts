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
import { companionRelease, createUpdateSection } from './updates';
import { attachWindowLayout } from './window-layout';
import { area, badge, button, check, copyText, el, errorMessage, field, icon, pageHeading, select } from './ui';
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
	navigation.setAttribute('aria-label', '搭档导航');
	const content = el('main', 'content');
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
	close.title = '关闭面板';
	const headerLogo = el('span', 'logo');
	const minimize = button('−', 'close minimize', () => {
		layout.minimize(headerLogo);
		show(false);
	});
	minimize.setAttribute('aria-label', '最小化搭档面板');
	minimize.title = '最小化';
	const connection = el('span', 'connect-status');
	const version = button('v' + companionRelease.current, 'version-chip', () => {
		go('connect');
		updateSection.scrollIntoView({ block: 'nearest' });
		updateSection.querySelector('button')?.focus({ preventScroll: true });
	});
	const updateSection = createUpdateSection((newer) => {
		version.textContent = newer ? '有新版' : 'v' + companionRelease.current;
		version.title = newer ? '发现搭档 v' + newer : '查看搭档版本与更新';
		version.setAttribute('aria-label', version.title);
		version.classList.toggle('available', !!newer);
		launcher.classList.toggle('update-available', !!newer);
		launcher.title = newer ? '搭档有新版本 v' + newer : '打开 OCS Plus 搭档';
	});
	const head = el(
		'header',
		'top',
		headerLogo,
		el('h1', 'grow', 'OCS Plus ', el('span', '', '搭档')),
		version,
		connection,
		minimize,
		close
	);
	panel.append(head, notice, el('div', 'workspace', navigation, content));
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
	let reviewOnly = false;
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
			const link = button(label, '', () => go(id), id);
			navigation.append(link);
			return [id, link];
		})
	);
	const views = {
		models: createModelsView({ refresh, announce }),
		strategy: createStrategyView({ refresh, announce })
	};

	function show(open: boolean) {
		panel.hidden = !open;
		const restoring = open && layout.restore(headerLogo);
		launcher.hidden = open;
		launcher.setAttribute('aria-expanded', String(open));
		layout.reflow();
		if (open) {
			if (!restoring || !content.hasChildNodes() || tab === 'log') refresh();
			close.focus();
		} else launcher.focus();
	}

	function go(next: Tab) {
		if (tab !== next) {
			clearTimeout(timer);
			notice.hidden = true;
		}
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
		connection.classList.toggle('paused', !settings.enabled);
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
		const historyScroll = content.querySelector('.history')?.scrollTop;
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
		const history = content.querySelector('.history');
		if (history && historyScroll !== undefined) history.scrollTop = historyScroll;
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
		const copyConfig = button(
			'复制题库配置',
			'primary',
			async () => {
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
			},
			'copy'
		);
		const show = button(showConfig ? '收起配置' : '查看配置', 'hero-link', () => {
			pairingSecret();
			showConfig = !showConfig;
			refresh();
		});
		show.setAttribute('aria-expanded', String(showConfig));
		const art = el('span', 'connection-art');
		art.setAttribute('aria-hidden', 'true');
		const hero = el(
			'section',
			'hero',
			art,
			el('h2', '', title),
			el(
				'p',
				'',
				received
					? `上次接收题目于 ${timeFormat.format(received)}。`
					: '把搭档添加到原版题库，就能在课程页调用自己的模型。'
			),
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
		const setupStep = (done: boolean, name: string, hint: string, action?: HTMLElement) =>
			el('li', done ? 'complete' : '', el('div', 'grow', el('strong', '', name), el('p', 'muted', hint)), action);
		return el(
			'div',
			'stack',
			hero,
			el(
				'section',
				'card setup-card',
				el('h3', '', '接入步骤'),
				el(
					'ol',
					'steps',
					setupStep(
						enabled > 0,
						'设置模型',
						enabled ? `已启用 ${enabled} 个模型。` : '添加提供商并启用至少一个模型。',
						button(enabled ? '管理模型' : '添加模型', 'secondary compact', () => go('models'))
					),
					setupStep(Boolean(received), '导入题库配置', '在原版「通用 → 全局设置 → 题库配置」粘贴并保存。'),
					setupStep(
						Boolean(received),
						'从原版试查一道题',
						'进入原版「通用 → 在线搜题」，在搭档记录中查看回传结果。',
						received ? button('查看记录', 'quiet compact', () => go('log')) : undefined
					)
				)
			),
			el(
				'section',
				'card receiver',
				toggle.view,
				el(
					'details',
					'help',
					el('summary', '', '为什么原版显示“连接失败”？'),
					el('p', 'muted', '原版会用 HTTP 探测题库。搭档通过浏览器接收题目，请以实际搜题记录为准。')
				)
			),
			updateSection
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
		const pick = button(
			'读取网页划选',
			'tool-button',
			() => {
				const found = selectedText();
				if (!found) {
					announce('请先在网页中划选题目文字或图片。', true);
					return;
				}
				selection = found;
				refresh();
			},
			'selection'
		);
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
		const search = button(pending ? '正在准备…' : '开始搜题', 'primary', undefined, 'search');
		search.type = 'submit';
		search.disabled = pending;
		const form = el(
			'form',
			'search-form',
			el(
				'div',
				'composer',
				field('题目', title),
				images,
				el(
					'div',
					'composer-tools',
					pick,
					button('添加图片', 'tool-button', () => file.click(), 'image'),
					file
				)
			),
			el('div', 'card search-options', field('题型', questionType), field('选项（可选）', optionText)),
			selection.images.length > 0 && !settings.imageInput && el('p', 'muted', '请在策略中允许题目图片。'),
			el(
				'div',
				'actions form-actions',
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
				reviewOnly = false;
				go('log');
				await finished;
			} catch (error) {
				announce(errorMessage(error), true);
			} finally {
				pending = false;
				if (tab === 'search') refresh();
			}
		};
		return el('div', 'stack', pageHeading('手动搜题', '粘贴题干，或从课程页面划选文字和图片。'), form);
	}

	function disclosure(key: string, label: string, body: HTMLElement, className = '') {
		const details = el('details', className, el('summary', '', label), body);
		details.open = expanded.has(key);
		details.ontoggle = () => {
			if (!details.isConnected) return;
			if (details.open) expanded.add(key);
			else expanded.delete(key);
		};
		return details;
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
				items.append(disclosure(`sources:${record.id}:${index}`, `查看 ${web.sources.length} 个来源`, list));
			}
		}
		if (entry.reasoning) {
			items.append(disclosure(`reasoning:${record.id}:${index}`, '模型思考', el('p', 'answer-text', entry.reasoning)));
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
		const review = records.filter((record) => record.status === 'review');
		const visible = reviewOnly ? review : records;
		const current = visible.find((record) => record.id === activeRecord) || visible[0];
		const clear = button('清除记录', 'quiet', () => {
			if (confirm('清除搭档中已结束的搜题记录？')) {
				clearRecords();
				activeRecord = '';
				reviewOnly = false;
				expanded = new Set();
				refresh();
			}
		});
		const view = el('div', 'stack', pageHeading('搜题记录', undefined, records.length ? clear : undefined));
		if (!records.length) {
			view.append(
				el(
					'div',
					'empty',
					icon('log'),
					el('h3', '', '还没有搜题记录'),
					el('p', 'muted', '从原版 OCS 查题，或在搭档中发起第一次搜题。'),
					button('去搜题', 'secondary', () => go('search'))
				)
			);
			return view;
		}
		const filters = el('div', 'record-filters');
		for (const onlyReview of [false, true]) {
			const filter = button(onlyReview ? '待核对' : '全部', 'filter', () => {
				reviewOnly = onlyReview;
				content.querySelector('.history')?.scrollTo(0, 0);
				refresh();
				content.querySelector<HTMLButtonElement>('.filter[aria-pressed="true"]')?.focus({ preventScroll: true });
			});
			filter.append(el('span', 'count', String(onlyReview ? review.length : records.length)));
			filter.setAttribute('aria-pressed', String(onlyReview === reviewOnly));
			filters.append(filter);
		}
		view.append(filters);
		if (!current) {
			view.append(el('div', 'empty', icon('log'), el('h3', '', '当前没有待核对的题目')));
			return view;
		}
		const rows = el('div', 'history');
		rows.setAttribute('aria-label', '历史题目');
		rows.setAttribute('role', 'group');
		for (const record of visible) {
			const row = button('', `history-row ${current.id === record.id ? 'selected' : ''}`, () => {
				activeRecord = record.id;
				refresh();
				content.querySelector<HTMLButtonElement>('.history-row.selected')?.focus({ preventScroll: true });
			});
			row.setAttribute('aria-pressed', String(current.id === record.id));
			row.append(
				el('span', 'row-dot'),
				el('span', 'ellipsis grow', record.title),
				badge(statuses[record.status], record.status)
			);
			rows.append(row);
		}
		const live = current.status === 'running' || Boolean(current.reviewUntil && current.reviewUntil > Date.now());
		const meta = [
			current.via === 'ocs' ? '原版 OCS' : '手动查询',
			current.site,
			timeFormat.format(current.started)
		].join(' · ');
		const firstLine = current.title.split('\n', 1)[0];
		const shortTitle = firstLine.length > 100 ? firstLine.slice(0, 99) + '…' : firstLine;
		const result = el(
			'article',
			'card result',
			el('div', 'spread', el('small', 'muted', meta), badge(statuses[current.status], current.status)),
			el('h3', 'answer-text', shortTitle),
			shortTitle !== current.title &&
				disclosure('question:' + current.id, '查看完整题目', el('p', 'answer-text', current.title), 'full-question'),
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
		if (current.answer)
			result.append(
				el(
					'div',
					'answer-box',
					el('strong', '', '采用的答案'),
					el('div', 'answer-text', current.answer),
					button('复制答案', 'answer-copy', () => copy(current.answer!, '答案已复制。'), 'copy')
				)
			);
		if (current.vote)
			result.append(
				badge(`一致 ${current.vote.count} / ${current.vote.total} · 阈值 ${current.vote.threshold}%`, 'violet')
			);
		if (live && current.reviewUntil)
			result.append(
				el('p', 'review-note', `原版仍在等待，可在 ${timeFormat.format(current.reviewUntil)} 前选一份候选。`)
			);
		const actions = el('div', 'actions');
		if (live) actions.append(button('跳过本题', 'quiet', () => jobs.act({ id: current.id, kind: 'skip' })));
		if (!live && current.retry)
			actions.append(
				button('重新查题', 'quiet', () => {
					activeRecord = '';
					reviewOnly = false;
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
		view.append(el('div', 'records-layout', rows, result));
		return view;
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
