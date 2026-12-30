/* global GM_addValueChangeListener, GM_removeValueChangeListener, GM_registerMenuCommand */
import { render } from 'preact';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { JobRecord, canAdopt, createJobs, logChanged, readRecords } from './jobs';
import { pageId } from './history';
import {
	Settings,
	ThemePreference,
	connectionKey,
	readConnection,
	readSettings,
	readTheme,
	saveTheme,
	settingsKey,
	themeKey,
	updateSettings
} from './settings';
import {
	companionRelease,
	createUpdateController,
	dismissedUpdateKey,
	dismissUpdateVersion,
	readDismissedUpdate,
	UpdateState
} from './updates';
import { attachWindowLayout } from './window-layout';
import {
	ConfirmDialog,
	ConfirmState,
	Icon,
	ImageRetryDialog,
	ImageRetryState,
	LogoMark,
	UpdatePopup
} from './components/primitives';
import { ConnectView } from './views/ConnectView';
import { ModelsView } from './views/ModelsView';
import { RecordFilter, RecordsView } from './views/RecordsView';
import { SearchDraft, SearchView } from './views/SearchView';
import { StrategyView } from './views/StrategyView';
import style from './panel.css';

const tabs = [
	['connect', '接入'],
	['models', '模型'],
	['strategy', '策略'],
	['search', '搜题'],
	['log', '记录']
] as const;
type Tab = (typeof tabs)[number][0];

const themeOrder: ThemePreference[] = ['system', 'light', 'dark'];
const themeLabels: Record<ThemePreference, string> = { system: '跟随系统', light: '浅色', dark: '深色' };

function resolveTheme(preference: ThemePreference, systemDark: boolean): 'light' | 'dark' {
	if (preference === 'dark') return 'dark';
	if (preference === 'light') return 'light';
	return systemDark ? 'dark' : 'light';
}

interface AppProps {
	jobs: ReturnType<typeof createJobs>;
	host: HTMLElement;
	shadowRoot: ShadowRoot;
}

function CompanionApp({ jobs, host, shadowRoot }: AppProps) {
	const [open, setOpen] = useState(false);
	const [tab, setTab] = useState<Tab>('connect');
	const [settings, setSettings] = useState<Settings>(() => readSettings());
	const [records, setRecords] = useState<JobRecord[]>(() => readRecords());
	const [connection, setConnection] = useState(readConnection);
	const [showConfig, setShowConfig] = useState(false);
	const [activeRecord, setActiveRecord] = useState('');
	const [recordFilter, setRecordFilter] = useState<RecordFilter>('all');
	const [sessionFilter, setSessionFilter] = useState('');
	const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
	const [searchDraft, setSearchDraft] = useState<SearchDraft>({
		selection: { text: '', images: [] },
		type: 'unknown',
		options: ''
	});
	const [notice, setNotice] = useState<{ message: string; error: boolean } | null>(null);
	const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
	const [retryDialog, setRetryDialog] = useState<ImageRetryState | null>(null);
	const [theme, setTheme] = useState<ThemePreference>(() => readTheme());
	const [systemDark, setSystemDark] = useState(() =>
		typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)').matches : false
	);
	const [updateState, setUpdateState] = useState<UpdateState>(() => ({
		current: companionRelease.current,
		busy: false,
		error: '',
		auto: true,
		source: 'cdn',
		installer: companionRelease.installer,
		isPrerelease: companionRelease.current.includes('-'),
		statusText: '尚未检查'
	}));
	const [waiting, setWaiting] = useState<Map<string, number>>(() => {
		const map = new Map<string, number>();
		for (const record of readRecords()) if (canAdopt(record)) map.set(record.id, record.reviewUntil!);
		return map;
	});
	const [minimized, setMinimized] = useState(false);
	const [dismissedUpdate, setDismissedUpdate] = useState(() => readDismissedUpdate());
	const [closedUpdateSession, setClosedUpdateSession] = useState('');
	const [forceShowUpdate, setForceShowUpdate] = useState(false);

	const panelRef = useRef<HTMLElement>(null);
	const headRef = useRef<HTMLElement>(null);
	const launcherRef = useRef<HTMLButtonElement>(null);
	const headerLogoRef = useRef<HTMLSpanElement>(null);
	const closeRef = useRef<HTMLButtonElement>(null);
	const contentRef = useRef<HTMLElement>(null);
	const updateCardRef = useRef<HTMLElement>(null);
	const layoutRef = useRef<ReturnType<typeof attachWindowLayout> | null>(null);
	const updateControllerRef = useRef<ReturnType<typeof createUpdateController> | null>(null);
	const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const openRef = useRef(open);
	openRef.current = open;
	const systemDarkRef = useRef(systemDark);
	systemDarkRef.current = systemDark;
	const focusUpdateRef = useRef(false);

	const resolvedTheme = resolveTheme(theme, systemDark);
	useEffect(() => {
		host.dataset.theme = resolvedTheme;
		layoutRef.current?.syncTheme(theme);
	}, [host, resolvedTheme, theme]);

	useEffect(() => {
		if (typeof window.matchMedia !== 'function') return;
		const media = window.matchMedia('(prefers-color-scheme: dark)');
		const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
		media.addEventListener('change', onChange);
		return () => media.removeEventListener('change', onChange);
	}, []);

	const handleThemeChange = useCallback(
		(next: ThemePreference) => {
			const saved = saveTheme(next);
			host.dataset.theme = resolveTheme(saved, systemDarkRef.current);
			setTheme(saved);
		},
		[host]
	);

	const cycleTheme = useCallback(() => {
		const next = themeOrder[(themeOrder.indexOf(theme) + 1) % themeOrder.length];
		handleThemeChange(next);
	}, [handleThemeChange, theme]);

	const announce = useCallback((message: string, error = false) => {
		clearTimeout(noticeTimerRef.current);
		setNotice({ message, error });
		noticeTimerRef.current = setTimeout(() => setNotice(null), error ? 8500 : 3600);
	}, []);

	const refreshRecords = useCallback(() => {
		const next = readRecords();
		setRecords(next);
		setWaiting(() => {
			const map = new Map<string, number>();
			for (const record of next) if (canAdopt(record)) map.set(record.id, record.reviewUntil!);
			return map;
		});
	}, []);

	const handleUpdateSettings = useCallback((change: (current: Settings) => Settings) => {
		const next = updateSettings(change);
		setSettings(next);
	}, []);

	const waitingIds = useMemo(() => {
		const now = Date.now();
		return [...waiting]
			.filter(([, until]) => until > now)
			.sort((a, b) => a[1] - b[1])
			.map(([id]) => id);
	}, [waiting]);

	useEffect(() => {
		if (!waiting.size) return;
		const id = setInterval(() => {
			const now = Date.now();
			let changed = false;
			setWaiting((prev) => {
				const next = new Map(prev);
				for (const [key, until] of next) {
					if (until <= now) {
						next.delete(key);
						changed = true;
					}
				}
				return changed ? next : prev;
			});
			if (changed) setRecords(readRecords());
		}, 1000);
		return () => clearInterval(id);
	}, [waiting.size]);

	const syncLauncherState = useCallback(() => {
		const launcher = launcherRef.current;
		if (!launcher) return;
		setMinimized(launcher.classList.contains('minimized'));
	}, []);

	const go = useCallback(
		(next: Tab) => {
			setTab((prev) => {
				if (prev !== next) {
					clearTimeout(noticeTimerRef.current);
					setNotice(null);
				}
				return next;
			});
			if (contentRef.current) contentRef.current.scrollTop = 0;
			if (next === 'log') refreshRecords();
		},
		[refreshRecords]
	);

	const openReview = useCallback(
		(id: string) => {
			setActiveRecord(id);
			setSessionFilter('');
			setRecordFilter('live');
			go('log');
		},
		[go]
	);

	const show = useCallback(
		(nextOpen: boolean) => {
			const panel = panelRef.current;
			const launcher = launcherRef.current;
			const logo = headerLogoRef.current;
			if (panel && launcher) {
				panel.hidden = !nextOpen;
				if (nextOpen && logo) layoutRef.current?.restore(logo);
				launcher.hidden = nextOpen;
				launcher.setAttribute('aria-expanded', String(nextOpen));
				layoutRef.current?.reflow();
				if (nextOpen) {
					refreshRecords();
					closeRef.current?.focus();
				} else {
					launcher.focus();
				}
			}
			setOpen(nextOpen);
		},
		[refreshRecords]
	);

	useEffect(() => {
		const panel = panelRef.current;
		const head = headRef.current;
		const launcher = launcherRef.current;
		if (!panel || !head || !launcher) return;
		const layout = attachWindowLayout(panel, head, launcher, syncLauncherState, {
			theme: readTheme(),
			onThemeChange: handleThemeChange
		});
		layoutRef.current = layout;
		GM_registerMenuCommand('打开 OCS Plus 搭档', () => show(true));
		GM_registerMenuCommand('恢复搭档窗口布局', layout.reset);
		return () => {
			layout.dispose();
			layoutRef.current = null;
		};
	}, [handleThemeChange, show, syncLauncherState]);

	useEffect(() => {
		const controller = createUpdateController((next) => {
			setUpdateState(next);
			// Manual override applies to the requested version only, not later automatic checks.
			if (!next.busy && !next.newer) setForceShowUpdate(false);
		});
		updateControllerRef.current = controller;
		return () => {
			controller.dispose();
			updateControllerRef.current = null;
		};
	}, []);

	useEffect(() => {
		if (!focusUpdateRef.current || tab !== 'connect') return;
		focusUpdateRef.current = false;
		const section = updateCardRef.current;
		if (!section) return;
		section.scrollIntoView({ block: 'nearest' });
		section.querySelector('button')?.focus({ preventScroll: true });
	}, [tab, updateState]);

	useEffect(() => {
		const onKeyDown = (event: Event) => {
			if ((event as KeyboardEvent).key === 'Escape' && openRef.current) show(false);
		};
		shadowRoot.addEventListener('keydown', onKeyDown);
		return () => shadowRoot.removeEventListener('keydown', onKeyDown);
	}, [shadowRoot, show]);

	useEffect(() => {
		let raf = 0;
		const logListener = GM_addValueChangeListener(logChanged, (_key, _old, change) => {
			if (change?.id) {
				setWaiting((prev) => {
					const next = new Map(prev);
					if (change.until > Date.now()) next.set(change.id, change.until);
					else next.delete(change.id);
					return next;
				});
			}
			if (raf) return;
			raf = requestAnimationFrame(() => {
				raf = 0;
				setRecords(readRecords());
				if (!change?.id) {
					const map = new Map<string, number>();
					for (const record of readRecords()) if (canAdopt(record)) map.set(record.id, record.reviewUntil!);
					setWaiting(map);
				}
			});
		});
		const bridgeListener = GM_addValueChangeListener(connectionKey, () => {
			const next = readConnection();
			// A later request in a different tab must not replace this document's receipt.
			setConnection((prev) => (next.received && next.page !== pageId() && prev.page === pageId() ? prev : next));
		});
		setConnection(readConnection());
		const settingsListener = GM_addValueChangeListener(settingsKey, (_key, _old, _value, remote) => {
			if (remote) setSettings(readSettings());
		});
		const themeListener = GM_addValueChangeListener(themeKey, (_key, _old, _value, remote) => {
			if (remote) setTheme(readTheme());
		});
		const dismissedListener = GM_addValueChangeListener(dismissedUpdateKey, (_key, _old, _value, remote) => {
			if (remote) {
				setDismissedUpdate(readDismissedUpdate());
				setForceShowUpdate(false);
			}
		});
		return () => {
			if (raf) cancelAnimationFrame(raf);
			if (typeof GM_removeValueChangeListener === 'function') {
				GM_removeValueChangeListener(logListener);
				GM_removeValueChangeListener(bridgeListener);
				GM_removeValueChangeListener(settingsListener);
				GM_removeValueChangeListener(themeListener);
				GM_removeValueChangeListener(dismissedListener);
			}
		};
	}, []);

	const waitingCount = waitingIds.length;
	const needsConfig = settings.enabled && connection.legacy;
	const baseLauncherLabel = minimized ? '还原 OCS Plus 搭档' : '打开 OCS Plus 搭档';
	const launcherTitle = waitingCount
		? `有 ${waitingCount} 道题可回传，打开最先到期的一题`
		: needsConfig
		? '使用 OCS 5.11 系列需更新搭档题库配置'
		: updateState.newer
		? `搭档有新版本 v${updateState.newer}`
		: `${baseLauncherLabel}，可拖动`;
	const launcherAriaLabel = waitingCount ? launcherTitle : baseLauncherLabel;

	const here = Boolean(connection.received && connection.page === pageId());
	const connectionText = !settings.enabled
		? '已暂停'
		: needsConfig
		? '旧配置'
		: here
		? '本页收题'
		: connection.received
		? '曾收题'
		: '待连接';
	const connectionClass = [
		'connect-status',
		needsConfig ? 'legacy' : here && settings.enabled ? 'online' : '',
		!settings.enabled ? 'paused' : ''
	]
		.filter(Boolean)
		.join(' ');

	const versionTitle = updateState.newer ? `发现搭档 v${updateState.newer}` : '查看搭档版本与更新';
	const themeIcon = theme === 'system' ? 'monitor' : theme === 'light' ? 'sun' : 'moon';
	const themeTitle = `外观：${themeLabels[theme]}（点击切换）`;
	const showUrgentBanner = waitingCount > 0 && tab !== 'log';
	const showUpdatePopup = Boolean(
		updateState.newer &&
			(forceShowUpdate ||
				(updateState.auto && dismissedUpdate !== updateState.newer && closedUpdateSession !== updateState.newer))
	);

	const toggleExpand = useCallback((key: string, isOpen: boolean) => {
		setExpanded((prev) => {
			const next = new Set(prev);
			if (isOpen) next.add(key);
			else next.delete(key);
			return next;
		});
	}, []);

	return (
		<>
			<button
				ref={launcherRef}
				type="button"
				class={['launcher', minimized ? 'minimized' : '', updateState.newer || needsConfig ? 'update-available' : '']
					.filter(Boolean)
					.join(' ')}
				hidden={open}
				title={launcherTitle}
				aria-label={launcherAriaLabel}
				aria-expanded={open}
				onClick={() => {
					const first = waitingIds[0];
					if (first) openReview(first);
					show(true);
				}}
			>
				<span class="logo">
					<LogoMark />
				</span>
				<span class="launcher-label">搭档</span>
				<span
					class="review-count"
					hidden={!waitingCount}
				>
					{waitingCount || ''}
				</span>
			</button>

			<aside
				ref={panelRef}
				class="panel"
				aria-label="OCS Plus 搭档"
				hidden={!open}
			>
				<header
					ref={headRef}
					class="top"
				>
					<span
						ref={headerLogoRef}
						class="logo"
					>
						<LogoMark />
					</span>
					<h1
						class="grow"
						aria-label="OCS Plus 搭档"
					>
						<strong>OCS Plus</strong> <span>搭档</span>
					</h1>
					<button
						type="button"
						class={updateState.newer ? 'version-chip available' : 'version-chip'}
						title={versionTitle}
						aria-label={versionTitle}
						onClick={() => {
							focusUpdateRef.current = true;
							go('connect');
							if (tab === 'connect' && updateCardRef.current) {
								focusUpdateRef.current = false;
								updateCardRef.current.scrollIntoView({ block: 'nearest' });
								updateCardRef.current.querySelector('button')?.focus({ preventScroll: true });
							}
						}}
					>
						{updateState.newer ? '有新版' : 'v' + companionRelease.current}
					</button>
					<span class={connectionClass}>{connectionText}</span>
					<button
						type="button"
						class="theme-chip"
						aria-label="切换外观主题"
						title={themeTitle}
						onClick={cycleTheme}
					>
						<Icon name={themeIcon} />
					</button>
					<button
						type="button"
						class="close minimize"
						aria-label="最小化搭档面板"
						title="最小化"
						onClick={() => {
							if (headerLogoRef.current) layoutRef.current?.minimize(headerLogoRef.current);
							show(false);
						}}
					>
						−
					</button>
					<button
						ref={closeRef}
						type="button"
						class="close"
						aria-label="关闭搭档面板"
						title="关闭面板"
						onClick={() => show(false)}
					>
						×
					</button>
				</header>

				<div
					class={notice?.error ? 'notice error' : 'notice'}
					role="status"
					aria-live="polite"
					hidden={!notice}
				>
					{notice?.message || ''}
				</div>

				<div class="workspace">
					<nav
						class="nav"
						aria-label="搭档导航"
					>
						{tabs.map(([id, label]) => (
							<button
								key={id}
								type="button"
								class={tab === id ? 'current' : ''}
								aria-current={tab === id ? 'page' : undefined}
								onClick={() => go(id)}
							>
								<Icon name={id} />
								{label}
								{id === 'log' && waitingCount > 0 && (
									<span
										class="nav-dot"
										aria-hidden="true"
									/>
								)}
							</button>
						))}
					</nav>

					<div class="main-column">
						{showUrgentBanner && (
							<div
								class="urgent-banner"
								role="status"
							>
								<Icon name="bolt" />
								<span class="grow">有 {waitingCount} 道题等待人工核对回传</span>
								<button
									type="button"
									class="primary compact"
									onClick={() => openReview(waitingIds[0])}
								>
									立即核对
								</button>
							</div>
						)}

						<main
							ref={contentRef}
							class="content"
						>
							{tab === 'connect' && (
								<ConnectView
									settings={settings}
									connection={connection}
									here={here}
									latest={records.find((record) => record.via === 'ocs' && record.id === connection.requestId)}
									showConfig={showConfig}
									onToggleConfig={setShowConfig}
									onUpdateSettings={handleUpdateSettings}
									onGo={go}
									onAnnounce={announce}
									onConfirm={setConfirmState}
									update={updateState}
									onCheckUpdate={() => {
										setForceShowUpdate(true);
										setClosedUpdateSession('');
										updateControllerRef.current?.checkVersion(true);
									}}
									onSetUpdateSource={(source) => {
										setForceShowUpdate(false);
										updateControllerRef.current?.setSource(source);
									}}
									onSetAutoUpdate={(enabled) => updateControllerRef.current?.setAuto(enabled)}
									updateCardRef={updateCardRef}
								/>
							)}
							<div hidden={tab !== 'models'}>
								<ModelsView
									active={open && tab === 'models'}
									settings={settings}
									onUpdateSettings={handleUpdateSettings}
									onAnnounce={announce}
									onConfirm={setConfirmState}
								/>
							</div>
							{tab === 'strategy' && (
								<StrategyView
									settings={settings}
									onUpdateSettings={handleUpdateSettings}
									onAnnounce={announce}
								/>
							)}
							{tab === 'search' && (
								<SearchView
									settings={settings}
									draft={searchDraft}
									onDraftChange={setSearchDraft}
									jobs={jobs}
									onSubmitted={() => {
										setActiveRecord('');
										setRecordFilter('all');
										setSessionFilter('');
										go('log');
									}}
									onAnnounce={announce}
								/>
							)}
							{tab === 'log' && (
								<RecordsView
									shortcutsEnabled={open && !confirmState && !retryDialog && !showUpdatePopup}
									records={records}
									waitingIds={waitingIds}
									activeRecord={activeRecord}
									recordFilter={recordFilter}
									sessionFilter={sessionFilter}
									expanded={expanded}
									jobs={jobs}
									onSelectRecord={setActiveRecord}
									onFilterChange={setRecordFilter}
									onSessionChange={setSessionFilter}
									onToggleExpand={toggleExpand}
									onClearExpanded={() => setExpanded(new Set())}
									onOpenReview={openReview}
									onRefreshRecords={refreshRecords}
									onGoSearch={() => go('search')}
									onAnnounce={announce}
									onConfirm={setConfirmState}
									onAttachRetryImages={setRetryDialog}
								/>
							)}
						</main>
					</div>
				</div>
			</aside>

			<div class="dialogs">
				<ConfirmDialog
					state={confirmState}
					onClose={() => setConfirmState(null)}
				/>
				<ImageRetryDialog
					state={retryDialog}
					onClose={() => setRetryDialog(null)}
				/>
				<UpdatePopup
					update={updateState}
					visible={showUpdatePopup}
					onClose={() => {
						setForceShowUpdate(false);
						if (updateState.newer) setClosedUpdateSession(updateState.newer);
					}}
					onIgnore={(version) => {
						dismissUpdateVersion(version);
						setDismissedUpdate(version);
						setClosedUpdateSession(version);
						setForceShowUpdate(false);
					}}
				/>
			</div>
		</>
	);
}

export function mountPanel(jobs: ReturnType<typeof createJobs>) {
	const host = document.createElement('div');
	host.id = 'ocs-plus-companion';
	host.style.cssText = 'all:initial;position:static;display:block;';
	const systemDark =
		typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)').matches : false;
	host.dataset.theme = resolveTheme(readTheme(), systemDark);
	const shadowRoot = host.attachShadow({ mode: 'closed' });
	if ('replaceSync' in CSSStyleSheet.prototype) {
		const sheet = new CSSStyleSheet();
		sheet.replaceSync(style);
		shadowRoot.adoptedStyleSheets = [sheet];
	} else {
		const styleElement = document.createElement('style');
		styleElement.textContent = style;
		shadowRoot.append(styleElement);
	}
	const mountPoint = document.createElement('div');
	mountPoint.className = 'companion-root';
	shadowRoot.append(mountPoint);
	document.documentElement.append(host);
	render(
		<CompanionApp
			jobs={jobs}
			host={host}
			shadowRoot={shadowRoot}
		/>,
		mountPoint
	);
}
