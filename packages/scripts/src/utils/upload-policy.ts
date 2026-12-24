import type { WorkUploadType } from '@ocsjs/core';
import { $message, $modal, h } from 'easy-us';
import type { ConfigElement } from 'easy-us';

export function uploadSummary(value: WorkUploadType | string, canSave = true): string {
	if (value === 'save') return canSave ? '仅自动保存，不提交' : '本页无保存按钮，不自动提交';
	if (value === 'nomove') return '不自动保存或提交';
	if (value === 'force') return '强制自动提交，即使没有填写任何答案';
	return `完成比例达到 ${value}% 时自动提交，完成比例不代表正确率`;
}

/** Keep the old setting until the user explicitly accepts automatic submission. */
export function bindUploadConfirmation(config: Pick<ConfigElement, 'store' | 'key' | 'defaultValue' | 'provider'>) {
	const select = config.provider;
	const current = () => String(config.store.get(config.key, config.defaultValue));
	select.onchange = () => {
		const next = select.value;
		const previous = current();
		if (previous === next) return;
		if (next === 'save' || next === 'nomove') {
			config.store.set(config.key, next);
			return;
		}
		select.value = previous;
		$modal.confirm({
			title: '确认开启自动提交',
			maskCloseable: false,
			modalStyle: { maxWidth: 'calc(100vw - 32px)', boxSizing: 'border-box' },
			content: h('div', [
				h('p', uploadSummary(next) + '。'),
				h('p', '完成比例按已填写或人工确认的题数计算。提交后可能无法修改。需要自己检查时，请选择“自动保存（不提交）”。')
			]),
			confirmButtonText: next === 'force' ? '确认强制提交' : '启用自动提交',
			cancelButtonText: '保留原设置',
			onConfirm: () => {
				if (!select.isConnected || current() !== previous) {
					$message.warn('提交方式已变化，请重新确认当前设置。');
					return;
				}
				config.store.set(config.key, next);
				select.value = next;
			}
		});
	};
}
