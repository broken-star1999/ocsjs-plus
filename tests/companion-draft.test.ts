import assert from 'node:assert/strict';
import { getAIKeyStorage } from '../packages/core/src/core/answer-wrapper/ai';
import { aiModelKey } from '../packages/core/src/core/answer-wrapper/ai-providers';
import type { AIProviderSource, AIProviderState } from '../packages/core/src/core/answer-wrapper/ai-providers';
import { prepareProviderDraft } from '../packages/companion/src/provider-draft';
import { createOCSConfig, mergeOCSConfig } from '../packages/companion/src/bridge';
import { sourceReadiness } from '../packages/companion/src/answers';
import { readSettings } from '../packages/companion/src/settings';

const source: AIProviderSource = {
	id: 'fixture',
	name: 'Local',
	endpoint: 'https://original.invalid/v1/chat/completions',
	authMode: 'api-key',
	preset: 'openai',
	timeoutSeconds: 10,
	catalog: [],
	models: [{ id: 'one', name: 'First', enabled: true, vision: false, extraBody: {} }]
};
const changed = { ...source, endpoint: 'https://new.invalid/v1/chat/completions' };
const oldStorage = getAIKeyStorage(source.endpoint, source.id);
const newStorage = getAIKeyStorage(changed.endpoint, source.id);
const storage = new Map<string, string>([[oldStorage, 'fixture-original']]);
const selection = aiModelKey(source.id, 'one');
let providers: AIProviderState = { sources: [source], selection };
let writes = 0;
const update = (change: (state: AIProviderState) => AIProviderState) => {
	providers = change(providers);
	writes++;
};

type Request = {
	headers: Record<string, string>;
	onload: (response: { status: number; responseText: string }) => void;
	ontimeout: () => void;
};
const requests: Request[] = [];
let aborts = 0;
Object.assign(globalThis, {
	GM_getValue: (key: string, fallback: unknown) => storage.get(key) ?? fallback,
	GM_setValue: (key: string, value: string) => storage.set(key, value),
	GM_deleteValue: (key: string) => storage.delete(key),
	GM_xmlhttpRequest: (req: Request) => {
		requests.push(req);
		return { abort: () => aborts++ };
	}
});
const last = () => requests[requests.length - 1];
function reply(status = 200) {
	last().onload({ status, responseText: '{"data":[{"id":"replacement"}]}' });
}
const signal = new AbortController().signal;

async function main() {
	const settings = readSettings();
	assert.equal(sourceReadiness(settings).configured, false);
	assert.equal(sourceReadiness({ ...settings, providers }).modelReady, true);
	const banks = [{ enabled: true } as (typeof settings.banks)[number]];
	assert.equal(sourceReadiness({ ...settings, banks }).configured, false);
	assert.equal(sourceReadiness({ ...settings, banks, bankFirst: true }).configured, true);
	assert.equal(sourceReadiness({ ...settings, providers, mode: 'ensemble' }).configured, false);
	assert.equal(requests.length, 0, 'diagnostics are local only');
	for (const status of [401, 503, 'timeout']) {
		for (const prior of [source, undefined]) {
			const pending = prepareProviderDraft(prior, changed, 'fixture-new', true, signal);
			assert.equal(last().headers.Authorization, 'Bearer fixture-new');
			assert.deepEqual([...storage], [[oldStorage, 'fixture-original']]);
			if (status === 'timeout') last().ontimeout();
			else reply(Number(status));
			await assert.rejects(pending, status === 'timeout' ? /超时/ : new RegExp(String(status)));
			assert.deepEqual([...storage], [[oldStorage, 'fixture-original']]);
		}
	}
	await assert.rejects(prepareProviderDraft(source, changed, '', true, signal), /尚未填写/);
	assert.equal(requests.length, 6, 'changed endpoints never receive the previous key');
	const stop = new AbortController();
	const cancelled = prepareProviderDraft(source, changed, 'temp', true, stop.signal);
	stop.abort();
	reply();
	await assert.rejects(cancelled, /取消/);
	assert.equal(aborts, 1);
	assert.equal(writes, 0);

	const pending = prepareProviderDraft(source, source, '', true, signal);
	assert.equal(last().headers.Authorization, 'Bearer fixture-original');
	providers = {
		sources: [
			{
				...source,
				models: [
					{ ...source.models[0], enabled: false },
					{ ...source.models[0], id: 'two' }
				]
			}
		],
		selection: ''
	};
	reply();
	const fetched = await pending;
	assert.equal(fetched.list?.[0].id, 'replacement');
	fetched.commit(update);
	assert.deepEqual(
		providers.sources[0].models.map(({ id, enabled }) => [id, enabled]),
		[
			['one', false],
			['two', true]
		]
	);
	const stale = await prepareProviderDraft(source, changed, 'fixture-new', false, signal);
	providers = { sources: [], selection: '' };
	assert.throws(() => stale.commit(update), /修改/);
	assert.equal(providers.sources.length, 0);
	providers = { sources: [source], selection };
	assert.throws(
		() =>
			stale.commit((change) => {
				change(providers);
				throw new Error('write failed');
			}),
		/write failed/
	);
	assert.deepEqual([...storage], [[oldStorage, 'fixture-original']]);
	stale.commit(update);
	assert.deepEqual([...storage], [[newStorage, 'fixture-new']]);
	assert.equal(providers.sources[0].endpoint, changed.endpoint);
	const noAuth = await prepareProviderDraft(changed, { ...changed, authMode: 'none' }, '', false, signal);
	noAuth.commit(update);
	assert.equal(storage.size, 0);

	const key = 'c'.repeat(64);
	const [companion] = JSON.parse(createOCSConfig(key, 120));
	const bank = { name: 'Original', url: 'https://bank.invalid', data: { q: 'a' }, handler: 'throw 123' };
	const other = { ...bank, name: 'Other' };
	const old = JSON.parse(createOCSConfig('d'.repeat(64), 60));
	const merge = (raw: string) => JSON.parse(mergeOCSConfig(raw, key, 120).json);
	assert.deepEqual(merge(JSON.stringify([bank])), [bank, companion]);
	assert.deepEqual(merge(JSON.stringify([bank, ...old, other]) + '###' + JSON.stringify(old)), [
		bank,
		companion,
		other
	]);
	assert.throws(() => merge(JSON.stringify([{ ...bank, name: companion.name }])), /同名/);
	const tenBanks = Array.from({ length: 10 }, (_, i) => ({ ...bank, name: 'Bank ' + i }));
	assert.equal(merge(JSON.stringify([...tenBanks.slice(0, 9), ...old, ...old])).length, 10);
	assert.throws(() => merge(JSON.stringify(tenBanks)), /11 个题库/);
	for (const bad of ['not json', '[]###', '{"name":"bad"}', '[{}]', '[null]']) assert.throws(() => merge(bad));
	console.log('Companion draft, cancellation, rollback, local readiness and bank merge checks passed.');
}
main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
