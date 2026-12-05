import type { ComponentChildren, TargetedEvent } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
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
	| 'plus';

export function Icon({ name }: { name: IconName }) {
	return (
		<span
			class={`glyph glyph-${name}`}
			aria-hidden="true"
		/>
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
