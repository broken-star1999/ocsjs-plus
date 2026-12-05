import type { ComponentChildren, TargetedEvent } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { companionRelease, UpdateState } from '../updates';
import { errorMessage } from '../ui';

export type IconName =
	| 'connect'
	| 'models'
	| 'strategy'
	| 'search'
	| 'log'
	| 'copy'
	| 'window'
	| 'image'
	| 'selection'
	| 'plus'
	| 'sun'
	| 'moon'
	| 'monitor'
	| 'bolt'
	| 'alert'
	| 'check';

export function Icon({ name }: { name: IconName }) {
	return (
		<svg
			class={`glyph glyph-${name}`}
			viewBox="0 0 24 24"
			aria-hidden="true"
		>
			{name === 'connect' && (
				<>
					<path d="M10 13a5 5 0 0 0 7.54.54l2.92-2.92a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
					<path d="M14 11a5 5 0 0 0-7.54-.54l-2.92 2.92a5 5 0 0 0 7.07 7.07l1.71-1.71" />
				</>
			)}
			{name === 'models' && (
				<>
					<rect
						x="3.5"
						y="3.5"
						width="7"
						height="7"
						rx="1.8"
					/>
					<rect
						x="13.5"
						y="3.5"
						width="7"
						height="7"
						rx="1.8"
					/>
					<rect
						x="3.5"
						y="13.5"
						width="7"
						height="7"
						rx="1.8"
					/>
					<rect
						x="13.5"
						y="13.5"
						width="7"
						height="7"
						rx="1.8"
					/>
				</>
			)}
			{name === 'strategy' && (
				<>
					<line
						x1="4"
						y1="7"
						x2="20"
						y2="7"
					/>
					<line
						x1="4"
						y1="17"
						x2="20"
						y2="17"
					/>
					<circle
						cx="9"
						cy="7"
						r="2.5"
						fill="var(--surface, #fff)"
					/>
					<circle
						cx="15"
						cy="17"
						r="2.5"
						fill="var(--surface, #fff)"
					/>
				</>
			)}
			{name === 'search' && (
				<>
					<circle
						cx="11"
						cy="11"
						r="6.5"
					/>
					<path d="M20 20l-4.2-4.2" />
				</>
			)}
			{name === 'log' && (
				<>
					<rect
						x="5"
						y="3.5"
						width="14"
						height="17"
						rx="2.5"
					/>
					<line
						x1="9"
						y1="9"
						x2="15"
						y2="9"
					/>
					<line
						x1="9"
						y1="13"
						x2="15"
						y2="13"
					/>
					<line
						x1="9"
						y1="17"
						x2="12.5"
						y2="17"
					/>
				</>
			)}
			{name === 'copy' && (
				<>
					<rect
						x="9"
						y="9"
						width="11"
						height="11"
						rx="2"
					/>
					<path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5" />
				</>
			)}
			{name === 'window' && (
				<>
					<rect
						x="3"
						y="4.5"
						width="18"
						height="15"
						rx="2.5"
					/>
					<line
						x1="3"
						y1="9.5"
						x2="21"
						y2="9.5"
					/>
				</>
			)}
			{name === 'image' && (
				<>
					<rect
						x="3"
						y="4.5"
						width="18"
						height="15"
						rx="2.5"
					/>
					<circle
						cx="9"
						cy="10"
						r="1.6"
					/>
					<path d="M21 16.5l-4.8-4.8a1.2 1.2 0 0 0-1.7 0L7 19.5" />
				</>
			)}
			{name === 'selection' && (
				<>
					<path d="M5 3H3v2M19 3h2v2M5 21H3v-2M10 3h4M3 10v4" />
					<path d="M13 13l7 2.8-3.1 1.1-1.1 3.1L13 13z" />
				</>
			)}
			{name === 'plus' && <path d="M12 5v14M5 12h14" />}
			{name === 'sun' && (
				<>
					<circle
						cx="12"
						cy="12"
						r="4"
					/>
					<path d="M12 2.5v2M12 19.5v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2.5 12h2M19.5 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
				</>
			)}
			{name === 'moon' && <path d="M20.5 13.2A8.5 8.5 0 1 1 10.8 3.5a6.6 6.6 0 0 0 9.7 9.7z" />}
			{name === 'monitor' && (
				<>
					<rect
						x="3"
						y="4.5"
						width="18"
						height="12"
						rx="2"
					/>
					<path d="M8.5 20h7M12 16.5V20" />
				</>
			)}
			{name === 'bolt' && <path d="M13 2.5L4.5 13.5H12L11 21.5L19.5 10.5H12L13 2.5z" />}
			{name === 'alert' && (
				<>
					<circle
						cx="12"
						cy="12"
						r="9"
					/>
					<line
						x1="12"
						y1="8"
						x2="12"
						y2="12.5"
					/>
					<circle
						cx="12"
						cy="16"
						r="0.8"
						fill="currentColor"
					/>
				</>
			)}
			{name === 'check' && <path d="M5 12.5l4.5 4.5 9.5-10" />}
		</svg>
	);
}

export function LogoMark() {
	return (
		<svg
			class="logo-svg"
			viewBox="0 0 32 32"
			aria-hidden="true"
		>
			<circle
				cx="12.6"
				cy="16"
				r="5.4"
			/>
			<circle
				cx="19.4"
				cy="16"
				r="5.4"
				opacity="0.82"
			/>
		</svg>
	);
}

export function Badge({ text, state = '' }: { text: string; state?: string }) {
	return <span class={state ? `badge ${state}` : 'badge'}>{text}</span>;
}

export function PageHeading({ title, info, action }: { title: string; info?: string; action?: ComponentChildren }) {
	return (
		<div class="page-heading">
			<div class="grow">
				<h2>{title}</h2>
				{info && <p class="muted">{info}</p>}
			</div>
			{action}
		</div>
	);
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ComponentChildren }) {
	return (
		<label class="field">
			<span class="field-name">{label}</span>
			{children}
			{hint && <small class="muted">{hint}</small>}
		</label>
	);
}

export function CheckField({
	label,
	checked,
	onChange,
	hint,
	disabled = false
}: {
	label: string;
	checked: boolean;
	onChange: (checked: boolean) => void;
	hint?: string;
	disabled?: boolean;
}) {
	return (
		<label class="check">
			<input
				type="checkbox"
				checked={checked}
				disabled={disabled}
				onChange={(event) => onChange(event.currentTarget.checked)}
			/>
			<span>
				<span>{label}</span>
				{hint && <small class="muted">{hint}</small>}
			</span>
		</label>
	);
}

export function Disclosure({
	label,
	open,
	onToggle,
	className,
	children
}: {
	label: string;
	open: boolean;
	onToggle: (open: boolean) => void;
	className?: string;
	children: ComponentChildren;
}) {
	return (
		<details
			class={className}
			open={open}
			onToggle={(event) => {
				const element = event.currentTarget;
				if (element.isConnected) onToggle(element.open);
			}}
		>
			<summary>{label}</summary>
			{children}
		</details>
	);
}

export interface ConfirmState {
	title: string;
	message: string;
	confirmLabel: string;
	danger?: boolean;
	onConfirm: () => void;
}

export function ConfirmDialog({ state, onClose }: { state: ConfirmState | null; onClose: () => void }) {
	const ref = useRef<HTMLDialogElement>(null);

	useEffect(() => {
		const dialog = ref.current;
		if (!dialog) return;
		if (state && !dialog.open) dialog.showModal();
		else if (!state && dialog.open) dialog.close();
	}, [state]);

	if (!state) return null;

	return (
		<dialog
			ref={ref}
			class="image-dialog confirm-dialog"
			aria-label={state.title}
			onCancel={(event) => {
				event.preventDefault();
				onClose();
			}}
			onKeyDown={(event) => {
				if (event.key === 'Escape') event.stopPropagation();
			}}
		>
			<h3>{state.title}</h3>
			<p class="muted">{state.message}</p>
			<div class="actions">
				<button
					type="button"
					class={state.danger ? 'danger-solid' : 'primary'}
					onClick={() => {
						const action = state.onConfirm;
						onClose();
						action();
					}}
				>
					{state.confirmLabel}
				</button>
				<button
					type="button"
					class="quiet"
					onClick={onClose}
				>
					取消
				</button>
			</div>
		</dialog>
	);
}

function readFileImage(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result));
		reader.onerror = () => reject(new Error('无法读取所选图片。'));
		reader.readAsDataURL(file);
	});
}

export function UpdatePopup({
	update,
	visible,
	onClose,
	onIgnore
}: {
	update: UpdateState;
	visible: boolean;
	onClose: () => void;
	onIgnore: (version: string) => void;
}) {
	if (!visible || !update.newer) return null;
	const nextVersion = update.newer;
	const releaseUrl = `${companionRelease.namespace.replace(/\/companion$/, '')}/releases/tag/companion-v${nextVersion}`;

	return (
		<section
			class="update-popup"
			role="dialog"
			aria-label="发现新版本"
		>
			<div class="update-popup-head">
				<span
					class="update-popup-icon"
					aria-hidden="true"
				>
					<Icon name="bolt" />
				</span>
				<div class="grow">
					<h3>发现搭档新版本</h3>
					<div class="update-version-diff">
						<span class="badge">v{update.current}</span>
						<span
							class="muted"
							aria-hidden="true"
						>
							→
						</span>
						<span class="badge violet">v{nextVersion}</span>
					</div>
				</div>
				<button
					type="button"
					class="close"
					aria-label="关闭更新提示"
					title="稍后提醒"
					onClick={onClose}
				>
					×
				</button>
			</div>
			<p class="muted">覆盖安装后会保留已配置的模型、配对密钥与搜题记录。</p>
			<div class="actions">
				<a
					class="update-install"
					href={update.installer}
					target="_blank"
					rel="noopener noreferrer"
				>
					立即更新
				</a>
				<a
					class="update-notes-link"
					href={releaseUrl}
					target="_blank"
					rel="noopener noreferrer"
				>
					更新说明
				</a>
				<button
					type="button"
					class="quiet compact"
					onClick={() => onIgnore(nextVersion)}
				>
					忽略此版本
				</button>
			</div>
		</section>
	);
}

export interface ImageRetryState {
	count: number;
	onRetry: (images: string[]) => void;
}

export function ImageRetryDialog({ state, onClose }: { state: ImageRetryState | null; onClose: () => void }) {
	const ref = useRef<HTMLDialogElement>(null);
	const [files, setFiles] = useState<(File | undefined)[]>([]);
	const [message, setMessage] = useState('');
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		const dialog = ref.current;
		if (!dialog) return;
		if (state) {
			setFiles(Array(state.count).fill(undefined));
			setMessage('');
			setBusy(false);
			if (!dialog.open) dialog.showModal();
		} else if (dialog.open) {
			dialog.close();
		}
	}, [state]);

	if (!state) return null;

	const ready = files.length === state.count && files.every(Boolean) && !busy;

	const handleSubmit = async () => {
		if (!files.every((file): file is File => Boolean(file))) return;
		setBusy(true);
		try {
			const data = await Promise.all(files.map(readFileImage));
			if (!ref.current?.open) return;
			const callback = state.onRetry;
			onClose();
			callback(data);
		} catch (error) {
			setMessage(errorMessage(error));
			setBusy(false);
		}
	};

	const onFileChange = (index: number, event: TargetedEvent<HTMLInputElement>) => {
		const input = event.currentTarget;
		const file = input.files?.[0];
		const oversized = Boolean(file && file.size > 5_000_000);
		if (oversized) input.value = '';
		setFiles((prev) => {
			const next = [...prev];
			next[index] = oversized ? undefined : file;
			return next;
		});
		setMessage(oversized ? '每张图片最多 5 MB，请重新选择。' : '');
	};

	return (
		<dialog
			ref={ref}
			class="image-dialog"
			aria-label="重新附图查题"
			onCancel={(event) => {
				event.preventDefault();
				onClose();
			}}
			onKeyDown={(event) => {
				if (event.key === 'Escape') event.stopPropagation();
			}}
		>
			<h3>重新附图查题</h3>
			<p class="muted">按原题图片编号选择文件。</p>
			{Array.from({ length: state.count }, (_, index) => (
				<Field
					key={index}
					label={`图片 ${index + 1}`}
				>
					<input
						type="file"
						aria-label={`图片 ${index + 1}`}
						accept="image/png,image/jpeg,image/webp,image/gif"
						onChange={(event) => onFileChange(index, event)}
					/>
				</Field>
			))}
			<p
				class="muted"
				role="status"
			>
				{message}
			</p>
			<div class="actions">
				<button
					type="button"
					class="primary"
					disabled={!ready}
					onClick={handleSubmit}
				>
					开始重查
				</button>
				<button
					type="button"
					class="quiet"
					onClick={onClose}
				>
					取消
				</button>
			</div>
		</dialog>
	);
}
