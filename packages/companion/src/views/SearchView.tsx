import type { TargetedEvent } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { readSearchSelection } from '../../../scripts/src/utils/online-search-selection';
import type { SearchSelection } from '../../../scripts/src/utils/online-search-selection';
import { imageLimit, prepareManualQuestion } from '../answers';
import type { createJobs } from '../jobs';
import type { Settings } from '../settings';
import { errorMessage } from '../ui';
import { Field, Icon, PageHeading } from '../components/primitives';

const questionTypes: [string, string][] = [
	['unknown', '自动判断'],
	['single', '单选题'],
	['multiple', '多选题'],
	['judgement', '判断题'],
	['completion', '填空或简答']
];

export interface SearchDraft {
	selection: SearchSelection;
	type: string;
	options: string;
}

function readFileImage(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result));
		reader.onerror = () => reject(new Error('无法读取所选图片。'));
		reader.readAsDataURL(file);
	});
}

function selectedText() {
	const frame = document.activeElement;
	const source = frame instanceof HTMLIFrameElement ? frame.contentDocument?.getSelection() : undefined;
	return readSearchSelection(source || document.getSelection());
}

export interface SearchViewProps {
	settings: Settings;
	draft: SearchDraft;
	onDraftChange: (change: (prev: SearchDraft) => SearchDraft) => void;
	jobs: ReturnType<typeof createJobs>;
	onSubmitted: () => void;
	onAnnounce: (message: string, error?: boolean) => void;
}

export function SearchView({ settings, draft, onDraftChange, jobs, onSubmitted, onAnnounce }: SearchViewProps) {
	const [pending, setPending] = useState(false);
	const fileRef = useRef<HTMLInputElement>(null);

	const handlePickSelection = () => {
		const found = selectedText();
		if (!found) {
			onAnnounce('请先在网页中划选题目文字或图片。', true);
			return;
		}
		onDraftChange((prev) => ({ ...prev, selection: found }));
	};

	const handleFiles = async (event: TargetedEvent<HTMLInputElement>) => {
		const input = event.currentTarget;
		const files = Array.from(input.files || []);
		if (files.length + draft.selection.images.length > imageLimit || files.some((item) => item.size > 5_000_000)) {
			onAnnounce('每题最多 8 张，每个上传文件最多 5 MB。', true);
			input.value = '';
			return;
		}
		try {
			const appended: { marker: string; url: string }[] = [];
			let nextNum = Math.max(0, ...draft.selection.images.map((item) => Number(item.marker.match(/\d+/)?.[0]) || 0));
			for (const image of files) {
				const url = await readFileImage(image);
				nextNum += 1;
				appended.push({ marker: `[图片${nextNum}]`, url });
			}
			input.value = '';
			onDraftChange((prev) => {
				const markers = appended.map((item) => item.marker).join(' ');
				return {
					...prev,
					selection: {
						text: prev.selection.text ? `${prev.selection.text} ${markers}` : markers,
						images: [...prev.selection.images, ...appended]
					}
				};
			});
		} catch (error) {
			onAnnounce(errorMessage(error), true);
		}
	};

	const handleRemoveImage = (marker: string) => {
		onDraftChange((prev) => ({
			...prev,
			selection: {
				text: prev.selection.text.split(marker).join(''),
				images: prev.selection.images.filter((item) => item.marker !== marker)
			},
			options: prev.options.split(marker).join('')
		}));
	};

	const handleSubmit = async (event: TargetedEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (pending) return;
		if (!draft.selection.text.trim()) {
			onAnnounce('请输入题目或选择图片。', true);
			return;
		}
		setPending(true);
		try {
			const question = await prepareManualQuestion(draft.selection, draft.type, draft.options, settings.imageInput);
			const finished = jobs.manual(question);
			onSubmitted();
			await finished;
		} catch (error) {
			onAnnounce(errorMessage(error), true);
		} finally {
			setPending(false);
		}
	};

	return (
		<div class="stack">
			<PageHeading
				title="手动搜题"
				info="粘贴题干，或从课程页面划选文字和图片。"
			/>
			<form
				class="search-form"
				onSubmit={handleSubmit}
			>
				<div class="composer">
					<Field label="题目">
						<textarea
							aria-label="题目"
							rows={4}
							placeholder="输入题干，或读取网页划选"
							value={draft.selection.text}
							onInput={(event) => {
								const text = event.currentTarget.value;
								onDraftChange((prev) => ({ ...prev, selection: { ...prev.selection, text } }));
							}}
						/>
					</Field>
					<div class="previews">
						{draft.selection.images.map((image) => (
							<div
								key={image.marker}
								class="preview"
							>
								<img
									src={image.url}
									alt={image.marker}
									referrerPolicy="no-referrer"
								/>
								<button
									type="button"
									class="quiet"
									aria-label={`移除 ${image.marker}`}
									onClick={() => handleRemoveImage(image.marker)}
								>
									移除
								</button>
							</div>
						))}
					</div>
					<div class="composer-tools">
						<button
							type="button"
							class="tool-button"
							onPointerDown={(event) => event.preventDefault()}
							onClick={handlePickSelection}
						>
							<Icon name="selection" />
							读取网页划选
						</button>
						<button
							type="button"
							class="tool-button"
							onClick={() => fileRef.current?.click()}
						>
							<Icon name="image" />
							添加图片
						</button>
						<input
							ref={fileRef}
							type="file"
							accept="image/png,image/jpeg,image/webp,image/gif"
							multiple
							hidden
							onChange={handleFiles}
						/>
					</div>
				</div>

				<div class="card search-options">
					<Field label="题型">
						<select
							aria-label="题型"
							value={draft.type}
							onChange={(event) => {
								const type = event.currentTarget.value;
								onDraftChange((prev) => ({ ...prev, type }));
							}}
						>
							{questionTypes.map(([id, label]) => (
								<option
									key={id}
									value={id}
								>
									{label}
								</option>
							))}
						</select>
					</Field>
					<Field label="选项（可选）">
						<textarea
							aria-label="选项（可选）"
							rows={3}
							placeholder="每行一个选项"
							value={draft.options}
							onInput={(event) => {
								const options = event.currentTarget.value;
								onDraftChange((prev) => ({ ...prev, options }));
							}}
						/>
					</Field>
				</div>

				{draft.selection.images.length > 0 && !settings.imageInput && <p class="muted">请在策略中允许题目图片。</p>}

				<div class="actions form-actions">
					<button
						type="submit"
						class="primary"
						disabled={pending}
					>
						<Icon name="search" />
						<span>{pending ? '正在准备…' : '开始搜题'}</span>
					</button>
					<button
						type="button"
						class="quiet"
						onClick={() =>
							onDraftChange((prev) => ({
								...prev,
								selection: { text: '', images: [] },
								options: ''
							}))
						}
					>
						清空
					</button>
				</div>
			</form>
		</div>
	);
}
