import { IMAGE_URL_REGEX } from '../../scripts/src/utils/answerer-env';
import type { Question } from './bridge';

export interface RecordSession {
	id: string;
	label: string;
}

function pageWindow(): Window {
	let page: Window = window;
	try {
		while (page !== page.parent && page.parent.document) page = page.parent;
	} catch {
		// A cross-origin course frame owns its own document and its local image cache.
	}
	return page;
}

export function pageId() {
	const page = pageWindow();
	return page.location.origin + '@' + page.performance.timeOrigin;
}

export function currentSession(): RecordSession {
	const page = pageWindow();
	for (const source of [window, page]) {
		const url = new URL(source.location.href);
		for (const key of ['workId', 'examId', 'paperId', 'chapterId']) {
			const value = url.searchParams.get(key);
			if (value && /^[\w-]{1,80}$/.test(value))
				return {
					id: [url.origin, key, value].join('/'),
					label: (source.document.title || url.hostname).slice(0, 100)
				};
		}
	}
	return { id: pageId(), label: (page.document.title || page.location.hostname).slice(0, 100) };
}

/** History stores just the text, image slots and option order. Original image bytes stay in this document. */
export function retryTemplate(question: Question): Question {
	const { title, options, type, option_count, blank_count, choice_groups, expected_image_count, question_image_refs } =
		question;
	const urls = [...new Set([...(title.match(IMAGE_URL_REGEX) || []), ...(options?.match(IMAGE_URL_REGEX) || [])])];
	const mark = (text: string) =>
		text
			.replace(IMAGE_URL_REGEX, (url) => (urls.includes(url) ? '[图片' + (urls.indexOf(url) + 1) + ']' : '[图片]'))
			.replace(/data:image\/[-+\w.]+;base64,[a-z\d+/=]+/gi, '[图片]');
	return {
		title: expected_image_count ? mark(question.suggestion_title || title) : title,
		options: expected_image_count ? mark(question.suggestion_options || options || '') : options,
		type,
		option_count,
		blank_count,
		choice_groups,
		expected_image_count,
		question_image_refs,
		option_items: question.option_items?.map((item) => ({
			...item,
			text: expected_image_count ? mark(item.text) : item.text
		}))
	};
}

export function createImageCache() {
	const entries = new Map<string, { question: Question; size: number; timer: ReturnType<typeof setTimeout> }>();
	const lifetime = 10 * 60_000;
	let size = 0;
	const remove = (id: string) => {
		const entry = entries.get(id);
		if (!entry) return;
		clearTimeout(entry.timer);
		size -= entry.size;
		entries.delete(id);
	};
	return {
		keep(id: string, question: Question) {
			if (!question.images?.length || question.images.length !== question.expected_image_count) return;
			const bytes = question.images.reduce((sum, image) => sum + image.length, 0);
			for (const oldest of entries.keys()) {
				if (size + bytes <= 24_000_000 && entries.size < 30) break;
				remove(oldest);
			}
			size += bytes;
			entries.set(id, { question, size: bytes, timer: setTimeout(() => remove(id), lifetime) });
			return Date.now() + lifetime;
		},
		get(id: string) {
			return entries.get(id)?.question;
		},
		remove
	};
}
