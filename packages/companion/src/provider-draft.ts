/* global GM_getValue, GM_setValue, GM_deleteValue */
import { getAIKeyStorage, listAIModels } from '../../core/src/core/answer-wrapper/ai';
import { saveAISource } from '../../core/src/core/answer-wrapper/ai-providers';
import type { AIProviderSource, AIProviderState } from '../../core/src/core/answer-wrapper/ai-providers';

type UpdateProviders = (change: (providers: AIProviderState) => AIProviderState) => void;

function sameSettings(a?: AIProviderSource, b?: AIProviderSource) {
	return (
		a?.endpoint === b?.endpoint &&
		a?.authMode === b?.authMode &&
		a?.name === b?.name &&
		a?.timeoutSeconds === b?.timeoutSeconds &&
		a?.preset === b?.preset
	);
}

function writeKey(storage: string, value: string) {
	if (value) GM_setValue(storage, value);
	else GM_deleteValue(storage);
}

/** Keep credentials transient until validation succeeds. The settings updater reads the latest GM state synchronously. */
export async function prepareProviderDraft(
	source: AIProviderSource | undefined,
	next: AIProviderSource,
	input: string,
	fetchCatalog: boolean,
	signal: AbortSignal
) {
	const storage = getAIKeyStorage(next.endpoint, next.id);
	const previous = source && getAIKeyStorage(source.endpoint, source.id);
	const oldKey = previous ? GM_getValue(previous, '') : '';
	const existing = GM_getValue(storage, '');
	const key = next.authMode === 'none' ? '' : input.trim() || (storage === previous ? oldKey : '');
	const list = fetchCatalog
		? await listAIModels(next.endpoint, next.id, next.authMode, { key, signal, timeoutMs: next.timeoutSeconds * 1000 })
		: undefined;
	return {
		list,
		commit(updateProviders: UpdateProviders) {
			if (signal.aborted) throw new Error('本次读取已取消。');

			// Only the connection fields belong to this editor. Model edits may have happened while the request was in flight.
			let changedKey = false;
			let removedOld = false;
			try {
				updateProviders((state) => {
					const current = state.sources.find((item) => item.id === next.id);
					if (
						!sameSettings(source, current) ||
						(previous && GM_getValue(previous, '') !== oldKey) ||
						GM_getValue(storage, '') !== existing
					) {
						throw new Error('提供商或密钥已在其他位置修改，请重新打开设置。');
					}
					const saved = saveAISource(state, { ...next, models: current?.models ?? [] });
					if (existing !== key) {
						writeKey(storage, key);
						changedKey = true;
					}
					if (previous && previous !== storage && oldKey) {
						GM_deleteValue(previous);
						removedOld = true;
					}
					return saved;
				});
			} catch (error) {
				if (removedOld && previous) writeKey(previous, oldKey);
				if (changedKey) writeKey(storage, existing);
				throw error;
			}
		}
	};
}
