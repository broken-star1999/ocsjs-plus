import assert from 'node:assert/strict';
import { $modal } from 'easy-us';
import type { AIProviderState } from '../packages/core/src/core/answer-wrapper/ai-providers';
import { getAIKeyStorage } from '../packages/core/src/core/answer-wrapper/ai';
import { openAIProviderManager } from '../packages/scripts/src/utils/ai-provider-manager';
import { openAICallLog } from '../packages/scripts/src/utils/ai-call-log-panel';

if (!Element.prototype.replaceChildren)
	Element.prototype.replaceChildren = function (...nodes: (Node | string)[]) {
		while (this.firstChild) this.removeChild(this.firstChild);
		for (const node of nodes) this.appendChild(typeof node === 'string' ? document.createTextNode(node) : node);
	};

type FixtureModal = HTMLElement & {
	content: HTMLElement;
	footer?: HTMLElement;
	onConfirm?: () => Promise<void>;
	onCancel?: () => void;
};
const runtime = globalThis as any;
const oldGet = runtime.GM_getValue;
const oldSet = runtime.GM_setValue;
const oldDelete = runtime.GM_deleteValue;
const oldList = runtime.GM_listValues;
const oldRequest = runtime.GM_xmlhttpRequest;
const values = new Map<string, unknown>();
let checks = 0;
runtime.GM_getValue = (key: string, fallback: unknown) => values.get(key) ?? fallback;
runtime.GM_setValue = (key: string, value: unknown) => values.set(key, value);
runtime.GM_deleteValue = (key: string) => values.delete(key);
runtime.GM_listValues = () => [...values.keys()];
runtime.GM_xmlhttpRequest = () => assert.fail('draft close must never query a service');

function initial(): AIProviderState {
	return {
		selection: '',
		sources: [
			{
				id: 'draft-fixture',
				name: 'Saved provider',
				preset: 'openai',
				endpoint: 'https://provider.invalid/v1',
				authMode: 'api-key',
				timeoutSeconds: 120,
				models: [],
				catalog: []
			}
		]
	};
}

/** Keep easy-us's actual wrapper listeners; jsdom 13 does not mount custom-element children. */
function attachContents(wrapper: HTMLElement): FixtureModal {
	const modal = wrapper.querySelector<FixtureModal>('modal-element')!;
	assert.ok(modal, 'actual easy-us modal exists');
	if (modal.content && !modal.contains(modal.content)) modal.append(modal.content);
	if (modal.footer && !modal.contains(modal.footer)) modal.append(modal.footer);
	return modal;
}

function fixture(withModel = false) {
	document.body.replaceChildren();
	values.clear();
	let state = initial();
	if (withModel) state.sources[0].models = [{ id: 'm1', name: 'First', enabled: true, vision: false, extraBody: {} }];
	let writes = 0;
	let credentialChanges = 0;
	const storage = getAIKeyStorage(state.sources[0].endpoint, state.sources[0].id);
	values.set(storage, 'saved-offline-fixture-key');
	openAIProviderManager({
		read: () => state,
		write: (next) => {
			state = next;
			writes++;
		},
		onCredentialsChange: () => credentialChanges++
	});
	const wrapper = document.querySelector<HTMLElement>('.modal-wrapper')!;
	const modal = attachContents(wrapper);
	const input = (label: string) => {
		const value = modal.querySelector<HTMLInputElement>(`[aria-label="${label}"]`);
		assert.ok(value, `provider input exists: ${label}`);
		return value;
	};
	const type = (label: string, value: string) => {
		const field = input(label);
		field.value = value;
		field.dispatchEvent(new window.Event('input', { bubbles: true }));
	};
	const press = async (text: string) => {
		const button = [...modal.querySelectorAll<HTMLButtonElement>('button')].find((node) => node.textContent === text);
		assert.ok(button, `provider action exists: ${text}`);
		await button.onclick!(new MouseEvent('click'));
	};
	const confirmation = () => {
		const wrappers = [...document.querySelectorAll<HTMLElement>('.modal-wrapper')];
		assert.equal(wrappers.length, 2, 'exactly one discard confirmation is open');
		return attachContents(wrappers[1]);
	};
	return {
		wrapper,
		modal,
		input,
		type,
		press,
		confirmation,
		read: () => state,
		writes: () => writes,
		credentialChanges: () => credentialChanges,
		storedKey: () => values.get(storage)
	};
}

async function test(name: string, run: () => void | Promise<void>) {
	await run();
	checks++;
	console.log('PASS ' + name);
}

async function main() {
	await test('a newly added provider remains an unsaved draft after an outside click', async () => {
		const view = fixture();
		view.modal.querySelector<HTMLButtonElement>('.source-add')!.click();
		const pickerWrapper = [...document.querySelectorAll<HTMLElement>('.modal-wrapper')][1];
		const picker = attachContents(pickerWrapper);
		const custom = [...picker.querySelectorAll<HTMLButtonElement>('button')].find(
			(button) => button.getAttribute('aria-label') === '自定义'
		);
		assert.ok(custom);
		await custom.onclick!(new MouseEvent('click'));
		view.type('提供商名称', 'New unsaved provider');
		view.type('API Base URL', 'https://new-provider.invalid/v1');
		view.wrapper.click();
		assert.ok(view.wrapper.isConnected);
		assert.equal(view.input('提供商名称').value, 'New unsaved provider');
		assert.equal(view.input('API Base URL').value, 'https://new-provider.invalid/v1');
		assert.equal(view.read().sources.length, 1, 'the new provider was not implicitly saved');
		assert.equal(view.writes(), 0);
	});
	await test('mask and Escape leave provider and credential drafts intact without writes', () => {
		const view = fixture();
		view.type('提供商名称', 'Unsaved provider');
		view.type('API Key', 'new-offline-fixture-key');
		view.wrapper.click();
		window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		assert.ok(view.wrapper.isConnected);
		assert.equal(view.input('提供商名称').value, 'Unsaved provider');
		assert.equal(view.input('API Key').value, 'new-offline-fixture-key');
		assert.equal(document.querySelectorAll('.modal-wrapper').length, 1);
		assert.equal(view.writes(), 0);
		assert.equal(view.credentialChanges(), 0);
		assert.equal(view.storedKey(), 'saved-offline-fixture-key');
	});
	await test('cancelling explicit draft dismissal preserves inputs and saved state', async () => {
		const view = fixture();
		view.type('提供商名称', 'Unsaved provider');
		await view.press('关闭');
		view.confirmation().onCancel!();
		assert.ok(view.wrapper.isConnected);
		assert.equal(view.input('提供商名称').value, 'Unsaved provider');
		assert.equal(document.querySelectorAll('.modal-wrapper').length, 1);
		assert.deepEqual(view.read(), initial());
		assert.equal(view.writes(), 0);
	});
	await test('confirming explicit dismissal closes both dialogs without saving draft or key', async () => {
		const view = fixture();
		view.type('提供商名称', 'Discarded provider');
		view.type('API Key', 'discarded-offline-fixture-key');
		await view.press('关闭');
		await view.confirmation().onConfirm!();
		assert.equal(document.querySelectorAll('.modal-wrapper').length, 0);
		assert.deepEqual(view.read(), initial());
		assert.equal(view.storedKey(), 'saved-offline-fixture-key');
		assert.equal(view.writes(), 0);
		assert.equal(view.credentialChanges(), 0);
	});
	await test('editing then cancelling a model cannot commit a provider rename or key removal', async () => {
		const view = fixture(true);
		view.type('提供商名称', 'Unsaved');
		await view.press('清除密钥');
		await view.press('编辑');
		view.confirmation().onCancel!();
		assert.equal(view.input('提供商名称').value, 'Unsaved');
		await view.press('测试');
		assert.match(view.modal.querySelector('.status')!.textContent!, /先点击/);
		await view.press('设为普通模式模型');
		assert.equal(view.writes(), 0);
		await view.press('关闭');
		await view.confirmation().onConfirm!();
		assert.equal(view.read().sources[0].name, 'Saved provider');
		assert.equal(view.storedKey(), 'saved-offline-fixture-key');
		assert.equal(view.credentialChanges(), 0);
	});
	await test('model edits, toggles and manual additions stay in the draft until explicit save', async () => {
		const view = fixture(true);
		view.type('提供商名称', 'Changed');
		view.type('API Key', 'changed-offline-fixture-key');
		await view.press('编辑');
		const editor = view.confirmation();
		editor.querySelector<HTMLInputElement>('[aria-label="显示名称"]')!.value = 'Renamed';
		await editor.onConfirm!();
		view.modal.querySelector<HTMLInputElement>('.model-row input[type="checkbox"]')!.click();
		await view.press('手动添加模型');
		const add = view.confirmation();
		add.querySelector<HTMLInputElement>('[aria-label="模型 ID"]')!.value = 'm2';
		await add.onConfirm!();
		assert.equal(view.writes(), 0);
		assert.equal(view.read().sources[0].models.length, 1);
		assert.equal(view.storedKey(), 'saved-offline-fixture-key');
		assert.equal(view.input('API Key').value, 'changed-offline-fixture-key');
		await view.press('保存配置');
		assert.equal(view.writes(), 1);
		assert.equal(view.credentialChanges(), 1);
		assert.equal(view.storedKey(), 'changed-offline-fixture-key');
		assert.equal(view.read().sources[0].name, 'Changed');
		assert.deepEqual(
			view.read().sources[0].models.map(({ id, name, enabled }) => [id, name, enabled]),
			[
				['m1', 'Renamed', false],
				['m2', 'm2', true]
			]
		);
	});
	await test('deleting a model with a dirty provider can be discarded', async () => {
		const view = fixture(true);
		view.type('提供商名称', 'Temporary');
		await view.press('删除');
		await view.confirmation().onConfirm!();
		assert.equal(view.modal.querySelectorAll('.model-row').length, 0);
		await view.press('关闭');
		await view.confirmation().onConfirm!();
		assert.equal(view.writes(), 0);
		assert.equal(view.read().sources[0].models.length, 1);
	});
	for (const outcome of ['failure', 'edit', 'dismiss', 'concurrent', 'success']) {
		await test('save and list models stages credentials until a current successful response: ' + outcome, async () => {
			const view = fixture(true);
			const previousRequest = runtime.GM_xmlhttpRequest;
			let request: any;
			let aborted = 0;
			runtime.GM_xmlhttpRequest = (options: any) => {
				request = options;
				return { abort: () => aborted++ };
			};
			try {
				view.type('API Key', 'draft-only');
				const done = view.press('保存并获取模型');
				assert.equal(request.headers.Authorization, 'Bearer draft-only');
				assert.equal(view.storedKey(), 'saved-offline-fixture-key');
				if (outcome === 'edit') view.type('提供商名称', 'Later edit');
				if (outcome === 'dismiss') {
					await view.press('关闭');
					await view.confirmation().onConfirm!();
				}
				if (outcome === 'concurrent') view.read().sources[0].models = [];
				request.onload({
					status: outcome === 'failure' ? 503 : 200,
					responseText: JSON.stringify({ data: [{ id: 'available' }] })
				});
				await done;
				const saved = outcome === 'success';
				assert.equal(view.writes(), saved ? 1 : 0);
				assert.equal(view.storedKey(), saved ? 'draft-only' : 'saved-offline-fixture-key');
				assert.equal(view.read().sources[0].catalog.length, saved ? 1 : 0);
				assert.equal(aborted, outcome === 'edit' || outcome === 'dismiss' ? 1 : 0);
				if (outcome === 'concurrent') assert.equal(view.read().sources[0].models.length, 0);
				if (outcome === 'edit') assert.match(view.modal.querySelector('.status')!.textContent!, /取消/);
				if (outcome === 'failure') assert.match(view.modal.querySelector('.status')!.textContent!, /503/);
			} finally {
				runtime.GM_xmlhttpRequest = previousRequest;
			}
		});
	}
	await test('an unchanged provider closes directly through its footer', async () => {
		const view = fixture();
		await view.press('关闭');
		assert.equal(document.querySelectorAll('.modal-wrapper').length, 0);
		assert.equal(view.writes(), 0);
	});
	await test('saved provider and key changes remain saved and close without another prompt', async () => {
		const view = fixture();
		view.type('提供商名称', 'Saved replacement');
		view.type('API Key', 'replacement-offline-fixture-key');
		await view.press('保存配置');
		assert.equal(view.read().sources[0].name, 'Saved replacement');
		assert.equal(view.storedKey(), 'replacement-offline-fixture-key');
		assert.equal(view.writes(), 1);
		assert.equal(view.credentialChanges(), 1);
		await view.press('关闭');
		assert.equal(document.querySelectorAll('.modal-wrapper').length, 0);
	});
	await test('provider manager and call log modals enforce single-instance locking', async () => {
		const view = fixture();
		openAIProviderManager({ read: view.read, write: () => {} });
		assert.equal(document.querySelectorAll('.modal-wrapper').length, 1);
		await view.press('关闭');
		assert.equal(document.querySelectorAll('.modal-wrapper').length, 0);

		openAICallLog();
		openAICallLog();
		assert.equal(document.querySelectorAll('.modal-wrapper').length, 1);
		const logModal = attachContents(document.querySelector<HTMLElement>('.modal-wrapper')!);
		const closeBtn = [...logModal.querySelectorAll<HTMLButtonElement>('button')].find(
			(btn) => btn.textContent === '关闭'
		);
		assert.ok(closeBtn);
		closeBtn.click();
		assert.equal(document.querySelectorAll('.modal-wrapper').length, 0);
		openAICallLog();
		assert.equal(document.querySelectorAll('.modal-wrapper').length, 1);
		document.body.replaceChildren();
	});
	await test('model enable toggle reverts visual state and reports error when draft is invalid', () => {
		document.body.replaceChildren();
		values.clear();
		let state: AIProviderState = {
			selection: '',
			sources: [
				{
					...initial().sources[0],
					authMode: 'none',
					models: [{ id: 'm1', name: 'Model 1', enabled: true, vision: false, extraBody: {} }]
				}
			]
		};
		let writes = 0;
		openAIProviderManager({
			read: () => state,
			write: (next) => {
				state = next;
				writes++;
			}
		});
		const modal = attachContents(document.querySelector<HTMLElement>('.modal-wrapper')!);
		const endpointInput = modal.querySelector<HTMLInputElement>('[aria-label="API Base URL"]')!;
		endpointInput.value = '';
		endpointInput.dispatchEvent(new window.Event('input', { bubbles: true }));
		const toggle = modal.querySelector<HTMLInputElement>('.model-row input[type="checkbox"]')!;
		assert.ok(toggle, 'model enable checkbox exists');
		assert.equal(toggle.checked, true);
		toggle.checked = false;
		toggle.dispatchEvent(new window.Event('change', { bubbles: true }));
		assert.equal(toggle.checked, true, 'checkbox reverts when saveDraft fails');
		assert.equal(writes, 0);
		const statusEl = modal.querySelector<HTMLElement>('.status')!;
		assert.ok(statusEl.classList.contains('error'));
		assert.ok((statusEl.textContent || '').length > 0);
		document.body.replaceChildren();
	});
	console.log(`Provider draft close protection: ${checks} scenarios passed.`);
}

main()
	.catch((error) => {
		console.error(error);
		process.exitCode = 1;
	})
	.finally(() => {
		document.body.replaceChildren();
		runtime.GM_getValue = oldGet;
		runtime.GM_setValue = oldSet;
		runtime.GM_deleteValue = oldDelete;
		runtime.GM_listValues = oldList;
		runtime.GM_xmlhttpRequest = oldRequest;
	});
